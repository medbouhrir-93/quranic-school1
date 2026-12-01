import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { academicYears, classes, notifications, studentEnrollments, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import {
  buildRoster,
  checkEnrolment,
  enrolmentStatusLabel,
  rosterToCsv,
  studentStatusAfterDecision,
} from "@/lib/academic-year";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.17 — Réinscriptions d'une année scolaire.
 *
 * `GET   /api/academic-years/enrollments?yearId=3[&format=csv]` : tableau de
 *         réinscription (qui est réinscrit, qui ne l'est pas, dans quelle classe).
 * `POST  /api/academic-years/enrollments` : réinscrire **plusieurs élèves d'un
 *         coup** (`studentIds`), avec une classe cible facultative.
 * `PATCH /api/academic-years/enrollments` : valider ou refuser une réinscription.
 *
 * Ce que la route garantit :
 *  - la direction seule écrit ; le tableau de réinscription contient des données
 *    familiales et scolaires, il ne circule pas chez les enseignants ;
 *  - une réinscription ne **déplace pas** l'élève dans la nouvelle classe avant
 *    validation : le changement de classe est appliqué à la confirmation, pas au
 *    dépôt (même validation à deux temps que les questionnaires et les absences) ;
 *  - réinscrire un élève **archivé** est possible et le réactive — c'est le cas
 *    normal d'un élève revenu après une année d'absence ;
 *  - un lot renvoie, pour **chaque** élève écarté, la raison : pas de « 0 créé »
 *    sans explication (règle du journal qui nomme) ;
 *  - tout est journalisé, avec le libellé de l'année.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "otrojah";

async function loadYear(yearId: number) {
  const [year] = await db.select().from(academicYears).where(and(eq(academicYears.id, yearId), eq(academicYears.school, SCHOOL))).limit(1);
  return year ?? null;
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Le tableau de réinscription est réservé à la direction." }, { status: 403 });
  }

  const url = new URL(request.url);
  const yearId = Number(url.searchParams.get("yearId"));
  if (!Number.isSafeInteger(yearId) || yearId <= 0) {
    return Response.json({ error: "A valid yearId is required." }, { status: 400 });
  }
  const year = await loadYear(yearId);
  if (!year) return Response.json({ error: "Année introuvable." }, { status: 404 });

  const [studentRows, classRows, enrolmentRows] = await Promise.all([
    db.select({ id: students.id, name: students.name, admissionNo: students.admissionNo, classId: students.classId, status: students.status }).from(students),
    db.select({ id: classes.id, name: classes.name }).from(classes),
    db.select().from(studentEnrollments).where(eq(studentEnrollments.yearId, yearId)),
  ]);

  const roster = buildRoster({
    year,
    students: studentRows,
    enrollments: enrolmentRows.map((row) => ({ id: row.id, studentId: row.studentId, yearId: row.yearId, classId: row.classId, status: row.status })),
    classes: classRows,
  });

  if (url.searchParams.get("format") === "csv") {
    await writeAudit({
      school: SCHOOL,
      actorUserId: user.id,
      actorRole: user.role,
      action: "academic_year.roster.export",
      entityType: "academic_year",
      entityId: year.id,
      after: { label: year.label, confirmed: roster.counts.confirmed, pending: roster.counts.pending },
      metadata: { format: "csv" },
    });
    return new Response(rosterToCsv(roster), {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="reinscriptions-${year.label}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  }

  return Response.json({ year, roster, classes: classRows });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Seule la direction réinscrit des élèves." }, { status: 403 });
  }

  let body: { yearId?: number; studentIds?: unknown; classId?: number | null; note?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const yearId = Number(body.yearId);
  if (!Number.isSafeInteger(yearId) || yearId <= 0) {
    return Response.json({ error: "A valid yearId is required." }, { status: 400 });
  }
  const year = await loadYear(yearId);
  if (!year) return Response.json({ error: "Année introuvable." }, { status: 404 });

  if (!Array.isArray(body.studentIds) || !body.studentIds.length) {
    return Response.json({ error: "Sélectionnez au moins un élève." }, { status: 400 });
  }
  if (body.studentIds.length > 500) {
    return Response.json({ error: "Maximum 500 élèves par envoi : découpez la réinscription en plusieurs lots." }, { status: 400 });
  }
  const studentIds = [...new Set(body.studentIds.map((value) => Number(value)))];
  if (studentIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    return Response.json({ error: "Identifiant d'élève invalide dans la sélection." }, { status: 400 });
  }

  const classId = body.classId === null || body.classId === undefined ? null : Number(body.classId);
  if (classId !== null) {
    if (!Number.isSafeInteger(classId) || classId <= 0) return Response.json({ error: "Invalid classId." }, { status: 400 });
    const [target] = await db.select({ id: classes.id }).from(classes).where(eq(classes.id, classId)).limit(1);
    if (!target) return Response.json({ error: "Classe cible introuvable." }, { status: 404 });
  }

  const studentRows = await db
    .select({ id: students.id, name: students.name, admissionNo: students.admissionNo, classId: students.classId, status: students.status })
    .from(students)
    .where(inArray(students.id, studentIds));
  const existingRows = await db
    .select()
    .from(studentEnrollments)
    .where(and(eq(studentEnrollments.yearId, yearId), inArray(studentEnrollments.studentId, studentIds)));

  const byStudent = new Map(studentRows.map((row) => [row.id, row]));
  const existingByStudent = new Map(existingRows.map((row) => [row.studentId, row]));

  const created: number[] = [];
  const updated: number[] = [];
  const skipped: { studentId: number; name: string | null; reason: string }[] = [];

  for (const studentId of studentIds) {
    const student = byStudent.get(studentId) ?? null;
    const check = checkEnrolment({ year, student, existing: existingByStudent.get(studentId) ?? null });
    if (student && !check.ok) {
      skipped.push({ studentId, name: student.name, reason: check.message });
      continue;
    }
    if (!check.ok) {
      skipped.push({ studentId, name: null, reason: check.message });
      continue;
    }
    const values = {
      studentId,
      yearId,
      classId,
      status: "pending",
      note: body.note ? String(body.note).slice(0, 500) : null,
      requestedBy: user.id,
      requestedByRole: user.role,
      decidedBy: null,
      decidedAt: null,
    };
    if (check.action === "update") {
      const existing = existingByStudent.get(studentId)!;
      await db.update(studentEnrollments).set(values).where(eq(studentEnrollments.id, existing.id));
      updated.push(studentId);
    } else {
      await db.insert(studentEnrollments).values(values);
      created.push(studentId);
    }
  }

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: "academic_year.enrol_batch",
    entityType: "academic_year",
    entityId: year.id,
    groupId: classId,
    after: { created: created.length, updated: updated.length, skipped: skipped.length, status: "pending" },
    metadata: { label: year.label, classId, studentIds },
  });

  return Response.json({
    created: created.length,
    updated: updated.length,
    skipped,
    message:
      created.length + updated.length === 0
        ? "Aucun élève réinscrit : voir la raison pour chacun."
        : `${created.length + updated.length} réinscription(s) en attente de validation${skipped.length ? `, ${skipped.length} écartée(s)` : ""}.`,
  }, { status: created.length + updated.length ? 201 : 409 });
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Seule la direction valide une réinscription." }, { status: 403 });
  }

  let body: { id?: number; decision?: string; note?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const id = Number(body.id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "Invalid enrolment id." }, { status: 400 });
  const decision = body.decision === "confirmed" || body.decision === "refused" ? body.decision : null;
  if (!decision) return Response.json({ error: "Décision attendue : « confirmed » ou « refused »." }, { status: 400 });

  const [enrolment] = await db.select().from(studentEnrollments).where(eq(studentEnrollments.id, id)).limit(1);
  if (!enrolment) return Response.json({ error: "Réinscription introuvable." }, { status: 404 });
  if (enrolment.status === "confirmed" || enrolment.status === "refused") {
    return Response.json({ error: `Cette réinscription est déjà traitée : ${enrolmentStatusLabel(enrolment.status)}.` }, { status: 409 });
  }

  const [year] = await db.select().from(academicYears).where(eq(academicYears.id, enrolment.yearId)).limit(1);
  if (!year) return Response.json({ error: "Année introuvable." }, { status: 404 });
  if (year.status === "closed") {
    return Response.json({ error: `L'année « ${year.label} » est clôturée : rouvrez-la avant de valider une réinscription.` }, { status: 409 });
  }

  const [student] = await db.select().from(students).where(eq(students.id, enrolment.studentId)).limit(1);
  if (!student) return Response.json({ error: "Élève introuvable." }, { status: 404 });

  const nextStudentStatus = studentStatusAfterDecision({ studentStatus: student.status, decision });
  const result = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(studentEnrollments)
      .set({ status: decision, decidedBy: user.id, decidedAt: new Date().toISOString(), note: body.note ? String(body.note).slice(0, 500) : enrolment.note })
      .where(eq(studentEnrollments.id, id))
      .returning();
    // La classe n'est appliquée qu'à la validation : une demande en attente ne
    // déplace pas un élève dans une classe qu'il n'a pas encore rejointe.
    if (decision === "confirmed" && enrolment.classId !== null) {
      await tx.update(students).set({ classId: enrolment.classId }).where(eq(students.id, enrolment.studentId));
    }
    if (decision === "confirmed" && nextStudentStatus !== student.status) {
      await tx.update(students).set({ status: nextStudentStatus }).where(eq(students.id, enrolment.studentId));
    }
    return row;
  });

  if (student.parentId) {
    try {
      await db.insert(notifications).values({
        userId: student.parentId,
        studentId: student.id,
        title: decision === "confirmed" ? "Réinscription confirmée" : "Réinscription refusée",
        body:
          decision === "confirmed"
            ? `${year.label} · ${student.name} : réinscription confirmée.${enrolment.classId ? " La classe a été mise à jour." : ""}`
            : `${year.label} · ${student.name} : la réinscription n'a pas été retenue. Contactez l'école.`,
        type: "enrollment",
      });
    } catch (error) {
      console.error("Enrolment decision notification failed", error);
    }
  }

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: `academic_year.enrolment.${decision}`,
    entityType: "student_enrollment",
    entityId: id,
    groupId: enrolment.classId,
    before: { status: enrolment.status, studentStatus: student.status },
    after: { status: decision, studentStatus: nextStudentStatus },
    metadata: { yearId: year.id, label: year.label, studentId: student.id },
  });

  return Response.json({
    row: result,
    studentStatus: nextStudentStatus,
    message:
      decision === "confirmed"
        ? `Réinscription confirmée${enrolment.classId ? " et classe mise à jour" : ""}${nextStudentStatus !== student.status ? " · élève réactivé" : ""}.`
        : "Réinscription refusée : rien n'a changé pour l'élève.",
  });
}
