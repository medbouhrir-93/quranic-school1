/**
 * V5-6.39 — Annuler une écriture financière : les règles, sans base de données.
 *
 * Le constat : une écriture saisie par erreur (mauvais montant, mauvais
 * bénéficiaire, doublon d'un reçu) ne pouvait **pas** être annulée. On pouvait la
 * corriger, la rouvrir, la régler — jamais la sortir des comptes. La seule issue
 * était donc de la laisser fausser les totaux, ou de la supprimer en base à la
 * main, ce qui effaçait la trace de ce qui s'était passé.
 *
 * Ce fichier définit l'annulation, et les quatre choix qu'elle impose :
 *
 *  1. **On n'efface rien.** L'écriture reste visible, avec son auteur, sa date et
 *     son motif. Une comptabilité dont on peut retirer une ligne sans laisser de
 *     trace n'est pas une comptabilité.
 *  2. **Une écriture annulée ne compte dans aucun total** — ni encaissée, ni
 *     attendue, ni en retard, ni dans « dépenses par nature ». Elle existe encore,
 *     elle ne pèse plus.
 *  3. **Ses preuves restent attachées.** Une facture annulée garde sa facture :
 *     c'est précisément ce qui permet de comprendre pourquoi elle a été annulée.
 *  4. **Rétablir rend son état d'avant**, jamais un état inventé : une dépense
 *     annulée alors qu'elle était « payée » redevient « payée », pas « à payer ».
 */

import { FINANCE_STATUS, isSettled, type FinanceKind } from "@/lib/finance-entry";

/** Le mot écrit en base. Il n'existe que par l'annulation, jamais à la création. */
export const CANCELLED_STATUS = "cancelled";

/** Dix caractères : moins, ce n'est pas un motif, c'est un haussement d'épaules. */
export const MIN_CANCEL_REASON = 10;
export const MAX_CANCEL_REASON = 500;

export function isCancelled(status: string | null | undefined): boolean {
  return status === CANCELLED_STATUS;
}

export type CancellationCheck =
  | { ok: true; reason: string }
  | { ok: false; code: string; message: string };

/**
 * Peut-on annuler cette écriture, et avec quel motif ?
 *
 * Toute écriture ouverte ou réglée peut être annulée — c'est la règle demandée
 * par la direction : « l'admin peut tout modifier, même après validation ».
 * L'annulation n'est donc pas un privilège du brouillon.
 */
export function checkCancellation(input: {
  kind: FinanceKind;
  status: string | null | undefined;
  reason: string;
}): CancellationCheck {
  const status = input.status ?? FINANCE_STATUS[input.kind].open;
  if (status === CANCELLED_STATUS) {
    return {
      ok: false,
      code: "already_cancelled",
      message: "Cette écriture est déjà annulée. Utilisez « Rétablir » si c'était une erreur.",
    };
  }
  if (!statusOptionsOf(input.kind).includes(status)) {
    return {
      ok: false,
      code: "unknown_status",
      message: `Statut inconnu pour cette nature d'écriture : ${status}.`,
    };
  }
  const reason = input.reason.trim().replace(/\s+/g, " ");
  if (reason.length < MIN_CANCEL_REASON) {
    return {
      ok: false,
      code: "reason_too_short",
      message: `Indiquez le motif de l'annulation en ${MIN_CANCEL_REASON} caractères au moins (erreur de saisie, doublon, écriture non engagée…).`,
    };
  }
  if (reason.length > MAX_CANCEL_REASON) {
    return { ok: false, code: "reason_too_long", message: `Le motif ne peut pas dépasser ${MAX_CANCEL_REASON} caractères.` };
  }
  return { ok: true, reason };
}

function statusOptionsOf(kind: FinanceKind): string[] {
  return [FINANCE_STATUS[kind].open, FINANCE_STATUS[kind].settled];
}

export type RestorationCheck =
  | { ok: true; status: string }
  | { ok: false; code: string; message: string };

/**
 * Rétablir : l'écriture reprend l'état qu'elle avait **avant** l'annulation.
 *
 * Si cet état n'a pas été conservé (ligne annulée avant la migration 0018, ou
 * valeur illisible), on retombe sur l'état « ouvert » — le plus prudent : une
 * écriture rétablie n'est jamais déclarée payée par défaut.
 */
export function checkRestoration(input: {
  kind: FinanceKind;
  status: string | null | undefined;
  statusBefore?: string | null;
}): RestorationCheck {
  if (input.status !== CANCELLED_STATUS) {
    return { ok: false, code: "not_cancelled", message: "Cette écriture n'est pas annulée : il n'y a rien à rétablir." };
  }
  const options = statusOptionsOf(input.kind);
  const before = input.statusBefore ?? null;
  if (before && options.includes(before)) return { ok: true, status: before };
  return { ok: true, status: FINANCE_STATUS[input.kind].open };
}

/** Ce que l'écran écrit sous le motif : « annulée par X le … ». */
export function cancellationNote(input: {
  cancelledBy?: string | null;
  cancelledAt?: string | null;
  reason?: string | null;
}): string {
  const parts: string[] = [];
  if (input.cancelledAt) parts.push(`annulée le ${input.cancelledAt}`);
  if (input.cancelledBy) parts.push(`par ${input.cancelledBy}`);
  if (input.reason) parts.push(`motif : ${input.reason}`);
  return parts.join(" · ");
}

export type CancellableRow = { status?: string | null; amount: number };

/**
 * Un total honnête : les lignes annulées ne comptent pas, les autres sont
 * additionnées telles quelles. Utilisé pour les totaux d'écran **et** pour
 * l'export, afin que les deux ne puissent pas diverger.
 */
export function sumBillable<T extends CancellableRow>(rows: readonly T[], keep?: (row: T) => boolean): number {
  let total = 0;
  for (const row of rows) {
    if (isCancelled(row.status)) continue;
    if (keep && !keep(row)) continue;
    total += row.amount;
  }
  return total;
}

/** Ce que l'école doit voir en haut de l'écran : combien d'écritures sont annulées. */
export function countCancelled(rows: readonly CancellableRow[]): number {
  return rows.reduce((count, row) => (isCancelled(row.status) ? count + 1 : count), 0);
}

/** Une écriture annulée n'est jamais « en retard » : elle n'est plus due. */
export function isOpenAndBillable(kind: FinanceKind, status: string | null | undefined): boolean {
  if (isCancelled(status)) return false;
  return !isSettled(kind, status ?? "");
}
