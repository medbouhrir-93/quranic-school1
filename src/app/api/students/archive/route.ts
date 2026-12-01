import { eq } from "drizzle-orm";
import { db } from "@/db";
import { students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/school-access";

/**
 * V5.5 — Archiver un ancien élève, avec un motif.
 *
 * Le statut `archived` existait déjà et les écrans le respectent (listes, registre,
 * rapports), mais **aucune action ne permettait de l'atteindre** : il fallait
 * éditer la fiche à la main, sans motif et sans trace. Ce que la route garantit :
 *  - la direction seule archive ;
 *  - le motif est obligatoire ;
 *  - archiver ne SUPPRIME rien : présences, notes, paiements et historique restent
 *    lisibles, et les présences passées continuent de compter dans les rapports ;
 *  - l'action est auditée avec la classe et la date d'entrée de l'élève.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "otrojah";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Forbidden" }, { status: 403 });
  if (user.role !== "admin") {
    return Response.json({ error: "Only school management can archive a student" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as { studentId?: number; reason?: string } | null;
  if (!body) return Response.json({ error: "Invalid body" }, { status: 400 });

  const studentId = Number(body.studentId);
  const reason = String(body.reason ?? "").trim().slice(0, 500);
  if (!Number.isSafeInteger(studentId) || studentId <= 0) return Response.json({ error: "Invalid student" }, { status: 400 });
  if (reason.length < 3) return Response.json({ error: "A written reason is required" }, { status: 400 });

  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) return Response.json({ error: "Student not found" }, { status: 404 });
  if (student.status === "archived") {
    return Response.json({ error: "This student is already archived" }, { status: 409 });
  }

  const [updated] = await db
    .update(students)
    .set({ status: "archived" })
    .where(eq(students.id, studentId))
    .returning();

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: "student.archive",
    entityType: "student",
    entityId: studentId,
    groupId: student.classId,
    before: { status: student.status },
    after: { status: "archived" },
    reason,
    metadata: { admissionNo: student.admissionNo, studentName: student.name, joinedAt: student.joinedAt },
  });

  return Response.json({ student: updated });
}
