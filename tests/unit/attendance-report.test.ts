import { describe, expect, it } from "vitest";
import { buildMonthlyReport, classSummary, isValidPeriod, periodBounds, reportToCsv } from "@/lib/attendance-report";

/**
 * V5.4 — Rapport de présence mensuel.
 *
 * Ce qui est vérifié ici n'est pas la mise en forme : c'est la comptabilité.
 * Un retard n'est pas une absence, une absence justifiée n'est pas une absence
 * injustifiée, et un jour sans saisie ne devient jamais une absence.
 */
describe("bornes de période", () => {
  it("accepte YYYY-MM et refuse le reste", () => {
    expect(isValidPeriod("2026-11")).toBe(true);
    expect(isValidPeriod("2026-13")).toBe(false);
    expect(isValidPeriod("2026-1")).toBe(false);
    expect(isValidPeriod("novembre 2026")).toBe(false);
  });

  it("calcule la fin du mois sans dépendre du fuseau du serveur", () => {
    expect(periodBounds("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodBounds("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(periodBounds("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("rapport mensuel", () => {
  const students = [
    { id: 1, name: "Yusuf", classId: 10 },
    { id: 2, name: "Maryam", classId: 10 },
    { id: 3, name: "Bilal", classId: 20, status: "archived" },
  ];
  const classes = [
    { id: 10, name: "Classe A" },
    { id: 20, name: "Classe B" },
  ];

  it("distingue présence, retard, absence et absence justifiée", () => {
    const report = buildMonthlyReport({
      period: "2026-11",
      students,
      classes,
      rows: [
        { studentId: 1, classId: 10, date: "2026-11-02", status: "present" },
        { studentId: 1, classId: 10, date: "2026-11-03", status: "late" },
        { studentId: 1, classId: 10, date: "2026-11-04", status: "absent" },
        { studentId: 1, classId: 10, date: "2026-11-05", status: "excused" },
      ],
    });
    const yusuf = report.students.find((entry) => entry.studentId === 1)!;
    expect({ present: yusuf.present, late: yusuf.late, absent: yusuf.absent, excused: yusuf.excused }).toEqual({
      present: 1,
      late: 1,
      absent: 1,
      excused: 1,
    });
    // 2 jours de présence (dont un retard) sur 4 renseignés.
    expect(yusuf.rate).toBe(50);
  });

  it("ignore les jours hors période et ne transforme jamais un jour vide en absence", () => {
    const report = buildMonthlyReport({
      period: "2026-11",
      students,
      classes,
      rows: [
        { studentId: 2, classId: 10, date: "2026-10-31", status: "absent" },
        { studentId: 2, classId: 10, date: "2026-12-01", status: "absent" },
        { studentId: 2, classId: 10, date: "2026-11-10", status: "present" },
      ],
    });
    const maryam = report.students.find((entry) => entry.studentId === 2)!;
    expect(maryam.recorded).toBe(1);
    expect(maryam.absent).toBe(0);
    expect(maryam.rate).toBe(100);
  });

  it("garde un élève archivé dans l'historique, avec un taux vide s'il n'a rien", () => {
    const report = buildMonthlyReport({ period: "2026-11", students, classes, rows: [] });
    const bilal = report.students.find((entry) => entry.studentId === 3)!;
    expect(bilal.className).toBe("Classe B");
    expect(bilal.recorded).toBe(0);
    expect(bilal.rate).toBeNull();
  });

  it("totalise et exporte un CSV nommant les colonnes, avec un TOTAL", () => {
    const report = buildMonthlyReport({
      period: "2026-11",
      students,
      classes,
      rows: [
        { studentId: 1, classId: 10, date: "2026-11-02", status: "present" },
        { studentId: 2, classId: 10, date: "2026-11-02", status: "absent" },
      ],
    });
    expect(report.totals).toMatchObject({ present: 1, late: 0, absent: 1, excused: 0, recorded: 2, rate: 50 });
    const csv = reportToCsv(report);
    expect(csv.split("\r\n")[0]).toContain("Élève");
    expect(csv).toContain("TOTAL");
    expect(csv.trim().split("\r\n")).toHaveLength(5); // en-tête + 3 élèves + total
  });

  it("échappe un nom contenant une virgule ou un guillemet", () => {
    const report = buildMonthlyReport({
      period: "2026-11",
      students: [{ id: 9, name: 'Ali "Le Grand", fils', classId: 10 }],
      classes,
      rows: [],
    });
    expect(reportToCsv(report)).toContain('"Ali ""Le Grand"", fils"');
  });
});

/**
 * V5-6.26 — Totaux par classe pour l'écran de statistiques.
 *
 * L'écran et le CSV lisent le même rapport ; ce qui change, c'est le
 * regroupement. Ce qu'on vérifie : un élève n'est jamais compté deux fois, une
 * classe sans présence reste visible (avec un taux vide, pas 0 %), et le taux
 * suit la même règle qu'ailleurs — retard = présence, absence justifiée = absence.
 */
describe("V5-6.26 — totaux par classe", () => {
  const rows = [
    { studentId: 1, classId: 10, date: "2026-03-02", status: "present" },
    { studentId: 1, classId: 10, date: "2026-03-03", status: "late" },
    { studentId: 1, classId: 10, date: "2026-03-04", status: "absent" },
    { studentId: 2, classId: 10, date: "2026-03-02", status: "excused" },
    { studentId: 3, classId: 20, date: "2026-03-02", status: "present" },
  ];
  const students = [
    { id: 1, name: "Élève A", classId: 10 },
    { id: 2, name: "Élève B", classId: 10 },
    { id: 3, name: "Élève C", classId: 20 },
    { id: 4, name: "Élève D", classId: 20 },
  ];
  const classes = [
    { id: 10, name: "Classe A" },
    { id: 20, name: "Classe B" },
  ];

  const report = buildMonthlyReport({ period: "2026-03", rows, students, classes });

  it("regroupe par classe et compte chaque élève une seule fois", () => {
    const summary = classSummary(report);
    expect(summary).toHaveLength(2);
    expect(summary[0]).toMatchObject({
      className: "Classe A",
      students: 2,
      present: 1,
      late: 1,
      absent: 1,
      excused: 1,
      recorded: 4,
    });
  });

  it("calcule le taux comme le rapport : (présences + retards) / jours renseignés", () => {
    const summary = classSummary(report);
    // Classe A : 2 présences (dont 1 retard) sur 4 jours renseignés = 50 %.
    expect(summary.find((entry) => entry.className === "Classe A")?.rate).toBe(50);
    expect(summary.find((entry) => entry.className === "Classe B")?.rate).toBe(100);
  });

  it("garde une classe sans présence, avec un taux vide et non zéro", () => {
    const empty = buildMonthlyReport({ period: "2026-03", rows: [], students, classes });
    const summary = classSummary(empty);
    expect(summary).toHaveLength(2);
    expect(summary.every((entry) => entry.recorded === 0 && entry.rate === null)).toBe(true);
  });

  it("trie les classes par nom, pour que l'écran ne bouge pas d'un mois à l'autre", () => {
    expect(classSummary(report).map((entry) => entry.className)).toEqual(["Classe A", "Classe B"]);
  });

  it("accepte une école vide", () => {
    const empty = buildMonthlyReport({ period: "2026-03", rows: [], students: [], classes: [] });
    expect(classSummary(empty)).toEqual([]);
  });
});
