import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  aqEnrollments,
  aqHalaqaTeachers,
  aqStudioTakes,
  otStudioTakes,
  studioAssessmentFindings,
  studioAssessments,
  students,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { getSurah } from "@/lib/quran";
import { writeAudit, type School } from "@/lib/school-access";
import {
  ASSESSMENT_ENGINE_VERSION,
  assessRecitation,
  readAssessmentFlags,
  type RecitationAssessment,
} from "@/lib/recitation-assessment";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) =>
  Response.json({ error, ...extra }, { status });

type ApiSchool = "otrojah" | "ahl";
const toEngineSchool = (school: ApiSchool): School => (school === "ahl" ? "ahl-alquran" : "otrojah");
const normalizeSchool = (value: unknown): ApiSchool => (value === "ahl" ? "ahl" : "otrojah");

type TakeView = {
  id: number;
  studentId: number;
  surahNumber: number;
  fromAyah: number;
  toAyah: number;
  transcript: string;
  engineUsed: string;
  durationSec: number;
  analysis: unknown;
  teacherOverrides: { dismissedIndices: number[]; confirmedIndices: number[] };
};

type Viewer = { id: number; role: string; name: string };

/** Load one take and check the caller may see it — mirrors the Studio GET scoping. */
async function loadTake(school: ApiSchool, takeId: number, viewer: Viewer): Promise<{ take: TakeView; studentUserId: number } | { error: string; status: number }> {
  if (!Number.isSafeInteger(takeId) || takeId <= 0) return { error: "Invalid take", status: 400 };

  if (school === "ahl") {
    const [take] = await db.select().from(aqStudioTakes).where(eq(aqStudioTakes.id, takeId)).limit(1);
    if (!take) return { error: "Take not found", status: 404 };
    const view: TakeView = { ...take, teacherOverrides: take.teacherOverrides as TakeView["teacherOverrides"] };
    if (viewer.role === "student" && take.studentId !== viewer.id) return { error: "Forbidden", status: 403 };
    if (viewer.role === "teacher") {
      const halaqas = new Set(
        (await db.select({ id: aqHalaqaTeachers.halaqaId }).from(aqHalaqaTeachers).where(eq(aqHalaqaTeachers.teacherId, viewer.id)))
          .map((row) => row.id),
      );
      const enrolled = (await db.select().from(aqEnrollments).where(eq(aqEnrollments.status, "active")))
        .some((row) => row.studentId === take.studentId && row.halaqaId !== null && halaqas.has(row.halaqaId));
      const sameHalaqa = take.halaqaId !== null && halaqas.has(take.halaqaId);
      if (!sameHalaqa && !enrolled) return { error: "Forbidden", status: 403 };
    }
    return { take: view, studentUserId: take.studentId };
  }

  const [take] = await db.select().from(otStudioTakes).where(eq(otStudioTakes.id, takeId)).limit(1);
  if (!take) return { error: "Take not found", status: 404 };
  const view: TakeView = { ...take, teacherOverrides: take.teacherOverrides as TakeView["teacherOverrides"] };

  if (viewer.role === "student") {
    const own = (await db.select({ id: students.id, userId: students.userId }).from(students).where(eq(students.id, take.studentId)))[0];
    if (!own || own.userId !== viewer.id) return { error: "Forbidden", status: 403 };
    return { take: view, studentUserId: viewer.id };
  }
  if (viewer.role === "parent") {
    const kid = (await db.select({ parentId: students.parentId }).from(students).where(eq(students.id, take.studentId)))[0];
    if (!kid || kid.parentId !== viewer.id) return { error: "Forbidden", status: 403 };
    return { take: view, studentUserId: viewer.id };
  }
  if (viewer.role === "teacher") {
    const { getScopedStudentIds } = await import("@/lib/student-access");
    // `getScopedStudentIds` only needs the identity fields; the rest is display data.
    const scoped = new Set(
      await getScopedStudentIds({ id: viewer.id, role: "teacher", name: viewer.name, email: "", language: "fr" }),
    );
    if (!scoped.has(take.studentId)) return { error: "Forbidden", status: 403 };
  }
  const [row] = await db.select({ userId: students.userId }).from(students).where(eq(students.id, take.studentId)).limit(1);
  return { take: view, studentUserId: row?.userId ?? viewer.id };
}

async function viewer(school: ApiSchool): Promise<Viewer | null> {
  const user = school === "ahl" ? await getAqUser() : await getCurrentUser();
  if (!user) return null;
  return { id: user.id, role: user.role, name: user.name };
}

function serialise(assessment: RecitationAssessment) {
  return {
    version: assessment.version,
    engine: assessment.engine,
    segment: assessment.segment,
    school: assessment.school,
    findings: assessment.findings,
    tajweedTargets: assessment.tajweedTargets,
    metrics: assessment.metrics as unknown as Record<string, number>,
    practice: assessment.practice,
    limits: assessment.limits,
  };
}

/** Recompute and persist the assessment of one take. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const school = normalizeSchool(body.school);
  const flags = readAssessmentFlags();
  const user = await viewer(school);
  if (!user) return fail("Unauthorized", 401);

  if (!flags.enabled) {
    // Graceful fallback: the Studio keeps working, the assessment layer is simply off.
    return Response.json({ enabled: false, skipped: true, reason: "QURAN_ASSESSMENT_ENABLED is off" });
  }

  const takeId = Number(body.takeId);
  const loaded = await loadTake(school, takeId, user);
  if ("error" in loaded) return fail(loaded.error, loaded.status);
  const { take, studentUserId } = loaded;

  // The passage text is taken from the bundled, verified mushaf — never from the
  // client — so nobody can make the engine approve a wrong reference.
  const surah = getSurah(take.surahNumber);
  if (!surah) return fail("Surah not found in the bundled mushaf", 409);
  const lo = Math.max(1, Math.min(take.fromAyah, take.toAyah));
  const hi = Math.min(surah.ayahs.length, Math.max(take.fromAyah, take.toAyah));
  const ayahs = surah.ayahs
    .filter((ayah) => ayah.number >= lo && ayah.number <= hi)
    .map((ayah) => ({ number: ayah.number, arabic: ayah.arabic }));
  if (!ayahs.length) return fail("Empty passage", 409);

  const engine = (["tajweedformer", "browser-speech", "manual-transcript"].includes(String(take.engineUsed))
    ? take.engineUsed
    : "browser-speech") as RecitationAssessment["engine"] extends never ? never : "tajweedformer" | "browser-speech" | "manual-transcript";

  const analysis = take.analysis as { tajweedIndicators?: { rule: string; status: string; confidence: number }[] } | null;
  const headScore = (rule: string) => {
    if (flags.acoustic !== "tajweedformer") return null;
    const indicator = analysis?.tajweedIndicators?.find((item) => item.rule === rule);
    if (!indicator) return null;
    // "ok" means the rule was observed; anything else means it was not.
    return indicator.status === "ok" ? Math.max(0.55, indicator.confidence) : Math.min(0.45, 1 - indicator.confidence);
  };

  const assessment = assessRecitation({
    school: toEngineSchool(school),
    ayahs,
    transcript: take.transcript ?? "",
    engine,
    durationSec: take.durationSec,
    acousticHeads: flags.acoustic === "tajweedformer"
      ? { madd: headScore("madd"), ghunnah: headScore("ghunnah"), qalqalah: headScore("qalqalah") }
      : null,
    segment: school === "ahl" ? "adult" : "child",
    flags,
  });

  const payload = serialise(assessment);
  const now = new Date();

  const saved = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(studioAssessments)
      .values({
        school: toEngineSchool(school),
        takeId,
        studentUserId,
        engine: assessment.engine,
        engineVersion: ASSESSMENT_ENGINE_VERSION,
        segment: assessment.segment,
        flags: flags as unknown as Record<string, unknown>,
        metrics: assessment.metrics as unknown as Record<string, number>,
        payload,
        status: "pending",
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [studioAssessments.school, studioAssessments.takeId],
        set: {
          studentUserId,
          engine: assessment.engine,
          engineVersion: ASSESSMENT_ENGINE_VERSION,
          flags: flags as unknown as Record<string, unknown>,
          metrics: assessment.metrics as unknown as Record<string, number>,
          payload,
          updatedAt: now,
        },
      })
      .returning();

    // Recomputing replaces the detected findings but PRESERVES the teacher's
    // decisions when the same finding is detected again at the same position.
    const previous = await tx
      .select()
      .from(studioAssessmentFindings)
      .where(eq(studioAssessmentFindings.assessmentId, row.id));
    const decided = new Map(
      previous
        .filter((item) => item.decision !== "pending")
        .map((item) => [`${item.kind}|${item.ayahNumber}|${item.wordIndex}|${item.expected}`, item]),
    );

    await tx.delete(studioAssessmentFindings).where(eq(studioAssessmentFindings.assessmentId, row.id));
    if (assessment.findings.length) {
      await tx.insert(studioAssessmentFindings).values(
        assessment.findings.map((finding) => {
          const key = `${finding.kind}|${finding.ayahNumber}|${finding.wordIndex}|${finding.expected}`;
          const kept = decided.get(key);
          return {
            assessmentId: row.id,
            kind: finding.kind,
            rule: finding.rule ?? null,
            ruleVariant: finding.ruleVariant ?? null,
            ayahNumber: finding.ayahNumber,
            wordIndex: finding.wordIndex,
            expected: finding.expected.slice(0, 400),
            received: finding.received ? finding.received.slice(0, 400) : null,
            evidence: finding.evidence,
            confidence: Math.round(finding.confidence * 100),
            verdict: finding.verdict,
            startMs: finding.startMs === null ? null : Math.round(finding.startMs),
            endMs: finding.endMs === null ? null : Math.round(finding.endMs),
            decision: kept?.decision ?? "pending",
            decidedBy: kept?.decidedBy ?? null,
            decidedAt: kept?.decidedAt ?? null,
            note: kept?.note ?? null,
          };
        }),
      );
    }

    await writeAudit(
      {
        school: toEngineSchool(school),
        actorUserId: user.id,
        actorRole: user.role,
        action: "studio.assessment.compute",
        entityType: "studio_assessment",
        entityId: row.id,
        before: null,
        after: {
          takeId,
          findings: assessment.findings.length,
          confirmed: assessment.metrics.confirmed,
          needsReview: assessment.metrics.needsReview,
          engineVersion: ASSESSMENT_ENGINE_VERSION,
        },
      },
      tx,
    );

    return row;
  });

  return Response.json({
    enabled: true,
    assessmentId: saved.id,
    assessment: payload,
    findings: await db.select().from(studioAssessmentFindings).where(eq(studioAssessmentFindings.assessmentId, saved.id)),
    flags,
  }, { status: 201 });
}

/** Read the stored assessment of a take (no recomputation). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const school = normalizeSchool(url.searchParams.get("school"));
  const flags = readAssessmentFlags();
  const user = await viewer(school);
  if (!user) return fail("Unauthorized", 401);
  if (!flags.enabled) return Response.json({ enabled: false, assessment: null, findings: [] });

  const takeId = Number(url.searchParams.get("takeId"));
  const loaded = await loadTake(school, takeId, user);
  if ("error" in loaded) return fail(loaded.error, loaded.status);

  const [assessment] = await db
    .select()
    .from(studioAssessments)
    .where(and(eq(studioAssessments.school, toEngineSchool(school)), eq(studioAssessments.takeId, takeId)))
    .orderBy(desc(studioAssessments.updatedAt))
    .limit(1);

  if (!assessment) return Response.json({ enabled: true, assessment: null, findings: [] });

  const findings = await db
    .select()
    .from(studioAssessmentFindings)
    .where(eq(studioAssessmentFindings.assessmentId, assessment.id))
    .orderBy(studioAssessmentFindings.ayahNumber, studioAssessmentFindings.wordIndex);

  return Response.json({
    enabled: true,
    assessment: { ...assessment, flags, canReview: user.role !== "student" && user.role !== "parent" },
    findings,
  });
}

/** Teacher decision on one finding — the AI never has the last word. */
export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const school = normalizeSchool(body.school);
  const user = await viewer(school);
  if (!user) return fail("Unauthorized", 401);
  if (!["admin", "teacher"].includes(user.role)) return fail("Only a teacher or the school management can review an assessment", 403);

  const findingId = Number(body.findingId);
  const decision = String(body.decision ?? "");
  if (!Number.isSafeInteger(findingId) || findingId <= 0) return fail("Invalid finding");
  if (!["confirmed", "dismissed", "pending"].includes(decision)) return fail("Invalid decision");
  const note = String(body.note ?? "").slice(0, 500);

  const [finding] = await db.select().from(studioAssessmentFindings).where(eq(studioAssessmentFindings.id, findingId)).limit(1);
  if (!finding) return fail("Finding not found", 404);

  const [assessment] = await db
    .select()
    .from(studioAssessments)
    .where(and(eq(studioAssessments.id, finding.assessmentId), eq(studioAssessments.school, toEngineSchool(school))))
    .limit(1);
  if (!assessment) return fail("Finding not found", 404);
  // Same isolation as the take itself: a teacher may only judge what they teach.
  const loaded = await loadTake(school, assessment.takeId, user);
  if ("error" in loaded) return fail(loaded.error, loaded.status);

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(studioAssessmentFindings)
      .set({ decision, decidedBy: user.id, decidedAt: new Date(), note })
      .where(eq(studioAssessmentFindings.id, findingId))
      .returning();

    const remaining = await tx
      .select({ id: studioAssessmentFindings.id, decision: studioAssessmentFindings.decision })
      .from(studioAssessmentFindings)
      .where(eq(studioAssessmentFindings.assessmentId, finding.assessmentId));
    const allDecided = remaining.every((item) => item.decision !== "pending");
    await tx
      .update(studioAssessments)
      .set({
        status: allDecided ? "reviewed" : "pending",
        reviewedBy: allDecided ? user.id : null,
        reviewedAt: allDecided ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(studioAssessments.id, finding.assessmentId));

    await writeAudit(
      {
        school: toEngineSchool(school),
        actorUserId: user.id,
        actorRole: user.role,
        action: "studio.assessment.review",
        entityType: "studio_assessment_finding",
        entityId: findingId,
        before: { decision: finding.decision },
        after: { decision, note },
        reason: note || null,
      },
      tx,
    );

    return row;
  });

  return Response.json({ finding: updated });
}
