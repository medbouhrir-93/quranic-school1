import { eq, and, ne } from "drizzle-orm";
import { db } from "@/db";
import { classes, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/school-access";

/**
 * V5.5 — Transférer un élève d'un groupe à un autre, avec une trace.
 *
 * Jusqu'ici, déplacer un élève entre deux classes obligeait à modifier
 * `students.class_id` à la main en base : sans contrôle, sans motif, sans
 * historique. Ce que la route garantit :
 *  - la direction seule peut transférer (un enseignant ne déplace pas un élève) ;
 *  - la classe de destination doit exister, être active, et avoir une place ;
 *  - un élève archivé ne se transfère pas (il faut d'abord le réactiver) ;
 *  - le motif est obligatoire : un transfert sans raison est indiagnosticable ;
 *  - l'audit conserve l'ancienne classe, la nouvelle, l'auteur et le motif.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "otrojah";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Forbidden" }, { status: 403 });
  if (user.role !== "admin") {
    return Response.json({ error: "Only school management can transfer a student" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as
    | { studentId?: number; classId?: number; reason?: string }
    | null;
  if (!body) return Response.json({ error: "Invalid body" }, { status: 400 });

  const studentId = Number(body.studentId);
  const classId = Number(body.classId);
  const reason = String(body.reason ?? "").trim().slice(0, 500);
  if (!Number.isSafeInteger(studentId) || studentId <= 0) return Response.json({ error: "Invalid student" }, { status: 400 });
  if (!Number.isSafeInteger(classId) || classId <= 0) return Response.json({ error: "Invalid class" }, { status: 400 });
  if (reason.length < 3) return Response.json({ error: "A written reason is required" }, { status: 400 });

  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) return Response.json({ error: "Student not found" }, { status: 404 });
  if (student.status !== "active") {
    return Response.json({ error: "Only an active student can be transferred" }, { status: 409 });
  }
  const [target] = await db.select().from(classes).where(eq(classes.id, classId)).limit(1);
  if (!target) return Response.json({ error: "Class not found" }, { status: 404 });
  if (target.status !== "active") return Response.json({ error: "The target class is not active" }, { status: 409 });
  if (student.classId === classId) return Response.json({ error: "The student is already in this class" }, { status: 409 });

  const enrolled = await db
    .select({ id: students.id })
    .from(students)
    .where(and(eq(students.classId, classId), eq(students.status, "active"), ne(students.id, studentId)));
  if (enrolled.length >= target.capacity) {
    return Response.json(
      { error: `The target class is full (${enrolled.length}/${target.capacity})` },
      { status: 409 },
    );
  }

  const [updated] = await db
    .update(students)
    .set({ classId, teacherId: target.teacherId ?? student.teacherId })
    .where(eq(students.id, studentId))
    .returning();

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: "student.transfer",
    entityType: "student",
    entityId: studentId,
    groupId: classId,
    before: { classId: student.classId, teacherId: student.teacherId },
    after: { classId, teacherId: target.teacherId ?? student.teacherId },
    reason,
    metadata: { admissionNo: student.admissionNo, studentName: student.name },
  });

  return Response.json({ student: updated });
}
