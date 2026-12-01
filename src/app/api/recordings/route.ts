import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { memorizations, recordings, revisions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canAccessStudent } from "@/lib/student-access";
import { getSurah } from "@/lib/quran";
import { analyzeRecitation } from "@/lib/recitation";
import { localDate } from "@/lib/planner";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json() as { studentId: number; surahNumber: number; ayah: number; audioData?: string; transcript?: string; duration?: number };
    const surah = getSurah(Number(body.surahNumber));
    const ayah = surah.ayahs.find((item) => item.number === Number(body.ayah));
    if (!ayah || !body.studentId) return Response.json({ error: "Choose a valid student and Ayah." }, { status: 400 });
    const studentId = Number(body.studentId);
    if (!(await canAccessStudent(user, studentId, "learning"))) return Response.json({ error: "Forbidden" }, { status: 403 });
    const transcript = body.transcript?.trim() ?? "";
    if (!transcript) return Response.json({ error: "No transcript was captured. Add a transcript before saving the analysis." }, { status: 400 });
    if (body.audioData && body.audioData.length > 8_000_000) return Response.json({ error: "Keep recordings under 6 MB." }, { status: 413 });
    const analysis = analyzeRecitation(ayah.arabic, transcript);
    const recording = (await db.insert(recordings).values({
      studentId: Number(body.studentId), surahName: surah.name, ayah: ayah.number,
      audioData: body.audioData || null, transcript, analysis, duration: Math.round(Number(body.duration) || 0),
    }).returning())[0];
    let memory = null;
    let revision = null;
    if (analysis.accuracy < 70) {
      memory = (await db.select().from(memorizations).where(and(
        eq(memorizations.studentId, Number(body.studentId)), eq(memorizations.surahNumber, surah.number),
      )).limit(1)).find((item) => item.fromAyah <= ayah.number && item.toAyah >= ayah.number) ?? null;
      if (memory) {
        memory = (await db.update(memorizations).set({
          mastery: Math.min(memory.mastery, analysis.accuracy), lapses: sql`${memorizations.lapses} + 1`, nextReview: localDate(),
        }).where(eq(memorizations.id, memory.id)).returning())[0];
        const issueSummary = analysis.issues.slice(0, 3).map((issue) => `${issue.type} “${issue.expected || issue.received}”`).join("; ");
        const pending = (await db.select().from(revisions).where(and(eq(revisions.memorizationId, memory.id), isNull(revisions.completedAt))).limit(1))[0];
        if (pending) revision = (await db.update(revisions).set({ priority: "urgent", scheduledFor: localDate(), notes: `Recording flagged Ayah ${ayah.number}: ${issueSummary || "low word accuracy"}.` }).where(eq(revisions.id, pending.id)).returning())[0];
        else revision = (await db.insert(revisions).values({ studentId: Number(body.studentId), memorizationId: memory.id, title: `${surah.name} ${memory.fromAyah}–${memory.toAyah}`, scheduledFor: localDate(), priority: "urgent", source: "recitation", notes: `Recording flagged Ayah ${ayah.number}: ${issueSummary || "low word accuracy"}.` }).returning())[0];
      }
    }
    return Response.json({ row: recording, analysis, memory, revision }, { status: 201 });
  } catch (error) {
    console.error("Recording save failed", error);
    return Response.json({ error: "The recording could not be saved." }, { status: 500 });
  }
}
