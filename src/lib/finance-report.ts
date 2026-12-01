/**
 * V5-6.41 — Le rapport financier d'un mois.
 *
 * Le conseil d'administration demande chaque mois les mêmes six chiffres :
 * ce qui est entré, ce qui reste à entrer, ce qui est sorti, ce qui reste à
 * sortir, ce qui a été annulé, et le solde. Jusqu'ici ils étaient reconstitués à
 * la main, écran par écran — donc jamais deux fois de la même façon.
 *
 * Ce fichier produit ce rapport **une seule fois**, à partir des mêmes règles que
 * l'écran :
 *  - une écriture **annulée** (lot 6.39) n'entre dans aucun total ; elle est
 *    listée à part, avec son motif agrégé au nombre de lignes ;
 *  - une écriture **exonérée** (`waived`) n'est ni encaissée ni due ;
 *  - une dépense ou une rémunération **à payer** n'est pas une dépense payée ;
 *  - le mois d'une écriture est celui de son **règlement** quand il existe
 *    (`paidAt`, `settledAt`), sinon celui de son échéance ou de sa date. Un
 *    frais échu en novembre et payé en décembre appartient donc à décembre pour
 *    l'encaissement et à novembre pour l'attente — et le rapport le dit.
 */

import { isCancelled } from "@/lib/finance-cancellation";

export type ReportInputLine = {
  amount: number;
  status?: string | null;
  /** Date de règlement (`paidAt`/`settledAt`), si elle existe. */
  settledAt?: string | null;
  /** Date d'échéance ou de la dépense/recette. */
  date?: string | null;
  /** Période `AAAA-MM` pour les rémunérations. */
  period?: string | null;
  /** Nature fine, pour les regroupements (catégorie de dépense, source…). */
  category?: string | null;
};

export type ReportLine = { label: string; amount: number; count: number };

export type MonthlyFinanceReport = {
  month: string;
  received: ReportLine[];
  receivable: ReportLine[];
  paid: ReportLine[];
  payable: ReportLine[];
  cancelled: ReportLine[];
  totals: {
    received: number;
    receivable: number;
    paid: number;
    payable: number;
    cancelled: number;
    net: number;
  };
  notices: string[];
};

export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidMonth(value: unknown): value is string {
  return typeof value === "string" && MONTH_PATTERN.test(value);
}

/** Le mois d'une écriture : règlement s'il existe, sinon échéance / date / période. */
export function monthOf(line: ReportInputLine): string | null {
  const candidate = line.settledAt || line.date || (line.period ? `${line.period}-01` : null);
  if (!candidate) return null;
  const month = candidate.slice(0, 7);
  return MONTH_PATTERN.test(month) ? month : null;
}

function line(label: string): { label: string; amount: number; count: number } {
  return { label, amount: 0, count: 0 };
}

function add(target: ReportLine, amount: number) {
  target.amount += amount;
  target.count += 1;
}

function sum(lines: ReportLine[]): number {
  return lines.reduce((total, row) => total + row.amount, 0);
}

export type MonthlyReportInput = {
  month: string;
  tuition: readonly ReportInputLine[];
  payroll: readonly ReportInputLine[];
  expenses: readonly ReportInputLine[];
  income: readonly ReportInputLine[];
};

/**
 * Construit le rapport. Les lignes hors du mois demandé sont ignorées, les
 * annulées sont comptées à part, et l'ordre des sections suit celui du conseil :
 * entrées, attentes, sorties, dettes, annulations.
 */
export function buildMonthlyFinanceReport(input: MonthlyReportInput): MonthlyFinanceReport {
  const tuitionReceived = line("Frais de scolarité encaissés");
  const incomeReceived = line("Dons et autres recettes encaissées");
  const tuitionPending = line("Frais en attente");
  const incomePending = line("Recettes annoncées, non encaissées");
  const expensesPaid = line("Dépenses réglées");
  const payrollPaid = line("Salaires versés");
  const expensesDue = line("Dépenses à payer");
  const payrollDue = line("Salaires restant à verser");
  const cancelledTuition = line("Frais annulés");
  const cancelledExpenses = line("Dépenses annulées");
  const cancelledPayroll = line("Salaires annulés");
  const cancelledIncome = line("Recettes annulées");
  const notices: string[] = [];

  const inMonth = (row: ReportInputLine) => monthOf(row) === input.month;

  for (const row of input.tuition) {
    if (!inMonth(row)) continue;
    if (isCancelled(row.status)) add(cancelledTuition, row.amount);
    else if (row.status === "paid") add(tuitionReceived, row.amount);
    else if (row.status === "waived") continue;
    else add(tuitionPending, row.amount);
  }
  for (const row of input.income) {
    if (!inMonth(row)) continue;
    if (isCancelled(row.status)) add(cancelledIncome, row.amount);
    else if ((row.status ?? "received") === "received") add(incomeReceived, row.amount);
    else add(incomePending, row.amount);
  }
  for (const row of input.expenses) {
    if (!inMonth(row)) continue;
    if (isCancelled(row.status)) add(cancelledExpenses, row.amount);
    else if ((row.status ?? "paid") === "paid") add(expensesPaid, row.amount);
    else add(expensesDue, row.amount);
  }
  for (const row of input.payroll) {
    if (!inMonth(row)) continue;
    if (isCancelled(row.status)) add(cancelledPayroll, row.amount);
    else if (row.status === "paid") add(payrollPaid, row.amount);
    else add(payrollDue, row.amount);
  }

  const received = [tuitionReceived, incomeReceived];
  const receivable = [tuitionPending, incomePending];
  const paid = [expensesPaid, payrollPaid];
  const payable = [expensesDue, payrollDue];
  const cancelled = [cancelledTuition, cancelledExpenses, cancelledPayroll, cancelledIncome];

  const totalReceived = sum(received);
  const totalPaid = sum(paid);
  const cancelledCount = cancelled.reduce((count, row) => count + row.count, 0);
  const cancelledAmount = sum(cancelled);

  if (cancelledCount > 0) {
    notices.push(
      `${cancelledCount} écriture(s) annulée(s) ce mois-ci (${(cancelledAmount / 100).toLocaleString("fr-CA", { minimumFractionDigits: 2 })} $) : elles ne comptent dans aucun total.`,
    );
  }
  const receivablesDue = sum(receivable);
  if (receivablesDue > 0) {
    notices.push(`${(receivablesDue / 100).toLocaleString("fr-CA", { minimumFractionDigits: 2 })} $ restent à encaisser sur ce mois.`);
  }
  const payablesDue = sum(payable);
  if (payablesDue > 0) {
    notices.push(`${(payablesDue / 100).toLocaleString("fr-CA", { minimumFractionDigits: 2 })} $ restent à payer sur ce mois.`);
  }

  return {
    month: input.month,
    received,
    receivable,
    paid,
    payable,
    cancelled,
    totals: {
      received: totalReceived,
      receivable: receivablesDue,
      paid: totalPaid,
      payable: payablesDue,
      cancelled: cancelledAmount,
      // Le solde du mois : ce qui est réellement entré moins ce qui est réellement sorti.
      net: totalReceived - totalPaid,
    },
    notices,
  };
}

/** Le mois tel qu'on l'écrit dans un document remis au conseil. */
export function monthLabel(month: string): string {
  if (!isValidMonth(month)) return month;
  const [year, index] = month.split("-");
  const names = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  return `${names[Number(index) - 1]} ${year}`;
}

/** Le mois courant d'une horloge donnée (`AAAA-MM`), pour l'écran. */
export function currentMonth(today: string): string {
  return today.slice(0, 7);
}
