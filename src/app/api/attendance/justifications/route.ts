import { createHash } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { attendance, attendanceJustifications, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { checkJustificationRequest } from "@/lib/absence-justification";
import { canAccessStudent } from "@/lib/student-access";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.16 — Dépôt et lecture des justifications d'absence.
 *
 * `GET  /api/attendance/justifications?studentId=12` : les demandes de cet élève.
 * `POST /api/attendance/justifications` : la famille (ou l'école) justifie une
 * absence, éventuellement avec une pièce jointe.
 *
 * Ce que la route garantit :
 *  - on ne justifie qu'une **absence réellement inscrite** au registre ; un jour
 *    non saisi n'est pas une absence (le message le dit, au lieu de créer une
 *    ligne fantôme) ;
 *  - un **retard** n'est jamais justifié ni converti ;
 *  - une demande ne change **rien** au registre : le statut passe à `excused`
 *    seulement après décision de l'école (validation à deux temps) ;
 *  - une demande en attente ne peut pas être dupliquée (409 nommant l'état) ;
 *  - la pièce jointe n'est jamais renvoyée dans la liste, seulement téléchargée
 *    par la route dédiée, qui vérifie le droit d'accès ;
 *  - le dépôt est journalisé : une pièce justificative est une donnée personnelle.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "otrojah";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const studentId = Number(new URL(request.url).searchParams.get("studentId"));
  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    return Response.json({ error: "A valid studentId is required." }, { status: 400 });
  }
  // Le mode « personal » couvre exactement ce cas : le parent voit son enfant,
  // l'élève se voit lui-même ; l'enseignant passe par son périmètre pédagogique.
  const allowed =
    user.role === "admin" ||
    (await canAccessStudent(user, studentId, "personal")) ||
    (user.role === "teacher" && (await canAccessStudent(user, studentId)));
  if (!allowed) return Response.json({ error: "Forbidden" }, { status: 403 });

  const rows = await db
    .select({
      id: attendanceJustifications.id,
      attendanceId: attendanceJustifications.attendanceId,
      studentId: attendanceJustifications.studentId,
      reason: attendanceJustifications.reason,
      status: attendanceJustifications.status,
      fileName: attendanceJustifications.fileName,
      fileType: attendanceJustifications.fileType,
      fileSize: attendanceJustifications.fileSize,
      submittedBy: attendanceJustifications.submittedBy,
      submittedByRole: attendanceJustifications.submittedByRole,
      decidedBy: attendanceJustifications.decidedBy,
      decidedAt: attendanceJustifications.decidedAt,
      decisionNote: attendanceJustifications.decisionNote,
      createdAt: attendanceJustifications.createdAt,
    })
    .from(attendanceJustifications)
    .where(eq(attendanceJustifications.studentId, studentId))
    .orderBy(desc(attendanceJustifications.id));

  return Response.json({ rows });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || !["admin", "teacher", "parent", "student"].includes(user.role)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: {
    studentId?: number;
    date?: string;
    reason?: string;
    file?: { name?: string; type?: string; base64?: string } | null;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const studentId = Number(body.studentId);
  const date = String(body.date ?? "");
  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    return Response.json({ error: "A valid studentId is required." }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: "A valid date (YYYY-MM-DD) is required." }, { status: 400 });
  }

  const allowed =
    user.role === "admin" ||
    (await canAccessStudent(user, studentId, "personal")) ||
    (user.role === "teacher" && (await canAccessStudent(user, studentId)));
  if (!allowed) return Response.json({ error: "Forbidden" }, { status: 403 });

  // Le registre fait foi : sans ligne, il n'y a pas d'absence à justifier.
  const [record] = await db
    .select()
    .from(attendance)
    .where(and(eq(attendance.studentId, studentId), eq(attendance.date, date)))
    .limit(1);

  const check = checkJustificationRequest({
    attendanceStatus: record ? record.status : null,
    reason: String(body.reason ?? ""),
    attachment: body.file?.base64
      ? { name: String(body.file.name ?? ""), type: String(body.file.type ?? ""), base64: String(body.file.base64) }
      : null,
  });
  if (!check.ok) {
    // 409 : l'état du registre s'oppose à la demande, ce n'est pas une saisie
    // invalide. Le code permet à l'écran de proposer la bonne action.
    return Response.json({ error: check.message, code: check.code }, { status: check.code === "no_record" || check.code === "not_absent" || check.code === "is_late" ? 409 : 400 });
  }

  const [pending] = await db
    .select({ id: attendanceJustifications.id })
    .from(attendanceJustifications)
    .where(and(eq(attendanceJustifications.attendanceId, record!.id), eq(attendanceJustifications.status, "pending")))
    .limit(1);
  if (pending) {
    return Response.json(
      { error: `Une demande est déjà en attente pour cette absence (n° ${pending.id}). Elle sera examinée par l'école.`, code: "already_pending" },
      { status: 409 },
    );
  }

  const [row] = await db
    .insert(attendanceJustifications)
    .values({
      attendanceId: record!.id,
      studentId,
      reason: check.reason,
      status: "pending",
      fileName: check.attachment?.fileName ?? null,
      fileType: check.attachment?.fileType ?? null,
      fileSize: check.attachment?.fileSize ?? null,
      fileSha256: check.attachment ? createHash("sha256").update(check.attachment.fileBase64).digest("hex") : null,
      fileData: check.attachment?.fileBase64 ?? null,
      submittedBy: user.id,
      submittedByRole: user.role,
    })
    .returning({
      id: attendanceJustifications.id,
      attendanceId: attendanceJustifications.attendanceId,
      studentId: attendanceJustifications.studentId,
      reason: attendanceJustifications.reason,
      status: attendanceJustifications.status,
      fileName: attendanceJustifications.fileName,
      createdAt: attendanceJustifications.createdAt,
    });

  const [student] = await db.select({ name: students.name, classId: students.classId }).from(students).where(eq(students.id, studentId)).limit(1);

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: "attendance.justification.submit",
    entityType: "attendance_justification",
    entityId: row.id,
    groupId: student?.classId ?? null,
    after: { date, studentId, status: "pending", hasAttachment: Boolean(check.attachment), fileName: check.attachment?.fileName ?? null },
    metadata: { attendanceId: record!.id, studentName: student?.name ?? null },
  });

  return Response.json({ row, message: "Demande enregistrée. Le registre ne change qu'après décision de l'école." }, { status: 201 });
}

