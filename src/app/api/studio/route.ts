import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  aqEnrollments,
  aqEvaluations,
  aqHalaqaTeachers,
  aqProgress,
  aqStudioErrors,
  aqStudioSettings,
  aqStudioTakes,
  aqTasks,
  aqUsers,
  assignments,
  notifications,
  revisions,
  staff,
  students,
  type StudioAnalysisPayload,
  type TeacherOverridePayload,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser, userCanTeachHalaqa } from "@/lib/ahl-alquran/auth";
import { ensureAqSeeded } from "@/lib/ahl-alquran/seed";
import { aqToday } from "@/lib/ahl-alquran/i18n";
import { ensureSeeded } from "@/db/seed";
import { localDate } from "@/lib/planner";
import { DEFAULT_RECITER, RECITERS, isReciterId } from "@/lib/reciters";
const cleanReciters = (value: unknown): string[] => {
  const requested = Array.isArray(value) ? value.filter(isReciterId) : [];
  return requested.length ? [...new Set(requested)] : RECITERS.map((r) => r.id);
};

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });

async function ensureSettings(school: "otrojah" | "ahl") {
  if (school === "ahl") {
    const [row] = await db.select().from(aqStudioSettings).where(eq(aqStudioSettings.id, 1)).limit(1);
    if (row) return row;
    const [created] = await db.insert(aqStudioSettings).values({ id: 1 }).onConflictDoNothing().returning();
    return created ?? (await db.select().from(aqStudioSettings).where(eq(aqStudioSettings.id, 1)).limit(1))[0];
  }
  const [row] = await db.select().from(otStudioSettingsTable()).where(eq(otStudioSettingsTable().id, 1)).limit(1);
  if (row) return row;
  const [created] = await db.insert(otStudioSettingsTable()).values({ id: 1 }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(otStudioSettingsTable()).where(eq(otStudioSettingsTable().id, 1)).limit(1))[0];
}

import { otStudioErrors, otStudioSettings, otStudioTakes } from "@/db/schema";
function otStudioSettingsTable() {
  return otStudioSettings;
}

async function seedDemoTakesIfEmpty(school: "otrojah" | "ahl") {
  if (school === "ahl") {
    const existing = await db.select({ id: aqStudioTakes.id }).from(aqStudioTakes).limit(1);
    if (existing.length) return;
    const [stu] = await db.select().from(aqUsers).where(eq(aqUsers.email, "student@ahlalquran.org")).limit(1);
    if (!stu) return;
    const enr = await db.select().from(aqEnrollments).where(and(eq(aqEnrollments.studentId, stu.id), eq(aqEnrollments.status, "active"))).limit(1);
    await db.insert(aqStudioTakes).values({
      studentId: stu.id,
      halaqaId: enr[0]?.halaqaId ?? null,
      halaqaName: enr[0]?.halaqaName ?? "الحلقة الأولى",
      mode: "memorization",
      surahNumber: 112,
      surahName: "الإخلاص",
      fromAyah: 1,
      toAyah: 4,
      reciterId: "ar.husary",
      durationSec: 18,
      transcript: "قل هو الله احد الله الصمد لم يلد ولم يولد ولم يكن له كفوا احد",
      engineUsed: "browser-speech",
      consentGiven: true,
      status: "submitted",
      analysis: {
        engine: "browser-speech",
        engineLabel: "Browser Speech Recognition + Phonetic Alignment",
        accuracy: 100,
        confidenceAvg: 0.86,
        continuityScore: 100,
        correctWords: 15,
        totalWords: 15,
        wordChecks: [
          { index: 0, ayahNumber: 1, expected: "قُلْ", received: "قل", status: "ok", confidence: 0.9, startMs: 0, endMs: 1100 },
          { index: 1, ayahNumber: 1, expected: "هُوَ", received: "هو", status: "ok", confidence: 0.88, startMs: 1100, endMs: 2100 },
          { index: 2, ayahNumber: 1, expected: "اللَّهُ", received: "الله", status: "ok", confidence: 0.91, startMs: 2100, endMs: 3200 },
          { index: 3, ayahNumber: 1, expected: "أَحَدٌ", received: "احد", status: "review", confidence: 0.69, startMs: 3200, endMs: 4500 },
        ],
        tajweedIndicators: [
          {
            rule: "qalqalah",
            status: "review",
            confidence: 0.6,
            detail: "Qalqalah Kubra on final Daal in «أَحَدٌ» & «الصَّمَدُ» — verify crisp bounce.",
            detailAr: "قلقلة كبرى على الدال في «أَحَدٌ» و«الصَّمَدُ» — يُرجى مراجعة وضوح النبرة.",
            detailFr: "Qalqalah Kubrâ sur le Dâl final — vérifiez la netteté du rebond.",
          },
          {
            rule: "continuity",
            status: "ok",
            confidence: 0.88,
            detail: "Continuity 100% (0 repeated, 0 omitted words).",
            detailAr: "استمرارية التلاوة 100% (0 تكرار، 0 نقص).",
            detailFr: "Continuité 100 %.",
          },
        ],
        suggestions: ["Submitted to Halaqa teacher for Tajweed confirmation."],
        suggestionsAr: ["أُرسل التسجيل إلى معلم الحلقة لاعتماد التلاوة وتوجيه الملاحظات."],
        suggestionsFr: ["Soumis à l'enseignant de la Halaqa pour validation."],
        disclaimer: "AI observations are assistive indicators (NPL-1.2) and never replace a teacher's evaluation.",
      },
    });
    return;
  }

  const existing = await db.select({ id: otStudioTakes.id }).from(otStudioTakes).limit(1);
  if (existing.length) return;
  const [stu] = await db.select().from(students).limit(1);
  if (!stu) return;
  await db.insert(otStudioTakes).values({
    studentId: stu.id,
    mode: "reading",
    surahNumber: 1,
    surahName: "Al-Fatihah",
    fromAyah: 1,
    toAyah: 7,
    reciterId: DEFAULT_RECITER,
    durationSec: 28,
    transcript: "بسم الله الرحمن الرحيم الحمد لله رب العالمين الرحمن الرحيم مالك يوم الدين",
    engineUsed: "browser-speech",
    consentGiven: true,
    status: "submitted",
    analysis: {
      engine: "browser-speech",
      engineLabel: "Browser Speech Recognition + Phonetic Alignment",
      accuracy: 88,
      confidenceAvg: 0.84,
      continuityScore: 90,
      correctWords: 14,
      totalWords: 16,
      wordChecks: [
        { index: 0, ayahNumber: 1, expected: "بِسْمِ", received: "بسم", status: "ok", confidence: 0.9, startMs: 0, endMs: 1200 },
        { index: 1, ayahNumber: 1, expected: "اللَّهِ", received: "الله", status: "ok", confidence: 0.9, startMs: 1200, endMs: 2600 },
        { index: 2, ayahNumber: 1, expected: "الرَّحْمَٰنِ", received: "الرحمن", status: "ok", confidence: 0.87, startMs: 2600, endMs: 4200 },
        { index: 3, ayahNumber: 1, expected: "الرَّحِيمِ", received: "الرحيم", status: "ok", confidence: 0.88, startMs: 4200, endMs: 5800 },
      ],
      tajweedIndicators: [
        {
          rule: "madd",
          status: "review",
          confidence: 0.6,
          detail: "Check Madd Arid Lissukun at Ayah endings (2, 4, or 6 counts).",
          detailAr: "تحقق من المد العارض للسكون في أواخر الآيات (2 أو 4 أو 6 حركات).",
          detailFr: "Vérifiez la durée du Madd 'Ârid en fin de verset.",
        },
        {
          rule: "continuity",
          status: "ok",
          confidence: 0.85,
          detail: "Continuity 90%.",
          detailAr: "استمرارية التلاوة 90%.",
          detailFr: "Continuité 90 %.",
        },
      ],
      suggestions: ["Listen to Ayah 5–7 once, then submit your full take."],
      suggestionsAr: ["استمع للآيات 5–7 مرة واحدة ثم أعد إرسال التلاوة."],
      suggestionsFr: ["Réécoutez les versets 5–7 une fois puis réessayez."],
      disclaimer: "AI observations are assistive indicators (NPL-1.2) and never replace a teacher's evaluation.",
    },
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const school = url.searchParams.get("school") === "ahl" ? "ahl" : "otrojah";

  if (school === "ahl") {
    await ensureAqSeeded();
    const user = await getAqUser();
    if (!user) return fail("Unauthorized", 401);
    const settings = await ensureSettings("ahl");
    await seedDemoTakesIfEmpty("ahl");

    // Enforce retention policy automatically
    await db.delete(aqStudioTakes).where(lt(aqStudioTakes.expiresAt, new Date())).catch(() => undefined);

    let takes = await db.select().from(aqStudioTakes).orderBy(desc(aqStudioTakes.createdAt));
    if (user.role === "student") {
      takes = takes.filter((t) => t.studentId === user.id);
    } else if (user.role === "teacher") {
      const myHalaqaIds = new Set(
        (await db.select().from(aqHalaqaTeachers).where(eq(aqHalaqaTeachers.teacherId, user.id))).map((r) => r.halaqaId),
      );
      const myStudentIds = new Set(
        (await db.select().from(aqEnrollments).where(eq(aqEnrollments.status, "active")))
          .filter((e) => e.halaqaId !== null && myHalaqaIds.has(e.halaqaId))
          .map((e) => e.studentId),
      );
      takes = takes.filter((t) => (t.halaqaId !== null && myHalaqaIds.has(t.halaqaId)) || myStudentIds.has(t.studentId));
    }

    const errors = user.role === "admin" ? await db.select().from(aqStudioErrors).orderBy(desc(aqStudioErrors.createdAt)).limit(30) : [];
    const safeSettings = {
      ...settings,
      hasQuranLabKey: Boolean(settings.quranLabKey || process.env.NEXT_PUBLIC_QURANLAB_KEY),
      quranLabKey: user.role === "admin" ? settings.quranLabKey : null,
      clientWebKey: settings.quranLabKey || process.env.NEXT_PUBLIC_QURANLAB_KEY || null,
    };
    return Response.json({ settings: safeSettings, takes, errors });
  }

  // Otrojah
  await ensureSeeded();
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  const settings = await ensureSettings("otrojah");
  await seedDemoTakesIfEmpty("otrojah");

  await db.delete(otStudioTakes).where(lt(otStudioTakes.expiresAt, new Date())).catch(() => undefined);

  let takes = await db.select().from(otStudioTakes).orderBy(desc(otStudioTakes.createdAt));
  if (user.role === "student") {
    const own = (await db.select({ id: students.id }).from(students).where(eq(students.userId, user.id))).map((s) => s.id);
    takes = takes.filter((t) => own.includes(t.studentId));
  } else if (user.role === "parent") {
    const kids = (await db.select({ id: students.id }).from(students).where(eq(students.parentId, user.id))).map((s) => s.id);
    takes = takes.filter((t) => kids.includes(t.studentId));
  } else if (user.role === "teacher") {
    // V5: scope to students actually held (permanent assignment or active
    // replacement). A teacher with no scope sees nothing, never everything.
    const { getScopedStudentIds } = await import("@/lib/student-access");
    const scoped = new Set(await getScopedStudentIds(user));
    takes = takes.filter((t) => scoped.has(t.studentId));
  }

  const errors = user.role === "admin" ? await db.select().from(otStudioErrors).orderBy(desc(otStudioErrors.createdAt)).limit(30) : [];
  const safeSettings = {
    ...settings,
    hasQuranLabKey: Boolean(settings.quranLabKey || process.env.NEXT_PUBLIC_QURANLAB_KEY),
    quranLabKey: user.role === "admin" ? settings.quranLabKey : null,
    clientWebKey: settings.quranLabKey || process.env.NEXT_PUBLIC_QURANLAB_KEY || null,
  };
  return Response.json({ settings: safeSettings, takes, errors });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const school = body.school === "ahl" ? "ahl" : "otrojah";
  const action = String(body.action ?? "");

  if (school === "ahl") {
    await ensureAqSeeded();
    const user = await getAqUser();
    if (!user) return fail("Unauthorized", 401);
    const settings = await ensureSettings("ahl");

    if (action === "log-error") {
      await db.insert(aqStudioErrors).values({
        userId: user.id,
        source: String(body.source ?? "studio").slice(0, 60),
        code: String(body.code ?? "error").slice(0, 60),
        message: String(body.message ?? "Unknown error").slice(0, 400),
      });
      return Response.json({ ok: true });
    }

    if (action === "admin-settings") {
      if (user.role !== "admin") return fail("Administrator access required.", 403);
      const [updated] = await db
        .update(aqStudioSettings)
        .set({
          enabled: body.enabled !== false,
          recordingAllowed: body.recordingAllowed !== false,
          consentRequired: body.consentRequired !== false,
          retentionDays: Math.max(1, Math.min(3650, Number(body.retentionDays) || 180)),
          approvedReciters: cleanReciters(body.approvedReciters ?? settings.approvedReciters),
          quranLabKey: typeof body.quranLabKey === "string" ? body.quranLabKey.trim() || null : settings.quranLabKey,
          privacyNotice: typeof body.privacyNotice === "string" && body.privacyNotice.trim() ? body.privacyNotice.trim() : settings.privacyNotice,
          updatedAt: new Date(),
        })
        .where(eq(aqStudioSettings.id, 1))
        .returning();
      return Response.json({ settings: updated });
    }

    if (action === "purge-expired") {
      if (user.role !== "admin") return fail("Administrator access required.", 403);
      await db.delete(aqStudioTakes).where(lt(aqStudioTakes.expiresAt, new Date()));
      return Response.json({ ok: true });
    }

    if (!settings.enabled && user.role !== "admin") {
      return fail("Quran Studio is currently disabled by the administrator.", 403);
    }

    if (action === "save-take") {
      if (!settings.recordingAllowed && body.audioData) {
        return fail("Audio recording storage is currently disabled by the administrator.", 403);
      }
      if (settings.consentRequired && !body.consentGiven) {
        return fail("Please confirm recording consent before saving.", 400);
      }
      const studentId = user.role === "student" ? user.id : Number(body.studentId);
      if (!studentId) return fail("Select a student.");
      if (user.role === "student" && studentId !== user.id) return fail("Forbidden", 403);
      if (user.role === "teacher") {
        // V5: a teacher may only save takes for a student enrolled in a Halaqa
        // they teach (permanent assignment or active replacement).
        const enrollments = await db
          .select({ halaqaId: aqEnrollments.halaqaId })
          .from(aqEnrollments)
          .where(and(eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active")));
        let allowed = false;
        for (const row of enrollments) {
          if (row.halaqaId && (await userCanTeachHalaqa(user, row.halaqaId))) { allowed = true; break; }
        }
        if (!allowed) return fail("Forbidden", 403);
      }
      const audioData = typeof body.audioData === "string" ? body.audioData : null;
      if (audioData && audioData.length > 8_000_000) return fail("Keep audio takes under 6 MB.", 413);

      const halaqaId = body.halaqaId ? Number(body.halaqaId) : null;
      const enr = halaqaId
        ? (await db.select().from(aqEnrollments).where(and(eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.halaqaId, halaqaId))).limit(1))[0]
        : (await db.select().from(aqEnrollments).where(and(eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active"))).limit(1))[0];

      const expiresAt = new Date(Date.now() + settings.retentionDays * 86400000);
      const status = body.submitToTeacher ? "submitted" : "saved";
      const [take] = await db
        .insert(aqStudioTakes)
        .values({
          studentId,
          halaqaId: enr?.halaqaId ?? halaqaId,
          halaqaName: enr?.halaqaName ?? (typeof body.halaqaName === "string" ? body.halaqaName : null),
          taskId: body.taskId ? Number(body.taskId) : null,
          mode: ["reading", "memorization", "revision"].includes(String(body.mode)) ? String(body.mode) : "reading",
          surahNumber: Number(body.surahNumber) || 1,
          surahName: String(body.surahName ?? "Al-Fatihah"),
          fromAyah: Math.max(1, Number(body.fromAyah) || 1),
          toAyah: Math.max(1, Number(body.toAyah) || 1),
          reciterId: isReciterId(body.reciterId) ? body.reciterId : DEFAULT_RECITER,
          audioData,
          durationSec: Math.max(0, Number(body.durationSec) || 0),
          transcript: String(body.transcript ?? ""),
          engineUsed: String(body.engineUsed ?? "browser-speech"),
          consentGiven: Boolean(body.consentGiven),
          analysis: (body.analysis as StudioAnalysisPayload) ?? null,
          status,
          expiresAt,
        })
        .returning();

      return Response.json({ take }, { status: 201 });
    }

    if (action === "submit-take") {
      const id = Number(body.id);
      const [existing] = await db.select().from(aqStudioTakes).where(eq(aqStudioTakes.id, id)).limit(1);
      if (!existing) return fail("Take not found.", 404);
      if (user.role === "student" && existing.studentId !== user.id) return fail("Forbidden", 403);
      const [take] = await db.update(aqStudioTakes).set({ status: "submitted" }).where(eq(aqStudioTakes.id, id)).returning();
      return Response.json({ take });
    }

    if (action === "delete-take") {
      const id = Number(body.id);
      const [existing] = await db.select().from(aqStudioTakes).where(eq(aqStudioTakes.id, id)).limit(1);
      if (!existing) return fail("Take not found.", 404);
      if (user.role === "student" && existing.studentId !== user.id) return fail("Forbidden", 403);
      if (user.role === "teacher" && existing.halaqaId && !(await userCanTeachHalaqa(user, existing.halaqaId))) return fail("Forbidden", 403);
      await db.delete(aqStudioTakes).where(eq(aqStudioTakes.id, id));
      return Response.json({ deletedId: id });
    }

    if (action === "teacher-review") {
      if (user.role === "student") return fail("Only teachers and administrators can review takes.", 403);
      const id = Number(body.id);
      const [existing] = await db.select().from(aqStudioTakes).where(eq(aqStudioTakes.id, id)).limit(1);
      if (!existing) return fail("Take not found.", 404);
      if (user.role === "teacher" && existing.halaqaId && !(await userCanTeachHalaqa(user, existing.halaqaId))) {
        return fail("You are not assigned to this student's Halaqa.", 403);
      }
      const nextStatus = body.status === "needs_revision" ? "needs_revision" : "reviewed";
      const overrides: TeacherOverridePayload = {
        dismissedIndices: Array.isArray((body.teacherOverrides as TeacherOverridePayload)?.dismissedIndices)
          ? (body.teacherOverrides as TeacherOverridePayload).dismissedIndices.map(Number)
          : existing.teacherOverrides.dismissedIndices,
        confirmedIndices: Array.isArray((body.teacherOverrides as TeacherOverridePayload)?.confirmedIndices)
          ? (body.teacherOverrides as TeacherOverridePayload).confirmedIndices.map(Number)
          : existing.teacherOverrides.confirmedIndices,
      };
      const [take] = await db
        .update(aqStudioTakes)
        .set({
          status: nextStatus,
          teacherComment: typeof body.teacherComment === "string" ? body.teacherComment.trim() || null : existing.teacherComment,
          teacherAudio: typeof body.teacherAudio === "string" ? body.teacherAudio : existing.teacherAudio,
          teacherReviewedBy: user.id,
          teacherOverrides: overrides,
        })
        .where(eq(aqStudioTakes.id, id))
        .returning();

      // Also record an Ahl Al-Quran evaluation & progress log when teacher finalizes review
      if (body.recordToHalaqa && existing.halaqaId) {
        const passage = `${existing.surahName} (${existing.fromAyah}–${existing.toAyah})`;
        await db.insert(aqProgress).values({
          halaqaId: existing.halaqaId,
          halaqaName: existing.halaqaName ?? "",
          studentId: existing.studentId,
          teacherId: user.id,
          type: existing.mode === "memorization" ? "hifz" : existing.mode === "revision" ? "morajaa" : "recitation",
          surah: existing.surahName,
          fromAyah: existing.fromAyah,
          toAyah: existing.toAyah,
          pages: Math.max(1, Math.ceil((existing.toAyah - existing.fromAyah + 1) / 10)),
          rating: nextStatus === "reviewed" ? "excellent" : "needs_review",
          notes: take.teacherComment,
          date: aqToday(),
        });
        if (take.teacherComment) {
          await db.insert(aqEvaluations).values({
            halaqaId: existing.halaqaId,
            halaqaName: existing.halaqaName ?? "",
            studentId: existing.studentId,
            teacherId: user.id,
            passage,
            score: nextStatus === "reviewed" ? Math.max(80, existing.analysis?.accuracy ?? 88) : Math.min(75, existing.analysis?.accuracy ?? 70),
            rating: nextStatus === "reviewed" ? "excellent" : "needs_support",
            feedback: take.teacherComment,
            date: aqToday(),
          });
        }
        if (existing.taskId && nextStatus === "reviewed") {
          await db.update(aqTasks).set({ status: "completed", completedAt: new Date() }).where(eq(aqTasks.id, existing.taskId));
        }
      }

      return Response.json({ take });
    }

    return fail("Unknown action.");
  }

  // ══════════════════ OTROJAH SCHOOL ══════════════════
  await ensureSeeded();
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  const settings = await ensureSettings("otrojah");

  if (action === "log-error") {
    await db.insert(otStudioErrors).values({
      userId: user.id,
      source: String(body.source ?? "studio").slice(0, 60),
      code: String(body.code ?? "error").slice(0, 60),
      message: String(body.message ?? "Unknown error").slice(0, 400),
    });
    return Response.json({ ok: true });
  }

  if (action === "admin-settings") {
    if (user.role !== "admin") return fail("Administrator access required.", 403);
    const [updated] = await db
      .update(otStudioSettings)
      .set({
        enabled: body.enabled !== false,
        recordingAllowed: body.recordingAllowed !== false,
        consentRequired: body.consentRequired !== false,
        retentionDays: Math.max(1, Math.min(3650, Number(body.retentionDays) || 90)),
        approvedReciters: cleanReciters(body.approvedReciters ?? settings.approvedReciters),
        quranLabKey: typeof body.quranLabKey === "string" ? body.quranLabKey.trim() || null : settings.quranLabKey,
        privacyNotice: typeof body.privacyNotice === "string" && body.privacyNotice.trim() ? body.privacyNotice.trim() : settings.privacyNotice,
        updatedAt: new Date(),
      })
      .where(eq(otStudioSettings.id, 1))
      .returning();
    return Response.json({ settings: updated });
  }

  if (action === "purge-expired") {
    if (user.role !== "admin") return fail("Administrator access required.", 403);
    await db.delete(otStudioTakes).where(lt(otStudioTakes.expiresAt, new Date()));
    return Response.json({ ok: true });
  }

  if (!settings.enabled && user.role !== "admin") {
    return fail("Quran Studio is currently disabled by the administrator.", 403);
  }

  if (action === "save-take") {
    if (!settings.recordingAllowed && body.audioData) {
      return fail("Audio recording storage is currently disabled by the administrator.", 403);
    }
    if (settings.consentRequired && !body.consentGiven) {
      return fail("Parent/student consent is required before saving recordings.", 400);
    }
    const studentId = Number(body.studentId);
    const [stu] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
    if (!stu) return fail("Student not found.", 404);
    if (user.role === "student" && stu.userId !== user.id) return fail("Forbidden", 403);
    if (user.role === "parent" && stu.parentId !== user.id) return fail("Forbidden", 403);

    const audioData = typeof body.audioData === "string" ? body.audioData : null;
    if (audioData && audioData.length > 8_000_000) return fail("Keep audio takes under 6 MB.", 413);

    const expiresAt = new Date(Date.now() + settings.retentionDays * 86400000);
    const status = body.submitToTeacher ? "submitted" : "saved";
    const [take] = await db
      .insert(otStudioTakes)
      .values({
        studentId,
        assignmentId: body.assignmentId ? Number(body.assignmentId) : null,
        mode: ["reading", "memorization", "revision"].includes(String(body.mode)) ? String(body.mode) : "reading",
        surahNumber: Number(body.surahNumber) || 1,
        surahName: String(body.surahName ?? "Al-Fatihah"),
        fromAyah: Math.max(1, Number(body.fromAyah) || 1),
        toAyah: Math.max(1, Number(body.toAyah) || 1),
        reciterId: isReciterId(body.reciterId) ? body.reciterId : DEFAULT_RECITER,
        audioData,
        durationSec: Math.max(0, Number(body.durationSec) || 0),
        transcript: String(body.transcript ?? ""),
        engineUsed: String(body.engineUsed ?? "browser-speech"),
        consentGiven: Boolean(body.consentGiven),
        analysis: (body.analysis as StudioAnalysisPayload) ?? null,
        status,
        expiresAt,
      })
      .returning();

    // Reward practice through existing Otrojah points system & notify teacher/parent if submitted
    const earnedXp = (take.analysis?.accuracy ?? 0) >= 80 ? 25 : 15;
    const [updatedStudent] = await db
      .update(students)
      .set({ points: sql`${students.points} + ${earnedXp}`, lastActive: localDate() })
      .where(eq(students.id, studentId))
      .returning();

    if (status === "submitted" && stu.teacherId) {
      const [tc] = await db.select().from(staff).where(eq(staff.id, stu.teacherId)).limit(1);
      if (tc?.userId) {
        await db.insert(notifications).values({
          userId: tc.userId,
          studentId,
          type: "feedback",
          title: "New recitation submitted in Quran Studio",
          body: `${stu.name} submitted ${take.surahName} (${take.fromAyah}–${take.toAyah}) in ${take.mode} mode for your review.`,
        });
      }
    }

    return Response.json({ take, student: updatedStudent, earnedXp }, { status: 201 });
  }

  if (action === "submit-take") {
    const id = Number(body.id);
    const [existing] = await db.select().from(otStudioTakes).where(eq(otStudioTakes.id, id)).limit(1);
    if (!existing) return fail("Take not found.", 404);
    const [take] = await db.update(otStudioTakes).set({ status: "submitted" }).where(eq(otStudioTakes.id, id)).returning();
    return Response.json({ take });
  }

  if (action === "delete-take") {
    const id = Number(body.id);
    const [existing] = await db.select().from(otStudioTakes).where(eq(otStudioTakes.id, id)).limit(1);
    if (!existing) return fail("Take not found.", 404);
    if (user.role === "student" || user.role === "parent") {
      const [stu] = await db.select().from(students).where(eq(students.id, existing.studentId)).limit(1);
      if (!stu || (user.role === "student" && stu.userId !== user.id) || (user.role === "parent" && stu.parentId !== user.id)) {
        return fail("Forbidden", 403);
      }
    }
    await db.delete(otStudioTakes).where(eq(otStudioTakes.id, id));
    return Response.json({ deletedId: id });
  }

  if (action === "teacher-review") {
    if (!["admin", "teacher"].includes(user.role)) return fail("Only teachers and administrators can review takes.", 403);
    const id = Number(body.id);
    const [existing] = await db.select().from(otStudioTakes).where(eq(otStudioTakes.id, id)).limit(1);
    if (!existing) return fail("Take not found.", 404);
    const nextStatus = body.status === "needs_revision" ? "needs_revision" : "reviewed";
    const overrides: TeacherOverridePayload = {
      dismissedIndices: Array.isArray((body.teacherOverrides as TeacherOverridePayload)?.dismissedIndices)
        ? (body.teacherOverrides as TeacherOverridePayload).dismissedIndices.map(Number)
        : existing.teacherOverrides.dismissedIndices,
      confirmedIndices: Array.isArray((body.teacherOverrides as TeacherOverridePayload)?.confirmedIndices)
        ? (body.teacherOverrides as TeacherOverridePayload).confirmedIndices.map(Number)
        : existing.teacherOverrides.confirmedIndices,
    };

    const [take] = await db
      .update(otStudioTakes)
      .set({
        status: nextStatus,
        teacherComment: typeof body.teacherComment === "string" ? body.teacherComment.trim() || null : existing.teacherComment,
        teacherAudio: typeof body.teacherAudio === "string" ? body.teacherAudio : existing.teacherAudio,
        teacherReviewedBy: user.id,
        teacherOverrides: overrides,
      })
      .where(eq(otStudioTakes.id, id))
      .returning();

    const [stu] = await db.select().from(students).where(eq(students.id, existing.studentId)).limit(1);
    if (stu?.parentId && take.teacherComment) {
      await db.insert(notifications).values({
        userId: stu.parentId,
        studentId: stu.id,
        type: "feedback",
        title: "Teacher evaluated Quran recitation",
        body: `${user.name} reviewed ${stu.name}'s ${existing.surahName} (${existing.fromAyah}–${existing.toAyah}) recording: ${take.teacherComment}`,
      });
    }
    if (existing.assignmentId) {
      await db
        .update(assignments)
        .set({
          status: nextStatus === "reviewed" ? "completed" : "in-progress",
          feedback: take.teacherComment,
          score: existing.analysis?.accuracy ?? null,
        })
        .where(eq(assignments.id, existing.assignmentId));
    }
    if (nextStatus === "needs_revision") {
      await db.insert(revisions).values({
        studentId: existing.studentId,
        title: `${existing.surahName} ${existing.fromAyah}–${existing.toAyah}`,
        scheduledFor: localDate(),
        priority: "high",
        source: "teacher",
        notes: take.teacherComment ?? "Flagged for revision in Quran Studio.",
      });
    }

    return Response.json({ take });
  }

  return fail("Unknown action.");
}

void inArray;
