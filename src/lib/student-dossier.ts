/**
 * V5-6.40 — Le dossier d'un élève : les calculs, sans base de données.
 *
 * La question qu'on pose au téléphone à un parent — « où en est mon enfant ? » —
 * demandait jusqu'ici d'ouvrir cinq écrans : la fiche élèves, les présences, la
 * finance, les évaluations et le journal d'audit. Ce fichier rassemble les
 * chiffres qui répondent à cette question, **une seule fois**, pour que la page
 * du dossier et ses tests ne puissent pas diverger.
 *
 * Trois principes :
 *  1. **Les totaux sont ceux de la finance** : une écriture annulée (lot 6.39) ne
 *     compte ni dans « reçu » ni dans « restant dû ». Le dossier ne réinvente pas
 *     sa comptabilité.
 *  2. **Une justification non décidée ne change rien** : elle est comptée comme
 *     « en attente », jamais comme une absence reconnue.
 *  3. **Aucun chiffre n'est inventé** : un taux de présence sans registre est
 *     `null`, pas `0 %` — un zéro affiché ferait croire à un élève absent.
 */

import { isCancelled } from "@/lib/finance-cancellation";

export type AttendanceRecord = { status: string; date?: string };

export type AttendanceSummary = {
  total: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  /** Présences + retards sur le total, en pourcentage arrondi ; `null` sans registre. */
  rate: number | null;
  /** Absences non justifiées, c'est-à-dire celles qui restent à traiter. */
  unjustified: number;
};

export function summarizeAttendance(rows: readonly AttendanceRecord[]): AttendanceSummary {
  let present = 0;
  let late = 0;
  let absent = 0;
  let excused = 0;
  for (const row of rows) {
    if (row.status === "present") present += 1;
    else if (row.status === "late") late += 1;
    else if (row.status === "absent") absent += 1;
    else if (row.status === "excused") excused += 1;
  }
  const total = rows.length;
  return {
    total,
    present,
    late,
    absent,
    excused,
    rate: total ? Math.round(((present + late) / total) * 100) : null,
    unjustified: absent,
  };
}

export type TuitionRecord = { amount: number; status?: string | null };

export type TuitionSummary = {
  /** Argent effectivement entré, annulations exclues. */
  received: number;
  /** Ce qu'il reste à percevoir — les annulations ne sont pas dues. */
  outstanding: number;
  /** Montant des écritures annulées : affiché à part, jamais mélangé. */
  cancelledAmount: number;
  cancelledCount: number;
  entries: number;
};

export function summarizeTuition(rows: readonly TuitionRecord[]): TuitionSummary {
  let received = 0;
  let outstanding = 0;
  let cancelledAmount = 0;
  let cancelledCount = 0;
  for (const row of rows) {
    if (isCancelled(row.status)) {
      cancelledAmount += row.amount;
      cancelledCount += 1;
      continue;
    }
    if (row.status === "paid") received += row.amount;
    else if (row.status === "waived") continue; // exonéré : ni reçu, ni dû
    else outstanding += row.amount;
  }
  return { received, outstanding, cancelledAmount, cancelledCount, entries: rows.length };
}

export type JustificationRecord = { status: string };

export type JustificationSummary = { pending: number; accepted: number; rejected: number };

export function summarizeJustifications(rows: readonly JustificationRecord[]): JustificationSummary {
  const summary: JustificationSummary = { pending: 0, accepted: 0, rejected: 0 };
  for (const row of rows) {
    if (row.status === "pending") summary.pending += 1;
    else if (row.status === "accepted") summary.accepted += 1;
    else if (row.status === "rejected") summary.rejected += 1;
  }
  return summary;
}

export type MasteryRecord = { mastery: number; page?: number };

export type ProgressSummary = { ranges: number; pages: number; averageMastery: number | null };

export function summarizeProgress(rows: readonly MasteryRecord[]): ProgressSummary {
  if (!rows.length) return { ranges: 0, pages: 0, averageMastery: null };
  const pages = rows.reduce((sum, row) => sum + (row.page ?? 0), 0);
  const mastery = rows.reduce((sum, row) => sum + row.mastery, 0);
  return { ranges: rows.length, pages, averageMastery: Math.round(mastery / rows.length) };
}

/**
 * Qui peut ouvrir ce dossier ?
 *
 *  - la direction : toujours ;
 *  - l'élève lui-même, ou son parent : `personal` ;
 *  - l'enseignant : seulement dans son périmètre pédagogique (classe, halaqa,
 *    remplacement actif) — calculé par `canAccessStudent`, pas ici.
 */
export function dossierAccess(input: {
  role: string | null | undefined;
  isSelf: boolean;
  isParent: boolean;
  inTeachingScope: boolean;
}): { canView: boolean; reason: string } {
  if (!input.role) return { canView: false, reason: "Authentification requise." };
  if (input.role === "admin") return { canView: true, reason: "Direction" };
  if (input.isParent) return { canView: true, reason: "Parent de l'élève" };
  if (input.isSelf) return { canView: true, reason: "Élève lui-même" };
  if (input.inTeachingScope) return { canView: true, reason: "Enseignant en charge" };
  return { canView: false, reason: "Cet élève n'est pas dans votre périmètre." };
}

/** Les sections du dossier, dans l'ordre où un parent les lit. */
export const DOSSIER_SECTIONS = [
  "identity",
  "attendance",
  "tuition",
  "progress",
  "history",
] as const;

export type DossierSection = (typeof DOSSIER_SECTIONS)[number];

/** Un montant en dollars canadiens, depuis des cents. Jamais de `NaN` à l'écran. */
export function formatCents(cents: number): string {
  const value = Number.isFinite(cents) ? cents : 0;
  return (value / 100).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
