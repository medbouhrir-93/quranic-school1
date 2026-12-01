/**
 * V5-6 — Reference phonetic skeleton.
 *
 * This is a deliberately SMALL, auditable subset of what `quran-transcript`'s
 * `quran_phonetizer` does: it turns Uthmani letters + harakat into the phoneme
 * alphabet that our existing acoustic front-end (TajweedFormer) already emits
 * (Arabic consonants, latin short/long vowels), and it keeps a letter map so a
 * discrepancy can be pointed back at the displayed Uthmani text.
 *
 * What it does NOT do (and must not pretend to do): idgham merging, iqlab
 * realisation of the nasal, tafkhim/tarqiq classification, waqf/wasl variants,
 * and the 2/4/5/6 madd counts of a specific rewaya beyond the standard Hafs
 * defaults. Those stay in "targets", i.e. things the teacher listens for.
 *
 * Every rule here is deterministic and unit-tested; the module has no I/O and no
 * dependency, so it can run in the browser, in the Node runtime and in tests.
 */

export type PhonemeKind = "consonant" | "short_vowel" | "long_vowel" | "tanwin";

export type PhonemeToken = {
  phoneme: string;
  /** 0-based index of the source letter inside the word. */
  letterIndex: number;
  kind: PhonemeKind;
  /** True when the letter carries a shaddah (doubling). */
  shaddah?: boolean;
  /** True when the letter carries a sukun. */
  sukun?: boolean;
};

export type WordPhonetics = {
  /** The original Uthmani word, untouched. */
  word: string;
  /** Base letters only (no harakat) — used for letter-level display. */
  letters: string[];
  tokens: PhonemeToken[];
  /** Convenience: tokens joined as a single string, e.g. "قَاالُ". */
  phonemes: string;
};

const SHADDA = "\u0651";
const SUKUN = "\u0652";
const FATHA = "\u064E";
const DAMMA = "\u064F";
const KASRA = "\u0650";
const FATHATAN = "\u064B";
const DAMMATAN = "\u064C";
const KASRATAN = "\u064D";
const MADDAH = "\u0653";
const DAGGER_ALIF = "\u0670";
const TATWEEL = "\u0640";

/** Harakat and Quranic annotation marks we consume (never displayed as letters). */
const MARKS = new Set([
  SHADDA, SUKUN, FATHA, DAMMA, KASRA, FATHATAN, DAMMATAN, KASRATAN, MADDAH, DAGGER_ALIF, TATWEEL,
  "\u0654", "\u0655", "\u0656", "\u0657", "\u0658", "\u0659", "\u065A", "\u065B", "\u065C", "\u065D", "\u065E", "\u065F",
  "\u06D6", "\u06D7", "\u06D8", "\u06D9", "\u06DA", "\u06DB", "\u06DC", "\u06DD", "\u06DE", "\u06DF",
  "\u06E0", "\u06E1", "\u06E2", "\u06E3", "\u06E4", "\u06E5", "\u06E6", "\u06E7", "\u06E8", "\u06E9",
  "\u06EA", "\u06EB", "\u06EC", "\u06ED",
]);

const SHORT_VOWELS: Record<string, string> = { [FATHA]: "a", [DAMMA]: "u", [KASRA]: "i" };
const TANWIN: Record<string, string> = { [FATHATAN]: "an", [DAMMATAN]: "un", [KASRATAN]: "in" };

/** Standard Hafs letter classes used for the tajweed targets. */
export const SUN_LETTERS = new Set(["ت", "ث", "د", "ذ", "ر", "ز", "س", "ش", "ص", "ض", "ط", "ظ", "ل", "ن"]);
export const QALQALAH_LETTERS = new Set(["ق", "ط", "ب", "ج", "د"]);
export const GHUNNAH_LETTERS = new Set(["ن", "م"]);
export const IDGHAM_LETTERS = new Set(["ي", "ر", "م", "ل", "و", "ن"]);
export const IKHFA_LETTERS = new Set([
  "ت", "ث", "ج", "د", "ذ", "ز", "س", "ش", "ص", "ض", "ط", "ظ", "ف", "ق", "ك",
]);
export const IQLAB_LETTER = "ب";

type LetterUnit = { base: string; marks: string[]; index: number };

function isMark(char: string) {
  return MARKS.has(char);
}

/** Split a word into base letters, each carrying its own harakat. */
export function splitLetters(word: string): LetterUnit[] {
  const units: LetterUnit[] = [];
  for (const char of word) {
    if (isMark(char)) {
      const last = units[units.length - 1];
      if (last) last.marks.push(char);
      continue;
    }
    units.push({ base: char, marks: [], index: units.length });
  }
  return units;
}

function has(unit: LetterUnit, mark: string) {
  return unit.marks.includes(mark);
}

function vowelOf(unit: LetterUnit): string | null {
  for (const mark of unit.marks) {
    if (SHORT_VOWELS[mark]) return SHORT_VOWELS[mark];
  }
  return null;
}

function tanwinOf(unit: LetterUnit): string | null {
  for (const mark of unit.marks) {
    if (TANWIN[mark]) return TANWIN[mark];
  }
  return null;
}

/**
 * Phonetise one Uthmani word.
 *
 * `previousVowel` is the vowel of the previous word's last letter, used to decide
 * whether a bare waw/ya is a madd letter (long vowel) or a consonant.
 */
export function phonetiseWord(word: string, previousVowel: string | null = null): WordPhonetics {
  const units = splitLetters(word);
  const tokens: PhonemeToken[] = [];
  const letters = units.map((unit) => unit.base);

  // Definite article: ال + sun letter → the lam is silent (idgham shamsiyya).
  let skipIndex = -1;
  const articleAlef = units[0]?.base === "ا" || units[0]?.base === "ٱ";
  if (units.length > 2 && articleAlef && units[1].base === "ل" && SUN_LETTERS.has(units[2].base)) {
    skipIndex = 1;
  }

  let lastVowel = previousVowel;

  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (i === skipIndex) continue;

    const shaddah = has(unit, SHADDA);
    const sukun = has(unit, SUKUN);
    const vowel = vowelOf(unit);
    const tanwin = tanwinOf(unit);
    const base = unit.base;

    const pushConsonant = (phoneme: string) => {
      tokens.push({ phoneme, letterIndex: unit.index, kind: "consonant", shaddah, sukun });
      if (shaddah) {
        // A shaddah doubles the consonant: the first half is a silent closure.
        tokens.push({ phoneme, letterIndex: unit.index, kind: "consonant", shaddah: true, sukun: true });
      }
    };

    // ── Alif family ────────────────────────────────────────────────────────
    if (base === "ا" || base === "أ" || base === "إ" || base === "ٱ" || base === "آ") {
      if (base === "آ" || has(unit, MADDAH) || has(unit, DAGGER_ALIF)) {
        tokens.push({ phoneme: "aa", letterIndex: unit.index, kind: "long_vowel" });
      } else if (base === "أ" || base === "إ") {
        pushConsonant("ء");
        tokens.push({ phoneme: base === "أ" ? "a" : "i", letterIndex: unit.index, kind: "short_vowel" });
        lastVowel = base === "أ" ? "a" : "i";
        continue;
      } else if (vowel) {
        // Alef wasla carrying a vowel (e.g. ٱلْ) behaves as a consonant.
        pushConsonant("ء");
        tokens.push({ phoneme: vowel, letterIndex: unit.index, kind: "short_vowel" });
        lastVowel = vowel;
        continue;
      } else {
        tokens.push({ phoneme: "aa", letterIndex: unit.index, kind: "long_vowel" });
      }
      lastVowel = null;
      continue;
    }

    // ── Waw / Ya: consonant or madd letter ─────────────────────────────────
    if ((base === "و" || base === "ي" || base === "ى") && !vowel && !tanwin && !shaddah) {
      const longVowel = base === "و" ? "uu" : "ii";
      const needsDamma = base === "و";
      const maddApplies = base === "ى" || (needsDamma ? lastVowel === "u" : lastVowel === "i");
      if (maddApplies) {
        tokens.push({ phoneme: base === "ى" ? "aa" : longVowel, letterIndex: unit.index, kind: "long_vowel" });
        lastVowel = null;
        continue;
      }
    }

    // ── Consonants ─────────────────────────────────────────────────────────
    const consonant =
      base === "ء" || base === "ؤ" || base === "ئ"
        ? "ء"
        : base === "ة"
          ? "ه"
          : base === "ى"
            ? "ي"
            : base;

    pushConsonant(consonant);

    if (tanwin) {
      tokens.push({ phoneme: tanwin, letterIndex: unit.index, kind: "tanwin" });
      lastVowel = tanwin[0];
    } else if (vowel) {
      tokens.push({ phoneme: vowel, letterIndex: unit.index, kind: "short_vowel" });
      lastVowel = vowel;
    } else {
      // No haraka: either silence or the consonant that introduces a madd letter.
      lastVowel = null;
    }
  }

  return { word, letters, tokens, phonemes: tokens.map((token) => token.phoneme).join("") };
}

/** Phonetise a whole ayah (words separated by spaces). */
export function phonetiseAyah(arabic: string): WordPhonetics[] {
  const words = arabic.split(/\s+/).filter((word) => word && !/^[\u06D6-\u06ED]+$/.test(word));
  const result: WordPhonetics[] = [];
  let previousVowel: string | null = null;
  for (const word of words) {
    const phonetics = phonetiseWord(word, previousVowel);
    const lastVowelToken = [...phonetics.tokens].reverse().find((token) => token.kind !== "consonant");
    previousVowel = lastVowelToken ? lastVowelToken.phoneme[0] : null;
    result.push(phonetics);
  }
  return result;
}
