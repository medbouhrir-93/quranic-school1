import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attendance, attendanceJustifications, notifications, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { applyJustificationDecision, justificationStatusLabel } from "@/lib/absence-justification";
import { canAccessStudent } from "@/lib/student-access";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.16 — Décision de l'école sur une justification d'absence.
 *
 * `PATCH /api/attendance/justifications/[id]` avec `{ decision: "accepted" | "rejected", note? }`.
 *
 * Règles tenues par cette route :
 *  - seule l'école décide : direction, ou enseignant en charge de cet élève ;
 *  - **accepter** fait passer l'absence à `excused` (une absence reconnue, plus
 *    réclamée) et prévient la famille ;
 *  - **refuser** laisse l'absence telle quelle : on ne requalifie jamais une
 *    absence en retard, ni une présence en absence ;
 *  - une demande déjà décidée ne peut pas être rejouée (409 nommant son état) :
 *    une décision est un acte daté, pas un bouton qu'on represse ;
 *  - tout est journalisé (avant / après), avec le nom de l'élève et la date.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "otrojah";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || !["admin", "teacher"].includes(user.role)) {
    return Response.json({ error: "Seule l'école peut décider d'une justification." }, { status: 403 });
  }

  const { id } = await context.params;
  const justificationId = Number(id);
  if (!Number.isSafeInteger(justificationId) || justificationId <= 0) {
    return Response.json({ error: "Invalid justification id." }, { status: 400 });
  }

  let body: { decision?: string; note?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const decision = body.decision === "accepted" || body.decision === "rejected" ? body.decision : null;
  if (!decision) {
    return Response.json({ error: "Décision attendue : « accepted » ou « rejected »." }, { status: 400 });
  }

  const [justification] = await db.select().from(attendanceJustifications).where(eq(attendanceJustifications.id, justificationId)).limit(1);
  if (!justification) return Response.json({ error: "Demande introuvable." }, { status: 404 });

  if (user.role === "teacher" && !(await canAccessStudent(user, justification.studentId))) {
    return Response.json({ error: "Forbidden: this student is outside your scope." }, { status: 403 });
  }
  if (justification.status !== "pending") {
    return Response.json(
      { error: `Cette demande est déjà traitée : ${justificationStatusLabel(justification.status)}.` },
      { status: 409 },
    );
  }

  const [record] = await db.select().from(attendance).where(eq(attendance.id, justification.attendanceId)).limit(1);
  if (!record) return Response.json({ error: "Le registre associé a disparu. Demande invalide." }, { status: 409 });

  const outcome = applyJustificationDecision({ attendanceStatus: record.status, decision });
  const now = new Date().toISOString();

  const result = await db.transaction(async (tx) => {
    if (outcome.changed) {
      await tx.update(attendance).set({ status: outcome.attendanceStatus }).where(eq(attendance.id, record.id));
    }
    const [updated] = await tx
      .update(attendanceJustifications)
      .set({
        status: decision,
        decidedBy: user.id,
        decidedAt: now,
        decisionNote: body.note ? String(body.note).slice(0, 500) : null,
      })
      .where(eq(attendanceJustifications.id, justificationId))
      .returning();
    return updated;
  });

  const [student] = await db.select({ name: students.name, parentId: students.parentId, classId: students.classId }).from(students).where(eq(students.id, justification.studentId)).limit(1);

  // La famille apprend la décision sans avoir à appeler l'école.
  if (student?.parentId) {
    try {
      await db.insert(notifications).values({
        userId: student.parentId,
        studentId: justification.studentId,
        title: decision === "accepted" ? "Absence justifiée : reconnue" : "Justification non retenue",
        body: `${record.date} · ${student.name} : ${outcome.familyMessage}`,
        type: "absence",
      });
    } catch (error) {
      // Une notification ratée ne doit pas annuler une décision déjà écrite.
      console.error("Justification decision notification failed", error);
    }
  }

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: `attendance.justification.${decision}`,
    entityType: "attendance_justification",
    entityId: justificationId,
    groupId: student?.classId ?? null,
    before: { justificationStatus: "pending", attendanceStatus: record.status },
    after: { justificationStatus: decision, attendanceStatus: outcome.attendanceStatus },
    reason: body.note ? String(body.note).slice(0, 500) : null,
    metadata: { studentId: justification.studentId, date: record.date, attendanceId: record.id },
  });

  return Response.json({ row: result, attendanceStatus: outcome.attendanceStatus, changed: outcome.changed, familyMessage: outcome.familyMessage });
}
