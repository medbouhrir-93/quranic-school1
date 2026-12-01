import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  achievements, dailyGoals, memorizations, notifications, qgAssignments, qgCustomGames,
  qgPlayerProfiles, qgQuestions, qgSessions, qgSettings, qgTopicMastery, qgTopics, students,
  type QgStudioQuestion,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canAccessStudent } from "@/lib/student-access";
import { ensureQgSeeded } from "@/lib/qg-seed";
import { buildVerifiedStudioGame } from "@/lib/qg-hifz";
import { EMPIRE_BUILDINGS, EMPIRE_DECORATIONS, QG_AVATARS } from "@/lib/qg-curriculum";
import { localDate } from "@/lib/planner";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const isStaff = (u: User) => u.role === "admin" || u.role === "teacher";

async function getSettings() {
  const [row] = await db.select().from(qgSettings).where(eq(qgSettings.id, 1)).limit(1);
  if (row) return row;
  const [inserted] = await db.insert(qgSettings).values({ id: 1 }).onConflictDoNothing().returning();
  return inserted ?? (await db.select().from(qgSettings).where(eq(qgSettings.id, 1)).limit(1))[0];
}

async function ensureProfile(studentId: number) {
  const [existing] = await db.select().from(qgPlayerProfiles).where(eq(qgPlayerProfiles.studentId, studentId)).limit(1);
  if (existing) return existing;
  const [created] = await db.insert(qgPlayerProfiles).values({ studentId, dailyChallengeDate: localDate() }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(qgPlayerProfiles).where(eq(qgPlayerProfiles.studentId, studentId)).limit(1))[0];
}

async function canActForStudent(user: User, studentId: number) {
  const [stu] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!stu) return null;
  // V5: staff no longer bypass scoping - a teacher must actually hold the
  // student (permanent assignment or ACTIVE temporary replacement).
  if (user.role === "admin") return stu;
  if (user.role === "teacher") return (await canAccessStudent(user, studentId)) ? stu : null;
  if ((user.role === "parent" && stu.parentId === user.id) || (user.role === "student" && stu.userId === user.id)) return stu;
  return null;
}

function validAiModel() {
  const configured = (process.env.NOURANIA_AI_MODEL || process.env.OPENAI_MODEL || "").trim();
  return /^[a-z0-9][a-z0-9.\-:]{1,48}$/i.test(configured) && !/^nvapi/i.test(configured) ? configured : "gpt-4o-mini";
}

async function tryAiStudioMetadata(prompt: string, lang: string): Promise<{ title?: string; description?: string; instructions?: string; scoringRules?: string; error?: string }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return { error: "No OpenAI API key configured — using verified curriculum generator." };
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(18000),
      body: JSON.stringify({
        model: validAiModel(),
        response_format: { type: "json_object" },
        temperature: 0.3,
        messages: [
          {
            role: "system",
            content: `You design educational metadata for an Islamic Quranic school game in language "${lang}". Return JSON only: {"title": string, "description": string, "instructions": string, "scoringRules": string}. Do NOT invent Quranic verses or Tajweed rulings; the platform supplies verified verses automatically.`,
          },
          { role: "user", content: prompt.slice(0, 600) },
        ],
      }),
    });
    const data = await res.json() as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
    if (!res.ok) return { error: data.error?.message?.slice(0, 140) ?? `AI status ${res.status}` };
    return JSON.parse(data.choices?.[0]?.message?.content ?? "{}") as { title?: string; description?: string; instructions?: string; scoringRules?: string };
  } catch (err) {
    return { error: err instanceof Error ? err.message.slice(0, 120) : "AI unavailable" };
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  await ensureQgSeeded();

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "");
  const settings = await getSettings();

  try {
    // ───────── 1. Save Game Session + Mastery + Rewards + Empire + Hifz link ─────────
    if (action === "save-session") {
      const studentId = Number(body.studentId);
      const stu = await canActForStudent(user, studentId);
      if (!stu) return fail("Forbidden", 403);
      if (isStaff(user) && body.forceSave !== true) {
        return Response.json({ previewOnly: true });
      }

      const gameKey = String(body.gameKey ?? "quick-fire");
      const customGameId = body.customGameId ? Number(body.customGameId) : null;
      const category = String(body.category ?? "tajweed");
      const topicSlug = String(body.topicSlug ?? "noon-sakinah");
      const difficulty = Math.max(1, Math.min(3, Number(body.difficulty) || 1));
      const questionsTotal = Math.max(1, Math.min(100, Number(body.questionsTotal) || 1));
      const correctCount = Math.max(0, Math.min(questionsTotal, Number(body.correctCount) || 0));
      const accuracy = Math.round((correctCount / questionsTotal) * 100);
      const avgResponseMs = Math.max(0, Math.min(120000, Number(body.avgResponseMs) || 3500));
      const durationSec = Math.max(1, Math.min(3600, Number(body.durationSec) || 45));
      const details = Array.isArray(body.details)
        ? (body.details as { topicSlug?: string; ok?: boolean; responseMs?: number }[]).slice(0, 60).map((d) => ({
            topicSlug: String(d.topicSlug || topicSlug),
            ok: Boolean(d.ok),
            responseMs: d.responseMs ? Number(d.responseMs) : undefined,
          }))
        : [];

      // Calculate improvement bonus compared to previous sessions in same game/topic
      const prior = await db.select().from(qgSessions).where(and(eq(qgSessions.studentId, studentId), eq(qgSessions.topicSlug, topicSlug)));
      const prevAvg = prior.length ? Math.round(prior.reduce((a, b) => a + b.accuracy, 0) / prior.length) : null;
      const improved = prevAvg !== null && accuracy >= prevAvg + 10;

      // XP & Score calculation using Admin settings
      const diffMult = difficulty === 3 ? 1.5 : difficulty === 2 ? 1.25 : 1;
      let xpEarned = Math.round(correctCount * settings.xpPerCorrect * diffMult) + (accuracy >= 60 ? settings.xpCompletionBonus : 5);
      if (improved) xpEarned += settings.xpImprovementBonus;
      const score = correctCount * 100 + Math.round(accuracy * 2) + (improved ? 100 : 0);

      // Update per-topic mastery
      const topicBuckets = new Map<string, { ok: number; wrong: number }>();
      if (details.length) {
        for (const d of details) {
          const cur = topicBuckets.get(d.topicSlug) ?? { ok: 0, wrong: 0 };
          if (d.ok) cur.ok++;
          else cur.wrong++;
          topicBuckets.set(d.topicSlug, cur);
        }
      } else {
        topicBuckets.set(topicSlug, { ok: correctCount, wrong: questionsTotal - correctCount });
      }

      const weakTopics: string[] = [];
      const updatedMastery = [];
      for (const [slug, counts] of topicBuckets.entries()) {
        if (counts.wrong > 0 && counts.ok / (counts.ok + counts.wrong) < 0.75) weakTopics.push(slug);
        const [mRow] = await db.insert(qgTopicMastery).values({
          studentId, topicSlug: slug, correct: counts.ok, wrong: counts.wrong, attempts: counts.ok + counts.wrong,
        }).onConflictDoUpdate({
          target: [qgTopicMastery.studentId, qgTopicMastery.topicSlug],
          set: {
            correct: sql`${qgTopicMastery.correct} + ${counts.ok}`,
            wrong: sql`${qgTopicMastery.wrong} + ${counts.wrong}`,
            attempts: sql`${qgTopicMastery.attempts} + ${counts.ok + counts.wrong}`,
            lastPracticed: new Date(),
          },
        }).returning();
        if (mRow) updatedMastery.push(mRow);
      }

      // Update player profile: Empire resources, Daily challenge, Adventure stage/stars, Unlocked Avatars
      const profile = await ensureProfile(studentId);
      const today = localDate();
      const sameDay = profile.dailyChallengeDate === today;
      const nextDaily = accuracy >= 70 ? (sameDay ? profile.dailyChallengeCount + 1 : 1) : (sameDay ? profile.dailyChallengeCount : 0);
      const hitDailyGoal = nextDaily === settings.dailyGoalGames && (!sameDay || profile.dailyChallengeCount < settings.dailyGoalGames);
      if (hitDailyGoal) xpEarned += settings.xpConsistencyBonus;

      const scrollsGain = Math.max(5, Math.round(correctCount * 3));
      const goldGain = Math.max(8, Math.round(xpEarned * 0.6));
      const gemsGain = accuracy >= 90 ? 5 : accuracy >= 75 ? 2 : 1;
      const nextRes = {
        scrolls: (profile.empireResources?.scrolls ?? 0) + scrollsGain + (hitDailyGoal ? 15 : 0),
        gold: (profile.empireResources?.gold ?? 0) + goldGain + (hitDailyGoal ? 25 : 0),
        gems: (profile.empireResources?.gems ?? 0) + gemsGain + (hitDailyGoal ? 4 : 0),
      };

      const nextPoints = stu.points + xpEarned;
      const unlockedAvatars = [...new Set([
        ...(profile.unlockedAvatars ?? ["lantern", "compass"]),
        ...QG_AVATARS.filter((a) => nextPoints >= a.minXp).map((a) => a.id),
      ])];

      let adventureStage = profile.adventureStage;
      const adventureStars = { ...(profile.adventureStars ?? {}) };
      if (body.adventureStage) {
        const stg = Number(body.adventureStage);
        const stars = accuracy >= 90 ? 3 : accuracy >= 75 ? 2 : accuracy >= 60 ? 1 : 0;
        if (stars > (adventureStars[String(stg)] ?? 0)) adventureStars[String(stg)] = stars;
        if (stars >= 1 && stg >= adventureStage && stg < 6) adventureStage = stg + 1;
      }

      const [updatedProfile] = await db.update(qgPlayerProfiles).set({
        empireResources: nextRes,
        unlockedAvatars,
        adventureStage,
        adventureStars,
        dailyChallengeDate: today,
        dailyChallengeCount: nextDaily,
        updatedAt: new Date(),
      }).where(eq(qgPlayerProfiles.studentId, studentId)).returning();

      // Update student XP & streak
      const [updatedStudent] = await db.update(students).set({
        points: sql`${students.points} + ${xpEarned}`,
        streak: sql`CASE WHEN ${students.lastActive} = ${today} THEN ${students.streak} WHEN ${students.lastActive} = ${localDate(-1)} THEN ${students.streak} + 1 ELSE 1 END`,
        lastActive: today,
      }).where(eq(students.id, studentId)).returning();

      // If Hifz or Morajaa game, credit daily goal revision & memorization mastery gently
      if ((category === "hifz" || category === "morajaa") && correctCount > 0) {
        const [goal] = await db.select().from(dailyGoals).where(and(eq(dailyGoals.studentId, studentId), eq(dailyGoals.date, today))).limit(1);
        if (goal) {
          await db.update(dailyGoals).set({
            revisedCompleted: sql`${dailyGoals.revisedCompleted} + ${Math.min(correctCount, 6)}`,
          }).where(eq(dailyGoals.id, goal.id));
        }
        if (category === "morajaa" && accuracy >= 75) {
          const studentMems = await db.select().from(memorizations).where(eq(memorizations.studentId, studentId));
          const weakest = studentMems.sort((a, b) => a.mastery - b.mastery)[0];
          if (weakest) {
            await db.update(memorizations).set({
              mastery: Math.min(100, weakest.mastery + 4),
              lastRecited: today,
            }).where(eq(memorizations.id, weakest.id));
          }
        }
      }

      // Grant milestone achievements
      const newBadges: (typeof achievements.$inferSelect)[] = [];
      const grant = async (title: string, description: string, pts: number) => {
        const dup = await db.select({ id: achievements.id }).from(achievements).where(and(eq(achievements.studentId, studentId), eq(achievements.title, title))).limit(1);
        if (dup.length) return;
        const [b] = await db.insert(achievements).values({ studentId, title, type: "game", description, points: pts }).returning();
        if (b) newBadges.push(b);
      };
      if (accuracy === 100 && questionsTotal >= 5) await grant("Tajweed Precision Star", `Achieved 100% accuracy in ${gameKey}.`, 30);
      if (improved) await grant("Steady Improver", `Improved accuracy by 10%+ on ${topicSlug}.`, 25);
      if (Number(body.adventureStage) === 6 && accuracy >= 60) {
        await grant("Quran Adventure Champion", "Completed all 6 Quran Adventure realms uniting Tajweed, Hifz, and Morajaa.", 75);
      }
      if (hitDailyGoal) {
        await grant("Daily Quran Gamer", `Completed ${settings.dailyGoalGames} learning games in one day.`, 35);
        if (stu.parentId) {
          await db.insert(notifications).values({
            userId: stu.parentId, studentId, type: "milestone",
            title: "Daily Quran Games goal reached",
            body: `${stu.name} completed ${settings.dailyGoalGames} learning games today (${accuracy}% accuracy) and earned +${xpEarned} XP.`,
          });
        }
      }

      const [session] = await db.insert(qgSessions).values({
        studentId, gameKey, customGameId, category, topicSlug, difficulty,
        questionsTotal, correctCount, accuracy, avgResponseMs, durationSec, score, xpEarned, weakTopics, details,
      }).returning();

      return Response.json({
        session,
        profile: updatedProfile,
        student: updatedStudent,
        mastery: updatedMastery,
        achievements: newBadges,
        resourcesGained: { scrolls: scrollsGain, gold: goldGain, gems: gemsGain },
      });
    }

    // ───────── 2. Update Player Profile (Avatar, Empire Build/Decor, Flashcard SRS) ─────────
    if (action === "update-profile") {
      const studentId = Number(body.studentId);
      const stu = await canActForStudent(user, studentId);
      if (!stu) return fail("Forbidden", 403);
      const profile = await ensureProfile(studentId);
      const sub = String(body.subAction ?? "");

      if (sub === "avatar") {
        const avatarId = String(body.avatarId ?? "lantern");
        const unlocked = profile.unlockedAvatars ?? ["lantern", "compass"];
        if (!unlocked.includes(avatarId)) return fail("Earn more XP to unlock this avatar.");
        const [updated] = await db.update(qgPlayerProfiles).set({ avatarId, updatedAt: new Date() }).where(eq(qgPlayerProfiles.studentId, studentId)).returning();
        return Response.json({ profile: updated });
      }

      if (sub === "upgrade-building") {
        const buildingId = String(body.buildingId ?? "");
        const def = EMPIRE_BUILDINGS.find((b) => b.id === buildingId);
        if (!def) return fail("Unknown building.");
        const currentLvl = profile.empireBuildings?.[buildingId] ?? 0;
        if (currentLvl >= def.maxLevel) return fail("Building is already at maximum level.");
        const mult = currentLvl + 1;
        const cost = { scrolls: def.baseCost.scrolls * mult, gold: def.baseCost.gold * mult, gems: def.baseCost.gems * mult };
        const res = profile.empireResources ?? { scrolls: 0, gold: 0, gems: 0 };
        if (res.scrolls < cost.scrolls || res.gold < cost.gold || res.gems < cost.gems) {
          return fail("Not enough learning resources yet. Play games or complete Morajaa to earn more!");
        }
        const [updated] = await db.update(qgPlayerProfiles).set({
          empireResources: { scrolls: res.scrolls - cost.scrolls, gold: res.gold - cost.gold, gems: res.gems - cost.gems },
          empireBuildings: { ...(profile.empireBuildings ?? {}), [buildingId]: currentLvl + 1 },
          updatedAt: new Date(),
        }).where(eq(qgPlayerProfiles.studentId, studentId)).returning();
        return Response.json({ profile: updated });
      }

      if (sub === "buy-decoration") {
        const decorId = String(body.decorId ?? "");
        const def = EMPIRE_DECORATIONS.find((d) => d.id === decorId);
        if (!def) return fail("Unknown decoration.");
        const existing = profile.empireDecorations ?? [];
        if (existing.includes(decorId)) return fail("Already unlocked.");
        const res = profile.empireResources ?? { scrolls: 0, gold: 0, gems: 0 };
        if (res.gems < def.costGems) return fail("Need more gems — aim for 75%+ accuracy in games!");
        const [updated] = await db.update(qgPlayerProfiles).set({
          empireResources: { ...res, gems: res.gems - def.costGems },
          empireDecorations: [...existing, decorId],
          updatedAt: new Date(),
        }).where(eq(qgPlayerProfiles.studentId, studentId)).returning();
        return Response.json({ profile: updated });
      }

      if (sub === "flashcard-srs") {
        const cardId = String(body.cardId ?? "");
        const rating = String(body.rating ?? "hard"); // again | hard | mastered
        const current = profile.flashcardSrs?.[cardId] ?? { box: 1, nextDue: localDate(), mastered: false };
        const nextBox = rating === "mastered" ? Math.min(4, current.box + 1) : rating === "hard" ? Math.max(1, current.box) : 1;
        const offsetDays = nextBox === 1 ? 0 : nextBox === 2 ? 2 : nextBox === 3 ? 5 : 14;
        const nextSrs = {
          ...(profile.flashcardSrs ?? {}),
          [cardId]: { box: nextBox, nextDue: localDate(offsetDays), mastered: rating === "mastered" && nextBox >= 2 },
        };
        const [updated] = await db.update(qgPlayerProfiles).set({ flashcardSrs: nextSrs, updatedAt: new Date() }).where(eq(qgPlayerProfiles.studentId, studentId)).returning();
        return Response.json({ profile: updated });
      }

      if (sub === "claim-weekly-empire") {
        const challengeKey = String(body.challengeKey ?? "");
        const weekTag = `weekly:${challengeKey}:${localDate().slice(0, 7)}`;
        const existingDecors = profile.empireDecorations ?? [];
        if (existingDecors.includes(weekTag)) return fail("You already claimed this challenge reward.");
        const res = profile.empireResources ?? { scrolls: 0, gold: 0, gems: 0 };
        const reward = { scrolls: 25, gold: 40, gems: 6 };
        const [updated] = await db.update(qgPlayerProfiles).set({
          empireResources: { scrolls: res.scrolls + reward.scrolls, gold: res.gold + reward.gold, gems: res.gems + reward.gems },
          empireDecorations: [...existingDecors, weekTag],
          updatedAt: new Date(),
        }).where(eq(qgPlayerProfiles.studentId, studentId)).returning();
        return Response.json({ profile: updated, reward });
      }

      return fail("Unknown profile update.");
    }

    // ───────── Staff / Admin Actions Below ─────────
    if (!isStaff(user)) return fail("Only teachers and administrators can perform this action.", 403);

    // 3. AI Game Studio Generation
    if (action === "ai-generate") {
      if (user.role === "teacher" && !settings.teacherCanUseAi) return fail("AI game generation is currently disabled for teachers by the administrator.", 403);
      const prompt = String(body.prompt ?? "").trim();
      if (prompt.length < 4) return fail("Please describe the game you want to generate.");
      const bank = await db.select().from(qgQuestions).where(eq(qgQuestions.verified, true));
      const generated = buildVerifiedStudioGame(prompt, bank, {
        language: body.language ? (String(body.language) as "en" | "fr" | "ar") : undefined,
        templateId: body.templateId ? String(body.templateId) : undefined,
        difficulty: body.difficulty ? Number(body.difficulty) : undefined,
        questionCount: body.questionCount ? Number(body.questionCount) : undefined,
        ageGroup: body.ageGroup ? String(body.ageGroup) : undefined,
      });
      const aiMeta = await tryAiStudioMetadata(prompt, generated.language);
      const merged = {
        ...generated,
        title: aiMeta.title ? String(aiMeta.title).slice(0, 80) : generated.title,
        description: aiMeta.description ? String(aiMeta.description).slice(0, 260) : generated.description,
        instructions: aiMeta.instructions ? String(aiMeta.instructions).slice(0, 300) : generated.instructions,
        scoringRules: aiMeta.scoringRules ? String(aiMeta.scoringRules).slice(0, 300) : generated.scoringRules,
      };
      return Response.json({
        draft: merged,
        usedLiveAi: !aiMeta.error,
        aiNote: aiMeta.error ?? "Enhanced with AI metadata + verified Quran & Tajweed question bank.",
      });
    }

    // 4. Regenerate Single Question or Translate Studio Game from Verified Bank
    if (action === "ai-regen-question") {
      const topicSlugs = Array.isArray(body.topicSlugs) ? body.topicSlugs.map(String) : [];
      const exclude = new Set(Array.isArray(body.excludePrompts) ? body.excludePrompts.map(String) : []);
      const lang = (["en", "fr", "ar"].includes(String(body.language)) ? String(body.language) : "en") as "en" | "fr" | "ar";
      const bank = await db.select().from(qgQuestions).where(eq(qgQuestions.verified, true));
      const pool = bank.filter((q) => (!topicSlugs.length || topicSlugs.includes(q.topicSlug)));
      const fresh = pool.filter((q) => !exclude.has(lang === "ar" ? q.promptAr : lang === "fr" ? q.promptFr : q.promptEn));
      const pick = (fresh.length ? fresh : pool.length ? pool : bank)[Math.floor(Math.random() * (fresh.length || pool.length || bank.length))];
      if (!pick) return fail("No verified questions available.");
      const q: QgStudioQuestion = {
        id: `q-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        topicSlug: pick.topicSlug,
        difficulty: Number(body.difficulty) || pick.difficulty,
        prompt: lang === "ar" ? pick.promptAr : lang === "fr" ? pick.promptFr : pick.promptEn,
        quranicText: pick.quranicText ?? undefined,
        surahRef: pick.surahRef ?? undefined,
        globalAyah: pick.globalAyah ?? null,
        options: pick.options.map((o) => (lang === "ar" ? o.ar : lang === "fr" ? o.fr : o.en)),
        correctIndex: pick.correctIndex,
        explanation: lang === "ar" ? pick.explanationAr : lang === "fr" ? pick.explanationFr : pick.explanationEn,
      };
      return Response.json({ question: q });
    }

    if (action === "ai-translate") {
      const targetLang = (["en", "fr", "ar"].includes(String(body.language)) ? String(body.language) : "fr") as "en" | "fr" | "ar";
      const topicSlugs = Array.isArray(body.topicSlugs) ? body.topicSlugs.map(String) : ["noon-sakinah"];
      const count = Math.max(4, Math.min(20, Number(body.questionCount) || 8));
      const bank = await db.select().from(qgQuestions).where(eq(qgQuestions.verified, true));
      const translated = buildVerifiedStudioGame(String(body.prompt || topicSlugs.join(" ")), bank, {
        language: targetLang,
        templateId: body.templateId ? String(body.templateId) : undefined,
        difficulty: Number(body.difficulty) || 2,
        questionCount: count,
        ageGroup: String(body.ageGroup || "9-12"),
        topicSlugs,
      });
      return Response.json({ draft: translated });
    }

    // 5. Custom Game CRUD + Approval Workflow
    if (action === "game-save") {
      if (user.role === "teacher" && !settings.teacherCanCreate) return fail("Game creation is restricted by administrator settings.", 403);
      const title = String(body.title ?? "").trim().slice(0, 90);
      if (!title) return fail("A game title is required.");
      const questions = (Array.isArray(body.questions) ? body.questions : []) as QgStudioQuestion[];
      if (questions.length < 1) return fail("Add at least one question before saving.");
      const source = ["template", "manual", "ai"].includes(String(body.source)) ? String(body.source) : "manual";
      const requestedStatus = String(body.status ?? "draft");
      // Never auto-publish AI games without approval unless admin explicitly approves
      let status = ["draft", "pending", "published", "archived"].includes(requestedStatus) ? requestedStatus : "draft";
      if (status === "published" && user.role !== "admin" && (!settings.teacherCanPublish || source === "ai")) {
        status = "pending";
      }
      const values = {
        title,
        description: String(body.description ?? "").slice(0, 400),
        templateId: String(body.templateId ?? "quick-fire"),
        category: String(body.category ?? "tajweed"),
        topicSlugs: Array.isArray(body.topicSlugs) ? body.topicSlugs.map(String) : ["noon-sakinah"],
        ageGroup: String(body.ageGroup ?? "9-12"),
        durationMin: Math.max(2, Math.min(60, Number(body.durationMin) || 10)),
        rewardXp: Math.max(10, Math.min(300, Number(body.rewardXp) || 50)),
        difficulty: Math.max(1, Math.min(3, Number(body.difficulty) || 2)),
        maxParticipants: Math.max(1, Math.min(200, Number(body.maxParticipants) || 30)),
        teamMode: Boolean(body.teamMode),
        language: ["en", "fr", "ar"].includes(String(body.language)) ? String(body.language) : "en",
        instructions: String(body.instructions ?? "").slice(0, 400),
        scoringRules: String(body.scoringRules ?? "").slice(0, 400),
        aiPrompt: body.aiPrompt ? String(body.aiPrompt).slice(0, 600) : null,
        questions,
        source,
        status,
        isTemplate: Boolean(body.isTemplate),
        approvedBy: status === "published" ? user.id : null,
        approvedAt: status === "published" ? new Date() : null,
      };
      if (body.id) {
        const [updated] = await db.update(qgCustomGames).set(values).where(eq(qgCustomGames.id, Number(body.id))).returning();
        if (!updated) return fail("Game not found.", 404);
        return Response.json({ game: updated });
      }
      const [created] = await db.insert(qgCustomGames).values({ ...values, createdBy: user.id }).returning();
      return Response.json({ game: created }, { status: 201 });
    }

    if (action === "game-status") {
      const id = Number(body.id);
      const status = String(body.status ?? "draft");
      if (!["draft", "pending", "published", "archived"].includes(status)) return fail("Invalid status.");
      if (status === "published" && user.role !== "admin" && !settings.teacherCanPublish) {
        return fail("Only an administrator (or authorized teacher) can approve and publish games.", 403);
      }
      const [updated] = await db.update(qgCustomGames).set({
        status,
        approvedBy: status === "published" ? user.id : null,
        approvedAt: status === "published" ? new Date() : null,
      }).where(eq(qgCustomGames.id, id)).returning();
      return updated ? Response.json({ game: updated }) : fail("Game not found.", 404);
    }

    if (action === "game-duplicate") {
      const [orig] = await db.select().from(qgCustomGames).where(eq(qgCustomGames.id, Number(body.id))).limit(1);
      if (!orig) return fail("Game not found.", 404);
      const [copy] = await db.insert(qgCustomGames).values({
        title: `${orig.title} (Copy)`.slice(0, 90),
        description: orig.description, templateId: orig.templateId, category: orig.category,
        topicSlugs: orig.topicSlugs, ageGroup: orig.ageGroup, durationMin: orig.durationMin,
        rewardXp: orig.rewardXp, difficulty: orig.difficulty, maxParticipants: orig.maxParticipants,
        teamMode: orig.teamMode, language: orig.language, instructions: orig.instructions,
        scoringRules: orig.scoringRules, aiPrompt: orig.aiPrompt, questions: orig.questions,
        source: "template", status: "draft", isTemplate: orig.isTemplate, createdBy: user.id,
      }).returning();
      return Response.json({ game: copy }, { status: 201 });
    }

    if (action === "game-delete") {
      const id = Number(body.id);
      await db.delete(qgCustomGames).where(eq(qgCustomGames.id, id));
      return Response.json({ ok: true, id });
    }

    // 6. Teacher Assignments + Parent Notification
    if (action === "assign-save") {
      const studentId = body.studentId ? Number(body.studentId) : null;
      const classId = body.classId ? Number(body.classId) : null;
      if (!studentId && !classId) return fail("Select a student or class.");
      const [row] = await db.insert(qgAssignments).values({
        studentId, classId,
        gameKey: String(body.gameKey ?? "quick-fire"),
        customGameId: body.customGameId ? Number(body.customGameId) : null,
        topicSlug: body.topicSlug ? String(body.topicSlug) : null,
        difficulty: Math.max(1, Math.min(3, Number(body.difficulty) || 1)),
        mode: body.mode === "async_competition" ? "async_competition" : "homework",
        dueDate: body.dueDate ? String(body.dueDate) : null,
        note: body.note ? String(body.note).slice(0, 300) : null,
        assignedBy: user.id,
      }).returning();
      const targets = await db.select().from(students).where(studentId ? eq(students.id, studentId) : eq(students.classId, classId!));
      const parentTargets = targets.filter((s) => s.parentId);
      if (parentTargets.length) {
        await db.insert(notifications).values(parentTargets.map((s) => ({
          userId: s.parentId!, studentId: s.id, type: "daily",
          title: row.mode === "async_competition" ? "New Quran Games Class Competition" : "New Quran Game Assigned",
          body: `${user.name} assigned "${row.gameKey}" for ${s.name}${row.dueDate ? ` (due ${row.dueDate})` : ""}.`,
        })));
      }
      return Response.json({ assignment: row }, { status: 201 });
    }

    if (action === "assign-delete") {
      await db.delete(qgAssignments).where(eq(qgAssignments.id, Number(body.id)));
      return Response.json({ ok: true });
    }

    if (action === "assign-remind") {
      const assignmentId = Number(body.id);
      const [row] = await db.select().from(qgAssignments).where(eq(qgAssignments.id, assignmentId)).limit(1);
      if (!row) return fail("Assignment not found.", 404);
      const targets = await db.select().from(students).where(row.studentId ? eq(students.id, row.studentId) : eq(students.classId, row.classId!));
      const allSessions = await db.select().from(qgSessions);
      const incompleteParents = targets.filter((s) => {
        if (!s.parentId) return false;
        return !allSessions.some((sess) => sess.studentId === s.id && sess.gameKey === row.gameKey && sess.createdAt >= row.createdAt);
      });
      if (!incompleteParents.length) return Response.json({ reminded: 0, message: "All linked students have already completed this assignment." });
      await db.insert(notifications).values(incompleteParents.map((s) => ({
        userId: s.parentId!, studentId: s.id, type: "reminder",
        title: "Reminder: Assigned Quran Game Pending",
        body: `${s.name} has not yet completed "${row.gameKey.replace(/-/g, " ")}"${row.dueDate ? ` (due ${row.dueDate})` : ""}. Encourage a short 5-minute session at home!`,
      })));
      return Response.json({ reminded: incompleteParents.length });
    }

    // 7. Teacher Special Achievement Award
    if (action === "award-badge") {
      const studentId = Number(body.studentId);
      const title = String(body.title ?? "").trim().slice(0, 70);
      const description = String(body.description ?? "Awarded by your teacher for effort and accuracy.").slice(0, 200);
      const points = Math.max(10, Math.min(500, Number(body.points) || 50));
      if (!studentId || !title) return fail("Student and badge title are required.");
      const [stu] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
      if (!stu) return fail("Student not found.", 404);
      const [badge] = await db.insert(achievements).values({ studentId, title, type: "game", description, points }).returning();
      const [updatedStudent] = await db.update(students).set({ points: sql`${students.points} + ${points}` }).where(eq(students.id, studentId)).returning();
      if (stu.parentId) {
        await db.insert(notifications).values({
          userId: stu.parentId, studentId, type: "milestone",
          title: `Special Achievement: ${title}`,
          body: `${user.name} awarded ${stu.name} "${title}" (+${points} XP): ${description}`,
        });
      }
      return Response.json({ achievement: badge, student: updatedStudent }, { status: 201 });
    }

    // 8. Question Bank CRUD (Teacher & Admin)
    if (action === "question-save") {
      const promptEn = String(body.promptEn ?? "").trim();
      if (!promptEn) return fail("Question prompt is required.");
      const options = Array.isArray(body.options) ? body.options as { en: string; fr: string; ar: string }[] : [];
      if (options.length < 2) return fail("Provide at least 2 answer choices.");
      const vals = {
        topicSlug: String(body.topicSlug ?? "noon-sakinah"),
        category: String(body.category ?? "tajweed"),
        difficulty: Math.max(1, Math.min(3, Number(body.difficulty) || 1)),
        ageGroup: String(body.ageGroup ?? "6-18"),
        promptEn,
        promptFr: String(body.promptFr || promptEn),
        promptAr: String(body.promptAr || promptEn),
        quranicText: body.quranicText ? String(body.quranicText) : null,
        surahRef: body.surahRef ? String(body.surahRef) : null,
        globalAyah: body.globalAyah ? Number(body.globalAyah) : null,
        options,
        correctIndex: Math.max(0, Math.min(options.length - 1, Number(body.correctIndex) || 0)),
        explanationEn: String(body.explanationEn ?? "Verified Tajweed rule."),
        explanationFr: String(body.explanationFr || body.explanationEn || "Règle vérifiée."),
        explanationAr: String(body.explanationAr || body.explanationEn || "حكم تجويدي معتمد."),
        verified: user.role === "admin" ? Boolean(body.verified ?? true) : false,
        approvedBy: user.role === "admin" ? user.id : null,
      };
      if (body.id) {
        const [updated] = await db.update(qgQuestions).set(vals).where(eq(qgQuestions.id, Number(body.id))).returning();
        return Response.json({ question: updated });
      }
      const [created] = await db.insert(qgQuestions).values({ ...vals, createdBy: user.id }).returning();
      return Response.json({ question: created }, { status: 201 });
    }

    if (action === "question-delete") {
      await db.delete(qgQuestions).where(eq(qgQuestions.id, Number(body.id)));
      return Response.json({ ok: true });
    }

    // 9. Admin-only: Topics & Settings
    if (action === "topic-save") {
      if (user.role !== "admin") return fail("Only administrators can manage Tajweed curriculum topics.", 403);
      const titleEn = String(body.titleEn ?? "").trim();
      const slug = String(body.slug ?? titleEn.toLowerCase().replace(/[^a-z0-9]+/g, "-")).replace(/^-|-$/g, "");
      if (!titleEn || !slug) return fail("Topic title and slug are required.");
      const vals = {
        slug,
        category: String(body.category ?? "tajweed"),
        titleEn,
        titleFr: String(body.titleFr || titleEn),
        titleAr: String(body.titleAr || titleEn),
        summaryEn: String(body.summaryEn ?? ""),
        summaryFr: String(body.summaryFr || body.summaryEn || ""),
        summaryAr: String(body.summaryAr || body.summaryEn || ""),
        subtopics: Array.isArray(body.subtopics) ? body.subtopics.map(String).filter(Boolean) : [],
        letters: Array.isArray(body.letters) ? body.letters.map(String).filter(Boolean) : [],
        sortOrder: Number(body.sortOrder) || 10,
        active: body.active !== false,
      };
      if (body.id) {
        const [updated] = await db.update(qgTopics).set(vals).where(eq(qgTopics.id, Number(body.id))).returning();
        return Response.json({ topic: updated });
      }
      const [created] = await db.insert(qgTopics).values(vals).returning();
      return Response.json({ topic: created }, { status: 201 });
    }

    if (action === "topic-delete") {
      if (user.role !== "admin") return fail("Admin only.", 403);
      await db.delete(qgTopics).where(eq(qgTopics.id, Number(body.id)));
      return Response.json({ ok: true });
    }

    if (action === "settings-save") {
      if (user.role !== "admin") return fail("Only administrators can modify platform settings.", 403);
      const [updated] = await db.update(qgSettings).set({
        xpPerCorrect: Math.max(1, Math.min(100, Number(body.xpPerCorrect) || 10)),
        xpCompletionBonus: Math.max(0, Math.min(200, Number(body.xpCompletionBonus) || 20)),
        xpConsistencyBonus: Math.max(0, Math.min(200, Number(body.xpConsistencyBonus) || 25)),
        xpImprovementBonus: Math.max(0, Math.min(200, Number(body.xpImprovementBonus) || 15)),
        dailyGoalGames: Math.max(1, Math.min(10, Number(body.dailyGoalGames) || 3)),
        teacherCanCreate: Boolean(body.teacherCanCreate),
        teacherCanUseAi: Boolean(body.teacherCanUseAi),
        teacherCanPublish: Boolean(body.teacherCanPublish),
        teacherCanHostLive: Boolean(body.teacherCanHostLive),
        enabledCategories: Array.isArray(body.enabledCategories) ? body.enabledCategories.map(String) : settings.enabledCategories,
        updatedAt: new Date(),
      }).where(eq(qgSettings.id, 1)).returning();
      return Response.json({ settings: updated });
    }

    return fail("Unknown action.");
  } catch (err) {
    console.error(`Quran Games API error (${action}):`, err);
    return fail("Something went wrong processing this request.", 500);
  }
}
