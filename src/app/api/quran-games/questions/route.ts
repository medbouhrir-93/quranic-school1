import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { qgQuestions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

/**
 * Questions générées pour Otrojah (enfants) — file de vérification.
 *
 * Même politique que la banque adulte : une question calculée sur le mushaf ne
 * devient pas jouable parce qu'elle existe. Elle attend une relecture humaine
 * (`verified: false`), et le moteur de jeu ignore les questions non vérifiées.
 *
 * - GET  : liste des questions générées en attente (direction et enseignants) ;
 * - POST : vérification d'une question ou de toutes, **direction uniquement**.
 */

export const dynamic = "force-dynamic";

function isStaff(role: string | undefined) {
  return role === "admin" || role === "teacher";
}

async function pendingQuestions() {
  return db
    .select()
    .from(qgQuestions)
    .where(and(eq(qgQuestions.verified, false), eq(qgQuestions.category, "tajweed")))
    .orderBy(qgQuestions.topicSlug, qgQuestions.id);
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isStaff(user.role)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const rows = await pendingQuestions();
  return Response.json({
    canVerify: user.role === "admin",
    pending: rows,
    counts: {
      total: rows.length,
      byTopic: rows.reduce<Record<string, number>>((acc, row) => {
        acc[row.topicSlug] = (acc[row.topicSlug] ?? 0) + 1;
        return acc;
      }, {}),
    },
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Only the school management can verify a question" }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as { action?: string; ids?: number[] };
  const action = body.action ?? "";

  if (action === "verify") {
    const ids = Array.isArray(body.ids) ? body.ids.filter((id) => Number.isSafeInteger(id)) : [];
    if (!ids.length) return Response.json({ error: "No question selected" }, { status: 400 });
    const updated = await db
      .update(qgQuestions)
      .set({ verified: true, approvedBy: user.id })
      .where(and(inArray(qgQuestions.id, ids), eq(qgQuestions.verified, false)))
      .returning({ id: qgQuestions.id });
    return Response.json({ verified: updated.length });
  }

  if (action === "verify-all") {
    const rows = await pendingQuestions();
    if (!rows.length) return Response.json({ verified: 0 });
    const updated = await db
      .update(qgQuestions)
      .set({ verified: true, approvedBy: user.id })
      .where(inArray(qgQuestions.id, rows.map((row) => row.id)))
      .returning({ id: qgQuestions.id });
    return Response.json({ verified: updated.length });
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
}
