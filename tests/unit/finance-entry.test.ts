import { describe, expect, it } from "vitest";
import { FINANCE_STATUS, isFinanceKind, isOverdue, isSettled, isValidStatus, statusOptions } from "@/lib/finance-entry";

/**
 * V5-6.34 — Le vocabulaire des statuts financiers.
 *
 * Ces tests verrouillent la seule chose qui doit rester vraie partout : quels
 * mots veulent dire « ouvert » et « réglé ». Si l'API et l'écran se mettent à en
 * décider chacun de leur côté, une écriture réglée s'affichera « en attente ».
 */
describe("statuts financiers", () => {
  it("garde les mots déjà en base pour les frais et les rémunérations", () => {
    expect(FINANCE_STATUS.tuition).toEqual({ open: "pending", settled: "paid" });
    expect(FINANCE_STATUS.payroll).toEqual({ open: "due", settled: "paid" });
  });

  it("donne aux dépenses et aux recettes leurs propres mots", () => {
    expect(FINANCE_STATUS.expense).toEqual({ open: "due", settled: "paid" });
    expect(FINANCE_STATUS.income).toEqual({ open: "pending", settled: "received" });
  });

  it("n'accepte que les deux statuts de la nature concernée", () => {
    expect(statusOptions("income")).toEqual(["pending", "received"]);
    expect(isValidStatus("income", "received")).toBe(true);
    // « paid » est valable pour une dépense, pas pour une recette : les deux
    // vocabulaires ne se mélangent jamais, même si les tables se ressemblent.
    expect(isValidStatus("income", "paid")).toBe(false);
    expect(isValidStatus("expense", "paid")).toBe(true);
    expect(isValidStatus("expense", "received")).toBe(false);
    expect(isValidStatus("payroll", "pending")).toBe(false);
    expect(isValidStatus("tuition", undefined)).toBe(false);
  });

  it("reconnaît une écriture réglée", () => {
    expect(isSettled("income", "received")).toBe(true);
    expect(isSettled("income", "pending")).toBe(false);
    expect(isSettled("payroll", "paid")).toBe(true);
    expect(isSettled("payroll", null)).toBe(false);
  });

  it("ne signale en retard que ce qui est encore ouvert et échu", () => {
    // Une rémunération se juge au mois ; une dépense, au jour.
    expect(isOverdue("payroll", "due", "2026-10", "2026-11-24")).toBe(true);
    expect(isOverdue("payroll", "due", "2026-11", "2026-11-24")).toBe(false);
    expect(isOverdue("payroll", "paid", "2026-01", "2026-11-24")).toBe(false);
    expect(isOverdue("expense", "due", "2026-11-01", "2026-11-24")).toBe(true);
    expect(isOverdue("expense", "paid", "2026-11-01", "2026-11-24")).toBe(false);
    expect(isOverdue("tuition", "pending", "2026-11-24", "2026-11-24")).toBe(false);
  });

  it("refuse une nature d'écriture inventée", () => {
    expect(isFinanceKind("tuition")).toBe(true);
    expect(isFinanceKind("salary")).toBe(false);
    expect(isFinanceKind(null)).toBe(false);
  });
});
