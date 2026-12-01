import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { attendance, classes, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canTeachGroup, writeAudit } from "@/lib/school-access";
import { absenceNoticeStudents, sendAbsenceNotices } from "@/lib/attendance-notice";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || !["admin", "teacher"].includes(user.role)) return Response.json({ error: "Only staff can take attendance." }, { status: 403 });
  try {
    const body = await request.json() as { classId: number; date: string; records: { studentId: number; status: string; notes?: string }[] };
    if (!body.date || !Array.isArray(body.records) || !body.records.length) return Response.json({ error: "Choose a class, date and at least one student." }, { status: 400 });
    // ATTENDANCE_ACCESS_V3 + V5 replacement-aware check.
    const classId = Number(body.classId);
    const studentIds = body.records.map((record) => Number(record.studentId));
    if (!Number.isSafeInteger(classId) || classId <= 0 || studentIds.some((id) => !Number.isSafeInteger(id) || id <= 0) || new Set(studentIds).size !== studentIds.length) return Response.json({ error: "Invalid class or student IDs." }, { status: 400 });
    const [schoolClass] = await db.select().from(classes).where(eq(classes.id, classId)).limit(1);
    if (!schoolClass) return Response.json({ error: "Class not found." }, { status: 404 });
    if (user.role === "teacher" && !(await canTeachGroup("otrojah", user, classId))) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }
    const enrolled = await db.select({ id: students.id }).from(students).where(and(eq(students.classId, classId), inArray(students.id, studentIds)));
    if (enrolled.length !== studentIds.length) return Response.json({ error: "Students must belong to the selected class." }, { status: 403 });
    // ATTENDANCE_INPUT_V3
    const attendanceDate = body.date;
    if (typeof attendanceDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate)) return Response.json({ error: "Invalid attendance date." }, { status: 400 });
    const [year, month, day] = attendanceDate.split("-").map(Number);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));
    if (year < 1 || year > 9999 || parsedDate.getUTCFullYear() !== year || parsedDate.getUTCMonth() + 1 !== month || parsedDate.getUTCDate() !== day) return Response.json({ error: "Invalid calendar date." }, { status: 400 });
    const allowedStatuses = new Set(["present", "absent", "late", "excused"]);
    if (body.records.some((record) => typeof record.status !== "string" || !allowedStatuses.has(record.status))) return Response.json({ error: "Invalid attendance status." }, { status: 400 });
    // Idempotent upsert on (studentId, date): retries update the same row, never duplicate.
    const saved = await db.transaction(async (tx) => {
      const rows = [];
      for (const record of body.records) {
        const before = (await tx.select().from(attendance).where(and(eq(attendance.studentId, Number(record.studentId)), eq(attendance.date, body.date))).limit(1))[0];
        const result = await tx.insert(attendance).values({
          studentId: Number(record.studentId), classId: Number(body.classId), date: body.date,
          status: record.status, notes: record.notes || null,
        }).onConflictDoUpdate({
          target: [attendance.studentId, attendance.date],
          set: { status: record.status, notes: record.notes || null, classId: Number(body.classId) },
        }).returning();
        rows.push(result[0]);
        await writeAudit(
          {
            school: "otrojah",
            actorUserId: user.id,
            actorRole: user.role,
            action: before ? "attendance.update" : "attendance.create",
            entityType: "attendance",
            entityId: result[0].id,
            groupId: Number(body.classId),
            before: before ? { status: before.status, notes: before.notes } : null,
            after: { status: record.status, notes: record.notes || null },
            metadata: { studentId: Number(record.studentId), date: body.date },
          },
          tx,
        );
      }
      return rows;
    });

    // V5.4 — la famille est prévenue. Volontairement APRÈS la transaction et
    // dans son propre try : une notification qui échoue ne doit jamais annuler
    // un registre déjà enregistré et audité.
    let notified = 0;
    try {
      const learnerRows = await absenceNoticeStudents(saved.map((row) => row.studentId));
      notified = await sendAbsenceNotices({
        date: body.date,
        records: saved.map((row) => ({ studentId: row.studentId, status: row.status })),
        students: learnerRows.map((row) => ({ id: row.id, name: row.name, parentId: row.parentId })),
      });
    } catch (error) {
      console.error("Absence notification failed", error);
    }

    return Response.json({ rows: saved, notified });
  } catch (error) {
    console.error("Attendance save failed", error);
    return Response.json({ error: "Attendance could not be saved." }, { status: 500 });
  }
}
