import { eq } from "drizzle-orm";
import { db } from "@/db";
import { classes, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { DEFAULT_RECITER, getReciter, isReciterId } from "@/lib/reciters";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const isStaff = (user: User) => user.role === "admin" || user.role === "teacher";

/** The reciter a student actually hears: their own choice, else the class default, else Al-Husary. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  const studentId = Number(new URL(request.url).searchParams.get("studentId"));
  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) return fail("Student not found.", 404);
  const [klass] = student.classId ? await db.select().from(classes).where(eq(classes.id, student.classId)).limit(1) : [];
  const reciterId = getReciter(student.preferredReciter ?? klass?.defaultReciter ?? DEFAULT_RECITER).id;
  return Response.json({ reciterId, reciter: getReciter(reciterId), locked: student.reciterLocked, classDefault: klass?.defaultReciter ? getReciter(klass.defaultReciter).id : null, own: student.preferredReciter ? getReciter(student.preferredReciter).id : null });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? "");

  try {
    // Save "where I stopped listening" — allowed for the student, their parent and staff.
    if (action === "position") {
      const studentId = Number(body.studentId);
      const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
      if (!student) return fail("Student not found.", 404);
      const allowed = isStaff(user) || (user.role === "parent" && student.parentId === user.id) || (user.role === "student" && student.userId === user.id);
      if (!allowed) return fail("You cannot save a position for this student.", 403);
      const surah = Math.max(1, Math.min(114, Number(body.surah) || 1));
      const ayah = Math.max(1, Number(body.ayah) || 1);
      const [updated] = await db.update(students).set({ lastListenedSurah: surah, lastListenedAyah: ayah }).where(eq(students.id, studentId)).returning();
      return Response.json({ student: updated });
    }

    // A student (or parent, on the child's behalf) chooses a reciter.
    if (action === "choose") {
      const studentId = Number(body.studentId);
      const reciterId = String(body.reciterId ?? "");
      if (!isReciterId(reciterId)) return fail("Unknown reciter.", 400);
      const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
      if (!student) return fail("Student not found.", 404);
      const selfOrParent = (user.role === "student" && student.userId === user.id) || (user.role === "parent" && student.parentId === user.id);
      if (!isStaff(user) && !selfOrParent) return fail("You cannot change the reciter for this student.", 403);
      if (selfOrParent && student.reciterLocked) return fail("Your teacher has set the reciter for this student.", 403);
      const [updated] = await db.update(students).set({ preferredReciter: reciterId }).where(eq(students.id, studentId)).returning();
      return Response.json({ student: updated, reciter: getReciter(reciterId) });
    }

    // Staff-only: lock a student to a reciter, release the lock, or set a class default.
    if (action === "assign") {
      if (!isStaff(user)) return fail("Only teachers and administrators can set a required reciter.", 403);
      const studentId = body.studentId ? Number(body.studentId) : null;
      const classId = body.classId ? Number(body.classId) : null;
      if (!studentId && !classId) return fail("Choose a student or a class.");
      if (body.reciterId === null || body.reciterId === "") {
        // Clearing the requirement returns the choice to the student.
        if (studentId) {
          const [updated] = await db.update(students).set({ preferredReciter: null, reciterLocked: false }).where(eq(students.id, studentId)).returning();
          return Response.json({ student: updated, cleared: true });
        }
        const [klass] = await db.update(classes).set({ defaultReciter: null }).where(eq(classes.id, classId!)).returning();
        return Response.json({ klass, cleared: true });
      }
      const reciterId = String(body.reciterId);
      if (!isReciterId(reciterId)) return fail("Unknown reciter.", 400);
      const lock = body.lock !== false;
      if (studentId) {
        const [updated] = await db.update(students).set({ preferredReciter: reciterId, reciterLocked: lock }).where(eq(students.id, studentId)).returning();
        if (!updated) return fail("Student not found.", 404);
        return Response.json({ student: updated, reciter: getReciter(reciterId) });
      }
      const [klass] = await db.update(classes).set({ defaultReciter: reciterId }).where(eq(classes.id, classId!)).returning();
      if (!klass) return fail("Class not found.", 404);
      return Response.json({ klass, reciter: getReciter(reciterId) });
    }

    return fail("Unknown action.");
  } catch (error) {
    console.error("Reciter update failed", error);
    return fail("The reciter preference could not be saved.", 500);
  }
}
