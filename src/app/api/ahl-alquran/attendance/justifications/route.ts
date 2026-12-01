import { createHash } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { aqAttendance, aqAttendanceJustifications, aqEnrollments, aqHalaqaTeachers, aqUsers } from "@/db/schema";
import { getAqUser, userCanTeachHalaqa } from "@/lib/ahl-alquran/auth";
import { checkAqJustification, aqJustificationAuditAction } from "@/lib/aq-absence-justification";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.38 — Dépôt te lecture des justifications d'absence à Ahl Al-Quran.
 *
 * `GET  /api/ahl-alquran/attendance/justifications?studentId=12` : les demandes
 *        d'un élève (lui-même, l'école, ou l'enseignant de sa halaqa).
 * `GET  …?pending=1` : la file « à traiter » de l'école.
 * `POST …` avec `{ attendanceId, reason, file? }` : déposer une demande.
 *
 * Ce que cette route garantit, exactement comme la première école :
 *  - on ne justifie qu'une **absence réellement inscrite** au registre ; un jour
 *    non saisi n'est pas une absence ;
 *  - un **retard** n'est jamais justifié ni converti ;
 *  - une demande ne change **rien** au registre : le statut ne passe à `excused`
 *    qu'après décision de l'école (validation à deux temps) ;
 *  - une demande en attente ne peut pas être dupliquée (409 nommant l'état) ;
 *  - la pièce jointe n'est jamais renvoyée dans la liste, seulement téléchargée
 *    par la route dédiée, qui vérifie le droit d'accès ;
 *  - le dépôt est journalisé (`aq.attendance.justification.submit`) : une pièce
 *    justificative est une donnée personnelle.
 *
 * Différence assumée avec la première école : l'élève est un adulte inscrit, il
 * n'y a pas de compte parent. C'est donc le périmètre halaqa qui décide qui voit
 * quoi (`userCanTeachHalaqa`), et non un lien de parenté.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "ahl-alquran";

async function halaqaIdsOfStudent(studentId: number): Promise<number[]> {
  const rows = await db
    .select({ halaqaId: aqEnrollments.halaqaId })
    .from(aqEnrollments)
    .where(and(eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active")));
  return rows.map((row) => row.halaqaId).filter((id): id is number => typeof id === "number");
}

/** Les halaqas qu'un enseignant encadre réellement (affectation permanente). */
async function halaqaIdsOfTeacher(teacherId: number): Promise<number[]> {
  const rows = await db
    .select({ halaqaId: aqHalaqaTeachers.halaqaId })
    .from(aqHalaqaTeachers)
    .where(eq(aqHalaqaTeachers.teacherId, teacherId));
  return rows.map((row) => row.halaqaId);
}

export async function GET(request: Request) {
  const user = await getAqUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const studentParam = Number(params.get("studentId"));
  const queue = params.get("pending") === "1";

  const selection = {
    id: aqAttendanceJustifications.id,
    attendanceId: aqAttendanceJustifications.attendanceId,
    studentId: aqAttendanceJustifications.studentId,
    halaqaId: aqAttendanceJustifications.halaqaId,
    reason: aqAttendanceJustifications.reason,
    status: aqAttendanceJustifications.status,
    fileName: aqAttendanceJustifications.fileName,
    fileType: aqAttendanceJustifications.fileType,
    fileSize: aqAttendanceJustifications.fileSize,
    submittedBy: aqAttendanceJustifications.submittedBy,
    decidedBy: aqAttendanceJustifications.decidedBy,
    decidedAt: aqAttendanceJustifications.decidedAt,
    decisionNote: aqAttendanceJustifications.decisionNote,
    createdAt: aqAttendanceJustifications.createdAt,
    // Le registre fait foi : l'écran affiche la date et l'état réels de la ligne
    // justifiée, pas une copie figée au dépôt.
    date: aqAttendance.date,
    attendanceStatus: aqAttendance.status,
    halaqaName: aqAttendance.halaqaName,
    studentName: aqUsers.name,
  };

  if (queue) {
    if (user.role !== "admin" && user.role !== "teacher") {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }
    const conditions = [eq(aqAttendanceJustifications.status, "pending")];
    if (user.role === "teacher") {
      const mine = await halaqaIdsOfTeacher(user.id);
      if (!mine.length) return Response.json({ rows: [] });
      conditions.push(inArray(aqAttendanceJustifications.halaqaId, mine));
    }
    const rows = await db
      .select(selection)
      .from(aqAttendanceJustifications)
      .innerJoin(aqAttendance, eq(aqAttendance.id, aqAttendanceJustifications.attendanceId))
      .innerJoin(aqUsers, eq(aqUsers.id, aqAttendanceJustifications.studentId))
      .where(and(...conditions))
      .orderBy(desc(aqAttendanceJustifications.createdAt), desc(aqAttendanceJustifications.id))
      .limit(200);
    return Response.json({ rows });
  }

  if (!Number.isSafeInteger(studentParam) || studentParam <= 0) {
    return Response.json({ error: "A valid studentId is required." }, { status: 400 });
  }

  let allowed = user.role === "admin" || user.id === studentParam;
  if (!allowed && user.role === "teacher") {
    for (const halaqaId of await halaqaIdsOfStudent(studentParam)) {
      if (await userCanTeachHalaqa(user, halaqaId)) {
        allowed = true;
        break;
      }
    }
  }
  if (!allowed) return Response.json({ error: "Forbidden" }, { status: 403 });

  const rows = await db
    .select(selection)
    .from(aqAttendanceJustifications)
    .innerJoin(aqAttendance, eq(aqAttendance.id, aqAttendanceJustifications.attendanceId))
    .innerJoin(aqUsers, eq(aqUsers.id, aqAttendanceJustifications.studentId))
    .where(eq(aqAttendanceJustifications.studentId, studentParam))
    .orderBy(desc(aqAttendanceJustifications.createdAt), desc(aqAttendanceJustifications.id))
    .limit(200);

  return Response.json({ rows });
}

export async function POST(request: Request) {
  const user = await getAqUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!["admin", "teacher", "student"].includes(user.role)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: {
    attendanceId?: number;
    reason?: string;
    file?: { name?: string; type?: string; base64?: string } | null;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const attendanceId = Number(body.attendanceId);
  if (!Number.isSafeInteger(attendanceId) || attendanceId <= 0) {
    return Response.json({ error: "A valid attendanceId is required." }, { status: 400 });
  }

  // Le registre fait foi : sans ligne, il n'y a pas d'absence à justifier.
  const [record] = await db
    .select({
      id: aqAttendance.id,
      studentId: aqAttendance.studentId,
      halaqaId: aqAttendance.halaqaId,
      date: aqAttendance.date,
      status: aqAttendance.status,
    })
    .from(aqAttendance)
    .where(eq(aqAttendance.id, attendanceId))
    .limit(1);
  if (!record) return Response.json({ error: "Ligne de registre introuvable." }, { status: 404 });

  const isOwner = record.studentId === user.id;
  const teachesHalaqa = record.halaqaId ? await userCanTeachHalaqa(user, record.halaqaId) : false;
  if (user.role !== "admin" && !isOwner && !teachesHalaqa) {
    return Response.json({ error: "Forbidden: cette absence n'est pas dans votre périmètre." }, { status: 403 });
  }

  const check = checkAqJustification({
    attendanceStatus: record.status,
    reason: String(body.reason ?? ""),
    attachment: body.file?.base64
      ? { name: String(body.file.name ?? ""), type: String(body.file.type ?? ""), base64: String(body.file.base64) }
      : null,
  });
  if (!check.ok) {
    // 409 : l'état du registre s'oppose à la demande, ce n'est pas une saisie
    // invalide. Le code permet à l'écran de proposer la bonne action.
    const conflict = check.code === "no_record" || check.code === "not_absent" || check.code === "is_late";
    return Response.json({ error: check.message, code: check.code }, { status: conflict ? 409 : 400 });
  }

  const [pending] = await db
    .select({ id: aqAttendanceJustifications.id })
    .from(aqAttendanceJustifications)
    .where(
      and(
        eq(aqAttendanceJustifications.attendanceId, record.id),
        eq(aqAttendanceJustifications.status, "pending"),
      ),
    )
    .limit(1);
  if (pending) {
    return Response.json(
      { error: `Une demande est déjà en attente pour cette absence (n° ${pending.id}). Elle sera examinée par l'école.`, code: "already_pending" },
      { status: 409 },
    );
  }

  const [row] = await db
    .insert(aqAttendanceJustifications)
    .values({
      attendanceId: record.id,
      studentId: record.studentId,
      halaqaId: record.halaqaId,
      reason: check.reason,
      status: "pending",
      fileName: check.attachment?.fileName ?? null,
      fileType: check.attachment?.fileType ?? null,
      fileSize: check.attachment?.fileSize ?? null,
      fileSha256: check.attachment ? createHash("sha256").update(check.attachment.fileBase64).digest("hex") : null,
      fileData: check.attachment?.fileBase64 ?? null,
      submittedBy: user.id,
    })
    .returning({
      id: aqAttendanceJustifications.id,
      attendanceId: aqAttendanceJustifications.attendanceId,
      studentId: aqAttendanceJustifications.studentId,
      reason: aqAttendanceJustifications.reason,
      status: aqAttendanceJustifications.status,
      fileName: aqAttendanceJustifications.fileName,
      createdAt: aqAttendanceJustifications.createdAt,
    });

  const [student] = await db
    .select({ name: aqUsers.name })
    .from(aqUsers)
    .where(eq(aqUsers.id, record.studentId))
    .limit(1);

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: aqJustificationAuditAction("submit"),
    entityType: "aq_attendance_justification",
    entityId: row.id,
    groupId: record.halaqaId ?? null,
    after: {
      date: record.date,
      studentId: record.studentId,
      status: "pending",
      hasAttachment: Boolean(check.attachment),
      fileName: check.attachment?.fileName ?? null,
    },
    metadata: { attendanceId: record.id, studentName: student?.name ?? null },
  });

  return Response.json(
    { row, message: "Demande enregistrée. Le registre ne change qu'après décision de l'école." },
    { status: 201 },
  );
}
