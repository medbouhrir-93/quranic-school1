import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  qgAssignments, qgCustomGames, qgLiveRooms, qgPlayerProfiles, qgQuestions, qgSessions, qgSettings,
  qgTopicMastery, qgTopics, students, users,
} from "@/db/schema";
import { SEED_QUESTIONS, SEED_TOPICS } from "@/lib/qg-curriculum";
import { buildChildQuestions } from "@/lib/qg-bank-generated";
import { buildVerifiedStudioGame } from "@/lib/qg-hifz";
import { localDate } from "@/lib/planner";

let qgSeedPromise: Promise<void> | null = null;

export function ensureQgSeeded() {
  if (!qgSeedPromise) {
    qgSeedPromise = seedQg().catch((err) => {
      qgSeedPromise = null;
      throw err;
    });
  }
  return qgSeedPromise;
}

async function seedQg() {
  // 1. Settings singleton
  const existingSettings = await db.select({ id: qgSettings.id }).from(qgSettings).where(eq(qgSettings.id, 1)).limit(1);
  if (!existingSettings.length) {
    await db.insert(qgSettings).values({ id: 1 }).onConflictDoNothing();
  }

  // 2. Tajweed & Quranic curriculum topics
  const existingTopics = await db.select({ id: qgTopics.id }).from(qgTopics).limit(1);
  if (!existingTopics.length) {
    await db.insert(qgTopics).values(SEED_TOPICS).onConflictDoNothing();
  }

  // 3. Centralized verified question bank
  const existingQuestions = await db.select({ id: qgQuestions.id }).from(qgQuestions).limit(1);
  if (!existingQuestions.length) {
    const admin = (await db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1))[0];
    await db.insert(qgQuestions).values(
      SEED_QUESTIONS.map((q) => ({
        ...q,
        quranicText: q.quranicText ?? null,
        surahRef: q.surahRef ?? null,
        globalAyah: q.globalAyah ?? null,
        meta: q.meta ?? {},
        verified: true,
        createdBy: admin?.id ?? null,
        approvedBy: admin?.id ?? null,
      })),
    );
  }

  // 3 bis. Banque enfant générée (Otrojah) — ajout idempotent.
  //
  // Insérée seulement si elle manque, et toujours `verified: false` : le moteur
  // de jeu filtre sur `verified`, donc aucun enfant ne la voit avant relecture.
  // C'est la même politique que la banque adulte, avec le même moteur de calcul.
  const generated = buildChildQuestions();
  if (generated.length) {
    // V5-6.8 : les libellés de cette banque ont été corrigés (arabe sans mot
    // latin, chiffres arabo-indiens, lettre nommée). La version est donc portée
    // par `meta.source` : `generated@5.6.8`.
    //
    // Ancien comportement : « insérer seulement si la banque manque », ce qui
    // aurait laissé pour toujours les textes fautifs sur une installation déjà
    // semée. On remplace donc les lignes GÉNÉRÉES et NON VÉRIFIÉES d'une version
    // antérieure : elles ne sont jamais montrées à un enfant (`verified: false`)
    // et aucune table ne les référence — c'est vérifié, pas supposé.
    const VERSION_TAG = "generated@5.6.8";
    const alreadyCurrent = await db
      .select({ id: qgQuestions.id })
      .from(qgQuestions)
      .where(sql`${qgQuestions.meta}->>'source' = ${VERSION_TAG}`)
      .limit(1);

    if (!alreadyCurrent.length) {
      await db.delete(qgQuestions).where(
        sql`${qgQuestions.meta}->>'source' LIKE 'generated@%' AND ${qgQuestions.verified} = false`,
      );
      await db.insert(qgQuestions).values(
        generated.map((q) => ({
          ...q,
          quranicText: q.quranicText ?? null,
          surahRef: q.surahRef ?? null,
          globalAyah: q.globalAyah ?? null,
          meta: q.meta ?? {},
          verified: false,
          createdBy: null,
          approvedBy: null,
        })),
      ).onConflictDoNothing();
    }
  }

  // 4. Seed demo profiles, sessions, custom games & assignments once
  const existingProfiles = await db.select({ id: qgPlayerProfiles.id }).from(qgPlayerProfiles).limit(1);
  if (existingProfiles.length) return;

  const allStudents = await db.select().from(students);
  const allUsers = await db.select().from(users);
  const admin = allUsers.find((u) => u.role === "admin");
  const teacher = allUsers.find((u) => u.role === "teacher");
  const dbQuestions = await db.select().from(qgQuestions);

  if (allStudents.length) {
    await db.insert(qgPlayerProfiles).values(
      allStudents.map((s, idx) => ({
        studentId: s.id,
        avatarId: ["lantern", "compass", "quill", "astrolabe", "olive", "falcon"][idx % 6],
        unlockedAvatars: idx < 4 ? ["lantern", "compass", "quill"] : ["lantern", "compass"],
        empireResources: { scrolls: 55 + idx * 12, gold: 80 + idx * 15, gems: 14 + idx * 3 },
        empireBuildings: { library: idx % 3 === 0 ? 2 : 1, garden: 1, courtyard: idx % 2 === 0 ? 1 : 0 },
        empireDecorations: idx % 2 === 0 ? ["palm-grove"] : [],
        adventureStage: Math.min(4, (idx % 3) + 1),
        adventureStars: { "1": 3, ...(idx % 2 === 0 ? { "2": 2 } : {}) },
        dailyChallengeDate: localDate(),
        dailyChallengeCount: idx % 3,
      })),
    ).onConflictDoNothing();

    // Realistic demo game sessions & topic mastery across top students
    const demoRuns = [
      { sIdx: 0, gameKey: "spin-wheel", cat: "tajweed", topic: "noon-sakinah", diff: 2, total: 8, ok: 7, ms: 4200, xp: 85, daysAgo: 0 },
      { sIdx: 0, gameKey: "madd-measure", cat: "tajweed", topic: "madd", diff: 2, total: 6, ok: 4, ms: 5100, xp: 60, daysAgo: 1 },
      { sIdx: 0, gameKey: "morajaa-challenge", cat: "morajaa", topic: "morajaa-fluency", diff: 2, total: 6, ok: 5, ms: 4800, xp: 75, daysAgo: 2 },
      { sIdx: 1, gameKey: "qalqalah-sort", cat: "tajweed", topic: "qalqalah", diff: 1, total: 8, ok: 7, ms: 3900, xp: 75, daysAgo: 0 },
      { sIdx: 1, gameKey: "birds", cat: "tajweed", topic: "ghunnah", diff: 1, total: 6, ok: 5, ms: 3500, xp: 65, daysAgo: 1 },
      { sIdx: 2, gameKey: "letters-reading", cat: "letters", topic: "makharij", diff: 1, total: 6, ok: 5, ms: 4600, xp: 60, daysAgo: 0 },
      { sIdx: 3, gameKey: "millionaire", cat: "tajweed", topic: "madd", diff: 3, total: 10, ok: 9, ms: 3800, xp: 110, daysAgo: 0 },
      { sIdx: 3, gameKey: "maze", cat: "tajweed", topic: "tafkheem", diff: 2, total: 6, ok: 6, ms: 4100, xp: 85, daysAgo: 2 },
      { sIdx: 5, gameKey: "brick-breaker", cat: "tajweed", topic: "sifaat", diff: 3, total: 8, ok: 8, ms: 3200, xp: 100, daysAgo: 1 },
      { sIdx: 7, gameKey: "turbo", cat: "classroom", topic: "meem-sakinah", diff: 2, total: 8, ok: 6, ms: 4400, xp: 70, daysAgo: 1 },
    ];

    for (const run of demoRuns) {
      const stu = allStudents[run.sIdx];
      if (!stu) continue;
      const acc = Math.round((run.ok / run.total) * 100);
      await db.insert(qgSessions).values({
        studentId: stu.id,
        gameKey: run.gameKey,
        category: run.cat,
        topicSlug: run.topic,
        difficulty: run.diff,
        questionsTotal: run.total,
        correctCount: run.ok,
        accuracy: acc,
        avgResponseMs: run.ms,
        durationSec: Math.round((run.total * run.ms) / 1000) + 18,
        score: run.ok * 100 + (acc >= 80 ? 150 : 0),
        xpEarned: run.xp,
        weakTopics: acc < 75 ? [run.topic] : [],
        createdAt: new Date(Date.now() - run.daysAgo * 86400000),
      });
      await db.insert(qgTopicMastery).values({
        studentId: stu.id,
        topicSlug: run.topic,
        correct: run.ok,
        wrong: run.total - run.ok,
        attempts: run.total,
      }).onConflictDoNothing();
    }

    // Extra mastery variety for Ibrahim (student 1) so analytics & AI recommendations shine immediately
    const ibrahim = allStudents[0];
    if (ibrahim) {
      const extraMastery = [
        { topicSlug: "qalqalah", correct: 9, wrong: 1, attempts: 10 },
        { topicSlug: "meem-sakinah", correct: 5, wrong: 4, attempts: 9 },
        { topicSlug: "ghunnah", correct: 7, wrong: 1, attempts: 8 },
        { topicSlug: "tafkheem", correct: 4, wrong: 4, attempts: 8 },
      ];
      for (const m of extraMastery) {
        await db.insert(qgTopicMastery).values({ studentId: ibrahim.id, ...m }).onConflictDoNothing();
      }
    }
  }

  // 5. Custom & AI Studio games (published + pending approval)
  const sampleGame1 = buildVerifiedStudioGame(
    "Create a 10-minute classroom competition for students aged 9-12 about Madd, Ghunnah, and Qalqalah. Include 8 questions, three difficulty levels, Quranic examples, and explanations.",
    dbQuestions,
    { templateId: "quick-fire", questionCount: 8, language: "en" },
  );
  const sampleGame2 = buildVerifiedStudioGame(
    "Jeu de roue Tajwid sur Nûn Sâkinah et Mîm Sâkinah avec 6 questions, niveau débutant.",
    dbQuestions,
    { templateId: "spin-wheel", questionCount: 6, language: "fr" },
  );
  const samplePending = buildVerifiedStudioGame(
    "Create a 15-minute team challenge on Tafkheem, Sifaat, and Waqf for ages 12-16 with 8 questions.",
    dbQuestions,
    { templateId: "millionaire", questionCount: 8, language: "en" },
  );

  const insertedGames = await db.insert(qgCustomGames).values([
    {
      ...sampleGame1,
      title: "Madd, Ghunnah & Qalqalah Cup",
      source: "ai",
      status: "published",
      isTemplate: true,
      aiPrompt: "Create a 10-minute classroom competition for students aged 9-12 about Madd, Ghunnah, and Qalqalah.",
      createdBy: teacher?.id ?? admin?.id ?? null,
      approvedBy: admin?.id ?? null,
      approvedAt: new Date(),
    },
    {
      ...sampleGame2,
      title: "Roue Nûn & Mîm Sâkinah",
      source: "template",
      status: "published",
      isTemplate: true,
      createdBy: teacher?.id ?? admin?.id ?? null,
      approvedBy: admin?.id ?? null,
      approvedAt: new Date(),
    },
    {
      ...samplePending,
      title: "Tafkheem & Waqf Mastery (Awaiting Review)",
      source: "ai",
      status: "pending",
      isTemplate: false,
      aiPrompt: "Create a 15-minute team challenge on Tafkheem, Sifaat, and Waqf for ages 12-16.",
      createdBy: teacher?.id ?? null,
    },
  ]).returning({ id: qgCustomGames.id });

  // 6. Demo assignments (homework + async competition)
  if (allStudents.length) {
    await db.insert(qgAssignments).values([
      {
        studentId: allStudents[0].id,
        gameKey: "madd-measure",
        topicSlug: "madd",
        difficulty: 2,
        mode: "homework",
        dueDate: localDate(3),
        note: "Focus on distinguishing Madd Muttasil vs Munfasil (4-5 counts).",
        assignedBy: teacher?.id ?? admin?.id ?? null,
      },
      {
        classId: allStudents[0].classId,
        gameKey: "quick-fire",
        customGameId: insertedGames[0]?.id ?? null,
        topicSlug: "noon-sakinah",
        difficulty: 2,
        mode: "async_competition",
        dueDate: localDate(5),
        note: "Weekly Juz 30 Tajweed Challenge — accuracy counts most!",
        assignedBy: teacher?.id ?? admin?.id ?? null,
      },
    ]);
  }

  // 7. Demo live classroom room ready to join with code NOOR26
  const roomQuestions = sampleGame1.questions.slice(0, 6);
  await db.insert(qgLiveRooms).values({
    code: "NOOR26",
    title: "Friday Tajweed Circle — Madd & Qalqalah",
    hostUserId: teacher?.id ?? admin?.id ?? null,
    classId: allStudents[0]?.classId ?? null,
    mode: "team",
    gameKey: "quick-fire",
    customGameId: insertedGames[0]?.id ?? null,
    topicSlug: "madd",
    status: "lobby",
    currentIndex: 0,
    questions: roomQuestions,
    teams: [
      { id: "emerald", name: "Emerald Lanterns", color: "#0F4C3A" },
      { id: "turquoise", name: "Turquoise Stars", color: "#0D9488" },
      { id: "gold", name: "Golden Quills", color: "#D99B26" },
    ],
    participants: allStudents.slice(0, 3).map((s, idx) => ({
      studentId: s.id,
      name: s.name,
      avatarId: ["lantern", "compass", "quill"][idx],
      teamId: ["emerald", "turquoise", "gold"][idx],
      score: 0,
      correct: 0,
      answered: 0,
      baselineAccuracy: 70,
      answers: {},
      joinedAt: new Date().toISOString(),
    })),
  }).onConflictDoNothing();
}
