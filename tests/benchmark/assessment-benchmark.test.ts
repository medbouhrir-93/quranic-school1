import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assessRecitation, readAssessmentFlags, type RecitationAssessment } from "@/lib/recitation-assessment";
import { normForAlignment } from "@/lib/recitation-assessment/align";

/**
 * V5-6 — Banc d'essai du moteur d'évaluation de la récitation.
 *
 * Ce test ne valide pas le moteur : il le MESURE. Il ne s'exécute que si un corpus
 * annoté existe réellement. Sans corpus d'enregistrements annotés par un
 * enseignant, il est ignoré et l'écrit le dit — c'est volontaire, on ne fabrique
 * pas de chiffres avant/après avec des données inventées.
 *
 * Corpus attendu (JSONL, une ligne = un enregistrement) :
 *   {
 *     "id": "otrojah-2026-03-01-eleve-12",
 *     "school": "otrojah",                       // otrojah | ahl-alquran
 *     "segment": "child",                        // child | adult
 *     "engine": "browser-speech",                // transcript | phonetic | acoustic
 *     "ayahs": [{ "number": 1, "arabic": "بِسْمِ ٱللَّهِ …" }],
 *     "transcript": "بسم الله الرحمن الرحيم …",   // ce que le moteur a reçu
 *     "durationSec": 42,
 *     "annotator": "enseignant-otrojah-A",
 *     "gold": [
 *       { "kind": "missing_word", "ayahNumber": 1, "word": "ٱلرَّحْمَٰنِ" }
 *     ]
 *   }
 *
 * `gold` contient UNIQUEMENT ce que l'enseignant a réellement entendu, y compris
 * les hésitations volontaires (waqf/wasl) qu'il ne faut pas compter comme fautes.
 * Un enregistrement sans défaut a `"gold": []` — ces cas comptent autant, ils
 * mesurent les faux positifs.
 */

type GoldEntry = {
  id: string;
  school?: "otrojah" | "ahl-alquran";
  segment?: "child" | "adult";
  engine?: "tajweedformer" | "browser-speech" | "manual-transcript";
  ayahs: { number: number; arabic: string }[];
  transcript: string;
  durationSec?: number;
  annotator?: string;
  gold: { kind: string; ayahNumber?: number; word?: string }[];
};

const CORPUS_PATH = process.env.BENCH_CORPUS ?? join(process.cwd(), "docs", "benchmarks", "corpus", "recitation-gold.jsonl");
const OUT_DIR = join(process.cwd(), "docs", "benchmarks");
const hasCorpus = existsSync(CORPUS_PATH);

function readCorpus(path: string): GoldEntry[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("//"))
    .map((line) => JSON.parse(line) as GoldEntry);
}

/** Match a detected finding against an annotated (human) one. */
function sameFinding(
  finding: RecitationAssessment["findings"][number],
  gold: { kind: string; ayahNumber?: number; word?: string },
) {
  if (finding.kind !== gold.kind) return false;
  if (typeof gold.ayahNumber === "number" && finding.ayahNumber !== gold.ayahNumber) return false;
  if (gold.word) {
    const target = normForAlignment(gold.word);
    const candidates = [normForAlignment(finding.expected), normForAlignment(finding.received ?? "")];
    if (!candidates.includes(target)) return false;
  }
  return true;
}

function percentile(values: number[], p: number) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

describe.skipIf(!hasCorpus)("benchmark V5-6 — moteur d'évaluation", () => {
  it("measures precision, recall, review rate and latency on the annotated corpus", () => {
    const corpus = readCorpus(CORPUS_PATH);
    expect(corpus.length).toBeGreaterThan(0);

    const flags = readAssessmentFlags();
    let tp = 0;
    let fp = 0;
    let fn = 0;
    const latencies: number[] = [];
    const perSegment: Record<string, { count: number; tp: number; fp: number; fn: number }> = {};
    const rows: string[] = [];

    for (const entry of corpus) {
      const started = performance.now();
      const result = assessRecitation({
        school: entry.school ?? "otrojah",
        ayahs: entry.ayahs,
        transcript: entry.transcript,
        engine: entry.engine ?? "browser-speech",
        durationSec: entry.durationSec ?? 0,
        segment: entry.segment ?? "child",
        flags,
      });
      latencies.push(performance.now() - started);

      const gold = entry.gold ?? [];
      const matchedGold = new Set<number>();
      let entryFp = 0;
      for (const finding of result.findings) {
        const index = gold.findIndex((item, position) => !matchedGold.has(position) && sameFinding(finding, item));
        if (index >= 0) {
          matchedGold.add(index);
          tp += 1;
        } else {
          fp += 1;
          entryFp += 1;
        }
      }
      const entryFn = gold.length - matchedGold.size;
      fn += entryFn;

      const bucket = (perSegment[entry.segment ?? "child"] ??= { count: 0, tp: 0, fp: 0, fn: 0 });
      bucket.count += 1;
      bucket.tp += matchedGold.size;
      bucket.fp += entryFp;
      bucket.fn += entryFn;

      rows.push(
        `| ${entry.id} | ${gold.length} | ${matchedGold.size} | ${entryFp} | ${entryFn} | ${result.metrics.confidenceAvg.toFixed(2)} | ${result.findings.filter((f) => f.verdict === "review").length} |`,
      );
    }

    const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

    const report = {
      generatedAt: new Date().toISOString(),
      corpus: CORPUS_PATH,
      flags,
      recordings: corpus.length,
      findings: { truePositives: tp, falsePositives: fp, falseNegatives: fn, precision, recall, f1 },
      latencyMs: { p50: percentile(latencies, 50), p95: percentile(latencies, 95), max: Math.max(...latencies) },
      perSegment,
      rows,
    };

    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, "benchmark-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    writeFileSync(
      join(OUT_DIR, "benchmark-report.md"),
      [
        "# Benchmark — moteur d'évaluation de la récitation (V5-6)",
        "",
        `Généré le ${report.generatedAt} sur **${corpus.length}** enregistrement(s) annoté(s).`,
        "",
        "| Mesure | Valeur |",
        "| --- | --- |",
        `| Précision | ${(precision * 100).toFixed(1)} % |`,
        `| Rappel | ${(recall * 100).toFixed(1)} % |`,
        `| F1 | ${(f1 * 100).toFixed(1)} % |`,
        `| Faux positifs | ${fp} |`,
        `| Faux négatifs | ${fn} |`,
        `| Latence p50 / p95 / max | ${percentile(latencies, 50).toFixed(1)} / ${percentile(latencies, 95).toFixed(1)} / ${Math.max(...latencies).toFixed(1)} ms |`,
        "",
        "| Enregistrement | Annotés | Trouvés | Faux positifs | Manqués | Confiance moy. | À relire |",
        "| --- | --- | --- | --- | --- | --- | --- |",
        ...rows,
        "",
        "> Aucun chiffre ne vaut sans le corpus qui le produit : ce fichier est écrasé",
        "> à chaque exécution et doit être archivé avec la version du moteur (`engineVersion`).",
        "",
      ].join("\n"),
      "utf8",
    );

    // A release gate, not a vanity metric: on a real corpus the engine must not
    // invent findings, and must not miss more than a third of what teachers heard.
    if (corpus.length >= 20) {
      expect(precision).toBeGreaterThan(0.85);
      expect(recall).toBeGreaterThan(0.65);
    }
  });
});
