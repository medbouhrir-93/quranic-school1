import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { assignments, classes, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canTeachGroup } from "@/lib/school-access";

export const dynamic = "force-dynamic";
const fail = (error: string, status = 400) => Response.json({ error }, { status });

async function authorizedClass(user: { id: number; role: string }, classId: number) {
  const [schoolClass] = await db.select().from(classes).where(eq(classes.id, classId)).limit(1);
  if (!schoolClass) return null;
  if (user.role === "admin") return schoolClass;
  if (user.role !== "teacher") return null;
  // V5: permanent assignment OR active temporary replacement for this class.
  return (await canTeachGroup("otrojah", user, classId)) ? schoolClass : null;
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !["admin", "teacher"].includes(user.role)) return fail("Forbidden", 403);
  const classId = Number(new URL(request.url).searchParams.get("classId"));
  if (!Number.isSafeInteger(classId) || classId <= 0) return fail("Invalid classId");
  if (!(await authorizedClass(user, classId))) return fail("Forbidden", 403);
  const [roster, tasks] = await Promise.all([
    db.select({ id: students.id, name: students.name }).from(students).where(and(eq(students.classId, classId), eq(students.status, "active"))),
    db.select().from(assignments).where(eq(assignments.classId, classId)),
  ]);
  return Response.json({ students: roster, assignments: tasks });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || !["admin", "teacher"].includes(user.role)) return fail("Forbidden", 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return fail("Invalid JSON");
  const classId = Number(body.classId);
  if (!Number.isSafeInteger(classId) || classId <= 0) return fail("Invalid classId");
  const schoolClass = await authorizedClass(user, classId);
  if (!schoolClass) return fail("Forbidden", 403);
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const surahName = typeof body.surahName === "string" ? body.surahName.trim() : "";
  const instructions = typeof body.instructions === "string" ? body.instructions.trim() : "";
  const dueDate = typeof body.dueDate === "string" ? body.dueDate : "";
  const type = typeof body.type === "string" ? body.type : "Hifz";
  const fromAyah = Number(body.fromAyah);
  const toAyah = Number(body.toAyah);
  if (!title || title.length > 200 || !surahName || surahName.length > 150 || instructions.length > 4000 || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !["Hifz", "Muraja'a", "Recitation"].includes(type) || !Number.isSafeInteger(fromAyah) || fromAyah < 1 || !Number.isSafeInteger(toAyah) || toAyah < fromAyah) return fail("Invalid exercise fields");
  const roster = await db.select({ id: students.id }).from(students).where(and(eq(students.classId, classId), eq(students.status, "active")));
  const allowed = new Set(roster.map((s) => s.id));
  let targetIds: number[];
  if (body.target === "all") targetIds = [...allowed];
  else if (body.target === "selected") targetIds = Array.isArray(body.studentIds) ? body.studentIds.map(Number) : [];
  else targetIds = [Number(body.studentId)];
  if (!targetIds.length || targetIds.length > 500 || targetIds.some((id) => !Number.isSafeInteger(id) || !allowed.has(id)) || new Set(targetIds).size !== targetIds.length) return fail("Select valid active students in this class");
  const rows = await db.insert(assignments).values(targetIds.map((studentId) => ({
    studentId, classId, teacherId: schoolClass.teacherId, title, type, surahName,
    fromAyah, toAyah, dueDate, instructions, status: "assigned",
  }))).returning();
  return Response.json({ count: rows.length, assignments: rows }, { status: 201 });
}
