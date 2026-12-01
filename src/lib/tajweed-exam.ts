/**
 * V5-6.18 — Examen chronométré : les règles du temps, sans base et sans horloge.
 *
 * Un chronomètre d'examen n'est utile que s'il ne peut pas être contourné par un
 * simple rechargement de page. Trois décisions, donc :
 *
 *  1. **Le départ est enregistré côté serveur.** Rouvrir le questionnaire
 *     reprend le temps restant ; il ne redonne pas un délai complet.
 *  2. **Un dépassement ne détruit pas le travail.** Si l'élève envoie après
 *     l'échéance, sa copie est enregistrée et marquée « hors délai » : perdre une
 *     heure de travail parce que le réseau a ralenti serait injuste et
 *     pédagogiquement absurde. La direction voit le drapeau, elle décide.
 *  3. **Une petite marge est tolérée** (`GRACE_SECONDS`) : le temps de l'aller-
 *     retour réseau et d'un clic. Elle ne rend pas un examen infini, elle évite
 *     de pénaliser une latence.
 *
 * Aucune fonction de ce module ne lit l'horloge : `now` est toujours fourni, ce
 * qui rend les règles testables au cas près.
 */

export const MIN_TIME_LIMIT_SECONDS = 60;
export const MAX_TIME_LIMIT_SECONDS = 7200;
/** Marge d'envoi : au-delà, la copie est marquée hors délai (mais conservée). */
export const GRACE_SECONDS = 30;

export type TimeLimitCheck = { ok: true; seconds: number } | { ok: false; message: string };

/** Valide une durée d'examen (en secondes) telle que saisie par l'enseignant. */
export function checkTimeLimit(value: unknown): TimeLimitCheck {
  if (value === null || value === undefined || value === "") return { ok: true, seconds: 0 };
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || !Number.isInteger(seconds)) {
    return { ok: false, message: "La durée doit être un nombre entier de secondes." };
  }
  if (seconds === 0) return { ok: true, seconds: 0 };
  if (seconds < MIN_TIME_LIMIT_SECONDS) {
    return { ok: false, message: `Une durée inférieure à ${MIN_TIME_LIMIT_SECONDS} secondes n'a pas de sens : un examen dure au moins une minute.` };
  }
  if (seconds > MAX_TIME_LIMIT_SECONDS) {
    return { ok: false, message: `Une durée supérieure à ${MAX_TIME_LIMIT_SECONDS / 3600} heures n'est plus un examen chronométré.` };
  }
  return { ok: true, seconds };
}

/**
 * Nombre de secondes restantes, jamais négatif — et **jamais plus que la durée
 * de l'examen**.
 *
 * V5-6.44 — l'incident : sur un examen de 420 secondes, l'écran affichait 421.
 * Cause : `deadline_at` est calculé **par la base** (`now()`, à la microseconde)
 * tandis que l'horloge du serveur applicatif est un `Date` JavaScript, arrondi à
 * la milliseconde **vers le bas**. Il en résulte un écart de quelques dixièmes de
 * milliseconde que `Math.ceil` transforme en une seconde entière offerte à
 * l'élève. Le test l'a vu : `expected 421 to be less than or equal to 420`.
 *
 * La correction ne « bricole » pas l'arrondi : elle énonce l'invariant qu'on
 * veut vraiment tenir. Un compte à rebours va de 0 à la durée, pas au-delà.
 */
export function remainingSeconds(input: {
  deadlineAt: Date | null;
  now: Date;
  /** Durée totale de l'examen : la borne haute du compte à rebours. */
  limitSeconds?: number | null;
}): number | null {
  if (!input.deadlineAt) return null;
  const delta = input.deadlineAt.getTime() - input.now.getTime();
  if (delta <= 0) return 0;
  const seconds = Math.ceil(delta / 1000);
  const limit = input.limitSeconds;
  if (typeof limit === "number" && Number.isFinite(limit) && limit > 0) {
    return Math.min(seconds, Math.floor(limit));
  }
  return seconds;
}

/** « 12:05 » — affichage du compte à rebours. */
export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export type ExamTiming = {
  /** L'envoi est accepté : il l'est toujours, même hors délai. */
  accepted: true;
  timedOut: boolean;
  durationSeconds: number;
  limitSeconds: number;
};

/**
 * Qualifie un envoi par rapport au délai.
 *
 * `limitSeconds = 0` (ou absence de session) ⇒ pas de chronomètre : la copie est
 * simplement horodatée, et jamais marquée hors délai.
 */
export function evaluateExamTiming(input: {
  startedAt: Date | null;
  submittedAt: Date;
  limitSeconds: number | null | undefined;
  graceSeconds?: number;
}): ExamTiming {
  const limit = Number(input.limitSeconds ?? 0);
  const start = input.startedAt;
  if (!start || !Number.isFinite(limit) || limit <= 0) {
    return { accepted: true, timedOut: false, durationSeconds: start ? Math.max(0, Math.round((input.submittedAt.getTime() - start.getTime()) / 1000)) : 0, limitSeconds: 0 };
  }
  const durationSeconds = Math.max(0, Math.round((input.submittedAt.getTime() - start.getTime()) / 1000));
  const grace = input.graceSeconds ?? GRACE_SECONDS;
  return { accepted: true, timedOut: durationSeconds > limit + grace, durationSeconds, limitSeconds: limit };
}

/** Message destiné à l'élève, jamais un code. */
export function timingMessage(timing: ExamTiming): string | null {
  if (!timing.timedOut) return null;
  return `Copie reçue après le temps imparti (${formatClock(timing.durationSeconds)} pour ${formatClock(timing.limitSeconds)}). Elle est conservée : votre enseignant jugera.`;
}
