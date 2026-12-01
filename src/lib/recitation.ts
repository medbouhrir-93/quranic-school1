export type WordIssue = {
  type: "missing" | "repeated" | "incorrect" | "extra";
  expected: string;
  received: string;
  position: number;
};

export type RecitationAnalysis = {
  accuracy: number;
  correctWords: number;
  totalWords: number;
  issues: WordIssue[];
  feedback: string[];
  tajweedNotes: string[];
  engine: string;
};

export function normalizeArabic(value: string) {
  return value
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\u0600-\u06FF\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Levenshtein-style word alignment. Insertions adjacent to an identical word are
// labelled repetitions; other insertions are extra words and substitutions are
// marked incorrect. This gives actionable, deterministic feedback offline.
export function analyzeRecitation(expectedText: string, transcript: string): RecitationAnalysis {
  const expected = normalizeArabic(expectedText).split(" ").filter(Boolean);
  const received = normalizeArabic(transcript).split(" ").filter(Boolean);
  const rows = expected.length + 1;
  const cols = received.length + 1;
  const dp = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) dp[i][0] = i;
  for (let j = 0; j < cols; j++) dp[0][j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      dp[i][j] = expected[i - 1] === received[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
    }
  }
  const issues: WordIssue[] = [];
  let i = expected.length;
  let j = received.length;
  let correct = 0;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && expected[i - 1] === received[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
      correct++;
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      issues.unshift({ type: "incorrect", expected: expected[i - 1], received: received[j - 1], position: i });
      i--;
      j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      issues.unshift({ type: "missing", expected: expected[i - 1], received: "", position: i });
      i--;
    } else if (j > 0) {
      const repeated = j > 1 && received[j - 1] === received[j - 2];
      issues.unshift({ type: repeated ? "repeated" : "extra", expected: "", received: received[j - 1], position: i + 1 });
      j--;
    }
  }
  const total = Math.max(expected.length, received.length, 1);
  const accuracy = Math.max(0, Math.round((1 - (total - correct) / Math.max(expected.length, 1)) * 100));
  const feedback: string[] = [];
  if (!received.length) feedback.push("No speech transcript was captured. Recite again near the microphone or enter the teacher transcript.");
  else if (!issues.length) feedback.push("Excellent match: every recognised word is present and in the correct order.");
  if (issues.some((issue) => issue.type === "missing")) feedback.push("Slow down at the marked omissions, then repeat the phrase three times from memory.");
  if (issues.some((issue) => issue.type === "repeated")) feedback.push("A repeated word can signal hesitation. Listen once, then recite the complete Ayah without restarting.");
  if (issues.some((issue) => issue.type === "incorrect")) feedback.push("Compare the substituted words with the Mushaf and practise each word pair separately.");
  const tajweedNotes = buildTajweedNotes(expectedText, transcript, issues);
  return {
    accuracy,
    correctWords: correct,
    totalWords: expected.length,
    issues,
    feedback,
    tajweedNotes,
    engine: "Local word-alignment analysis (not an acoustic pronunciation model)",
  };
}

function buildTajweedNotes(expected: string, transcript: string, issues: WordIssue[]) {
  const notes: string[] = [];
  if (/[ًٌٍ]/.test(expected)) notes.push("Tanween is present: check the appropriate idgham, ikhfa, iqlab or izhar with your teacher.");
  if (/ّ/.test(expected)) notes.push("Shaddah detected: give the doubled letter its full emphasis and timing.");
  if (/[قطبجد]/.test(normalizeArabic(expected))) notes.push("Qalqalah letters occur in this passage; avoid adding an extra vowel at a stop.");
  if (issues.length) notes.push("Word substitutions can change makhraj and vowel length; review the highlighted words before the next attempt.");
  if (!transcript.trim()) notes.push("Acoustic makhraj and madd timing require a teacher or a dedicated speech model; no such judgement has been simulated.");
  else notes.push("These are text-based Tajweed prompts, not a claim of precise acoustic makhraj measurement.");
  return notes.slice(0, 3);
}
