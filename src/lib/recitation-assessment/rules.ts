/**
 * V5-6 — Tajweed TARGETS (not verdicts).
 *
 * For each position of the passage we compute what the reciter owes, with the
 * standard Hafs defaults: madd 2 (tabee'i) / 4 (muttasil, munfasil) / 6 (lazim),
 * ghunnah 2, qalqalah sughra/kubra.
 *
 * Turning a target into a *finding* requires acoustic evidence — see engine.ts.
 * On its own this module can never accuse a child of a mistake.
 */
import {
  GHUNNAH_LETTERS,
  IDGHAM_LETTERS,
  IKHFA_LETTERS,
  IQLAB_LETTER,
  QALQALAH_LETTERS,
  splitLetters,
} from "./phonetics";
import type { TajweedTarget } from "./types";

const HAMZA = new Set(["ء", "أ", "إ", "ؤ", "ئ", "ٱ"]);
const SUKUN = "\u0652";
const SHADDA = "\u0651";
const FATHATAN = "\u064B";
const DAMMATAN = "\u064C";
const KASRATAN = "\u064D";
const TANWIN = new Set([FATHATAN, DAMMATAN, KASRATAN]);
const DAGGER_ALIF = "\u0670";
const HAS_HARAKA = new Set(["\u064E", "\u064F", "\u0650", FATHATAN, DAMMATAN, KASRATAN]);

export type AyahWords = { ayahNumber: number; words: string[] };

/**
 * Enumerate every madd / ghunnah / qalqalah obligation of a passage.
 * The result is stable for a given text, which makes it testable and cacheable.
 */
export function collectTajweedTargets(passage: AyahWords[]): TajweedTarget[] {
  const targets: TajweedTarget[] = [];

  for (let a = 0; a < passage.length; a++) {
    const ayah = passage[a];
    const nextAyahFirstWord = passage[a + 1]?.words[0] ?? null;
    const nextAyahFirstLetter = nextAyahFirstWord ? splitLetters(nextAyahFirstWord)[0]?.base ?? null : null;

    for (let w = 0; w < ayah.words.length; w++) {
      const units = splitLetters(ayah.words[w]);
      const isLastWordOfAyah = w === ayah.words.length - 1;
      // The letter that follows this word: first letter of the next word, or of the
      // first word of the following verse when this is the end of an ayah.
      const nextWordFirstLetter = ayah.words[w + 1]
        ? splitLetters(ayah.words[w + 1])[0]?.base ?? null
        : nextAyahFirstLetter;

      for (let u = 0; u < units.length; u++) {
        const unit = units[u];
        const next = units[u + 1];
        const marks = new Set(unit.marks);
        const base = unit.base;

        // ── Ghunnah ────────────────────────────────────────────────────────
        if (GHUNNAH_LETTERS.has(base)) {
          if (marks.has(SHADDA)) {
            targets.push({
              rule: "ghunnah", variant: "mushaddadah", ayahNumber: ayah.ayahNumber,
              wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
              expectedPhoneme: base === "ن" ? "nn" : "mm", mora: 2,
            });
          } else {
            // A nasal at the end of a word assimilates with the FIRST LETTER of the
            // following word, so "مِنْ قَبْلِ" is an ikhfa just like "مِنْ قَبْلِ" inside one word.
            const follows = next?.base ?? nextWordFirstLetter;
            // A nasal letter with no vowel mark at all is sakin: the Uthmani text
            // writes many word-final meem/noon without an explicit sukun
            // (« تَرْمِيهِم بِحِجَارَةٍ », « مِن بَعْدِ »), and the rule still applies.
            const hasHaraka = [...marks].some((mark) => HAS_HARAKA.has(mark));
            const nasals =
              marks.has(SUKUN) ||
              !hasHaraka ||
              [...marks].some((mark) => TANWIN.has(mark));
            const nextIsTanwinBoundary = [...marks].some((mark) => TANWIN.has(mark));
            if ((nasals || nextIsTanwinBoundary) && follows) {
              if (base === "م") {
                // Meem sakinah has its OWN rules (shafawi). Treating it like noon
                // produced a ghunnah on every "الْحَمْدُ" — izhar shafawi there, no
                // nasal at all — which is both noisy and a wrong rule to teach.
                if (follows === "ب") {
                  targets.push({
                    rule: "ghunnah", variant: "ikhfa", ayahNumber: ayah.ayahNumber,
                    wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
                    expectedPhoneme: "mm", mora: 2,
                  });
                } else if (follows === "م") {
                  targets.push({
                    rule: "ghunnah", variant: "idgham", ayahNumber: ayah.ayahNumber,
                    wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
                    expectedPhoneme: "mm", mora: 2,
                  });
                }
                // مْ before anything else = izhar shafawi: no nasal, nothing to expect.
              } else if (follows === IQLAB_LETTER) {
                targets.push({
                  rule: "ghunnah", variant: "iqlab", ayahNumber: ayah.ayahNumber,
                  wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
                  expectedPhoneme: "mm", mora: 2,
                });
              } else if (IDGHAM_LETTERS.has(follows)) {
                targets.push({
                  rule: "ghunnah", variant: "idgham", ayahNumber: ayah.ayahNumber,
                  wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
                  expectedPhoneme: base === "ن" ? "nn" : "mm", mora: 2,
                });
              } else if (IKHFA_LETTERS.has(follows)) {
                targets.push({
                  rule: "ghunnah", variant: "ikhfa", ayahNumber: ayah.ayahNumber,
                  wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
                  expectedPhoneme: base === "ن" ? "nn" : "mm", mora: 2,
                });
              }
            }
          }
        }

        // ── Qalqalah ───────────────────────────────────────────────────────
        // Kubra wins over sughra: the reciter stops on the letter at the end of the verse.
        if (QALQALAH_LETTERS.has(base) && isLastWordOfAyah && u === units.length - 1) {
          targets.push({
            rule: "qalqalah", variant: "kubra", ayahNumber: ayah.ayahNumber,
            wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
            expectedPhoneme: base, mora: 1,
          });
        } else if (QALQALAH_LETTERS.has(base) && marks.has(SUKUN)) {
          targets.push({
            rule: "qalqalah", variant: "sughra", ayahNumber: ayah.ayahNumber,
            wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
            expectedPhoneme: base, mora: 1,
          });
        }

        // ── Madd ───────────────────────────────────────────────────────────
        const previous = units[u - 1];
        const previousVowel = previous?.marks.find((mark) => mark === "\u064E" || mark === "\u064F" || mark === "\u0650");
        const carriesHaraka = unit.marks.some((mark) => HAS_HARAKA.has(mark));
        // Une lettre de madd doit être portée par une voyelle qui la précède DANS
        // le mot. Sans ce contrôle, l'alef de l'article défini (« ٱللَّهِ »,
        // « ٱلرَّحْمَٰنِ ») était compté comme madd : le moteur exigeait alors une
        // tenue qui n'existe pas. Seuls « آ », le petit alef (dagger) et l'alef
        // précédé d'une voyelle portent un madd.
        const previousHaraka = previous?.marks.find((mark) => HAS_HARAKA.has(mark)) ?? null;
        const isAlif = (base === "ا" || base === "ى") && previousHaraka !== null;
        const carriesDagger = marks.has(DAGGER_ALIF);
        const isAlifLike = isAlif || base === "آ" || carriesDagger;
        // A waw/ya is a madd letter only when it carries no haraka and follows the
        // matching vowel; the letter that comes after it is irrelevant.
        const isWawMadd = base === "و" && previousVowel === "\u064F" && !carriesHaraka;
        const isYaMadd = base === "ي" && previousVowel === "\u0650" && !carriesHaraka;
        if ((base === "آ") || ((isAlifLike || isWawMadd || isYaMadd) && !marks.has(SUKUN))) {
          const nextLetter = next?.base ?? null;
          const lastOfWord = u === units.length - 1;
          if (nextLetter && HAMZA.has(nextLetter)) {
            targets.push({
              rule: "madd", variant: "muttasil", ayahNumber: ayah.ayahNumber,
              wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
              expectedPhoneme: isWawMadd ? "uu" : isYaMadd ? "ii" : "aa", mora: 4,
            });
          } else if (lastOfWord && nextWordFirstLetter && HAMZA.has(nextWordFirstLetter)) {
            targets.push({
              rule: "madd", variant: "munfasil", ayahNumber: ayah.ayahNumber,
              wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
              expectedPhoneme: isWawMadd ? "uu" : isYaMadd ? "ii" : "aa", mora: 4,
            });
          } else if (next && (new Set(next.marks).has(SUKUN) || new Set(next.marks).has(SHADDA))) {
            targets.push({
              rule: "madd", variant: "lazim", ayahNumber: ayah.ayahNumber,
              wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
              expectedPhoneme: isWawMadd ? "uu" : isYaMadd ? "ii" : "aa", mora: 6,
            });
          } else {
            targets.push({
              rule: "madd", variant: "tabeei", ayahNumber: ayah.ayahNumber,
              wordIndex: w, wordPositionInAyah: w, letterIndex: unit.index,
              expectedPhoneme: isWawMadd ? "uu" : isYaMadd ? "ii" : "aa", mora: 2,
            });
          }
        }
      }
    }
  }

  return targets;
}

/** Human label for a madd/ghunnah/qalqalah variant, for the UI. */
export const RULE_VARIANT_LABELS: Record<string, { en: string; fr: string; ar: string }> = {
  tabeei: { en: "natural madd (2)", fr: "madd naturel (2)", ar: "المد الطبيعي (٢)" },
  muttasil: { en: "connected madd (4)", fr: "madd connecté (4)", ar: "المد المتصل (٤)" },
  munfasil: { en: "separated madd (4)", fr: "madd séparé (4)", ar: "المد المنفصل (٤)" },
  lazim: { en: "necessary madd (6)", fr: "madd nécessaire (6)", ar: "المد اللازم (٦)" },
  mushaddadah: { en: "doubled ghunnah (2)", fr: "ghunnah renforcée (2)", ar: "الغنة المشددة (٢)" },
  ikhfa: { en: "concealed ghunnah", fr: "ghunnah dissimulée (ikhfa)", ar: "الغنة في الإخفاء" },
  idgham: { en: "merged ghunnah", fr: "ghunnah assimilée (idgham)", ar: "الغنة في الإدغام" },
  iqlab: { en: "converted ghunnah", fr: "ghunnah convertie (iqlab)", ar: "الغنة في الإقلاب" },
  sughra: { en: "minor qalqalah", fr: "qalqalah mineure", ar: "القلقلة الصغرى" },
  kubra: { en: "major qalqalah", fr: "qalqalah majeure", ar: "القلقلة الكبرى" },
};
