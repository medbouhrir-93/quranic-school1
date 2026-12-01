import { surahs, getSurah } from "@/lib/quran";
import { buildRevisionQueue } from "@/lib/planner";
import { SEED_QUESTIONS, QG_GAMES, type QgCategory } from "@/lib/qg-curriculum";
import type { Memory, Revision } from "@/lib/types";
import type { QgStudioQuestion } from "@/db/schema";

export type PlayableQuestion = {
  id: string;
  topicSlug: string;
  category: string;
  difficulty: number;
  prompt: string;
  quranicText?: string;
  surahRef?: string;
  globalAyah?: number | null;
  options: string[];
  correctIndex: number;
  explanation: string;
  audioData?: string | null;
  imageUrl?: string | null;
  meta?: Record<string, string | number>;
};

export function shuffleArr<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Resolves a student's actual memorized Surahs/Ayahs into verified verse entries. */
export function studentMemorizedVerses(memories: Memory[]) {
  const verses: { surahNumber: number; surahName: string; ayahNumber: number; arabic: string; translation: string; globalNumber: number; mastery: number; lapses: number }[] = [];
  const seen = new Set<string>();
  for (const mem of memories) {
    const surah = surahs.find((s) => s.number === mem.surahNumber || s.name === mem.surahName);
    if (!surah) continue;
    for (const ayah of surah.ayahs) {
      if (ayah.number >= mem.fromAyah && ayah.number <= mem.toAyah) {
        const key = `${surah.number}:${ayah.number}`;
        if (seen.has(key)) continue;
        seen.add(key);
        verses.push({
          surahNumber: surah.number, surahName: surah.name, ayahNumber: ayah.number,
          arabic: ayah.arabic, translation: ayah.translation, globalNumber: ayah.globalNumber,
          mastery: mem.mastery, lapses: mem.lapses,
        });
      }
    }
  }
  // Graceful starter fallback if a brand-new student has not logged Hifz yet
  if (verses.length < 4) {
    for (const num of [1, 112, 113, 114, 108]) {
      const s = getSurah(num);
      for (const ayah of s.ayahs) {
        const key = `${s.number}:${ayah.number}`;
        if (seen.has(key)) continue;
        seen.add(key);
        verses.push({
          surahNumber: s.number, surahName: s.name, ayahNumber: ayah.number,
          arabic: ayah.arabic, translation: ayah.translation, globalNumber: ayah.globalNumber,
          mastery: 70, lapses: 0,
        });
      }
    }
  }
  return verses;
}

/** Build Continue-the-Ayah or Morajaa-Challenge questions directly from student's memorizations. */
export function buildHifzQuestions(
  mode: "hifz-continue" | "hifz-missing" | "hifz-complete" | "morajaa-challenge",
  memories: Memory[],
  _revisions: Revision[],
  lang: "en" | "fr" | "ar",
  count = 8,
): PlayableQuestion[] {
  const verses = studentMemorizedVerses(memories);
  let ordered = verses;
  if (mode === "morajaa-challenge") {
    const queue = buildRevisionQueue(memories);
    const priorityMap = new Map(queue.map((q, idx) => [`${q.surahName}`, idx]));
    ordered = [...verses].sort((a, b) => (priorityMap.get(a.surahName) ?? 99) - (priorityMap.get(b.surahName) ?? 99) || a.mastery - b.mastery);
  } else if (mode === "hifz-complete") {
    const surahNums = [...new Set(verses.map((v) => v.surahNumber))];
    const targetNum = surahNums.find((n) => getSurah(n).ayahs.length >= 4) ?? 1;
    const targetSurah = getSurah(targetNum);
    ordered = targetSurah.ayahs.map((a) => ({
      surahNumber: targetSurah.number, surahName: targetSurah.name, ayahNumber: a.number,
      arabic: a.arabic, translation: a.translation, globalNumber: a.globalNumber, mastery: 75, lapses: 0,
    }));
  } else {
    ordered = shuffleArr(verses);
  }

  const allWords = verses.flatMap((v) => v.arabic.split(/\s+/).filter((w) => w.length >= 2 && !/^[\u06D6-\u06ED]+$/.test(w)));
  const out: PlayableQuestion[] = [];

  for (const v of ordered) {
    if (out.length >= count) break;
    const words = v.arabic.split(/\s+/).filter((w) => !/^[\u06D6-\u06ED]+$/.test(w));
    if (words.length < 3) continue;

    if (mode === "hifz-missing" || mode === "hifz-complete") {
      const gapIdx = Math.min(words.length - 1, Math.max(1, Math.floor(words.length / 2)));
      const missingWord = words[gapIdx];
      const promptArabic = words.map((w, i) => (i === gapIdx ? "____" : w)).join(" ");
      const distractors = shuffleArr([...new Set(allWords.filter((w) => w !== missingWord))]).slice(0, 3);
      if (distractors.length < 3) continue;
      const options = shuffleArr([missingWord, ...distractors]);
      out.push({
        id: `${mode}-${v.surahNumber}-${v.ayahNumber}-${out.length}`,
        topicSlug: mode === "hifz-complete" ? "hifz-retention" : "hifz-retention",
        category: "hifz",
        difficulty: v.mastery < 60 ? 2 : 1,
        prompt: lang === "ar" ? `أكمل الكلمة الناقصة من سورة ${v.surahName} (آية ${v.ayahNumber})`
          : lang === "fr" ? `Complétez le mot manquant (${v.surahName}, verset ${v.ayahNumber})`
          : `Fill in the missing word (${v.surahName}, Ayah ${v.ayahNumber})`,
        quranicText: promptArabic,
        surahRef: `${v.surahName} ${v.surahNumber}:${v.ayahNumber}`,
        globalAyah: v.globalNumber,
        options,
        correctIndex: options.indexOf(missingWord),
        explanation: `${v.arabic} — ${v.translation}`,
      });
    } else {
      // Continue the Ayah / Morajaa Challenge
      const splitAt = Math.max(1, Math.ceil(words.length / 2));
      const startPart = words.slice(0, splitAt).join(" ");
      const contPart = words.slice(splitAt).join(" ");
      const otherContinuations = shuffleArr(
        verses
          .filter((o) => o.globalNumber !== v.globalNumber)
          .map((o) => {
            const ow = o.arabic.split(/\s+/).filter((w) => !/^[\u06D6-\u06ED]+$/.test(w));
            return ow.slice(Math.max(1, Math.floor(ow.length / 2))).join(" ");
          })
          .filter((txt) => txt && txt !== contPart),
      );
      const uniqueDist = [...new Set(otherContinuations)].slice(0, 3);
      if (uniqueDist.length < 3) continue;
      const options = shuffleArr([contPart, ...uniqueDist]);
      out.push({
        id: `${mode}-${v.surahNumber}-${v.ayahNumber}-${out.length}`,
        topicSlug: mode === "morajaa-challenge" ? "morajaa-fluency" : "hifz-retention",
        category: mode === "morajaa-challenge" ? "morajaa" : "hifz",
        difficulty: mode === "morajaa-challenge" && v.mastery < 65 ? 3 : 2,
        prompt: lang === "ar"
          ? `${mode === "morajaa-challenge" ? "مراجعة ذكية: " : ""}أكمل هذه الآية من سورة ${v.surahName}:`
          : lang === "fr"
          ? `${mode === "morajaa-challenge" ? "Révision Morajaa : " : ""}Continuez ce verset (${v.surahName}) :`
          : `${mode === "morajaa-challenge" ? "Morajaa Retention: " : ""}Continue this Ayah (${v.surahName}):`,
        quranicText: `${startPart} …`,
        surahRef: `${v.surahName} ${v.surahNumber}:${v.ayahNumber}`,
        globalAyah: v.globalNumber,
        options,
        correctIndex: options.indexOf(contPart),
        explanation: `${v.arabic} — ${v.translation}`,
      });
    }
  }
  return out;
}

/** Build verse-by-verse completion questions for a specific verified Surah. */
export function buildCompleteSurahQuestions(surahNumber: number, lang: "en" | "fr" | "ar"): PlayableQuestion[] {
  const s = getSurah(surahNumber);
  const allWords = surahs.slice(-14).flatMap((x) => x.ayahs.flatMap((a) => a.arabic.split(/\s+/).filter((w) => w.length >= 2 && !/^[\u06D6-\u06ED]+$/.test(w))));
  const out: PlayableQuestion[] = [];
  for (const a of s.ayahs) {
    const words = a.arabic.split(/\s+/).filter((w) => !/^[\u06D6-\u06ED]+$/.test(w));
    if (words.length < 2) continue;
    const gapIdx = Math.min(words.length - 1, Math.max(0, Math.floor(words.length / 2)));
    const missing = words[gapIdx];
    const promptArabic = words.map((w, i) => (i === gapIdx ? "____" : w)).join(" ");
    const distractors = shuffleArr([...new Set(allWords.filter((w) => w !== missing))]).slice(0, 3);
    if (distractors.length < 3) continue;
    const options = shuffleArr([missing, ...distractors]);
    out.push({
      id: `complete-${s.number}-${a.number}`,
      topicSlug: "hifz-retention",
      category: "hifz",
      difficulty: 2,
      prompt: lang === "ar" ? `سورة ${s.arabicName} — الآية ${a.number} من ${s.ayahs.length}` : lang === "fr" ? `${s.name} — Verset ${a.number} / ${s.ayahs.length}` : `${s.name} — Ayah ${a.number} of ${s.ayahs.length}`,
      quranicText: promptArabic,
      surahRef: `${s.name} ${s.number}:${a.number}`,
      globalAyah: a.globalNumber,
      options,
      correctIndex: options.indexOf(missing),
      explanation: `${a.arabic} — ${a.translation}`,
    });
  }
  return out;
}

/** Build Surah & Ayah ordering puzzles from verified text. */
export function buildOrderPuzzles(memories: Memory[]) {
  const verses = studentMemorizedVerses(memories);
  const surahNums = [...new Set(verses.map((v) => v.surahNumber))].filter((n) => getSurah(n).ayahs.length >= 3);
  const chosenSurahs = shuffleArr(surahNums.length ? surahNums : [1, 112, 113, 114]).slice(0, 3);
  const ayahRounds = chosenSurahs.map((num) => {
    const s = getSurah(num);
    const slice = s.ayahs.slice(0, Math.min(4, s.ayahs.length));
    return {
      kind: "ayahs" as const,
      title: `${s.name} (${s.arabicName})`,
      surahNumber: s.number,
      items: slice.map((a) => ({ id: `${s.number}:${a.number}`, label: a.arabic, sub: `Ayah ${a.number}`, globalAyah: a.globalNumber })),
    };
  });
  const surahSlice = shuffleArr(surahs.filter((s) => s.number >= 103)).slice(0, 4).sort((a, b) => a.number - b.number);
  const surahRound = {
    kind: "surahs" as const,
    title: "Juz 30 Mushaf Sequence",
    surahNumber: 114,
    items: surahSlice.map((s) => ({ id: `s-${s.number}`, label: `${s.arabicName} — ${s.name}`, sub: `Surah #${s.number}`, globalAyah: s.ayahs[0].globalNumber })),
  };
  return [...ayahRounds, surahRound];
}

// ───────────────────────── AI Game Studio Generator (Verified Fallback + Prompt Parser) ─────────────────────────

const TOPIC_PATTERNS: [RegExp, string][] = [
  [/noon|nûn|tanw[ie]+n|izhar|idgham|iqlab|ikhfa|نون|تنوين|إظهار|إدغام|إقلاب|إخفاء/i, "noon-sakinah"],
  [/meem|mîm|shafawi|mithlayn|ميم/i, "meem-sakinah"],
  [/ghunnah|nasal|غنة/i, "ghunnah"],
  [/\bmadd?\b|elongat|prolong|مد/i, "madd"],
  [/qalqal|sughra|kubra|قلقلة/i, "qalqalah"],
  [/makharij|articulation|مخارج/i, "makharij"],
  [/sifaat|hams|safir|صفات/i, "sifaat"],
  [/tafkheem|tarqeeq|heavy|light|تفخيم|ترقيق/i, "tafkheem"],
  [/waqf|ibtida|stop|pause|وقف/i, "waqf"],
  [/knowledge|surah|meccan|medinan|معرفة|سور/i, "knowledge"],
];

const TEMPLATE_PATTERNS: [RegExp, string][] = [
  [/wheel|roue|عجل/i, "spin-wheel"],
  [/million/i, "millionaire"],
  [/blank|drag|trou|فراغ/i, "fill-blank"],
  [/flashcard|carte|بطاق/i, "flashcards"],
  [/bird|oiseau|طيور/i, "birds"],
  [/turbo|rac|course|سباق/i, "turbo"],
  [/maze|labyrinth|متاه/i, "maze"],
  [/brick|brique|طوب/i, "brick-breaker"],
  [/chase|escape|poursuite|مطارد/i, "chase"],
  [/measure|harakat|ميزان/i, "madd-measure"],
  [/sort|tri|تصنيف/i, "qalqalah-sort"],
  [/lab|discover|مختبر/i, "tajweed-lab"],
  [/quick|timer|team|classroom|competition|défi|مسابقة/i, "quick-fire"],
];

export type GeneratedStudioGame = {
  title: string;
  description: string;
  templateId: string;
  category: QgCategory;
  topicSlugs: string[];
  ageGroup: string;
  durationMin: number;
  rewardXp: number;
  difficulty: number;
  teamMode: boolean;
  language: "en" | "fr" | "ar";
  instructions: string;
  scoringRules: string;
  questions: QgStudioQuestion[];
};

/**
 * Generates a complete, editable game strictly grounded in verified question bank entries.
 * Never invents unverified Quranic text.
 */
export function buildVerifiedStudioGame(
  prompt: string,
  dbQuestions: {
    id: number; topicSlug: string; difficulty: number; promptEn: string; promptFr: string; promptAr: string;
    quranicText: string | null; surahRef: string | null; globalAyah: number | null;
    options: { en: string; fr: string; ar: string }[]; correctIndex: number;
    explanationEn: string; explanationFr: string; explanationAr: string;
  }[],
  overrides?: Partial<{ language: "en" | "fr" | "ar"; templateId: string; difficulty: number; questionCount: number; ageGroup: string; topicSlugs: string[] }>,
): GeneratedStudioGame {
  const lang: "en" | "fr" | "ar" = overrides?.language ?? (/[\u0600-\u06FF]/.test(prompt) ? "ar" : /\b(créer|pour|élèves|équipe|règles|sourate|facile|difficile)\b/i.test(prompt) ? "fr" : "en");
  const countMatch = prompt.match(/(\d{1,2})\s*(questions?|أسئلة|سؤال)/i);
  const durMatch = prompt.match(/(\d{1,2})\s*(?:-|\s)?(min|minutes?|دقيقة|دقائق)/i);
  const ageMatch = prompt.match(/(?:aged?|ages?|âgés?|أعمار)\s*(\d{1,2}\s*[-–toà]\s*\d{1,2})/i);
  const teamMode = /team|équipe|classroom|competition|فريق|فرق|فصل/i.test(prompt);

  let topicSlugs = overrides?.topicSlugs?.length ? overrides.topicSlugs : TOPIC_PATTERNS.filter(([re]) => re.test(prompt)).map(([, slug]) => slug);
  if (!topicSlugs.length) topicSlugs = ["noon-sakinah", "madd", "qalqalah"];

  const templateId = overrides?.templateId || TEMPLATE_PATTERNS.find(([re]) => re.test(prompt))?.[1] || (teamMode ? "quick-fire" : "spin-wheel");
  const difficulty = overrides?.difficulty ?? (/hard|advanced|difficile|صعب/i.test(prompt) ? 3 : /easy|beginner|facile|سهل/i.test(prompt) ? 1 : 2);
  const requestedCount = Math.max(4, Math.min(20, overrides?.questionCount ?? (countMatch ? Number(countMatch[1]) : 10)));
  const durationMin = Math.max(3, Math.min(45, durMatch ? Number(durMatch[1]) : Math.max(5, Math.round(requestedCount * 0.75))));
  const ageGroup = overrides?.ageGroup ?? (ageMatch ? ageMatch[1].replace(/\s+/g, "") : "9-12");

  const bank = dbQuestions.length ? dbQuestions : SEED_QUESTIONS.map((q, i) => ({ ...q, id: i + 1, quranicText: q.quranicText ?? null, surahRef: q.surahRef ?? null, globalAyah: q.globalAyah ?? null }));
  const matching = bank.filter((q) => topicSlugs.includes(q.topicSlug));
  const pool = matching.length >= 4 ? matching : bank;
  const chosen = shuffleArr(pool);
  const questions: QgStudioQuestion[] = [];
  for (let i = 0; i < Math.min(requestedCount, Math.max(chosen.length, 4)); i++) {
    const q = chosen[i % chosen.length];
    const diffLevel = /three difficulty|3 difficulty|trois niveaux|ثلاثة مستويات/i.test(prompt) ? ((i % 3) + 1) : q.difficulty;
    questions.push({
      id: `q-${Date.now()}-${i}`,
      topicSlug: q.topicSlug,
      difficulty: diffLevel,
      prompt: lang === "ar" ? q.promptAr : lang === "fr" ? q.promptFr : q.promptEn,
      quranicText: q.quranicText ?? undefined,
      surahRef: q.surahRef ?? undefined,
      globalAyah: q.globalAyah ?? null,
      options: q.options.map((opt) => (lang === "ar" ? opt.ar : lang === "fr" ? opt.fr : opt.en)),
      correctIndex: q.correctIndex,
      explanation: lang === "ar" ? q.explanationAr : lang === "fr" ? q.explanationFr : q.explanationEn,
    });
  }

  const gameMeta = QG_GAMES.find((g) => g.key === templateId);
  const topicLabel = topicSlugs.map((s) => s.replace("-", " ")).join(", ");
  const title = lang === "ar"
    ? `${teamMode ? "مسابقة الفصل: " : "لعبة "}${topicLabel}`
    : lang === "fr"
    ? `${teamMode ? "Défi de Classe : " : "Atelier "}${topicLabel} (${ageGroup})`
    : `${teamMode ? "Classroom Challenge: " : ""}${topicLabel.replace(/\b\w/g, (c) => c.toUpperCase())} (${ageGroup})`;

  const description = prompt.trim().slice(0, 260) || `Structured ${gameMeta?.titleEn ?? "Tajweed"} activity covering ${topicLabel}.`;
  const instructions = lang === "ar"
    ? "استمع إلى المثال القرآني واختر الحكم الصحيح بدقة. اقرأ التوضيح بعد كل إجابة لتثبيت القاعدة."
    : lang === "fr"
    ? "Écoutez l'exemple coranique, choisissez la règle exacte et lisez l'explication après chaque réponse."
    : "Listen to the verified Quranic example, choose the accurate ruling, and review the explanation after every turn.";
  const scoringRules = lang === "ar"
    ? "10 نقاط لكل إجابة صحيحة + مكافأة دقة 20 نقطة عند تجاوز 80%. الترتيب يكافئ الدقة والتحسن."
    : lang === "fr"
    ? "10 pts par bonne réponse + bonus de précision (+20 XP dès 80 %). Le classement privilégie la précision."
    : "10 pts per accurate answer + 20 XP mastery bonus at 80%+ accuracy. Rankings reward accuracy and improvement, not speed alone.";

  return {
    title: title.slice(0, 80),
    description,
    templateId,
    category: teamMode ? "classroom" : (gameMeta?.category ?? "tajweed"),
    topicSlugs,
    ageGroup,
    durationMin,
    rewardXp: Math.min(150, Math.max(30, questions.length * 5 + 20)),
    difficulty,
    teamMode,
    language: lang,
    instructions,
    scoringRules,
    questions,
  };
}
