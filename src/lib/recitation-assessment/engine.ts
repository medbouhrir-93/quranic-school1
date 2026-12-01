/**
 * V5-6 — Unified recitation assessment engine.
 *
 * Pipeline (all local, no network, no model download):
 *
 *   Uthmani text ──▶ expected words ──▶ LCS alignment ◀── recognised words ◀── ASR transcript
 *                                              │
 *                                              ├─▶ typed word findings (missing / repeated /
 *                                              │    substituted / extra / verse order)
 *                                              ├─▶ letter & tashkeel comparison
 *                                              └─▶ tajweed TARGETS (madd / ghunnah / qalqalah)
 *
 * Nothing here calls an external service. When an acoustic front-end is
 * available (TajweedFormer heads, or the optional isolated service), its scores
 * are attached to the matching targets; without them the engine degrades to the
 * text layer and says so in `limits`.
 */
import { readAssessmentFlags, ASSESSMENT_ENGINE_VERSION, type AssessmentFlags } from "./flags";
import {
  alignWords,
  buildExpectedWords,
  detectVerseOrder,
  letterDiff,
  normForAlignment,
  skeleton,
  splitReceived,
  type AlignedPair,
} from "./align";
import { collectTajweedTargets } from "./rules";
import { buildPractice, describeLimits } from "./pedagogy";
import type {
  AcousticHeads,
  AssessmentMetrics,
  Finding,
  FindingKind,
  RecitationAssessment,
  School,
  TajweedTarget,
  WordTiming,
} from "./types";

export type AssessInput = {
  school: School;
  /** Selected passage, in reading order. */
  ayahs: { number: number; arabic: string }[];
  /** What the recogniser produced (words, or phonetic tokens). */
  transcript: string;
  engine: "tajweedformer" | "browser-speech" | "manual-transcript";
  durationSec?: number;
  wordTimings?: WordTiming[];
  acousticHeads?: AcousticHeads | null;
  /** Children in Otrojah, adults in Ahl Al-Quran — changes tone and dosage only. */
  segment?: "child" | "adult";
  flags?: AssessmentFlags;
  /** When the caller already phonetised the audio, letter-level evidence can be used. */
  hasPhoneticFrontEnd?: boolean;
};

const BASE_CONFIDENCE: Record<AssessInput["engine"], number> = {
  tajweedformer: 0.9,
  "browser-speech": 0.74,
  // A human typed the transcript: trust the words, but it is still not acoustic.
  "manual-transcript": 0.95,
};

const DETAILS: Record<FindingKind, { en: string; fr: string; ar: string }> = {
  missing_word: {
    en: "This word was not heard in the recitation.",
    fr: "Ce mot n'a pas été entendu dans la récitation.",
    ar: "لم تُسمع هذه الكلمة في التلاوة.",
  },
  repeated_word: {
    en: "This word was heard twice — often intentional when memorising.",
    fr: "Ce mot a été entendu deux fois — souvent volontaire en mémorisation.",
    ar: "تُكررت هذه الكلمة مرتين، وقد يكون ذلك مقصودًا في الحفظ.",
  },
  substituted_word: {
    en: "A different word was heard at this position.",
    fr: "Un autre mot a été entendu à cette position.",
    ar: "سُمعت كلمة أخرى في هذا الموضع.",
  },
  extra_word: {
    en: "A word that is not part of the verse was heard.",
    fr: "Un mot absent du verset a été entendu.",
    ar: "سُمعت كلمة ليست من الآية.",
  },
  verse_order: {
    en: "The recitation moved to an earlier verse: check the verse order.",
    fr: "La récitation est revenue à un verset précédent : vérifier l'ordre.",
    ar: "انتقلت التلاوة إلى آية سابقة: تحقّق من الترتيب.",
  },
  letter_substitution: {
    en: "One letter differs from the expected articulation.",
    fr: "Une lettre diffère de l'articulation attendue.",
    ar: "يختلف حرف عن المخرج المتوقع.",
  },
  tashkeel: {
    en: "The letters are right but the vowel marking differs.",
    fr: "Les lettres sont correctes mais la voyelle diffère.",
    ar: "الحروف صحيحة لكن الحركة مختلفة.",
  },
  madd: {
    en: "The madd was not held for its expected length.",
    fr: "Le madd n'a pas été tenu sur sa durée attendue.",
    ar: "لم يُمدّ المد بمقداره المتوقع.",
  },
  ghunnah: {
    en: "The nasalisation was not sustained as expected.",
    fr: "La nasalisation n'a pas été tenue comme attendu.",
    ar: "لم تُطل الغنة كما هو متوقع.",
  },
  qalqalah: {
    en: "The qalqalah bounce was missing or softened.",
    fr: "Le rebond de la qalqalah manque ou est affaibli.",
    ar: "قلقلة الحرف مفقودة أو ضعيفة.",
  },
};

/**
 * A finding is only "confirmed" when it rests on evidence that can carry the
 * claim: acoustic heads for Tajweed, a trustworthy transcript for words.
 * Everything else is a question for the teacher.
 */
export function decideVerdict(
  evidence: Finding["evidence"],
  confidence: number,
  threshold: number,
): Finding["verdict"] {
  if (evidence === "expected_only") return "review";
  if (evidence === "acoustic") return confidence >= threshold ? "confirmed" : "review";
  if (evidence === "transcript") return confidence >= threshold ? "confirmed" : "review";
  // Phonetic evidence alone depends on an unvalidated front-end: never confirmed.
  return "review";
}

function timingOf(index: number | null, timings?: WordTiming[]) {
  if (index === null || !timings?.length) return { startMs: null, endMs: null, confidence: null };
  const timing = timings[index];
  if (!timing) return { startMs: null, endMs: null, confidence: null };
  return { startMs: timing.firstMs ?? null, endMs: timing.lastMs ?? null, confidence: timing.confidence ?? null };
}

/**
 * True when two words share their skeleton and differ by at most two letters.
 * Beyond that the word was replaced, not mispronounced.
 */
function isMinorLetterDiff(expected: string, received: string): boolean {
  const a = skeleton(expected);
  const b = skeleton(received);
  if (!a || !b) return false;
  const distance = Math.abs(a.length - b.length) + (a.length === b.length ? 0 : 0);
  if (distance > 1) return false;
  const short = a.length <= b.length ? a : b;
  const long = a.length <= b.length ? b : a;
  let edits = 0;
  for (let i = 0, j = 0; i < short.length && j < long.length; i++, j++) {
    if (short[i] !== long[j]) {
      edits += 1;
      if (short.length === long.length) j -= 1;
    }
    if (edits > 2) return false;
  }
  return edits <= 2;
}

/** Ayah of the closest known word, for insertions that precede any match. */
function nearestAyah(pairs: AlignedPair[], target: AlignedPair): number {
  const index = pairs.indexOf(target);
  for (let i = index; i >= 0; i--) {
    const word = pairs[i].expected;
    if (word) return word.ayahNumber;
  }
  for (let i = index; i < pairs.length; i++) {
    const word = pairs[i].expected;
    if (word) return word.ayahNumber;
  }
  return 1;
}

export function assessRecitation(input: AssessInput): RecitationAssessment {
  const flags = input.flags ?? readAssessmentFlags();
  const segment = input.segment ?? (input.school === "otrojah" ? "child" : "adult");
  const threshold = flags.confidenceThreshold;
  const baseConfidence = BASE_CONFIDENCE[input.engine];

  const allExpected = buildExpectedWords(input.ayahs);
  const expected = allExpected.slice(0, flags.maxWords);
  const received = splitReceived(input.transcript);

  const findings: Finding[] = [];
  let pairs: AlignedPair[] = [];

  if (flags.enabled) {
    pairs = alignWords(expected, received);

    // ── Word-level events ─────────────────────────────────────────────────
    let previousExpectedNorm: string | null = null;
    let previousExpectedVariants: string[] = [];
    for (const pair of pairs) {
      const timing = timingOf(pair.receivedIndex, input.wordTimings);
      const confidence = Math.min(1, Math.max(0.3, timing.confidence ?? baseConfidence));

      if (pair.op === "match" && pair.expected) {
        previousExpectedNorm = pair.expected.norm;
        previousExpectedVariants = pair.expected.normVariants;
        continue;
      }

      if (pair.op === "missing" && pair.expected) {
        findings.push({
          kind: "missing_word",
          ayahNumber: pair.expected.ayahNumber,
          wordIndex: pair.expected.passageIndex,
          wordPositionInAyah: pair.expected.wordPositionInAyah,
          expected: pair.expected.raw,
          received: null,
          evidence: "transcript",
          confidence,
          verdict: decideVerdict("transcript", confidence, threshold),
          startMs: timing.startMs,
          endMs: timing.endMs,
          detail: DETAILS.missing_word,
        });
        continue;
      }

      if (pair.op === "insertion") {
        const norm = pair.receivedNorm ?? "";
        const isRepetition =
          previousExpectedNorm !== null &&
          (norm === previousExpectedNorm || previousExpectedVariants.includes(norm));
        findings.push({
          kind: isRepetition ? "repeated_word" : "extra_word",
          ayahNumber: pair.expected?.ayahNumber ?? nearestAyah(pairs, pair),
          wordIndex: pair.expected?.passageIndex ?? 0,
          wordPositionInAyah: pair.expected?.wordPositionInAyah ?? 0,
          expected: isRepetition ? (previousExpectedNorm ?? norm) : norm,
          received: norm,
          evidence: "transcript",
          confidence,
          verdict: decideVerdict("transcript", confidence, threshold),
          startMs: timing.startMs,
          endMs: timing.endMs,
          detail: isRepetition ? DETAILS.repeated_word : DETAILS.extra_word,
        });
        continue;
      }

      if (pair.op === "substitution" && pair.expected) {
        const receivedNorm = pair.receivedNorm ?? "";
        const diff = letterDiff(pair.expected.raw, receivedNorm);
        const sameSkeleton = skeleton(pair.expected.raw) === skeleton(receivedNorm);
        findings.push({
          kind: "substituted_word",
          ayahNumber: pair.expected.ayahNumber,
          wordIndex: pair.expected.passageIndex,
          wordPositionInAyah: pair.expected.wordPositionInAyah,
          expected: pair.expected.raw,
          received: receivedNorm,
          evidence: "transcript",
          confidence,
          verdict: decideVerdict("transcript", confidence, threshold),
          startMs: timing.startMs,
          endMs: timing.endMs,
          detail: DETAILS.substituted_word,
        });

        if (sameSkeleton) {
          // Same letters, other harakat: a tashkeel question, not a word error.
          findings.push({
            kind: "tashkeel",
            ayahNumber: pair.expected.ayahNumber,
            wordIndex: pair.expected.passageIndex,
            wordPositionInAyah: pair.expected.wordPositionInAyah,
            expected: pair.expected.raw,
            received: receivedNorm,
            evidence: "transcript",
            confidence: Math.min(confidence, 0.7),
            verdict: "review",
            startMs: timing.startMs,
            endMs: timing.endMs,
            detail: DETAILS.tashkeel,
          });
        } else if (diff && isMinorLetterDiff(pair.expected.norm, receivedNorm)) {
          // Only a near-miss (one or two letters) is reported at letter level. A
          // wholly different word is a substitution: reporting both would count the
          // same hesitation twice and inflate the child's error list.
          findings.push({
            kind: "letter_substitution",
            ayahNumber: pair.expected.ayahNumber,
            wordIndex: pair.expected.passageIndex,
            wordPositionInAyah: pair.expected.wordPositionInAyah,
            expected: diff.expectedLetter || pair.expected.raw,
            received: diff.receivedLetter || receivedNorm,
            evidence: input.hasPhoneticFrontEnd && input.engine === "tajweedformer" ? "phonetic" : "transcript",
            confidence: Math.min(confidence, 0.75),
            verdict: "review",
            startMs: timing.startMs,
            endMs: timing.endMs,
            detail: DETAILS.letter_substitution,
          });
        }
        previousExpectedNorm = pair.expected.norm;
        previousExpectedVariants = pair.expected.normVariants;
      }
    }

    // Verse order is measured on the raw sequence, not on the LCS result.
    const regressions = detectVerseOrder(
      input.ayahs.map((ayah) => ({
        ayahNumber: ayah.number,
        words: ayah.arabic.split(/\s+/).filter((word) => word && !/^[\u06D6-\u06ED]+$/.test(word)),
      })),
      received,
    );
    for (const regression of regressions) {
      const firstWord = expected.find((word) => word.ayahNumber === regression.ayahNumber);
      findings.push({
        kind: "verse_order",
        ayahNumber: regression.ayahNumber,
        wordIndex: firstWord?.passageIndex ?? 0,
        wordPositionInAyah: 0,
        expected: firstWord?.raw ?? `#${regression.ayahNumber}`,
        received: received[regression.atReceivedIndex] ?? null,
        evidence: "transcript",
        confidence: baseConfidence,
        verdict: decideVerdict("transcript", baseConfidence, threshold),
        startMs: timingOf(regression.atReceivedIndex, input.wordTimings).startMs,
        endMs: timingOf(regression.atReceivedIndex, input.wordTimings).endMs,
        detail: DETAILS.verse_order,
      });
    }

    if (regressions.length) {
      // Words moved by a verse-order mistake are not "added" words: reporting them
      // twice would inflate the load on a child who simply recited out of order.
      const regressed = new Set(regressions.map((regression) => regression.ayahNumber));
      const movedWords = new Set(
        expected
          .filter((word) => regressed.has(word.ayahNumber))
          .map((word) => normForAlignment(word.raw)),
      );
      const receivedWords = new Set(received.map((word) => normForAlignment(word)).filter(Boolean));
      for (let i = findings.length - 1; i >= 0; i--) {
        const finding = findings[i];
        if (finding.kind === "extra_word") {
          const receivedWord = normForAlignment(finding.received ?? "");
          if (receivedWord && movedWords.has(receivedWord)) findings.splice(i, 1);
        } else if (finding.kind === "missing_word") {
          // The word was recited, just in the wrong verse: not a memory gap.
          const expectedWord = normForAlignment(finding.expected);
          if (regressed.has(finding.ayahNumber) && expectedWord && receivedWords.has(expectedWord)) findings.splice(i, 1);
        }
      }
    }
  }

  // ── Tajweed: targets always, findings only with acoustic evidence ────────
  const targets: TajweedTarget[] = !flags.enabled ? [] : collectTajweedTargets(
    input.ayahs.map((ayah) => ({
      ayahNumber: ayah.number,
      words: ayah.arabic.split(/\s+/).filter((word) => word && !/^[\u06D6-\u06ED]+$/.test(word)),
    })),
  );

  const heads = input.acousticHeads ?? null;
  if (flags.enabled && heads) {
    const scores: { rule: "madd" | "ghunnah" | "qalqalah"; score: number | null | undefined }[] = [
      { rule: "madd", score: heads.madd },
      { rule: "ghunnah", score: heads.ghunnah },
      { rule: "qalqalah", score: heads.qalqalah },
    ];
    for (const { rule, score } of scores) {
      if (score === null || score === undefined) continue;
      const ruleTargets = targets.filter((target) => target.rule === rule);
      if (!ruleTargets.length) continue;
      // A head score is a probability that the rule was observed. Below 0.5 the
      // rule is likely missing; between 0.5 and the threshold it needs review.
      if (score >= 0.5) continue;
      const first = ruleTargets[0];
      findings.push({
        kind: rule,
        ayahNumber: first.ayahNumber,
        wordIndex: first.wordIndex,
        wordPositionInAyah: first.wordPositionInAyah,
        expected: `${first.expectedPhoneme} (${first.variant})`,
        received: null,
        rule,
        ruleVariant: first.variant,
        evidence: "acoustic",
        confidence: Number(Math.min(1, 1 - score).toFixed(2)),
        verdict: decideVerdict("acoustic", Math.min(1, 1 - score), threshold),
        startMs: null,
        endMs: null,
        detail: DETAILS[rule],
      });
    }
  }

  // ── Metrics ─────────────────────────────────────────────────────────────
  const matchedWords = pairs.filter((pair) => pair.op === "match").length;
  const substitutions = findings.filter((finding) => finding.kind === "substituted_word").length;
  const insertions = findings.filter((finding) => finding.kind === "extra_word" || finding.kind === "repeated_word").length;
  const deletions = findings.filter((finding) => finding.kind === "missing_word").length;
  const wordErrorRate = expected.length ? (substitutions + insertions + deletions) / expected.length : 0;
  const letterFindings = findings.filter((finding) => finding.kind === "letter_substitution" || finding.kind === "tashkeel").length;

  const metrics: AssessmentMetrics = {
    expectedWords: expected.length,
    matchedWords,
    wordErrorRate: Number(wordErrorRate.toFixed(3)),
    letterErrorRate: Number((letterFindings / Math.max(1, matchedWords + substitutions)).toFixed(3)),
    coverage: expected.length ? Number((matchedWords / expected.length).toFixed(3)) : 0,
    confidenceAvg: findings.length
      ? Number((findings.reduce((sum, finding) => sum + finding.confidence, 0) / findings.length).toFixed(2))
      : 1,
    confirmed: findings.filter((finding) => finding.verdict === "confirmed").length,
    needsReview: findings.filter((finding) => finding.verdict === "review").length,
    tajweedTargets: targets.length,
  };

  return {
    version: ASSESSMENT_ENGINE_VERSION,
    engine: `${input.engine} + v5.6-local`,
    segment,
    school: input.school,
    findings,
    tajweedTargets: targets,
    metrics,
    practice: buildPractice({ segment, findings, targets }),
    limits: describeLimits({
      hasAcousticHeads: Boolean(heads),
      hasWordTimings: Boolean(input.wordTimings?.length),
      engine: input.engine,
      school: input.school,
    }),
  };
}
