/**
 * V5-6.34 — Une écriture financière, et les deux états qu'elle peut avoir.
 *
 * Le vocabulaire existait déjà, dispersé : les frais disent `pending` / `paid`,
 * les rémunérations `due` / `paid`, les dépenses et les recettes n'avaient rien.
 * Ce fichier est le seul endroit où l'on décide quels mots désignent « ouvert » et
 * « réglé » — l'API comme l'écran le lisent ici, donc ils ne peuvent pas diverger.
 *
 * Rien n'est stocké dans ce fichier : ce sont les valeurs écrites en base.
 */
export type FinanceKind = "tuition" | "payroll" | "expense" | "income";

export type FinanceStatusPair = {
  /** Ce qui reste à percevoir ou à payer. */
  open: string;
  /** Ce qui est encaissé ou versé. */
  settled: string;
};

export const FINANCE_STATUS: Record<FinanceKind, FinanceStatusPair> = {
  tuition: { open: "pending", settled: "paid" },
  payroll: { open: "due", settled: "paid" },
  expense: { open: "due", settled: "paid" },
  income: { open: "pending", settled: "received" },
};

/** Les statuts acceptés pour cette nature d'écriture, dans l'ordre d'affichage. */
export function statusOptions(kind: FinanceKind): string[] {
  return [FINANCE_STATUS[kind].open, FINANCE_STATUS[kind].settled];
}

export function isValidStatus(kind: FinanceKind, value: unknown): boolean {
  return typeof value === "string" && statusOptions(kind).includes(value);
}

export function isSettled(kind: FinanceKind, value: string | null | undefined): boolean {
  return value === FINANCE_STATUS[kind].settled;
}

/**
 * Une écriture est-elle en retard ? Une dépense « à payer » ou une rémunération
 * « due » dont l'échéance est passée : c'est ce que la direction doit voir en
 * haut de l'écran, avant les totaux.
 */
export function isOverdue(kind: FinanceKind, status: string, referenceDate: string, today: string): boolean {
  if (isSettled(kind, status)) return false;
  if (kind === "payroll") return referenceDate < today.slice(0, 7);
  return referenceDate < today;
}

export const FINANCE_KINDS: FinanceKind[] = ["tuition", "payroll", "expense", "income"];

export function isFinanceKind(value: unknown): value is FinanceKind {
  return typeof value === "string" && (FINANCE_KINDS as string[]).includes(value);
}
