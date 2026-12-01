import { describe, expect, it } from "vitest";
import { buildConsolidatedReport, consolidatedToCsv } from "@/lib/monthly-consolidated";

/**
 * V5-6.29 — Rapport mensuel consolidé.
 *
 * Ce qui est vérifié ici n'est pas la mise en page : c'est le croisement de
 * trois sources qui, jusqu'ici, ne se parlaient pas.
 *
 *   - une évaluation **sans note** ne tire pas une moyenne vers le bas ;
 *   - un élève **non évalué** n'est pas « mauvais », il est « non évalué » ;
 *   - une révision **planifiée mais non faite** ne compte pas comme faite ;
 *   - et rien de tout cela ne contredit le rapport de présence, puisqu'il est
 *     littéralement le même (même fonction).
 */
const classes = [
  { id: 10, name: "Classe A" },
  { id: 20, name: "Classe B" },
];
const students = [
  { id: 1, name: "Élève Assidu", classId: 10 },
  { id: 2, name: "Élève Absent", classId: 10 },
  { id: 3, name: "Élève B", classId: 20 },
];

const attendanceRows = [
  // Élève 1 : 3 présences, 1 retard.
  { studentId: 1, classId: 10, date: "2026-11-02", status: "present" },
  { studentId: 1, classId: 10, date: "2026-11-03", status: "present" },
  { studentId: 1, classId: 10, date: "2026-11-04", status: "present" },
  { studentId: 1, classId: 10, date: "2026-11-05", status: "late" },
  // Élève 2 : 3 absences injustifiées.
  { studentId: 2, classId: 10, date: "2026-11-02", status: "absent" },
  { studentId: 2, classId: 10, date: "2026-11-03", status: "absent" },
  { studentId: 2, classId: 10, date: "2026-11-04", status: "absent" },
  // Élève 3 : une absence justifiée seulement.
  { studentId: 3, classId: 20, date: "2026-11-02", status: "excused" },
];

const evaluations = [
  // Élève 1 : deux notes → 88.
  { studentId: 1, date: "2026-11-06", status: "completed", score: 90, tajweed: 80, fluency: 70 },
  { studentId: 1, date: "2026-11-20", status: "completed", score: 86, tajweed: 90, fluency: 80 },
  // Élève 2 : planifiée, jamais notée — ne doit pas compter comme évalué ni tirer la moyenne.
  { studentId: 2, date: "2026-11-06", status: "scheduled", score: null, tajweed: null, fluency: null },
  // Hors période : ignorée.
  { studentId: 3, date: "2026-10-30", status: "completed", score: 10, tajweed: 10, fluency: 10 },
];

const revisions = [
  { studentId: 1, date: "2026-11-10", completed: true },
  { studentId: 1, date: "2026-11-11", completed: true },
  { studentId: 1, date: "2026-11-12", completed: false },
  { studentId: 3, date: "2026-10-10", completed: true },
];

const report = buildConsolidatedReport({
  period: "2026-11",
  students,
  classes,
  attendanceRows,
  evaluations,
  revisions,
});

const student = (id: number) => report.students.find((entry) => entry.studentId === id)!;

describe("V5-6.29 — présence reprise telle quelle", () => {
  it("compte le retard comme une présence, mais le montre à part", () => {
    expect(student(1).attendance).toMatchObject({ present: 3, late: 1, absent: 0, recorded: 4, rate: 100 });
  });

  it("n'invente jamais d'absence sur un jour non saisi", () => {
    // Élève 3 : un seul jour saisi, une absence justifiée.
    expect(student(3).attendance).toMatchObject({ recorded: 1, absent: 0, excused: 1, rate: 0 });
  });
});

describe("V5-6.29 — évaluations", () => {
  it("moyenne les notes saisies", () => {
    expect(student(1).evaluations).toMatchObject({
      count: 2,
      averageScore: 88,
      averageTajweed: 85,
      averageFluency: 75,
      lastDate: "2026-11-20",
    });
  });

  it("ne compte pas une évaluation planifiée comme un travail noté", () => {
    expect(student(2).evaluations.count).toBe(1);
    expect(student(2).evaluations.graded).toBe(0);
    expect(student(2).evaluations.averageScore).toBeNull();
  });

  it("ignore les évaluations d'un autre mois", () => {
    expect(student(3).evaluations.count).toBe(0);
    expect(student(3).evaluations.averageScore).toBeNull();
  });

  it("ne fait pas peser un élève très évalué plus qu'un autre", () => {
    // Classe A : moyennes 88 (élève 1) et aucune pour l'élève 2 → moyenne 88.
    expect(report.classes.find((entry) => entry.className === "Classe A")?.averageScore).toBe(88);
  });
});

describe("V5-6.29 — révisions", () => {
  it("ne compte que les révisions réellement faites, dans la période", () => {
    expect(student(1).revisionsCompleted).toBe(2);
    expect(student(3).revisionsCompleted).toBe(0);
  });
});

describe("V5-6.29 — à voir ce mois-ci", () => {
  it("signale les absences injustifiées répétées et l'absence d'évaluation", () => {
    expect(student(2).attention).toEqual(["low_attendance", "unjustified_absences", "no_evaluation"]);
  });

  it("ne signale rien pour un élève sans problème", () => {
    expect(student(1).attention).toEqual([]);
  });

  it("signale une moyenne basse quand elle existe vraiment", () => {
    const low = buildConsolidatedReport({
      period: "2026-11",
      students: [{ id: 9, name: "Élève Faible", classId: 10 }],
      classes,
      attendanceRows: [],
      evaluations: [{ studentId: 9, date: "2026-11-05", status: "completed", score: 40, tajweed: null, fluency: null }],
    });
    expect(low.students[0].attention).toEqual(["low_scores"]);
  });

  it("ne signale pas un taux faible calculé sur un seul jour", () => {
    // Deux jours renseignés ne suffisent pas pour conclure quoi que ce soit.
    const thin = buildConsolidatedReport({
      period: "2026-11",
      students: [{ id: 8, name: "Élève Nouveau", classId: 10 }],
      classes,
      attendanceRows: [
        { studentId: 8, classId: 10, date: "2026-11-02", status: "absent" },
        { studentId: 8, classId: 10, date: "2026-11-03", status: "absent" },
      ],
    });
    expect(thin.students[0].attention).toContain("unjustified_absences");
    expect(thin.students[0].attention).not.toContain("low_attendance");
  });
});

describe("V5-6.29 — totaux et couverture", () => {
  it("calcule la couverture d'évaluation", () => {
    // Un seul élève a été réellement noté sur les trois.
    expect(report.totals.evaluationCoverage).toBe(33.3);
  });

  it("compte les élèves à voir, pas les alertes", () => {
    // Élève 2 (3 alertes) et élève 3 (aucune évaluation) → 2 élèves.
    expect(report.totals.attention).toBe(2);
  });

  it("garde une classe sans élève, avec des taux vides et non zéro", () => {
    const empty = buildConsolidatedReport({
      period: "2026-11",
      students: [],
      classes: [{ id: 30, name: "Classe Vide" }],
      attendanceRows: [],
    });
    expect(empty.classes).toHaveLength(1);
    expect(empty.classes[0]).toMatchObject({ students: 0, attendanceRate: null, coverage: null, averageScore: null });
    expect(empty.totals.attendanceRate).toBeNull();
  });
});

describe("V5-6.29 — export", () => {
  it("produit un CSV lisible avec les deux tableaux", () => {
    const csv = consolidatedToCsv(report);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Rapport mensuel consolidé");
    expect(csv).toContain("Classe A");
    expect(csv).toContain("Élève Assidu");
    // Une alerte lisible, pas un code interne.
    expect(csv).toContain("Absences injustifiées répétées");
  });

  it("échappe les virgules qui casseraient les colonnes", () => {
    const withComma = buildConsolidatedReport({
      period: "2026-11",
      students: [{ id: 7, name: "Élève, Jr", classId: 10 }],
      classes,
      attendanceRows: [],
    });
    expect(consolidatedToCsv(withComma)).toContain('"Élève, Jr"');
  });
});
