import type { StudioAnalysisPayload } from "@/db/schema";
import { normalizeArabic } from "@/lib/recitation";
import type { TajweedHeadSummary } from "./engine";

export type ExpectedAyah = {
  number: number;
  arabic: string;
};

type WordToken = {
  ayahNumber: number;
  raw: string;
  norm: string;
};

// Maps TajweedFormer phonetic token names (Arabic consonants + vowel tokens a/u/i/aa/uu/ii)
// into approximate normalized Arabic characters when aligning raw phonetic output.
const PHONETIC_MAP: Record<string, string> = {
  aa: "ا",
  uu: "و",
  ii: "ي",
  a: "",
  u: "",
  i: "",
  "|": " ",
};

export function normalizeRecognizedText(text: string): string {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  // If text looks like space-separated TajweedFormer phonetic units (contains ASCII vowel tokens like a, u, i, aa)
  const isPhoneticUnits = tokens.some((tk) => tk in PHONETIC_MAP || /^[a-z]+$/.test(tk));
  if (isPhoneticUnits) {
    const rebuilt = tokens
      .map((tk) => (tk in PHONETIC_MAP ? PHONETIC_MAP[tk] : normalizeArabic(tk)))
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    return rebuilt;
  }
  return normalizeArabic(text);
}

/**
 * Separate Analysis & Alignment Layer:
 * Compares recognized sounds/words against the verified expected Quranic passage,
 * applies strict confidence gating so low-confidence AI outputs are NEVER shown as confirmed Red errors,
 * and derives validated Tajweed indicators for Madd, Ghunnah, Shaddah, Qalqalah, and Continuity.
 */
export function analyzeStudioRecitation(input: {
  ayahs: ExpectedAyah[];
  transcript: string;
  durationSec: number;
  engine: "tajweedformer" | "browser-speech" | "manual-transcript";
  modelVersion?: string | null;
  wordTimings?: { text: string; firstMs: number; lastMs: number; confidence: number | null }[];
  headSummary?: TajweedHeadSummary | null;
}): StudioAnalysisPayload {
  const expectedWords: WordToken[] = [];
  for (const ayah of input.ayahs) {
    const parts = ayah.arabic.split(/\s+/).filter((w) => !/^[\u06D6-\u06ED]+$/.test(w));
    for (const raw of parts) {
      const norm = normalizeArabic(raw);
      if (norm) expectedWords.push({ ayahNumber: ayah.number, raw, norm });
    }
  }

  const receivedNormList = normalizeRecognizedText(input.transcript).split(/\s+/).filter(Boolean);

  // Dynamic programming word alignment across the entire selected Ayah range
  const rows = expectedWords.length + 1;
  const cols = receivedNormList.length + 1;
  const dp = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) dp[i][0] = i;
  for (let j = 0; j < cols; j++) dp[0][j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      dp[i][j] =
        expectedWords[i - 1].norm === receivedNormList[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
    }
  }

  const wordChecks: StudioAnalysisPayload["wordChecks"] = [];
  let i = expectedWords.length;
  let j = receivedNormList.length;
  let correctWords = 0;

  // Estimate word timestamps evenly if TajweedFormer timings were not provided
  const totalMs = Math.max(1000, (input.durationSec || Math.max(3, expectedWords.length)) * 1000);
  const estStepMs = expectedWords.length ? Math.round(totalMs / expectedWords.length) : 800;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && expectedWords[i - 1].norm === receivedNormList[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
      const w = expectedWords[i - 1];
      const timing = input.wordTimings?.[j - 1];
      const conf = timing?.confidence ?? (input.engine === "manual-transcript" ? 0.95 : 0.86);
      wordChecks.unshift({
        index: i - 1,
        ayahNumber: w.ayahNumber,
        expected: w.raw,
        received: receivedNormList[j - 1],
        status: conf < 0.72 ? "review" : "ok",
        confidence: Number(conf.toFixed(2)),
        startMs: timing?.firstMs ?? (i - 1) * estStepMs,
        endMs: timing?.lastMs ?? i * estStepMs,
      });
      correctWords++;
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      const w = expectedWords[i - 1];
      const timing = input.wordTimings?.[j - 1];
      const conf = timing?.confidence ?? (input.engine === "manual-transcript" ? 0.9 : 0.68);
      // Low-confidence AI predictions (< 0.72) are flagged Amber ('review'), never confirmed Red!
      const status = conf >= 0.8 ? "error" : "review";
      wordChecks.unshift({
        index: i - 1,
        ayahNumber: w.ayahNumber,
        expected: w.raw,
        received: receivedNormList[j - 1],
        status,
        confidence: Number(conf.toFixed(2)),
        startMs: timing?.firstMs ?? (i - 1) * estStepMs,
        endMs: timing?.lastMs ?? i * estStepMs,
        issueType: "incorrect",
      });
      i--;
      j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      const w = expectedWords[i - 1];
      const conf = input.engine === "tajweedformer" ? (input.headSummary?.confMean ?? 0.82) : input.engine === "manual-transcript" ? 0.92 : 0.74;
      wordChecks.unshift({
        index: i - 1,
        ayahNumber: w.ayahNumber,
        expected: w.raw,
        status: receivedNormList.length === 0 ? "review" : conf >= 0.8 ? "error" : "review",
        confidence: Number(conf.toFixed(2)),
        startMs: (i - 1) * estStepMs,
        endMs: i * estStepMs,
        issueType: "missing",
      });
      i--;
    } else if (j > 0) {
      const repeated = j > 1 && receivedNormList[j - 1] === receivedNormList[j - 2];
      const timing = input.wordTimings?.[j - 1];
      const conf = timing?.confidence ?? 0.7;
      wordChecks.unshift({
        index: Math.max(0, i - 1),
        ayahNumber: expectedWords[Math.max(0, i - 1)]?.ayahNumber ?? input.ayahs[0]?.number ?? 1,
        expected: repeated ? receivedNormList[j - 1] : "",
        received: receivedNormList[j - 1],
        status: "review",
        confidence: Number(conf.toFixed(2)),
        startMs: timing?.firstMs ?? Math.max(0, i - 1) * estStepMs,
        endMs: timing?.lastMs ?? i * estStepMs,
        issueType: repeated ? "repeated" : "extra",
      });
      j--;
    }
  }

  const totalWords = Math.max(1, expectedWords.length);
  const accuracy = receivedNormList.length
    ? Math.max(0, Math.min(100, Math.round((correctWords / totalWords) * 100)))
    : 0;
  const confVals = wordChecks.map((w) => w.confidence);
  const confidenceAvg = confVals.length ? Number((confVals.reduce((a, b) => a + b, 0) / confVals.length).toFixed(2)) : 0;

  // Inspect expected passage for Madd, Ghunnah, Shaddah, Qalqalah
  const fullArabic = input.ayahs.map((a) => a.arabic).join(" ");
  const hasShaddah = /ّ/.test(fullArabic);
  const hasGhunnah = /[نم]ّ|[نًٌٍ]/.test(fullArabic);
  const hasMadd = /[آ]|[\u064E]ا|[\u064F]و|[\u0650]ي|\u0670/.test(fullArabic);
  const hasQalqalah = /[قطبجد]ْ|[قطبجد]$/.test(normalizeArabic(fullArabic));

  const hs = input.headSummary;
  const hasNeuralHeads = input.engine === "tajweedformer" && Boolean(hs);

  const tajweedIndicators: StudioAnalysisPayload["tajweedIndicators"] = [];

  if (hasMadd) {
    const ratio = hs && hs.n40 > 0 ? hs.n40 / Math.max(1, totalWords) : 0;
    const status = hasNeuralHeads ? (ratio >= 3 ? "ok" : "review") : "review";
    tajweedIndicators.push({
      rule: "madd",
      status,
      confidence: hasNeuralHeads ? 0.78 : 0.55,
      detail: hasNeuralHeads
        ? "Madd elongation timing frames observed; verify 2 / 4–5 / 6 count balance on replay."
        : "Madd letters appear in this passage. Listen & compare against the reciter to verify 2 / 4–5 / 6 harakat.",
      detailAr: hasNeuralHeads
        ? "تم رصد أزمنة المد في التلاوة؛ راجع توازن الحركات (2 أو 4–5 أو 6) عند الاستماع."
        : "تحتوي الآيات على حروف مد؛ قارن تسجيلك بتلاوة القارئ لضبط مقدار المد.",
      detailFr: hasNeuralHeads
        ? "Durées de Madd observées ; vérifiez l'équilibre de 2, 4–5 ou 6 temps à la réécoute."
        : "Ce passage contient des lettres de Madd ; comparez avec le récitateur pour vérifier les durées.",
    });
  }

  if (hasGhunnah) {
    const ghOk = hs ? hs.ghunnaFrames >= 4 : false;
    tajweedIndicators.push({
      rule: "ghunnah",
      status: hasNeuralHeads ? (ghOk ? "ok" : "review") : "review",
      confidence: hasNeuralHeads ? 0.76 : 0.52,
      detail: hasNeuralHeads
        ? `Ghunnah head detected ${hs!.ghunnaFrames} nasal resonance frames (~${hs!.ghunnaFrames * 20} ms).`
        : "Noon/Meem Mushaddadah or Tanween present — hold nasal Ghunnah cleanly for 2 counts.",
      detailAr: hasNeuralHeads
        ? `رصد النموذج ${hs!.ghunnaFrames} إطاراً للغنة (~${hs!.ghunnaFrames * 20} مللي ثانية).`
        : "يوجد موضع غنة (نّ/مّ أو تنوين)؛ احرص على إتمام الغنة بمقدار حركتين.",
      detailFr: hasNeuralHeads
        ? `La tête Ghunnah a détecté ${hs!.ghunnaFrames} trames nasales (~${hs!.ghunnaFrames * 20} ms).`
        : "Présence de Ghunnah : maintenez la résonance nasale pendant 2 temps.",
    });
  }

  if (hasShaddah) {
    const gemOk = hs ? hs.gemHeldFrames >= 2 : false;
    tajweedIndicators.push({
      rule: "shaddah",
      status: hasNeuralHeads ? (gemOk ? "ok" : "review") : "review",
      confidence: hasNeuralHeads ? 0.77 : 0.55,
      detail: hasNeuralHeads
        ? `Gemination (Shaddah) head detected ${hs!.gemHeldFrames} held consonant frames.`
        : "Shaddah markers occur in this passage — emphasize doubled letters without rushing.",
      detailAr: hasNeuralHeads
        ? `رصد النموذج ${hs!.gemHeldFrames} إطاراً لتشديد الحروف (الشدة).`
        : "توجد حروف مشددة في هذا المقطع؛ أعطِ الحرف المشدد حقه من الضغط والزمن.",
      detailFr: hasNeuralHeads
        ? `La tête Shaddah a détecté ${hs!.gemHeldFrames} trames de gémination.`
        : "Présence de Shaddah : appuyez bien la lettre doublée sans précipitation.",
    });
  }

  if (hasQalqalah) {
    const qFrames = hs ? hs.qalqalahSughraFrames + hs.qalqalahKubraFrames : 0;
    tajweedIndicators.push({
      rule: "qalqalah",
      status: hasNeuralHeads ? (qFrames >= 1 ? "ok" : "review") : "review",
      confidence: hasNeuralHeads ? 0.72 : 0.5,
      detail: hasNeuralHeads
        ? `Qalqalah head detected ${hs!.qalqalahSughraFrames} Sughra and ${hs!.qalqalahKubraFrames} Kubra frames.`
        : "Qalqalah letters (ق ط ب ج د) occur here — keep the bounce crisp without adding a vowel.",
      detailAr: hasNeuralHeads
        ? `رصد النموذج ${hs!.qalqalahSughraFrames} إطاراً للقلقلة الصغرى و${hs!.qalqalahKubraFrames} للكبرى.`
        : "توجد حروف قلقلة (قطب جد)؛ احرص على نطقها بنبرة واضحة دون تحريكها.",
      detailFr: hasNeuralHeads
        ? `La tête Qalqalah a relevé ${hs!.qalqalahSughraFrames} trames Sughrâ et ${hs!.qalqalahKubraFrames} Kubrâ.`
        : "Présence de lettres de Qalqalah (ق ط ب ج د) : gardez un rebond net sans voyelle.",
    });
  }

  const repeatCount = wordChecks.filter((w) => w.issueType === "repeated").length;
  const missingCount = wordChecks.filter((w) => w.issueType === "missing").length;
  const continuityScore = Math.max(0, Math.min(100, accuracy - repeatCount * 6 - missingCount * 5));
  tajweedIndicators.push({
    rule: "continuity",
    status: continuityScore >= 82 ? "ok" : continuityScore >= 60 ? "review" : "error",
    confidence: 0.8,
    detail: `Continuity ${continuityScore}% (${repeatCount} repeated, ${missingCount} omitted words).`,
    detailAr: `استمرارية التلاوة ${continuityScore}% (${repeatCount} تكرار، ${missingCount} نقص).`,
    detailFr: `Continuité ${continuityScore}% (${repeatCount} répétition(s), ${missingCount} omission(s)).`,
  });

  const suggestions: string[] = [];
  const suggestionsAr: string[] = [];
  const suggestionsFr: string[] = [];

  if (!receivedNormList.length) {
    suggestions.push("No clear speech was detected. Check microphone permission or type/adjust the heard words.");
    suggestionsAr.push("لم يُلتقط كلام واضح. تحقق من إذن الميكروفون أو عدّل النص المسموع يدوياً.");
    suggestionsFr.push("Aucune parole claire détectée. Vérifiez le microphone ou ajustez la transcription.");
  } else {
    if (missingCount > 0) {
      suggestions.push("Slow down at the marked omitted words, listen to the Ayah twice, then retry.");
      suggestionsAr.push("تأنَّ عند الكلمات الناقصة، استمع للآية مرتين ثم أعد المحاولة.");
      suggestionsFr.push("Ralentissez aux mots omis, réécoutez le verset deux fois puis réessayez.");
    }
    if (repeatCount > 0) {
      suggestions.push("Recite the full phrase calmly in one breath to reduce restarts.");
      suggestionsAr.push("اتلُ العبارة كاملة بهدوء في نفسٍ واحد لتقليل التكرار والتردد.");
      suggestionsFr.push("Récitez la phrase d'un trait calmement pour éviter les répétitions.");
    }
    if (accuracy >= 88 && missingCount === 0) {
      suggestions.push("Strong alignment! Submit this take to your teacher for final Tajweed verification.");
      suggestionsAr.push("تطابق ممتاز! يمكنك إرسال التسجيل للمعلم للاعتماد والتوجيه.");
      suggestionsFr.push("Très bon alignement ! Soumettez cet essai à votre enseignant pour validation.");
    }
  }

  return {
    engine: input.engine,
    engineLabel:
      input.engine === "tajweedformer"
        ? `Quran-Lab TajweedFormer V4${input.modelVersion ? ` (${input.modelVersion})` : ""}`
        : input.engine === "browser-speech"
          ? "Browser Speech Recognition + Phonetic Alignment"
          : "Manual Transcript + Verified Mushaf Alignment",
    modelVersion: input.modelVersion ?? null,
    accuracy,
    confidenceAvg,
    continuityScore,
    correctWords,
    totalWords: expectedWords.length,
    wordChecks,
    tajweedIndicators,
    suggestions,
    suggestionsAr,
    suggestionsFr,
    disclaimer:
      "AI observations are assistive indicators (NPL-1.2) and never replace a qualified teacher's Tajweed evaluation.",
  };
}
