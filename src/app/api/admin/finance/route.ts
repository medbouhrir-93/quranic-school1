import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aqTuitionPayments, teacherPayroll, aqUsers, staff, aqSchoolExpenses, expenses, payments, students, schoolOtherIncome } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { recordEntityAudit } from "@/lib/audit-diff";
import { FINANCE_STATUS, isFinanceKind, isValidStatus as isValidEntryStatus, type FinanceKind } from "@/lib/finance-entry";
import { FINANCE_MIGRATION_MISSING, financeStatusAvailable } from "@/lib/finance-migration";
import {
  CANCELLED_STATUS,
  checkCancellation,
  checkRestoration,
} from "@/lib/finance-cancellation";
import { todayInSchoolTimezone } from "@/lib/school-access";
import { buildMonthlyFinanceReport, isValidMonth, type ReportLine } from "@/lib/finance-report";

export const dynamic = "force-dynamic";
type School = "otrojah" | "ahl-alquran";
type Kind = FinanceKind;
async function authorize(school: School) {
  const user = school === "otrojah" ? await getCurrentUser() : await getAqUser();
  return user?.role === "admin";
}
/** Authenticated admin of `school`, or null. Mirrors authorize() but keeps the identity. */
async function actorOf(school: School) {
  const user = school === "otrojah" ? await getCurrentUser() : await getAqUser();
  return user?.role === "admin" ? { id: user.id, role: user.role } : null;
}

/**
 * V5-2 audit helper for financial entries. Failures are logged, never surfaced:
 * the payment has already been written and must not be rolled back by logging.
 */
async function auditFinance(
  school: School,
  actor: { id: number; role: string } | null,
  action: string,
  entityType: string,
  row: Record<string, unknown>,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
) {
  const id = Number(row?.id);
  await recordEntityAudit({
    school,
    actorUserId: actor?.id ?? null,
    actorRole: actor?.role ?? null,
    action,
    entityType,
    entityId: Number.isSafeInteger(id) && id > 0 ? id : null,
    before,
    after,
    metadata: { source: "finance" },
  });
}

function validDate(v: unknown) { return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v; }
function validAmount(v: unknown) { return typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v <= 100000000000; }
function validId(v: unknown) { return typeof v === "number" && Number.isSafeInteger(v) && v > 0; }
function optionalText(v: unknown, max = 500) { return v == null || (typeof v === "string" && v.length <= max); }

/**
 * V5-6.34 — Le vocabulaire des statuts, par nature d'écriture.
 *
 * Une dépense est « à payer » ou « payée » ; une recette est « en attente » ou
 * « reçue ». Les frais et les rémunérations gardent leurs mots d'origine
 * (`pending`/`due` puis `paid`) pour ne rien casser dans les données existantes.
 */
const STATUSES = FINANCE_STATUS;
const INCOME_CATEGORIES = ["Donation", "Grant", "Event", "Contribution", "Other"];

function validStatus(kind: Kind, value: unknown) {
  return isValidEntryStatus(kind, value);
}

export async function GET(req: NextRequest) {
  const school = req.nextUrl.searchParams.get("school");
  if (school !== "otrojah" && school !== "ahl-alquran") return NextResponse.json({ error: "Invalid school" }, { status: 400 });
  if (!(await authorize(school))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const payroll = await db.select().from(teacherPayroll).where(eq(teacherPayroll.school, school));
    if (req.nextUrl.searchParams.get("export") === "payroll") {
      const teachers = school === "otrojah"
        ? await db.select({ id: staff.id, name: staff.name }).from(staff).where(eq(staff.role, "teacher"))
        : await db.select({ id: aqUsers.id, name: aqUsers.name }).from(aqUsers).where(eq(aqUsers.role, "teacher"));
      const names = new Map(teachers.map((teacher) => [teacher.id, teacher.name]));
      // Quote every field and neutralize spreadsheet formula injection.
      const cell = (value: unknown) => {
        const raw = String(value ?? "");
        const safe = /^[\s]*[=+@-]/.test(raw) ? "'" + raw : raw;
        return '"' + safe.replace(/"/g, '""') + '"';
      };
      const lines = [
        ["School", "Teacher", "Period", "Amount (minor units)", "Status", "Paid at", "Method", "Notes"],
        ...payroll.map((row) => [school, names.get((school === "otrojah" ? row.otrojahStaffId : row.aqTeacherId) ?? -1) ?? "", row.period, row.amount, row.status, row.paidAt, row.method, row.notes]),
      ];
      const csv = "\uFEFF" + lines.map((line) => line.map(cell).join(",")).join("\r\n") + "\r\n";
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${school}-payroll.csv"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const tuition = school === "ahl-alquran" ? await db.select().from(aqTuitionPayments) : await db.select().from(payments);
    const teachers = school === "otrojah"
      ? await db.select({ id: staff.id, name: staff.name }).from(staff).where(eq(staff.role, "teacher"))
      : await db.select({ id: aqUsers.id, name: aqUsers.name }).from(aqUsers).where(eq(aqUsers.role, "teacher"));
    const studentOptions = school === "ahl-alquran"
      ? await db.select({ id: aqUsers.id, name: aqUsers.name }).from(aqUsers).where(eq(aqUsers.role, "student"))
      : await db.select({ id: students.id, name: students.name }).from(students);
    // V5-6.36 — Si la migration 0015 n'est pas appliquée, on rend quand même les
    // lignes (sans leur statut) et on le DIT. Un écran qui tombe sur « Failed
    // query » n'apprend rien ; un écran qui nomme la migration manquante, si.
    const statusAvailable = await financeStatusAvailable();
    const otherIncome = statusAvailable
      ? await db.select().from(schoolOtherIncome).where(eq(schoolOtherIncome.school, school))
      : await db
          .select({
            id: schoolOtherIncome.id,
            school: schoolOtherIncome.school,
            category: schoolOtherIncome.category,
            source: schoolOtherIncome.source,
            amount: schoolOtherIncome.amount,
            date: schoolOtherIncome.date,
            method: schoolOtherIncome.method,
            reference: schoolOtherIncome.reference,
            notes: schoolOtherIncome.notes,
            createdAt: schoolOtherIncome.createdAt,
          })
          .from(schoolOtherIncome)
          .where(eq(schoolOtherIncome.school, school));
    const schoolExpenses = !statusAvailable
      ? school === "ahl-alquran"
        ? await db
            .select({
              id: aqSchoolExpenses.id,
              category: aqSchoolExpenses.category,
              vendor: aqSchoolExpenses.vendor,
              amount: aqSchoolExpenses.amount,
              date: aqSchoolExpenses.date,
              notes: aqSchoolExpenses.notes,
              createdAt: aqSchoolExpenses.createdAt,
            })
            .from(aqSchoolExpenses)
        : await db
            .select({
              id: expenses.id,
              category: expenses.category,
              vendor: expenses.vendor,
              amount: expenses.amount,
              date: expenses.date,
              notes: expenses.notes,
            })
            .from(expenses)
      : school === "ahl-alquran"
        ? await db.select().from(aqSchoolExpenses)
        : await db.select().from(expenses);
    // V5-6.41 — Le rapport financier du mois, en CSV : le document que la
    // direction remet au conseil. Calculé par `lib/finance-report`, la même
    // fonction que l'écran, donc il ne peut pas raconter autre chose.
    if (req.nextUrl.searchParams.get("export") === "monthly-report") {
      const monthParam = req.nextUrl.searchParams.get("month") ?? "";
      if (!isValidMonth(monthParam)) {
        return NextResponse.json({ error: "Month attendu au format AAAA-MM." }, { status: 400 });
      }
      const report = buildMonthlyFinanceReport({
        month: monthParam,
        tuition: tuition.map((row) => ({ amount: row.amount, status: row.status, settledAt: row.paidAt, date: row.dueDate })),
        payroll: payroll.map((row) => ({ amount: row.amount, status: row.status, settledAt: row.paidAt, period: row.period })),
        expenses: schoolExpenses.map((row) => ({ amount: row.amount, status: (row as { status?: string }).status, settledAt: (row as { settledAt?: string | null }).settledAt, date: (row as { date?: string }).date })),
        income: otherIncome.map((row) => ({ amount: row.amount, status: (row as { status?: string }).status, settledAt: (row as { settledAt?: string | null }).settledAt, date: row.date })),
      });
      const quote = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
      const cents = (value: number) => (value / 100).toFixed(2).replace(".", ",");
      const lines: string[][] = [
        [quote("Section"), quote("Ligne"), quote("Montant ($)"), quote("Écritures")],
        ...[
          ["Entrées", report.received],
          ["À encaisser", report.receivable],
          ["Sorties", report.paid],
          ["À payer", report.payable],
          ["Annulé", report.cancelled],
        ].flatMap(([section, rows]) => (rows as ReportLine[]).map((row) => [quote(section), quote(row.label), quote(cents(row.amount)), quote(row.count)])),
        [quote("TOTAUX"), quote("Encaissé"), quote(cents(report.totals.received)), quote("")],
        [quote("TOTAUX"), quote("À encaisser"), quote(cents(report.totals.receivable)), quote("")],
        [quote("TOTAUX"), quote("Réglé"), quote(cents(report.totals.paid)), quote("")],
        [quote("TOTAUX"), quote("À payer"), quote(cents(report.totals.payable)), quote("")],
        [quote("TOTAUX"), quote("Annulé"), quote(cents(report.totals.cancelled)), quote("")],
        [quote("TOTAUX"), quote("Solde du mois"), quote(cents(report.totals.net)), quote("")],
        ...report.notices.map((notice) => [quote("NOTE"), quote(notice), quote(""), quote("")]),
      ];
      const csv = "\uFEFF" + lines.map((row) => row.join(",")).join("\r\n") + "\r\n";
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${school}-rapport-${monthParam}.csv"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    return NextResponse.json({
      school,
      payroll,
      tuition,
      teachers,
      students: studentOptions,
      expenses: schoolExpenses,
      otherIncome,
      migrationPending: !statusAvailable,
      migration: statusAvailable ? null : FINANCE_MIGRATION_MISSING,
    });
  } catch (error) { console.error("Finance read failed", error); return NextResponse.json({ error: "Finance tables unavailable; apply migration" }, { status: 503 }); }
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.nextUrl.host) return NextResponse.json({ error: "Cross-origin request denied" }, { status: 403 });
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return NextResponse.json({ error: "JSON required" }, { status: 415 });
  const school = req.nextUrl.searchParams.get("school");
  if (school !== "otrojah" && school !== "ahl-alquran") return NextResponse.json({ error: "Invalid school" }, { status: 400 });
  if (!(await authorize(school))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const actor = await actorOf(school);
  let body: Record<string, unknown>;
  try { body = await req.json(); if (!body || Array.isArray(body) || typeof body !== "object") throw Error(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!validAmount(body.amount) || !optionalText(body.notes) || !optionalText(body.method, 80)) return NextResponse.json({ error: "Invalid amount or text" }, { status: 400 });
  // V5-6.36 : ne pas laisser écrire un statut dans une colonne qui n'existe pas.
  if (!(await financeStatusAvailable())) return NextResponse.json({ error: FINANCE_MIGRATION_MISSING.message, code: FINANCE_MIGRATION_MISSING.code }, { status: 503 });
  try {
    if (body.kind === "income") {
      if (!validDate(body.date) || typeof body.category !== "string" || !INCOME_CATEGORIES.includes(body.category) || typeof body.source !== "string" || !body.source.trim() || body.source.length > 150 || !optionalText(body.reference, 80)) return NextResponse.json({ error: "Invalid income details" }, { status: 400 });
      // V5-6.34 : une recette peut être annoncée avant d'être encaissée.
      const status = body.status === undefined ? "received" : body.status;
      if (!validStatus("income", status)) return NextResponse.json({ error: "Invalid income status" }, { status: 400 });
      const settled = status === "received" ? (validDate(body.settledAt) ? (body.settledAt as string) : (body.date as string)) : null;
      const [row] = await db.insert(schoolOtherIncome).values({ school, category: body.category, source: body.source.trim(), date: body.date as string, amount: body.amount as number, method: typeof body.method === "string" ? body.method : null, reference: typeof body.reference === "string" ? body.reference : null, notes: typeof body.notes === "string" ? body.notes : null, status: status as string, settledAt: settled }).returning();
      await auditFinance(school, actor, "other_income.create", "other_income", row as Record<string, unknown>, null, row as Record<string, unknown>);
      return NextResponse.json(row, { status: 201 });
    }
    if (body.kind === "expense") {
      if (!validDate(body.date) || typeof body.vendor !== "string" || !body.vendor.trim() || body.vendor.length > 150 || typeof body.category !== "string" || !body.category.trim() || body.category.length > 80 || typeof body.notes !== "string" || !body.notes.trim() || body.notes.length > 500) return NextResponse.json({ error: "Invalid expense fields" }, { status: 400 });
      const status = body.status === undefined ? "paid" : body.status;
      if (!validStatus("expense", status)) return NextResponse.json({ error: "Invalid expense status" }, { status: 400 });
      const settled = status === "paid" ? (validDate(body.settledAt) ? (body.settledAt as string) : (body.date as string)) : null;
      const values = { date: body.date as string, amount: body.amount as number, vendor: (body.vendor as string).trim(), category: (body.category as string).trim(), notes: (body.notes as string).trim(), status: status as string, settledAt: settled };
      const [row] = school === "ahl-alquran" ? await db.insert(aqSchoolExpenses).values(values).returning() : await db.insert(expenses).values(values).returning();
      await auditFinance(school, actor, "expense.create", "expense", row as Record<string, unknown>, null, row as Record<string, unknown>);
      return NextResponse.json(row, { status: 201 });
    }
    if (body.kind === "tuition") {
      if (!validId(body.studentId) || !validDate(body.dueDate) || typeof body.receiptNo !== "string" || !/^[a-zA-Z0-9_-]{4,60}$/.test(body.receiptNo)) return NextResponse.json({ error: "Invalid tuition fields" }, { status: 400 });
      if (!validStatus("tuition", body.status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      if (body.status === "paid" && !validDate(body.paidAt)) return NextResponse.json({ error: "Paid date required" }, { status: 400 });
      const [student] = school === "ahl-alquran"
        ? await db.select({ id: aqUsers.id }).from(aqUsers).where(and(eq(aqUsers.id, body.studentId as number), eq(aqUsers.role, "student"))).limit(1)
        : await db.select({ id: students.id }).from(students).where(eq(students.id, body.studentId as number)).limit(1);
      if (!student) return NextResponse.json({ error: "Student not found" }, { status: 404 });
      const values = { studentId: student.id, amount: body.amount as number, dueDate: body.dueDate as string, receiptNo: body.receiptNo as string, status: body.status as string, paidAt: body.status === "paid" ? body.paidAt as string : null, method: body.method as string | undefined, notes: body.notes as string | undefined };
      const [row] = school === "ahl-alquran"
        ? await db.insert(aqTuitionPayments).values(values).returning()
        : await db.insert(payments).values({ ...values, kind: "Tuition" }).returning();
      await auditFinance(school, actor, "payment.create", "payment", row as Record<string, unknown>, null, row as Record<string, unknown>);
      return NextResponse.json(row, { status: 201 });
    }
    if (body.kind === "payroll") {
      if (!validId(body.teacherId) || typeof body.period !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(body.period) || !validStatus("payroll", body.status)) return NextResponse.json({ error: "Invalid payroll fields" }, { status: 400 });
      if (body.status === "paid" && !validDate(body.paidAt)) return NextResponse.json({ error: "Paid date required" }, { status: 400 });
      if (school === "otrojah") {
        const [teacher] = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.id, body.teacherId as number), eq(staff.role, "teacher"))).limit(1);
        if (!teacher) return NextResponse.json({ error: "Teacher not found" }, { status: 404 });
      } else {
        const [teacher] = await db.select({ id: aqUsers.id }).from(aqUsers).where(and(eq(aqUsers.id, body.teacherId as number), eq(aqUsers.role, "teacher"))).limit(1);
        if (!teacher) return NextResponse.json({ error: "Teacher not found" }, { status: 404 });
      }
      const [row] = await db.insert(teacherPayroll).values({ school, otrojahStaffId: school === "otrojah" ? body.teacherId as number : null, aqTeacherId: school === "ahl-alquran" ? body.teacherId as number : null, period: body.period as string, amount: body.amount as number, status: body.status as string, paidAt: body.status === "paid" ? body.paidAt as string : null, method: body.method as string | undefined, notes: body.notes as string | undefined }).returning();
      await auditFinance(school, actor, "payroll.create", "payroll", row as Record<string, unknown>, null, row as Record<string, unknown>);
      return NextResponse.json(row, { status: 201 });
    }
    return NextResponse.json({ error: "Unsupported operation" }, { status: 400 });
  } catch (error) { console.error("Finance create failed", error); return NextResponse.json({ error: "Unable to save; verify migration and unique receipt" }, { status: 409 }); }
}

/**
 * V5-6.34 — Confirmer, rouvrir ou corriger une écriture financière.
 *
 * Avant ce lot, un enregistrement créé « en attente » y restait pour toujours :
 * le serveur savait le régler (`V5-A7`) mais l'écran ne le proposait nulle part, et
 * aucune correction n'était possible — une faute de frappe obligeait à créer une
 * seconde ligne, donc à compter deux fois.
 *
 * Trois opérations, un seul point d'entrée :
 *   * `settle`  — l'argent est arrivé / parti (date obligatoire) ;
 *   * `reopen`  — on s'est trompé : l'écriture redevient « à payer / en attente » ;
 *   * `edit`    — on corrige les champs (montant, date, personne, reçu, notes…).
 *
 * `settle` reste compatible avec l'appel d'origine (`kind` + `id` + `paidAt`, sans
 * `op`) : les écrans et les tests d'avant continuent de fonctionner.
 */
export async function PATCH(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.nextUrl.host) return NextResponse.json({ error: "Cross-origin request denied" }, { status: 403 });
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return NextResponse.json({ error: "JSON required" }, { status: 415 });
  const school = req.nextUrl.searchParams.get("school");
  if (school !== "otrojah" && school !== "ahl-alquran") return NextResponse.json({ error: "Invalid school" }, { status: 400 });
  if (!(await authorize(school))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const actor = await actorOf(school);
  let body: Record<string, unknown>;
  try { body = await req.json(); if (!body || Array.isArray(body) || typeof body !== "object") throw Error(); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!validId(body.id)) return NextResponse.json({ error: "Invalid entry id" }, { status: 400 });
  if (!(await financeStatusAvailable())) return NextResponse.json({ error: FINANCE_MIGRATION_MISSING.message, code: FINANCE_MIGRATION_MISSING.code }, { status: 503 });
  if (!isFinanceKind(body.kind)) return NextResponse.json({ error: "Invalid entry type" }, { status: 400 });
  const kind = body.kind as Kind;
  const id = body.id as number;
  // Sans `op`, l'appel d'origine (règlement) reste valable.
  const op = typeof body.op === "string" ? body.op : "settle";
  if (op !== "settle" && op !== "reopen" && op !== "edit" && op !== "cancel" && op !== "restore") {
    return NextResponse.json({ error: "Invalid operation" }, { status: 400 });
  }
  if (!optionalText(body.method, 80) || !optionalText(body.notes, 500) || !optionalText(body.reference, 80)) return NextResponse.json({ error: "Invalid text" }, { status: 400 });

  // V5-6.39 : annuler / rétablir. Une annulation n'efface jamais la ligne.
  if (op === "cancel" || op === "restore") return cancelOrRestore(school, actor, kind, id, op, body);

  // Une écriture annulée ne se règle ni ne se rouvre : elle n'est plus due.
  // Rétablir d'abord, décider ensuite — l'ordre inverse laisserait une ligne
  // annulée redevenir « payée » sans que personne ne l'ait voulu.
  if (op === "settle" || op === "reopen" || op === "edit") {
    const current = await readEntry(school, kind, id);
    if (current && String((current as Record<string, unknown>).status ?? "") === CANCELLED_STATUS) {
      return NextResponse.json(
        { error: "Cette écriture est annulée : rétablissez-la d'abord si elle doit reprendre son cours.", code: "cancelled" },
        { status: 409 },
      );
    }
  }
  if (op === "edit") return editEntry(school, actor, kind, id, body);
  const settled = op === "settle";
  if (settled && !validDate(body.paidAt ?? body.settledAt)) return NextResponse.json({ error: "Settlement date required" }, { status: 400 });
  const date = settled ? ((body.paidAt ?? body.settledAt) as string) : null;
  const status = settled ? STATUSES[kind].settled : STATUSES[kind].open;
  const method = typeof body.method === "string" && body.method ? body.method : null;

  try {
    if (kind === "tuition") {
      // Le statut attendu dépend du sens de l'opération : on ne « règle » qu'une
      // ligne encore ouverte, on ne « rouvre » qu'une ligne réglée. Un double clic
      // ne réécrit donc jamais deux fois la même écriture.
      const from = settled ? STATUSES.tuition.open : STATUSES.tuition.settled;
      const [row] = school === "ahl-alquran"
        ? await db.update(aqTuitionPayments).set({ status, paidAt: date, method })
            .where(and(eq(aqTuitionPayments.id, id), eq(aqTuitionPayments.status, from))).returning()
        // Chez Otrojah, les frais vivent dans `payments`.
        : await db.update(payments).set({ status, paidAt: date, method })
            .where(and(eq(payments.id, id), eq(payments.status, from))).returning();
      return await settledOrReopened(school, actor, "payment", row as Record<string, unknown> | undefined, settled, date, method, kind);
    }
    if (kind === "payroll") {
      const [row] = await db.update(teacherPayroll)
        .set({ status, paidAt: date, method })
        .where(and(eq(teacherPayroll.id, id), eq(teacherPayroll.school, school), eq(teacherPayroll.status, settled ? STATUSES.payroll.open : STATUSES.payroll.settled)))
        .returning();
      return await settledOrReopened(school, actor, "payroll", row as Record<string, unknown> | undefined, settled, date, method, kind);
    }
    if (kind === "expense") {
      const table = school === "ahl-alquran" ? aqSchoolExpenses : expenses;
      const [row] = await db.update(table)
        .set({ status, settledAt: date })
        .where(and(eq(table.id, id), eq(table.status, settled ? STATUSES.expense.open : STATUSES.expense.settled)))
        .returning();
      return await settledOrReopened(school, actor, "expense", row as Record<string, unknown> | undefined, settled, date, null, kind);
    }
    const [row] = await db.update(schoolOtherIncome)
      .set({ status, settledAt: date })
      .where(and(eq(schoolOtherIncome.id, id), eq(schoolOtherIncome.school, school), eq(schoolOtherIncome.status, settled ? STATUSES.income.open : STATUSES.income.settled)))
      .returning();
    return await settledOrReopened(school, actor, "other_income", row as Record<string, unknown> | undefined, settled, date, null, kind);
  } catch (error) { console.error("Finance settlement failed", error); return NextResponse.json({ error: "Unable to settle entry" }, { status: 500 }); }
}

async function settledOrReopened(
  school: School,
  actor: { id: number; role: string } | null,
  entityType: string,
  row: Record<string, unknown> | undefined,
  settled: boolean,
  date: string | null,
  method: string | null,
  kind: Kind,
) {
  if (!row) {
    return NextResponse.json(
      { error: settled ? "Entry not found or already settled" : "Entry not found or already open" },
      { status: 409 },
    );
  }
  const before = { status: settled ? STATUSES[kind].open : STATUSES[kind].settled };
  const after = settled
    ? { status: STATUSES[kind].settled, ...(kind === "expense" || kind === "income" ? { settledAt: date } : { paidAt: date }), method }
    : { status: STATUSES[kind].open };
  await auditFinance(school, actor, `${entityType}.${settled ? "settle" : "reopen"}`, entityType, row, before, after);
  return NextResponse.json(row);
}

/**
 * V5-6.39 — Annuler une écriture, ou la rétablir.
 *
 * L'annulation n'est pas une suppression : la ligne reste, avec son montant, son
 * auteur, sa date et son motif ; ses justificatifs restent attachés. Elle cesse
 * simplement de compter dans les totaux (voir `lib/finance-cancellation`).
 *
 * Ce que cette route garantit :
 *  - **rien n'est effacé** : `status = 'cancelled'` + trace complète, jamais `DELETE` ;
 *  - toute écriture peut être annulée, y compris déjà payée ou reçue — la
 *    direction corrige ce qui est validé, c'est la règle de l'école ;
 *  - une annulation exige un motif de 10 caractères au moins ;
 *  - annuler deux fois est refusé (409), rétablir une écriture non annulée aussi ;
 *  - **rétablir rend l'état d'avant** (payée reste payée), jamais un état inventé ;
 *  - les deux gestes sont journalisés (`finance.cancel`, `finance.restore`).
 */
async function cancelOrRestore(
  school: School,
  actor: { id: number; role: string } | null,
  kind: Kind,
  id: number,
  op: "cancel" | "restore",
  body: Record<string, unknown>,
) {
  const entityType = kind === "tuition" ? "payment" : kind === "income" ? "other_income" : kind;
  const entityOf: Record<Kind, string> = { tuition: "payment", payroll: "payroll", expense: "expense", income: "other_income" };
  void entityType;
  try {
    // Ligne telle qu'elle est en base — la décision se prend sur l'état réel,
    // jamais sur ce que l'écran croyait afficher.
    const before = await readEntry(school, kind, id);
    if (!before) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    const beforeRow = before as Record<string, unknown>;
    const currentStatus = String(beforeRow.status ?? STATUSES[kind].open);

    let values: Record<string, unknown>;
    let action: string;
    if (op === "cancel") {
      const check = checkCancellation({ kind, status: currentStatus, reason: String(body.reason ?? "") });
      if (!check.ok) return NextResponse.json({ error: check.message, code: check.code }, { status: check.code === "already_cancelled" ? 409 : 400 });
      values = {
        status: CANCELLED_STATUS,
        statusBeforeCancel: currentStatus,
        cancelledAt: todayInSchoolTimezone(),
        cancelledBy: actor?.id ?? null,
        cancelReason: check.reason,
      };
      action = `${entityOf[kind]}.cancel`;
    } else {
      const check = checkRestoration({
        kind,
        status: currentStatus,
        statusBefore: (beforeRow.statusBeforeCancel as string | null) ?? null,
      });
      if (!check.ok) return NextResponse.json({ error: check.message, code: check.code }, { status: 409 });
      values = { status: check.status, statusBeforeCancel: null, cancelledAt: null, cancelledBy: null, cancelReason: null };
      action = `${entityOf[kind]}.restore`;
    }

    const row = await writeEntry(school, kind, id, values);
    if (!row) return NextResponse.json({ error: "Entry not found" }, { status: 404 });

    await auditFinance(school, actor, action, entityOf[kind], row as Record<string, unknown>, beforeRow, {
      status: values.status,
      cancelReason: values.cancelReason ?? beforeRow.cancelReason ?? null,
      cancelledAt: values.cancelledAt ?? null,
    });
    return NextResponse.json(row);
  } catch (error) {
    console.error("Finance cancellation failed", error);
    return NextResponse.json({ error: "Unable to cancel entry" }, { status: 500 });
  }
}

/** Lecture d'une écriture, selon sa nature et son école. Colonnes nommées : voir 6.36. */
async function readEntry(school: School, kind: Kind, id: number) {
  if (kind === "tuition") {
    const [row] = school === "ahl-alquran"
      ? await db.select().from(aqTuitionPayments).where(eq(aqTuitionPayments.id, id)).limit(1)
      : await db.select().from(payments).where(eq(payments.id, id)).limit(1);
    return row;
  }
  if (kind === "payroll") {
    const [row] = await db.select().from(teacherPayroll)
      .where(and(eq(teacherPayroll.id, id), eq(teacherPayroll.school, school))).limit(1);
    return row;
  }
  if (kind === "expense") {
    const table = school === "ahl-alquran" ? aqSchoolExpenses : expenses;
    const [row] = await db.select().from(table).where(eq(table.id, id)).limit(1);
    return row;
  }
  const [row] = await db.select().from(schoolOtherIncome)
    .where(and(eq(schoolOtherIncome.id, id), eq(schoolOtherIncome.school, school))).limit(1);
  return row;
}

/** Écriture du statut d'annulation (ou du retour). La scolarité reste bornée à l'école. */
async function writeEntry(school: School, kind: Kind, id: number, values: Record<string, unknown>) {
  if (kind === "tuition") {
    const [row] = school === "ahl-alquran"
      ? await db.update(aqTuitionPayments).set(values).where(eq(aqTuitionPayments.id, id)).returning()
      : await db.update(payments).set(values).where(eq(payments.id, id)).returning();
    return row;
  }
  if (kind === "payroll") {
    const [row] = await db.update(teacherPayroll).set(values)
      .where(and(eq(teacherPayroll.id, id), eq(teacherPayroll.school, school))).returning();
    return row;
  }
  if (kind === "expense") {
    const table = school === "ahl-alquran" ? aqSchoolExpenses : expenses;
    const [row] = await db.update(table).set(values).where(eq(table.id, id)).returning();
    return row;
  }
  const [row] = await db.update(schoolOtherIncome).set(values)
    .where(and(eq(schoolOtherIncome.id, id), eq(schoolOtherIncome.school, school))).returning();
  return row;
}

/**
 * Correction d'une écriture existante.
 *
 * On remplace l'enregistrement par les champs envoyés — pas de mise à jour
 * partielle, qui laisserait des combinaisons incohérentes (un statut « payé »
 * avec la date d'hier et le montant d'avant). Le client envoie donc la ligne
 * complète, telle que l'écran l'affiche.
 */
async function editEntry(
  school: School,
  actor: { id: number; role: string } | null,
  kind: Kind,
  id: number,
  body: Record<string, unknown>,
) {
  if (!validAmount(body.amount) || !optionalText(body.notes) || !optionalText(body.method, 80)) {
    return NextResponse.json({ error: "Invalid amount or text" }, { status: 400 });
  }
  try {
    if (kind === "tuition") {
      if (!validId(body.studentId) || !validDate(body.dueDate) || typeof body.receiptNo !== "string" || !/^[a-zA-Z0-9_-]{4,60}$/.test(body.receiptNo)) return NextResponse.json({ error: "Invalid tuition fields" }, { status: 400 });
      if (!validStatus("tuition", body.status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      if (body.status === "paid" && !validDate(body.paidAt)) return NextResponse.json({ error: "Paid date required" }, { status: 400 });
      const [student] = school === "ahl-alquran"
        ? await db.select({ id: aqUsers.id }).from(aqUsers).where(and(eq(aqUsers.id, body.studentId as number), eq(aqUsers.role, "student"))).limit(1)
        : await db.select({ id: students.id }).from(students).where(eq(students.id, body.studentId as number)).limit(1);
      if (!student) return NextResponse.json({ error: "Student not found" }, { status: 404 });
      const values = { studentId: student.id, amount: body.amount as number, dueDate: body.dueDate as string, receiptNo: body.receiptNo as string, status: body.status as string, paidAt: body.status === "paid" ? (body.paidAt as string) : null, method: typeof body.method === "string" ? body.method : null, notes: typeof body.notes === "string" ? body.notes : null };
      const [before] = school === "ahl-alquran"
        ? await db.select().from(aqTuitionPayments).where(eq(aqTuitionPayments.id, id)).limit(1)
        : await db.select().from(payments).where(eq(payments.id, id)).limit(1);
      if (!before) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
      const [row] = school === "ahl-alquran"
        ? await db.update(aqTuitionPayments).set(values).where(eq(aqTuitionPayments.id, id)).returning()
        : await db.update(payments).set(values).where(eq(payments.id, id)).returning();
      await auditFinance(school, actor, "payment.edit", "payment", row as Record<string, unknown>, before as Record<string, unknown>, row as Record<string, unknown>);
      return NextResponse.json(row);
    }
    if (kind === "payroll") {
      if (!validId(body.teacherId) || typeof body.period !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(body.period) || !validStatus("payroll", body.status)) return NextResponse.json({ error: "Invalid payroll fields" }, { status: 400 });
      if (body.status === "paid" && !validDate(body.paidAt)) return NextResponse.json({ error: "Paid date required" }, { status: 400 });
      const [teacher] = school === "otrojah"
        ? await db.select({ id: staff.id }).from(staff).where(and(eq(staff.id, body.teacherId as number), eq(staff.role, "teacher"))).limit(1)
        : await db.select({ id: aqUsers.id }).from(aqUsers).where(and(eq(aqUsers.id, body.teacherId as number), eq(aqUsers.role, "teacher"))).limit(1);
      if (!teacher) return NextResponse.json({ error: "Teacher not found" }, { status: 404 });
      const [before] = await db.select().from(teacherPayroll).where(and(eq(teacherPayroll.id, id), eq(teacherPayroll.school, school))).limit(1);
      if (!before) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
      const [row] = await db.update(teacherPayroll).set({
        otrojahStaffId: school === "otrojah" ? (body.teacherId as number) : null,
        aqTeacherId: school === "ahl-alquran" ? (body.teacherId as number) : null,
        period: body.period as string,
        amount: body.amount as number,
        status: body.status as string,
        paidAt: body.status === "paid" ? (body.paidAt as string) : null,
        method: typeof body.method === "string" ? body.method : null,
        notes: typeof body.notes === "string" ? body.notes : null,
      }).where(and(eq(teacherPayroll.id, id), eq(teacherPayroll.school, school))).returning();
      await auditFinance(school, actor, "payroll.edit", "payroll", row as Record<string, unknown>, before as Record<string, unknown>, row as Record<string, unknown>);
      return NextResponse.json(row);
    }
    if (kind === "expense") {
      if (!validDate(body.date) || typeof body.vendor !== "string" || !body.vendor.trim() || body.vendor.length > 150 || typeof body.category !== "string" || !body.category.trim() || body.category.length > 80 || typeof body.notes !== "string" || !body.notes.trim() || body.notes.length > 500) return NextResponse.json({ error: "Invalid expense fields" }, { status: 400 });
      if (!validStatus("expense", body.status)) return NextResponse.json({ error: "Invalid expense status" }, { status: 400 });
      const table = school === "ahl-alquran" ? aqSchoolExpenses : expenses;
      const [before] = await db.select().from(table).where(eq(table.id, id)).limit(1);
      if (!before) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
      const status = body.status as string;
      const settledAt = status === STATUSES.expense.settled
        ? (validDate(body.settledAt) ? (body.settledAt as string) : (before.settledAt ?? (body.date as string)))
        : null;
      const values = { date: body.date as string, amount: body.amount as number, vendor: (body.vendor as string).trim(), category: (body.category as string).trim(), notes: (body.notes as string).trim(), status, settledAt };
      const [row] = await db.update(table).set(values).where(eq(table.id, id)).returning();
      await auditFinance(school, actor, "expense.edit", "expense", row as Record<string, unknown>, before as Record<string, unknown>, row as Record<string, unknown>);
      return NextResponse.json(row);
    }
    if (!validDate(body.date) || typeof body.category !== "string" || !INCOME_CATEGORIES.includes(body.category) || typeof body.source !== "string" || !body.source.trim() || body.source.length > 150 || !optionalText(body.reference, 80)) return NextResponse.json({ error: "Invalid income details" }, { status: 400 });
    if (!validStatus("income", body.status)) return NextResponse.json({ error: "Invalid income status" }, { status: 400 });
    const [before] = await db.select().from(schoolOtherIncome).where(and(eq(schoolOtherIncome.id, id), eq(schoolOtherIncome.school, school))).limit(1);
    if (!before) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    const status = body.status as string;
    const settledAt = status === STATUSES.income.settled
      ? (validDate(body.settledAt) ? (body.settledAt as string) : (before.settledAt ?? (body.date as string)))
      : null;
    const [row] = await db.update(schoolOtherIncome).set({
      category: body.category,
      source: (body.source as string).trim(),
      date: body.date as string,
      amount: body.amount as number,
      method: typeof body.method === "string" ? body.method : null,
      reference: typeof body.reference === "string" ? body.reference : null,
      notes: typeof body.notes === "string" ? body.notes : null,
      status,
      settledAt,
    }).where(and(eq(schoolOtherIncome.id, id), eq(schoolOtherIncome.school, school))).returning();
    await auditFinance(school, actor, "other_income.edit", "other_income", row as Record<string, unknown>, before as Record<string, unknown>, row as Record<string, unknown>);
    return NextResponse.json(row);
  } catch (error) {
    console.error("Finance edit failed", error);
    return NextResponse.json({ error: "Unable to save; verify unique receipt" }, { status: 409 });
  }
}
