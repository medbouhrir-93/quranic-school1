import { getSurah } from "@/lib/quran";
import { collectTajweedTargets, RULE_VARIANT_LABELS, splitLetters } from "@/lib/recitation-assessment";
import { arLetter, arMora, arRef, frLetter, frMora, frRef } from "@/lib/tajweed-text";
import type { SeedQuestion } from "@/lib/qg-curriculum";

/**
 * Banque d'enfants (Otrojah) — même moteur, autre public.
 *
 * Décisions respectées :
 *   - Otrojah garde **son** format existant : QCM à 3 ou 4 options, FR/EN/AR,
 *     `ageGroup`. On n'y importe ni « trouver l'erreur » ni « justifier », qui
 *     sont des formats adultes décidés pour Ahl Al-Quran ;
 *   - les questions sont **vérifiées mécaniquement** mais `verified: false` :
 *     un enfant ne doit pas recevoir une question que la direction n'a pas
 *     relue. Même politique que la banque adulte ;
 *   - aucune gamification n'est ajoutée ici : elle existe déjà dans Otrojah et
 *     n'est pas modifiée.
 *
 * Le moteur calcule la règle sur le mushaf ; la bonne réponse n'est jamais
 * devinée. Les items sont déterministes (mêmes signatures à chaque construction).
 */

/** Sourates du juz 'amma : elles sont dans le paquet, et connues des enfants. */
const SOURCES = [1, 112, 113, 114, 108, 103, 105, 106, 107, 101, 100, 99, 98, 97, 95, 94, 93, 104, 102, 109, 110, 111, 96, 92, 91, 90, 89, 88, 87, 86, 85, 84, 83, 82, 81, 80, 79, 78];

const FAMILY: Record<string, string[]> = {
  madd: ["tabeei", "muttasil", "munfasil", "lazim"],
  ghunnah: ["mushaddadah", "ikhfa", "idgham", "iqlab"],
  qalqalah: ["sughra", "kubra"],
};

/** Règle du moteur → thème Otrojah existant (aucun nouveau thème inventé). */
const TOPIC: Record<string, string> = {
  madd: "madd",
  ghunnah: "ghunnah",
  qalqalah: "qalqalah",
};

const ASK: Record<string, { fr: string; en: string; ar: string }> = {
  madd: { fr: "Quel madd entends-tu sur", en: "Which madd do you hear on", ar: "ما نوع المد في" },
  ghunnah: { fr: "Quelle ghunnah entends-tu sur", en: "Which ghunnah do you hear on", ar: "ما نوع الغنة في" },
  qalqalah: { fr: "Quelle qalqalah entends-tu sur", en: "Which qalqalah do you hear on", ar: "ما نوع القلقلة في" },
};

type Entry = {
  rule: string;
  variant: string;
  word: string;
  letter: string;
  surah: number;
  surahName: string;
  /** Nom arabe : une phrase arabe ne doit contenir aucun mot latin. */
  surahArabic: string;
  ayah: number;
  globalAyah: number | null;
  mora: number;
};

function gather(): Entry[] {
  const entries: Entry[] = [];
  for (const number of SOURCES) {
    const surah = getSurah(number);
    // `getSurah` retombe sur la première sourate si le numéro manque : on refuse
    // ce repli, sinon la banque se remplit de doublons de la Fâtiha.
    if (!surah || surah.number !== number) continue;
    const passage = surah.ayahs.map((ayah) => ({ ayahNumber: ayah.number, words: ayah.arabic.split(/\s+/).filter(Boolean) }));
    for (const target of collectTajweedTargets(passage)) {
      const word = passage[target.ayahNumber - 1]?.words[target.wordPositionInAyah];
      if (!word) continue;
      entries.push({
        rule: target.rule,
        variant: target.variant,
        word,
        // La LETTRE concernée, pas le mot entier : « sur la lettre nūn (ن) ».
        letter: splitLetters(word)[target.letterIndex]?.base ?? "",
        surah: number,
        surahName: surah.name,
        surahArabic: surah.arabicName,
        ayah: target.ayahNumber,
        globalAyah: surah.ayahs.find((ayah) => ayah.number === target.ayahNumber)?.globalNumber ?? null,
        mora: target.mora ?? 2,
      });
    }
  }
  return entries;
}

function variantOptions(rule: string, variant: string) {
  const variants = FAMILY[rule] ?? [variant];
  const options = variants.map((key) => RULE_VARIANT_LABELS[key]).filter(Boolean) as { fr: string; en: string; ar: string }[];
  const correctIndex = Math.max(0, variants.indexOf(variant));
  return {
    options: options.map((option) => ({ fr: option.fr, en: option.en, ar: option.ar })),
    correctIndex,
  };
}

/**
 * Construit la banque enfant.
 *
 * 60 items : 40 « identifier » (difficulté 1, 10-13 ans) et 20 « mesurer »
 * (difficulté 2, 14-18 ans). Rotation entre variantes pour ne pas servir
 * dix fois le madd naturel.
 */
export function buildChildQuestions(): SeedQuestion[] {
  const entries = gather();
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    const key = `${entry.rule}:${entry.variant}`;
    const bucket = groups.get(key) ?? [];
    bucket.push(entry);
    groups.set(key, bucket);
  }
  const keys = [...groups.keys()].sort();
  const used = new Set<string>();
  const questions: SeedQuestion[] = [];

  const rotate = (quota: number, build: (entry: Entry) => SeedQuestion | null) => {
    const cursors = new Map(keys.map((key) => [key, 0]));
    let guard = 0;
    while (questions.length < quota && guard < entries.length * 3 + 50) {
      let progressed = false;
      for (const key of keys) {
        if (questions.length >= quota) break;
        const pool = groups.get(key) ?? [];
        let cursor = cursors.get(key) ?? 0;
        while (cursor < pool.length) {
          const entry = pool[cursor];
          cursor += 1;
          const question = build(entry);
          if (!question) continue;
          const signature = `${question.promptEn}|${question.correctIndex}`;
          if (used.has(signature)) continue;
          used.add(signature);
          questions.push(question);
          progressed = true;
          break;
        }
        cursors.set(key, cursor);
      }
      guard += 1;
      if (!progressed) break;
    }
  };

  const identify = (entry: Entry): SeedQuestion | null => {
    const labels = RULE_VARIANT_LABELS[entry.variant];
    if (!labels) return null;
    const { options, correctIndex } = variantOptions(entry.rule, entry.variant);
    const ref = `${entry.surahName} ${entry.surah}:${entry.ayah}`;
    return {
      topicSlug: TOPIC[entry.rule] ?? entry.rule,
      category: "tajweed",
      difficulty: 1,
      ageGroup: "10-13",
      promptEn: `${ASK[entry.rule].en} ${entry.letter} in "${entry.word}" (${entry.surahName}, verse ${entry.ayah})?`,
      promptFr: `${ASK[entry.rule].fr} ${frLetter(entry.letter)} dans « ${entry.word} » ? (${frRef(entry.surahName, entry.ayah)})`,
      promptAr: `${ASK[entry.rule].ar} ${arLetter(entry.letter)} في « ${entry.word} »؟ (${arRef(entry.surahArabic, entry.ayah)})`,
      quranicText: entry.word,
      surahRef: ref,
      globalAyah: entry.globalAyah ?? undefined,
      options,
      correctIndex,
      explanationEn: `${labels.en} — held for ${entry.mora} beat${entry.mora > 1 ? "s" : ""}.`,
      explanationFr: `${labels.fr} — tenue de ${frMora(entry.mora)}.`,
      explanationAr: `${labels.ar} — والمقدار ${arMora(entry.mora)}.`,
      meta: { rule: entry.rule, variant: entry.variant, segment: "child", source: "generated@5.6.8" },
    };
  };

  const measure = (entry: Entry): SeedQuestion | null => {
    const labels = RULE_VARIANT_LABELS[entry.variant];
    if (!labels) return null;
    const values = [1, 2, 4, 6];
    const ref = `${entry.surahName} ${entry.surah}:${entry.ayah}`;
    return {
      topicSlug: TOPIC[entry.rule] ?? entry.rule,
      category: "tajweed",
      difficulty: 2,
      ageGroup: "14-18",
      promptEn: `How many beats must be held on ${entry.letter} in "${entry.word}" (${entry.surahName}, verse ${entry.ayah})?`,
      promptFr: `Combien de temps faut-il tenir sur ${frLetter(entry.letter)} dans « ${entry.word} » ? (${frRef(entry.surahName, entry.ayah)})`,
      promptAr: `كم حركةً تُمَدُّ فيها ${arLetter(entry.letter)} في « ${entry.word} »؟ (${arRef(entry.surahArabic, entry.ayah)})`,
      quranicText: entry.word,
      surahRef: ref,
      globalAyah: entry.globalAyah ?? undefined,
      options: values.map((value) => ({
        en: `${value} beat${value > 1 ? "s" : ""}`,
        fr: frMora(value),
        ar: arMora(value),
      })),
      correctIndex: Math.max(0, values.indexOf(entry.mora)),
      explanationEn: `${labels.en} — ${entry.mora} beat${entry.mora > 1 ? "s" : ""}.`,
      explanationFr: `${labels.fr} — ${frMora(entry.mora)}.`,
      explanationAr: `${labels.ar} — والمقدار ${arMora(entry.mora)}.`,
      meta: { rule: entry.rule, variant: entry.variant, segment: "child", source: "generated@5.6.8" },
    };
  };

  rotate(40, identify);
  rotate(60, measure);
  return questions;
}
