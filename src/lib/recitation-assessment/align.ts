/**
 * V5-6 — Word alignment with typed operations.
 *
 * The existing analyzer already runs a Levenshtein alignment and produces
 * green/amber/red word cells. What it does not do is say *what kind* of event it
 * saw, which is what a teacher needs: a skipped word, a word recited twice (very
 * common — and often legitimate in memorisation), a substituted word, or a jump
 * to the next verse.
 *
 * The alignment is deterministic (longest common subsequence, then a left-to-right
 * reconciliation), so the same recording always yields the same report.
 */
import { normalizeArabic } from "@/lib/recitation";

/**
 * Normalisation used ONLY by the assessment layer.
 *
 * `normalizeArabic` deletes the dagger alif (U+0670), which is how Uthmani writes
 * a long "aa" that a plain orthography spells with a real alif. Deleting it made
 * "ٱلْعَٰلَمِينَ" compare as "العلمين" against a perfect recitation of
 * "العالمين" — a false substitution on every passage containing a dagger alif.
 * Here it is turned INTO an alif instead, and harakat are then dropped.
 */
export function normForAlignment(value: string): string {
  return normalizeArabic(
    value
      .replace(/\u0670/g, "ا")
      .replace(/\u06E1|\u06E2|\u06E5|\u06E6|\u06E7|\u06E8/g, ""),
  );
}

export type ExpectedWord = {
  raw: string;
  norm: string;
  /**
   * Accepted spellings of the same word. The Uthmani text writes some long "aa"
   * with a dagger alif that everyday orthography drops (ٱلرَّحْمَٰنِ / الرحمن).
   * A perfect recitation must never be flagged because of that convention, so the
   * comparison accepts both forms while keeping one canonical value.
   */
  normVariants: string[];
  ayahNumber: number;
  wordPositionInAyah: number;
  /** 0-based index of the word in the whole passage. */
  passageIndex: number;
};

export type Op = "match" | "missing" | "substitution" | "insertion";

export type AlignedPair = {
  op: Op;
  expected: ExpectedWord | null;
  receivedNorm: string | null;
  /** Index of the received word, for timings. */
  receivedIndex: number | null;
};

export function buildExpectedWords(ayahs: { number: number; arabic: string }[]): ExpectedWord[] {
  const words: ExpectedWord[] = [];
  for (const ayah of ayahs) {
    // Pure waqf/sajda marks are not words.
    const parts = ayah.arabic.split(/\s+/).filter((word) => word && !/^[\u06D6-\u06ED]+$/.test(word));
    for (let i = 0; i < parts.length; i++) {
      const primary = normForAlignment(parts[i]);
      const withoutDagger = normForAlignment(parts[i].replace(/\u0670/g, ""));
      words.push({
        raw: parts[i],
        norm: primary,
        normVariants: primary === withoutDagger ? [primary] : [primary, withoutDagger],
        ayahNumber: ayah.number,
        wordPositionInAyah: i,
        passageIndex: words.length,
      });
    }
  }
  return words;
}

export function splitReceived(transcript: string): string[] {
  return normForAlignment(transcript).split(/\s+/).filter(Boolean);
}

/**
 * Longest-common-subsequence alignment of the expected and the recognised words.
 * O(n*m) time, O(m) memory — a passage of a few hundred words is instant.
 */
export function alignWords(expected: ExpectedWord[], received: string[]): AlignedPair[] {
  const n = expected.length;
  const m = received.length;
  // table[i][j] = LCS length of expected[i..] and received[j..]
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const same = (index: number, value: string) => expected[index].normVariants.includes(value);

  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] =
        same(i, received[j])
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  const ops: AlignedPair[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (same(i, received[j])) {
      ops.push({ op: "match", expected: expected[i], receivedNorm: received[j], receivedIndex: j });
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      ops.push({ op: "missing", expected: expected[i], receivedNorm: null, receivedIndex: null });
      i++;
    } else {
      ops.push({ op: "insertion", expected: null, receivedNorm: received[j], receivedIndex: j });
      j++;
    }
  }
  while (i < n) {
    ops.push({ op: "missing", expected: expected[i], receivedNorm: null, receivedIndex: null });
    i++;
  }
  while (j < m) {
    ops.push({ op: "insertion", expected: null, receivedNorm: received[j], receivedIndex: j });
    j++;
  }

  return reconcileSubstitutions(ops, expected, received);
}

/**
 * A deletion immediately followed by an insertion is almost always one word heard
 * wrong rather than two separate events. Pairing them keeps the report readable
 * and gives the letter-level comparison something to chew on.
 */
function reconcileSubstitutions(ops: AlignedPair[], expected: ExpectedWord[], received: string[]): AlignedPair[] {
  const out: AlignedPair[] = [];
  for (let i = 0; i < ops.length; i++) {
    const current = ops[i];
    const next = ops[i + 1];
    if (current.op === "missing" && next?.op === "insertion") {
      out.push({
        op: "substitution",
        expected: current.expected,
        receivedNorm: next.receivedNorm,
        receivedIndex: next.receivedIndex,
      });
      i++;
      continue;
    }
    out.push(current);
  }

  // Same-length substitutions that differ only by one letter are substitutions,
  // not a missing + extra pair; nothing else to do here, but keep the invariant
  // documented.
  void expected;
  void received;
  return out;
}

/** Strip harakat to compare letter skeletons (tashkeel-only differences). */
export function skeleton(value: string): string {
  return normForAlignment(value).replace(/[\u064E\u064F\u0650\u064B\u064C\u064D\u0652\u0651]/g, "");
}

/**
 * Difference between two words at the letter level.
 * Returns null when the skeletons are identical (i.e. only harakat differ).
 */
export function letterDiff(
  expected: string,
  received: string,
): { expectedLetter: string; receivedLetter: string; index: number } | null {
  const a = Array.from(skeleton(expected)).filter((char) => char.trim());
  const b = Array.from(skeleton(received)).filter((char) => char.trim());
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) {
    if (a[i] !== b[i]) {
      return { expectedLetter: a[i] ?? "", receivedLetter: b[i] ?? "", index: i };
    }
  }
  return null;
}


/**
 * Verse-order regression detection.
 *
 * A plain LCS alignment cannot see a jump back in the verses: it simply reports
 * the re-ordered words as insertions, because matching as many words as possible
 * always beats matching a contiguous run. So we ask a different question: where
 * does each verse FIRST appear in what was recited? If verse 2 starts before
 * verse 1, the student changed the order.
 *
 * Two consecutive words must match for a verse to count as "started", which keeps
 * a single shared word (اللَّه, قَالَ…) from triggering a false alarm.
 */
export function detectVerseOrder(
  passage: { ayahNumber: number; words: string[] }[],
  received: string[],
): { ayahNumber: number; atReceivedIndex: number }[] {
  // Every place where each verse can start (a verse opening is often repeated
  // verbatim elsewhere: "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ" starts both 1:3 and 1:1's tail).
  const candidates = new Map<number, number[]>();
  for (const ayah of passage) {
    const norms = ayah.words.map((word) => normForAlignment(word)).filter(Boolean);
    if (!norms.length) continue;
    const positions: number[] = [];
    for (let j = 0; j < received.length; j++) {
      if (received[j] !== norms[0]) continue;
      const contiguous = norms.length === 1 || received[j + 1] === norms[1];
      if (contiguous) positions.push(j);
    }
    if (positions.length) candidates.set(ayah.ayahNumber, positions);
  }

  // Greedy, order-preserving assignment: as long as an occurrence exists after the
  // previous verse, the order is admissible. Only a verse that can no longer be
  // placed after its predecessor is a regression — so a shared refrain never fires.
  const regressions: { ayahNumber: number; atReceivedIndex: number }[] = [];
  let cursor = -1;
  for (const ayahNumber of [...candidates.keys()].sort((a, b) => a - b)) {
    const positions = candidates.get(ayahNumber) ?? [];
    const next = positions.find((position) => position > cursor);
    if (next !== undefined) {
      cursor = next;
      continue;
    }
    regressions.push({ ayahNumber, atReceivedIndex: positions[0] });
    break;
  }
  return regressions;
}
