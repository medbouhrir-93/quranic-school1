import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aqAttendance, aqAttendanceJustifications, aqUsers } from "@/db/schema";
import { getAqUser, userCanTeachHalaqa } from "@/lib/ahl-alquran/auth";
import {
  aqJustificationAuditAction,
  aqJustificationStatusLabel,
  applyJustificationDecision,
} from "@/lib/aq-absence-justification";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.38 — Décision de l'école sur une justification d'absence (Ahl Al-Quran).
 *
 * `PATCH /api/ahl-alquran/attendance/justifications/[id]` avec
 * `{ decision: "accepted" | "rejected", note? }`.
 *
 * Règles tenues par cette route :
 *  - seule l'école décide : l'administration, ou l'enseignant de la halaqa
 *    concernée — jamais l'élève qui a déposé la demande ;
 *  - **accepter** fait passer l'absence à `excused` et le dit à l'élève ;
 *  - **refuser** laisse l'absence telle quelle : on ne requalifie jamais une
 *    absence en retard, ni une présence en absence ;
 *  - une demande déjà décidée ne peut pas être rejouée (409 nommant son état) :
 *    une décision est un acte daté, pas un bouton qu'on represse ;
 *  - tout est journalisé (avant / après), avec le nom de l'élève et la date.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "ahl-alquran";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getAqUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "admin" && user.role !== "teacher") {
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

  const [justification] = await db
    .select()
    .from(aqAttendanceJustifications)
    .where(eq(aqAttendanceJustifications.id, justificationId))
    .limit(1);
  if (!justification) return Response.json({ error: "Demande introuvable." }, { status: 404 });

  if (user.role === "teacher") {
    const allowed = justification.halaqaId ? await userCanTeachHalaqa(user, justification.halaqaId) : false;
    if (!allowed) {
      return Response.json({ error: "Forbidden: cette halaqa est hors de votre périmètre." }, { status: 403 });
    }
  }

  if (justification.status !== "pending") {
    return Response.json(
      { error: `Cette demande est déjà traitée : ${aqJustificationStatusLabel(justification.status)}.` },
      { status: 409 },
    );
  }

  const [record] = await db.select().from(aqAttendance).where(eq(aqAttendance.id, justification.attendanceId)).limit(1);
  if (!record) return Response.json({ error: "Le registre associé a disparu. Demande invalide." }, { status: 409 });

  const outcome = applyJustificationDecision({ attendanceStatus: record.status, decision });
  const decidedAt = new Date();

  const updated = await db.transaction(async (tx) => {
    if (outcome.changed) {
      await tx.update(aqAttendance).set({ status: outcome.attendanceStatus }).where(eq(aqAttendance.id, record.id));
    }
    const [row] = await tx
      .update(aqAttendanceJustifications)
      .set({
        status: decision,
        decidedBy: user.id,
        decidedAt,
        decisionNote: body.note ? String(body.note).slice(0, 500) : null,
      })
      .where(eq(aqAttendanceJustifications.id, justificationId))
      .returning({
        id: aqAttendanceJustifications.id,
        attendanceId: aqAttendanceJustifications.attendanceId,
        studentId: aqAttendanceJustifications.studentId,
        reason: aqAttendanceJustifications.reason,
        status: aqAttendanceJustifications.status,
        decidedBy: aqAttendanceJustifications.decidedBy,
        decidedAt: aqAttendanceJustifications.decidedAt,
        decisionNote: aqAttendanceJustifications.decisionNote,
      });
    return row;
  });

  const [student] = await db
    .select({ name: aqUsers.name })
    .from(aqUsers)
    .where(eq(aqUsers.id, justification.studentId))
    .limit(1);

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: aqJustificationAuditAction(decision),
    entityType: "aq_attendance_justification",
    entityId: justificationId,
    groupId: justification.halaqaId ?? null,
    before: { justificationStatus: "pending", attendanceStatus: record.status },
    after: { justificationStatus: decision, attendanceStatus: outcome.attendanceStatus },
    reason: body.note ? String(body.note).slice(0, 500) : null,
    metadata: { studentId: justification.studentId, studentName: student?.name ?? null, date: record.date, attendanceId: record.id },
  });

  return Response.json({
    row: updated,
    attendanceStatus: outcome.attendanceStatus,
    changed: outcome.changed,
    familyMessage: outcome.familyMessage,
  });
}
