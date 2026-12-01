import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aqAttendanceJustifications } from "@/db/schema";
import { getAqUser, userCanTeachHalaqa } from "@/lib/ahl-alquran/auth";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.38 — Téléchargement de la pièce jointe d'une justification (Ahl Al-Quran).
 *
 * Le contenu n'est jamais inclus dans les listes : il sort par cette route, qui
 * vérifie le droit d'accès (direction, élève concerné, enseignant de la halaqa)
 * et journalise chaque lecture. Une pièce médicale ou administrative est une
 * donnée personnelle : savoir qui l'a ouverte compte.
 *
 * En-têtes : type du fichier, `no-store` (jamais de cache partagé),
 * `nosniff` (le navigateur ne devine pas un autre type), nom assaini.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getAqUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const justificationId = Number(id);
  if (!Number.isSafeInteger(justificationId) || justificationId <= 0) {
    return Response.json({ error: "Invalid justification id." }, { status: 400 });
  }

  const [row] = await db
    .select()
    .from(aqAttendanceJustifications)
    .where(eq(aqAttendanceJustifications.id, justificationId))
    .limit(1);
  if (!row) return Response.json({ error: "Demande introuvable." }, { status: 404 });
  if (!row.fileData) return Response.json({ error: "Cette demande n'a pas de pièce jointe." }, { status: 404 });

  let allowed = user.role === "admin" || user.id === row.studentId;
  if (!allowed && user.role === "teacher" && row.halaqaId) {
    allowed = await userCanTeachHalaqa(user, row.halaqaId);
  }
  if (!allowed) return Response.json({ error: "Forbidden" }, { status: 403 });

  const bytes = Buffer.from(row.fileData, "base64");
  await writeAudit({
    school: "ahl-alquran",
    actorUserId: user.id,
    actorRole: user.role,
    action: "aq.attendance.justification.file.read",
    entityType: "aq_attendance_justification",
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
      "x-content-type-options": "nosniff",
    },
  });
}
