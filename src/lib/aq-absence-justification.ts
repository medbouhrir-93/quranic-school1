/**
 * V5-6.38 — Justification d'absence à Ahl Al-Quran : les règles, sans base de données.
 *
 * La seconde école applique **exactement** les règles du lot 6.16 — un jour non
 * saisi n'est pas une absence, un retard n'est pas une absence, une demande ne
 * change rien avant décision, une décision acceptée seule transforme l'absence
 * en `excused`. Ces règles ne sont donc pas réécrites ici : elles sont
 * réutilisées telles quelles depuis `lib/absence-justification`, pour qu'une
 * correction de formulation profite aux deux écoles d'un coup.
 *
 * Ce fichier ajoute ce qui est propre à la seconde école :
 *  - **qui** peut déposer et **qui** peut décider (l'élève est un adulte inscrit,
 *    il n'y a pas de compte parent ; c'est donc le périmètre halaqa qui compte) ;
 *  - le **résumé** d'un dossier, pour que l'écran dise « 2 en attente » sans
 *    recompter à sa façon ;
 *  - les libellés affichés, en français, sans code brut.
 */

import {
  applyJustificationDecision,
  checkJustificationRequest,
  justificationStatusLabel,
  type Attachment,
  type JustificationCheck,
  type JustificationRequest,
} from "@/lib/absence-justification";

export {
  ALLOWED_ATTACHMENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_FILE_NAME_LENGTH,
  MAX_REASON_LENGTH,
  MIN_REASON_LENGTH,
  applyJustificationDecision,
  checkJustificationRequest,
  justificationStatusLabel,
} from "@/lib/absence-justification";

export type AqJustificationStatus = "pending" | "accepted" | "rejected";

export const AQ_JUSTIFICATION_STATUSES: readonly AqJustificationStatus[] = ["pending", "accepted", "rejected"];

export function isAqJustificationStatus(value: unknown): value is AqJustificationStatus {
  return typeof value === "string" && (AQ_JUSTIFICATION_STATUSES as readonly string[]).includes(value);
}

/** Rôles de la seconde école. Un élève est un adulte inscrit, pas un enfant. */
export type AqRole = "admin" | "teacher" | "student";

/**
 * Qui peut déposer une demande pour cette ligne de registre ?
 *
 *  - l'intéressé lui-même (il explique son propre jour manqué) ;
 *  - l'administration, qui saisit parfois au téléphone ;
 *  - l'enseignant de CETTE halaqa, et seulement d'elle : justifier l'absence
 *    d'un élève qu'on n'encadre pas n'est pas une compétence, c'est une
 *    intrusion.
 */
export function canSubmitAqJustification(input: {
  role: AqRole | string;
  isOwner: boolean;
  teachesHalaqa: boolean;
}): boolean {
  if (input.role === "admin") return true;
  if (input.isOwner) return true;
  return input.role === "teacher" && input.teachesHalaqa;
}

/**
 * Qui peut décider ? L'école : l'administration toujours, l'enseignant de la
 * halaqa concernée. Un élève ne décide jamais de sa propre justification —
 * c'est précisément ce que la validation à deux temps signifie.
 */
export function canDecideAqJustification(input: { role: AqRole | string; teachesHalaqa: boolean }): boolean {
  if (input.role === "admin") return true;
  return input.role === "teacher" && input.teachesHalaqa;
}

export type AqJustificationSummaryRow = { status: string; fileName?: string | null };

export type AqJustificationSummary = {
  total: number;
  pending: number;
  accepted: number;
  rejected: number;
  withAttachment: number;
};

/** Le résumé affiché par l'écran — une seule définition, testée. */
export function summarizeAqJustifications(rows: readonly AqJustificationSummaryRow[]): AqJustificationSummary {
  const summary: AqJustificationSummary = { total: rows.length, pending: 0, accepted: 0, rejected: 0, withAttachment: 0 };
  for (const row of rows) {
    if (row.status === "pending") summary.pending += 1;
    else if (row.status === "accepted") summary.accepted += 1;
    else if (row.status === "rejected") summary.rejected += 1;
    if (row.fileName) summary.withAttachment += 1;
  }
  return summary;
}

/** Libellé d'état, tel qu'affiché. Jamais de code brut à l'écran. */
export function aqJustificationStatusLabel(status: string): string {
  return justificationStatusLabel(status);
}

/** Ce que la décision laisse au registre, dit à l'élève. */
export function aqDecisionFamilyMessage(decision: "accepted" | "rejected", attendanceStatus: string): string {
  return applyJustificationDecision({ attendanceStatus, decision }).familyMessage;
}

/** Action journalisée par l'école, calculée à un seul endroit. */
export function aqJustificationAuditAction(step: "submit" | "accepted" | "rejected"): string {
  return `aq.attendance.justification.${step}`;
}

/**
 * Enveloppe de la validation « première école » pour une ligne de registre de
 * la seconde. Elle existe pour que la route n'ait pas à recopier la traduction
 * entre `status` de `aq_attendance` et les règles communes — et pour qu'un test
 * puisse la vérifier sans base.
 */
export function checkAqJustification(input: {
  attendanceStatus: string | null;
  reason: string;
  attachment?: { name: string; type: string; base64: string } | null;
}): JustificationCheck {
  const payload: JustificationRequest = {
    attendanceStatus: input.attendanceStatus,
    reason: input.reason,
    attachment: input.attachment ?? null,
  };
  return checkJustificationRequest(payload);
}

export type { Attachment };
