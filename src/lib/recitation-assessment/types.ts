/**
 * V5-6 — Recitation assessment: shared types.
 *
 * Two rules drive this module and must never be relaxed:
 *
 * 1. TEXTUAL PREDICTION IS NOT ACOUSTIC EVIDENCE. Every finding carries an
 *    `evidence` tag saying where it came from. A rule that is merely *expected*
 *    at a position (madd, ghunnah, qalqalah) is never reported as a mistake:
 *    it becomes a target to listen for.
 * 2. UNCERTAIN RESULTS ARE NOT ERRORS. `verdict` is "confirmed" only when the
 *    evidence is acoustic and the confidence clears the threshold; everything
 *    else is "review" and must be presented to the teacher as a question, not
 *    as a red mark on the child's recitation.
 */

export type School = "otrojah" | "ahl-alquran";

/** Finding taxonomy requested by the school (Phase 5). */
export type FindingKind =
  | "missing_word"
  | "repeated_word"
  | "substituted_word"
  | "extra_word"
  | "verse_order"
  | "letter_substitution"
  | "tashkeel"
  | "madd"
  | "ghunnah"
  | "qalqalah";

/** Where the evidence for a finding comes from. */
export type Evidence =
  /** Recognised words/transcript (ASR output, browser speech or TajweedFormer text). */
  | "transcript"
  /** Phoneme sequence produced by the acoustic front-end, compared letter by letter. */
  | "phonetic"
  /** A TajweedFormer head scored this exact position. */
  | "acoustic"
  /** The rule is expected here, but nothing acoustic was measured yet. */
  | "expected_only";

export type Verdict = "confirmed" | "review";

export type TajweedRule = "madd" | "ghunnah" | "qalqalah";

export type Finding = {
  kind: FindingKind;
  /** 1-based ayah number inside the selected passage. */
  ayahNumber: number;
  /** 0-based index of the word inside the whole passage (display order). */
  wordIndex: number;
  /** 0-based index of the word inside its own ayah. */
  wordPositionInAyah: number;
  /** Expected Uthmani word (verbatim, for display). */
  expected: string;
  /** Whatever the engine heard, when it heard something. */
  received: string | null;
  /** Rule involved, for tajweed findings only. */
  rule?: TajweedRule;
  /** Extra precision for madd/ghunnah/qalqalah sub-types. */
  ruleVariant?: string;
  evidence: Evidence;
  /** 0..1 — meaningless for `expected_only`. */
  confidence: number;
  verdict: Verdict;
  startMs: number | null;
  endMs: number | null;
  detail: { en: string; fr: string; ar: string };
};

export type TajweedTarget = {
  rule: TajweedRule;
  variant: string;
  ayahNumber: number;
  wordIndex: number;
  wordPositionInAyah: number;
  /** Index of the source letter inside the Uthmani word (for letter-level UI). */
  letterIndex: number;
  /** Expected phonetic realisation, e.g. "aa", "nn", "q". */
  expectedPhoneme: string;
  /** Madd length in harakat (counts) when applicable. */
  mora?: number;
};

export type AssessmentMetrics = {
  expectedWords: number;
  matchedWords: number;
  wordErrorRate: number;
  letterErrorRate: number;
  coverage: number;
  confidenceAvg: number;
  confirmed: number;
  needsReview: number;
  tajweedTargets: number;
};

export type PracticeExercise = {
  kind: FindingKind | "tajweed_target";
  focus: string;
  /** What the student must do, localised. */
  instruction: { en: string; fr: string; ar: string };
  /** How many times, for drilling. */
  repetitions: number;
  /** Ayah to replay with the reference reciter. */
  ayahNumber: number | null;
  words: string[];
};

export type RecitationAssessment = {
  version: string;
  engine: string;
  segment: "child" | "adult";
  school: School;
  findings: Finding[];
  tajweedTargets: TajweedTarget[];
  metrics: AssessmentMetrics;
  practice: PracticeExercise[];
  /** Honest summary of what the engine could and could not measure. */
  limits: { en: string[]; fr: string[]; ar: string[] };
};

export type WordTiming = { text: string; firstMs: number; lastMs: number; confidence: number | null };

/** Acoustic heads already produced by TajweedFormer (if any). */
export type AcousticHeads = {
  madd?: number | null;
  ghunnah?: number | null;
  qalqalah?: number | null;
  confidence?: number | null;
};
