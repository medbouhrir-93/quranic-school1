import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attendanceJustifications } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canAccessStudent } from "@/lib/student-access";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.16 — Téléchargement de la pièce jointe d'une justification.
 *
 * Le contenu n'est jamais inclus dans les listes : il sort par cette route, qui
 * vérifie le droit d'accès à l'élève (direction, enseignant en charge, parent de
 * l'enfant, élève lui-même) et journalise chaque lecture. Une pièce médicale ou
 * administrative est une donnée personnelle : savoir qui l'a ouverte compte.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const justificationId = Number(id);
  if (!Number.isSafeInteger(justificationId) || justificationId <= 0) {
    return Response.json({ error: "Invalid justification id." }, { status: 400 });
  }

  const [row] = await db.select().from(attendanceJustifications).where(eq(attendanceJustifications.id, justificationId)).limit(1);
  if (!row) return Response.json({ error: "Demande introuvable." }, { status: 404 });
  if (!row.fileData) return Response.json({ error: "Cette demande n'a pas de pièce jointe." }, { status: 404 });

  const allowed =
    user.role === "admin" ||
    (await canAccessStudent(user, row.studentId, "personal")) ||
    (user.role === "teacher" && (await canAccessStudent(user, row.studentId)));
  if (!allowed) return Response.json({ error: "Forbidden" }, { status: 403 });

  const bytes = Buffer.from(row.fileData, "base64");
  await writeAudit({
    school: "otrojah",
    actorUserId: user.id,
    actorRole: user.role,
    action: "attendance.justification.file.read",
    entityType: "attendance_justification",
    entityId: justificationId,
    after: { fileName: row.fileName, fileSize: row.fileSize },
    metadata: { studentId: row.studentId },
  });

  const fileName = (row.fileName ?? `justification-${justificationId}`).replace(/["\\\r\n]/g, "_");
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "content-type": row.fileType ?? "application/octet-stream",
      "content-disposition": `attachment; filename="${fileName}"`,
      "content-length": String(bytes.length),
      "cache-control": "private, no-store",
    },
  });
}
