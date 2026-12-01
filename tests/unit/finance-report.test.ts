import { describe, expect, it } from "vitest";
import { buildMonthlyFinanceReport, currentMonth, isValidMonth, monthLabel, monthOf } from "@/lib/finance-report";

/**
 * V5-6.41 — Le rapport financier d'un mois, sans base.
 *
 * Ce que ces tests protègent :
 *  1. le mois d'une écriture est celui de son **règlement** quand il existe : un
 *     frais échu en novembre et payé en décembre appartient à décembre ;
 *  2. une écriture **annulée** ne compte dans aucun total mais reste comptée et
 *     affichée à part ;
 *  3. une écriture **exonérée** n'est ni encaissée ni due ;
 *  4. « à payer » n'est pas « payé », et le solde est entrées − sorties réelles ;
 *  5. les lignes d'un autre mois ne fuient pas dans le rapport.
 */

const base = { tuition: [], payroll: [], expenses: [], income: [] };

describe("le mois d'une écriture", () => {
  it("privilégie la date de règlement", () => {
    expect(monthOf({ amount: 1, settledAt: "2026-12-02", date: "2026-11-10" })).toBe("2026-12");
  });

  it("retombe sur la date d'échéance, puis sur la période", () => {
    expect(monthOf({ amount: 1, date: "2026-11-10" })).toBe("2026-11");
    expect(monthOf({ amount: 1, period: "2026-11" })).toBe("2026-11");
  });

  it("renvoie null quand aucune date n'est exploitable", () => {
    expect(monthOf({ amount: 1 })).toBeNull();
    expect(monthOf({ amount: 1, date: "10/11/2026" })).toBeNull();
  });

  it("reconnaît un mois valide, et refuse le reste", () => {
    expect(isValidMonth("2026-11")).toBe(true);
    expect(isValidMonth("2026-13")).toBe(false);
    expect(isValidMonth("2026-1")).toBe(false);
    expect(isValidMonth("")).toBe(false);
  });

  it("nomme le mois en français", () => {
    expect(monthLabel("2026-11")).toBe("novembre 2026");
    expect(monthLabel("2026-01")).toBe("janvier 2026");
    expect(monthLabel("pas un mois")).toBe("pas un mois");
  });

  it("déduit le mois courant d'une horloge", () => {
    expect(currentMonth("2026-11-30")).toBe("2026-11");
  });
});

describe("construction du rapport", () => {
  it("sépare encaissé, en attente, réglé et à payer", () => {
    const report = buildMonthlyFinanceReport({
      ...base,
      month: "2026-11",
      tuition: [
        { amount: 12000, status: "paid", settledAt: "2026-11-05" },
        { amount: 12000, status: "pending", date: "2026-11-30" },
      ],
      income: [{ amount: 30000, status: "received", date: "2026-11-02" }],
      expenses: [{ amount: 45000, status: "paid", date: "2026-11-03" }],
      payroll: [
        { amount: 120000, status: "paid", settledAt: "2026-11-28" },
        { amount: 80000, status: "due", period: "2026-11" },
      ],
    });
    expect(report.totals.received).toBe(42000);
    expect(report.totals.receivable).toBe(12000);
    expect(report.totals.paid).toBe(165000);
    expect(report.totals.payable).toBe(80000);
    expect(report.totals.net).toBe(42000 - 165000);
  });

  it("exclut les écritures annulées de tous les totaux, sans les cacher", () => {
    const report = buildMonthlyFinanceReport({
      ...base,
      month: "2026-11",
      tuition: [
        { amount: 12000, status: "paid", settledAt: "2026-11-05" },
        { amount: 9900, status: "cancelled", date: "2026-11-06" },
      ],
      expenses: [{ amount: 5000, status: "cancelled", date: "2026-11-07" }],
    });
    expect(report.totals.received).toBe(12000);
    expect(report.totals.payable).toBe(0);
    expect(report.totals.paid).toBe(0);
    expect(report.totals.cancelled).toBe(14900);
    expect(report.cancelled.filter((row) => row.count > 0)).toHaveLength(2);
    expect(report.notices.join(" ")).toContain("annulée");
  });

  it("n'oublie pas une exonération : ni reçue, ni due", () => {
    const report = buildMonthlyFinanceReport({
      ...base,
      month: "2026-11",
      tuition: [{ amount: 8000, status: "waived", date: "2026-11-09" }],
    });
    expect(report.totals.received + report.totals.receivable + report.totals.cancelled).toBe(0);
  });

  it("ignore les lignes d'un autre mois", () => {
    const report = buildMonthlyFinanceReport({
      ...base,
      month: "2026-11",
      expenses: [
        { amount: 1000, status: "paid", date: "2026-10-31" },
        { amount: 2000, status: "paid", date: "2026-11-01" },
      ],
    });
    expect(report.totals.paid).toBe(2000);
  });

  it("place un frais échu en novembre mais payé en décembre dans décembre", () => {
    const november = buildMonthlyFinanceReport({
      ...base,
      month: "2026-11",
      tuition: [{ amount: 12000, status: "paid", settledAt: "2026-12-03", date: "2026-11-30" }],
    });
    const december = buildMonthlyFinanceReport({
      ...base,
      month: "2026-12",
      tuition: [{ amount: 12000, status: "paid", settledAt: "2026-12-03", date: "2026-11-30" }],
    });
    expect(november.totals.received).toBe(0);
    expect(december.totals.received).toBe(12000);
  });

  it("produit un rapport vide cohérent pour un mois sans écriture", () => {
    const report = buildMonthlyFinanceReport({ ...base, month: "2026-11" });
    expect(report.totals).toEqual({ received: 0, receivable: 0, paid: 0, payable: 0, cancelled: 0, net: 0 });
    expect(report.notices).toEqual([]);
  });

  it("annonce ce qui reste à encaisser et à payer, en clair", () => {
    const report = buildMonthlyFinanceReport({
      ...base,
      month: "2026-11",
      tuition: [{ amount: 12000, status: "pending", date: "2026-11-30" }],
      expenses: [{ amount: 45000, status: "due", date: "2026-11-30" }],
    });
    const text = report.notices.join(" | ");
    expect(text).toContain("à encaisser");
    expect(text).toContain("à payer");
  });
});
