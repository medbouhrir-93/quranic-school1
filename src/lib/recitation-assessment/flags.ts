/**
 * V5-6 — Feature flags and safe defaults.
 *
 * Every capability added by this batch is switchable, and the defaults are the
 * conservative ones: the deterministic local engine is on, anything that needs a
 * model, a GPU or a network hop is off until the school explicitly enables it.
 * `npm run dev` keeps working even if every flag is missing or wrong.
 */

export type AcousticSource = "off" | "tajweedformer" | "service";

export type AssessmentFlags = {
  /** Master switch. `false` disables the whole assessment layer (Studio unaffected). */
  enabled: boolean;
  /** Which acoustic front-end may be used to obtain phonemes. */
  acoustic: AcousticSource;
  /** Hard guard: never let audio leave the machine unless explicitly allowed. */
  allowExternalAudio: boolean;
  /** Isolated Python service (quran-transcript sidecar), only used when acoustic="service". */
  serviceUrl: string | null;
  /** Below this confidence, a finding is never "confirmed". */
  confidenceThreshold: number;
  /** Cap the work done per request so a long passage cannot freeze a request. */
  maxWords: number;
};

const truthy = (value: string | undefined) => value === "1" || value === "true" || value === "on" || value === "yes";

function clamp(value: number, min: number, max: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}

export function readAssessmentFlags(env: Record<string, string | undefined> = process.env): AssessmentFlags {
  const rawAcoustic = (env.QURAN_ASSESSMENT_ACOUSTIC ?? "off").trim().toLowerCase();
  const acoustic: AcousticSource =
    rawAcoustic === "tajweedformer" || rawAcoustic === "service" ? (rawAcoustic as AcousticSource) : "off";

  const rawThreshold = Number(env.QURAN_ASSESSMENT_CONFIDENCE ?? "0.8");
  const rawMaxWords = Number(env.QURAN_ASSESSMENT_MAX_WORDS ?? "400");

  const serviceUrl = (env.QURAN_ASSESSMENT_SERVICE_URL ?? "").trim();
  // A service is only reachable when a URL is actually configured; otherwise the
  // engine silently degrades to the local text layer instead of failing.
  const usableService = acoustic === "service" && /^https?:\/\//.test(serviceUrl) ? serviceUrl : null;

  return {
    // Master switch: on by default because it is fully local and deterministic.
    enabled: env.QURAN_ASSESSMENT_ENABLED === undefined ? true : truthy(env.QURAN_ASSESSMENT_ENABLED),
    acoustic: usableService ? "service" : acoustic === "tajweedformer" ? "tajweedformer" : "off",
    allowExternalAudio: env.QURAN_ASSESSMENT_ALLOW_EXTERNAL_AUDIO === undefined
      ? false
      : truthy(env.QURAN_ASSESSMENT_ALLOW_EXTERNAL_AUDIO),
    serviceUrl: usableService,
    confidenceThreshold: clamp(rawThreshold, 0.5, 0.99),
    maxWords: Math.round(clamp(rawMaxWords, 20, 2000)),
  };
}

export const ASSESSMENT_ENGINE_VERSION = "5.6.0";
