import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  aqSchoolExpenses,
  aqTuitionPayments,
  expenses,
  payments,
  schoolFinanceDocuments,
  schoolOtherIncome,
  teacherPayroll,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { recordEntityAudit } from "@/lib/audit-diff";
import { isDocumentKind } from "@/lib/finance-documents";
import { FINANCE_MIGRATION_MISSING, financeStatusAvailable } from "@/lib/finance-migration";
import {
  DOCUMENT_REJECTIONS,
  MAX_DOCUMENTS_PER_ENTRY,
  contentDisposition,
  validateDocument,
} from "@/lib/finance-documents";

/**
 * V5-6.37 — Les justificatifs d'une écriture financière.
 *
 *   GET    ?school=…&kind=…&entryId=…   la liste (sans les octets)
 *   GET    ?school=…&id=…               le fichier lui-même
 *   POST   (multipart, champ `file`)     joindre une preuve
 *   DELETE ?school=…&id=…                retirer une preuve jointe par erreur
 *
 * Réservé à l'administration, comme le reste de la finance. Un justificatif
 * n'est pas une écriture : le retirer ne change aucun montant et laisse une trace
 * dans le journal — on peut donc l'autoriser là où supprimer une ligne est exclu.
 */
export const dynamic = "force-dynamic";
type School = "otrojah" | "ahl-alquran";

async function authorize(school: School) {
  const user = school === "otrojah" ? await getCurrentUser() : await getAqUser();
  return user?.role === "admin" ? user : null;
}

function schoolOf(req: NextRequest): School | null {
  const school = req.nextUrl.searchParams.get("school");
  return school === "otrojah" || school === "ahl-alquran" ? school : null;
}

function refuseCrossOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  return origin && new URL(origin).host !== req.nextUrl.host;
}

export async function GET(req: NextRequest) {
  const school = schoolOf(req);
  if (!school) return NextResponse.json({ error: "Invalid school" }, { status: 400 });
  if (!(await authorize(school))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const id = req.nextUrl.searchParams.get("id");
  try {
    if (id !== null) {
      const documentId = Number(id);
      if (!Number.isSafeInteger(documentId) || documentId <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
      const [row] = await db
        .select()
        .from(schoolFinanceDocuments)
        .where(and(eq(schoolFinanceDocuments.id, documentId), eq(schoolFinanceDocuments.school, school)))
        .limit(1);
      if (!row) return NextResponse.json({ error: "Document not found" }, { status: 404 });
      return new NextResponse(new Uint8Array(row.content), {
        headers: {
          "Content-Type": row.mime,
          "Content-Disposition": contentDisposition(row.filename),
          "Content-Length": String(row.size),
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const kind = req.nextUrl.searchParams.get("kind");
    const entryId = Number(req.nextUrl.searchParams.get("entryId"));
    if (!isDocumentKind(kind) || !Number.isSafeInteger(entryId) || entryId <= 0) {
      return NextResponse.json({ error: "Invalid entry" }, { status: 400 });
    }
    const rows = await db
      .select({
        id: schoolFinanceDocuments.id,
        kind: schoolFinanceDocuments.kind,
        entryId: schoolFinanceDocuments.entryId,
        filename: schoolFinanceDocuments.filename,
        mime: schoolFinanceDocuments.mime,
        size: schoolFinanceDocuments.size,
        uploadedBy: schoolFinanceDocuments.uploadedBy,
        createdAt: schoolFinanceDocuments.createdAt,
      })
      .from(schoolFinanceDocuments)
      .where(
        and(
          eq(schoolFinanceDocuments.school, school),
          eq(schoolFinanceDocuments.kind, kind),
          eq(schoolFinanceDocuments.entryId, entryId),
        ),
      )
      .orderBy(desc(schoolFinanceDocuments.createdAt));
    return NextResponse.json({ documents: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Finance document read failed", error);
    return NextResponse.json({ error: "Documents unavailable" }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  if (refuseCrossOrigin(req)) return NextResponse.json({ error: "Cross-origin request denied" }, { status: 403 });
  const school = schoolOf(req);
  if (!school) return NextResponse.json({ error: "Invalid school" }, { status: 400 });
  const user = await authorize(school);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!(await financeStatusAvailable())) {
    return NextResponse.json({ error: FINANCE_MIGRATION_MISSING.message, code: FINANCE_MIGRATION_MISSING.code }, { status: 503 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Multipart required" }, { status: 415 });
  }
  const kind = form.get("kind");
  const entryId = Number(form.get("entryId"));
  const file = form.get("file");
  if (!isDocumentKind(kind) || !Number.isSafeInteger(entryId) || entryId <= 0) {
    return NextResponse.json({ error: DOCUMENT_REJECTIONS.entry, code: "entry" }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: DOCUMENT_REJECTIONS.empty, code: "empty" }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const verdict = validateDocument({ name: file.name, mime: file.type, size: file.size, bytes });
  if (!verdict.ok) {
    return NextResponse.json({ error: verdict.rejection.message, code: verdict.rejection.code }, { status: 400 });
  }

  try {
    // L'écriture doit exister, et appartenir à cette école : un identifiant venu
    // d'ailleurs ne doit pas pouvoir accrocher une preuve à la ligne d'un autre.
    const exists = await entryExists(school, kind, entryId);
    if (!exists) return NextResponse.json({ error: DOCUMENT_REJECTIONS.entry, code: "entry" }, { status: 404 });

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schoolFinanceDocuments)
      .where(
        and(
          eq(schoolFinanceDocuments.school, school),
          eq(schoolFinanceDocuments.kind, kind),
          eq(schoolFinanceDocuments.entryId, entryId),
        ),
      );
    if (count >= MAX_DOCUMENTS_PER_ENTRY) {
      return NextResponse.json({ error: DOCUMENT_REJECTIONS.count, code: "count" }, { status: 409 });
    }

    const [row] = await db
      .insert(schoolFinanceDocuments)
      .values({
        school,
        kind,
        entryId,
        filename: verdict.filename,
        mime: verdict.mime,
        size: verdict.size,
        content: Buffer.from(bytes),
        uploadedBy: user.id,
      })
      .returning({
        id: schoolFinanceDocuments.id,
        kind: schoolFinanceDocuments.kind,
        entryId: schoolFinanceDocuments.entryId,
        filename: schoolFinanceDocuments.filename,
        mime: schoolFinanceDocuments.mime,
        size: schoolFinanceDocuments.size,
        createdAt: schoolFinanceDocuments.createdAt,
      });

    // Le journal ne conserve pas le fichier — seulement le fait, et son nom.
    await recordEntityAudit({
      school,
      actorUserId: user.id,
      actorRole: user.role,
      action: "finance_document.upload",
      entityType: "finance_document",
      entityId: row.id,
      before: null,
      after: { kind, entryId, filename: row.filename, size: row.size, mime: row.mime },
      metadata: { source: "finance-documents" },
    });
    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    console.error("Finance document upload failed", error);
    return NextResponse.json({ error: "Unable to store document" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (refuseCrossOrigin(req)) return NextResponse.json({ error: "Cross-origin request denied" }, { status: 403 });
  const school = schoolOf(req);
  if (!school) return NextResponse.json({ error: "Invalid school" }, { status: 400 });
  const user = await authorize(school);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  try {
    const [row] = await db
      .delete(schoolFinanceDocuments)
      .where(and(eq(schoolFinanceDocuments.id, id), eq(schoolFinanceDocuments.school, school)))
      .returning({
        id: schoolFinanceDocuments.id,
        kind: schoolFinanceDocuments.kind,
        entryId: schoolFinanceDocuments.entryId,
        filename: schoolFinanceDocuments.filename,
        size: schoolFinanceDocuments.size,
      });
    if (!row) return NextResponse.json({ error: "Document not found" }, { status: 404 });
    await recordEntityAudit({
      school,
      actorUserId: user.id,
      actorRole: user.role,
      action: "finance_document.delete",
      entityType: "finance_document",
      entityId: row.id,
      before: { kind: row.kind, entryId: row.entryId, filename: row.filename, size: row.size },
      after: null,
      metadata: { source: "finance-documents" },
    });
    return NextResponse.json({ deleted: row.id });
  } catch (error) {
    console.error("Finance document delete failed", error);
    return NextResponse.json({ error: "Unable to delete document" }, { status: 500 });
  }
}

/** L'écriture existe-t-elle, dans cette école, pour cette nature ? */
async function entryExists(school: School, kind: string, entryId: number): Promise<boolean> {
  if (kind === "tuition") {
    const rows = school === "ahl-alquran"
      ? await db.select({ id: aqTuitionPayments.id }).from(aqTuitionPayments).where(eq(aqTuitionPayments.id, entryId)).limit(1)
      : await db.select({ id: payments.id }).from(payments).where(eq(payments.id, entryId)).limit(1);
    return rows.length > 0;
  }
  if (kind === "payroll") {
    const rows = await db
      .select({ id: teacherPayroll.id })
      .from(teacherPayroll)
      .where(and(eq(teacherPayroll.id, entryId), eq(teacherPayroll.school, school)))
      .limit(1);
    return rows.length > 0;
  }
  if (kind === "expense") {
    const rows = school === "ahl-alquran"
      ? await db.select({ id: aqSchoolExpenses.id }).from(aqSchoolExpenses).where(eq(aqSchoolExpenses.id, entryId)).limit(1)
      : await db.select({ id: expenses.id }).from(expenses).where(eq(expenses.id, entryId)).limit(1);
    return rows.length > 0;
  }
  const rows = await db
    .select({ id: schoolOtherIncome.id })
    .from(schoolOtherIncome)
    .where(and(eq(schoolOtherIncome.id, entryId), eq(schoolOtherIncome.school, school)))
    .limit(1);
  return rows.length > 0;
}
