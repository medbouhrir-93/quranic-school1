"use client";

// Browser integration for Quran-Lab's official TajweedFormer Web SDK (@quran-lab/tajweedformer 3.1.6).
// Licence: Quran-Lab No-Profit License 1.2 (NPL-1.2).
// - Runs on-device in WebAssembly (SIMD128) inside a module Worker.
// - Never fabricated: if no Quran Lab web key (qlk_v1_...) is configured, or the browser/network
//   cannot load the model, this returns a structured diagnostic so the Studio falls back gracefully.

import type { TajweedClient, TajweedModel, TajweedSession, TajweedHeads, TajweedDecoded } from "@quran-lab/tajweedformer";

export type TajweedHeadSummary = {
  n40: number;
  confMean: number | null;
  gemHeldFrames: number;
  gemTotalFrames: number;
  qalqalahSughraFrames: number;
  qalqalahKubraFrames: number;
  ghunnaFrames: number;
  pauseFrames: number;
};

export type TajweedFormerTakeResult = {
  usedTajweedFormer: boolean;
  modelVersion: string | null;
  decodedText: string;
  words: { text: string; firstMs: number; lastMs: number; confidence: number | null }[];
  tokens: { name: string; firstMs: number; peakMs: number; lastMs: number; confidence: number | null }[];
  headSummary: TajweedHeadSummary | null;
  errorCode?: string;
  errorMessage?: string;
};

let cachedClient: TajweedClient | null = null;
let cachedKey = "";
let cachedModel: TajweedModel | null = null;

export function getConfiguredQuranLabKey(schoolKey?: string | null): string | null {
  const k = (schoolKey || process.env.NEXT_PUBLIC_QURANLAB_KEY || "").trim();
  return k.startsWith("qlk_") ? k : null;
}

export async function loadTajweedFormerModel(
  key: string,
  audience: "general" | "children",
  onProgress?: (pct: number) => void,
): Promise<{ model: TajweedModel | null; errorCode?: string; errorMessage?: string }> {
  if (typeof window === "undefined") {
    return { model: null, errorCode: "runtime_unsupported", errorMessage: "Browser environment required." };
  }
  if (cachedModel && cachedKey === key) return { model: cachedModel };

  try {
    const sdk = await import("@quran-lab/tajweedformer");
    if (!cachedClient || cachedKey !== key) {
      if (cachedClient) await cachedClient.close().catch(() => undefined);
      cachedClient = await sdk.TajweedClient.create({
        key,
        appVersion: "3.1.6",
        storage: audience === "children" ? "otrojah-tajweed" : "ahl-tajweed",
        audience,
        analytics: "off",
      });
      cachedKey = key;
    }
    await cachedClient.prefetch({
      onProgress: (p) => {
        if (onProgress && p.bytesTotal > 0) {
          onProgress(Math.min(99, Math.round((p.bytesDone / p.bytesTotal) * 100)));
        }
      },
    });
    cachedModel = await cachedClient.model();
    onProgress?.(100);
    return { model: cachedModel };
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "engine_failed";
    const fix = (err as { fix?: string })?.fix ?? "";
    const msg = err instanceof Error ? err.message : "Could not initialize TajweedFormer.";
    return { model: null, errorCode: code, errorMessage: fix ? `${msg} (${fix})` : msg };
  }
}

export function summarizeHeads(heads: TajweedHeads | null): TajweedHeadSummary | null {
  if (!heads) return null;
  const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
  const confHead = heads.get("conf");
  let confMean: number | null = null;
  if (confHead && confHead.values.length > 0) {
    let sum = 0;
    for (let i = 0; i < confHead.values.length; i++) sum += sigmoid(confHead.values[i]);
    confMean = sum / confHead.values.length;
  }

  // `gem`: [frames x 2] classes ['single', 'held']
  const gemHead = heads.get("gem");
  let gemHeldFrames = 0;
  const gemTotalFrames = gemHead?.frames ?? 0;
  if (gemHead) {
    for (let f = 0; f < gemHead.frames; f++) {
      if (gemHead.values[f * 2 + 1] > gemHead.values[f * 2]) gemHeldFrames++;
    }
  }

  // `attr_qalqalah`: [frames x 3] classes ['none', 'sughra', 'kubra']
  const qHead = heads.get("attr_qalqalah");
  let qalqalahSughraFrames = 0;
  let qalqalahKubraFrames = 0;
  if (qHead) {
    for (let f = 0; f < qHead.frames; f++) {
      const n = qHead.values[f * 3];
      const s = qHead.values[f * 3 + 1];
      const k = qHead.values[f * 3 + 2];
      if (k > n && k > s) qalqalahKubraFrames++;
      else if (s > n && s >= k) qalqalahSughraFrames++;
    }
  }

  // `attr_ghunna`: [frames x 5] classes ['none', 'plain', 'geminate', 'ikhfa', 'idgham']
  const gHead = heads.get("attr_ghunna");
  let ghunnaFrames = 0;
  if (gHead) {
    for (let f = 0; f < gHead.frames; f++) {
      const noneProb = gHead.values[f * 5];
      let maxOther = 0;
      for (let c = 1; c < 5; c++) if (gHead.values[f * 5 + c] > maxOther) maxOther = gHead.values[f * 5 + c];
      if (maxOther > noneProb) ghunnaFrames++;
    }
  }

  // `timing_log_probs`: [frames x 38], id 0 = pause
  const tHead = heads.get("timing_log_probs");
  let pauseFrames = 0;
  if (tHead) {
    for (let f = 0; f < tHead.frames; f++) {
      const base = f * tHead.classes;
      let best = 0;
      for (let c = 1; c < tHead.classes; c++) {
        if (tHead.values[base + c] > tHead.values[base + best]) best = c;
      }
      if (best === 0) pauseFrames++;
    }
  }

  return {
    n40: heads.get("log_probs")?.frames ?? 0,
    confMean,
    gemHeldFrames,
    gemTotalFrames,
    qalqalahSughraFrames,
    qalqalahKubraFrames,
    ghunnaFrames,
    pauseFrames,
  };
}

export async function startTajweedFormerSession(
  model: TajweedModel,
  onDecoded: (decoded: TajweedDecoded) => void,
): Promise<TajweedSession> {
  return model.listen({
    endOnSilenceMs: 1800,
    onChunk: (chunk) => {
      onDecoded(chunk.decoded);
    },
  });
}

export async function finishTajweedFormerSession(
  session: TajweedSession,
  model: TajweedModel,
  surahNumber: number,
  fromAyah: number,
  toAyah: number,
): Promise<TajweedFormerTakeResult> {
  session.reportRecited(surahNumber, fromAyah, toAyah);
  const heads = await session.finish();
  const decoded = heads.decoded();
  return {
    usedTajweedFormer: true,
    modelVersion: model.version,
    decodedText: decoded.text,
    words: decoded.words.map((w) => ({
      text: w.text,
      firstMs: w.firstMs,
      lastMs: w.lastMs,
      confidence: w.confidence,
    })),
    tokens: decoded.tokens.map((tk) => ({
      name: tk.name,
      firstMs: tk.firstMs,
      peakMs: tk.peakMs,
      lastMs: tk.lastMs,
      confidence: tk.confidence,
    })),
    headSummary: summarizeHeads(heads),
  };
}
