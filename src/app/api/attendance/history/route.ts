import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { attendance, attendanceJustifications, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { buildStudentAttendanceHistory, historyToCsv } from "@/lib/attendance-history";
import { canAccessStudent } from "@/lib/student-access";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.16 — Historique individuel des présences.
 *
 * `GET /api/attendance/history?studentId=12[&format=csv]`
 *
 * Ce que la route garantit :
 *  - chacun ne lit que ce qu'il a le droit de lire : direction partout,
 *    enseignant sur ses élèves (remplacements actifs compris), parent sur ses
 *    enfants, élève sur lui-même ;
 *  - les chiffres viennent du registre, jamais d'une estimation : un jour non
 *    saisi n'apparaît pas comme une absence ;
 *  - un retard n'est pas compté comme une absence, une absence justifiée est
 *    distinguée de l'injustifiée ;
 *  - le CSV est journalisé, comme l'export de classe : un fichier nominatif qui
 *    sort du système laisse une trace.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const studentId = Number(url.searchParams.get("studentId"));
  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    return Response.json({ error: "A valid studentId is required." }, { status: 400 });
  }

  const allowed =
    user.role === "admin" ||
    (await canAccessStudent(user, studentId, "personal")) ||
    (user.role === "teacher" && (await canAccessStudent(user, studentId)));
  if (!allowed) return Response.json({ error: "Forbidden" }, { status: 403 });

  const [student] = await db.select({ id: students.id, name: students.name, classId: students.classId }).from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) return Response.json({ error: "Élève introuvable." }, { status: 404 });

  const rows = await db
    .select({ id: attendance.id, studentId: attendance.studentId, date: attendance.date, status: attendance.status, notes: attendance.notes })
    .from(attendance)
    .where(eq(attendance.studentId, studentId))
    .orderBy(asc(attendance.date));

  const justificationRows = await db
    .select({
      attendanceId: attendanceJustifications.attendanceId,
      status: attendanceJustifications.status,
      createdAt: attendanceJustifications.createdAt,
      decidedAt: attendanceJustifications.decidedAt,
      fileName: attendanceJustifications.fileName,
      reason: attendanceJustifications.reason,
    })
    .from(attendanceJustifications)
    .where(eq(attendanceJustifications.studentId, studentId));

  const history = buildStudentAttendanceHistory({
    studentId,
    rows,
    justifications: justificationRows.map((row) => ({
      attendanceId: row.attendanceId,
      status: row.status,
      createdAt: row.createdAt,
      decidedAt: row.decidedAt,
      hasAttachment: Boolean(row.fileName),
      reason: row.reason,
    })),
  });

  if (url.searchParams.get("format") === "csv") {
    await writeAudit({
      school: "otrojah",
      actorUserId: user.id,
      actorRole: user.role,
      action: "attendance.history.export",
      entityType: "student",
      entityId: studentId,
      groupId: student.classId ?? null,
      after: { recorded: history.recorded, rate: history.rate },
      metadata: { format: "csv" },
    });
    return new Response(historyToCsv(student.name, history), {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="presences-${studentId}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  }

  return Response.json({ student: { id: student.id, name: student.name }, history });
}
