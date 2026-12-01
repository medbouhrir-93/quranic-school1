import { describe, expect, it } from "vitest";
import {
  activeYear,
  buildRoster,
  checkAcademicYear,
  checkEnrolment,
  enrolmentStatusLabel,
  isRealDate,
  nextYearLabel,
  rosterToCsv,
  studentStatusAfterDecision,
  yearStatusLabel,
} from "@/lib/academic-year";

/**
 * V5-6.17 — Ce que l'école attend d'une année scolaire.
 * Une seule année ouverte, une inscription par élève et par année, et aucune
 * réinscription dans le passé.
 */

const year = (overrides: Partial<{ id: number; label: string; startsOn: string; endsOn: string; status: string }> = {}) => ({
  id: 1,
  school: "otrojah",
  label: "2026-2027",
  startsOn: "2026-09-01",
  endsOn: "2027-06-30",
  status: "active",
  ...overrides,
});

const student = (overrides: Partial<{ id: number; name: string; admissionNo: string; classId: number | null; status: string }> = {}) => ({
  id: 10,
  name: "Élève Test",
  admissionNo: "NQS-1",
  classId: 3,
  status: "active",
  ...overrides,
});

describe("création d'une année", () => {
  it("accepte une année cohérente", () => {
    const result = checkAcademicYear({ label: "2027-2028", startsOn: "2027-09-01", endsOn: "2028-06-30" });
    expect(result.ok).toBe(true);
  });

  it("refuse une date qui n'existe pas", () => {
    const result = checkAcademicYear({ label: "2027-2028", startsOn: "2027-02-30", endsOn: "2028-06-30" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("date_invalid");
  });

  it("refuse une fin avant le début", () => {
    const result = checkAcademicYear({ label: "2027-2028", startsOn: "2028-06-30", endsOn: "2027-09-01" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("dates_order");
  });

  it("refuse un libellé déjà pris, en le nommant", () => {
    const result = checkAcademicYear({ label: "2026-2027", startsOn: "2027-09-01", endsOn: "2028-06-30", existing: [year()] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("label_taken");
      expect(result.message).toContain("2026-2027");
    }
  });

  it("refuse un chevauchement de dates, en nommant l'année concernée", () => {
    const result = checkAcademicYear({ label: "2027-2028", startsOn: "2027-01-15", endsOn: "2027-12-20", existing: [year()] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("overlap");
      expect(result.message).toContain("2026-2027");
    }
  });

  it("ignore l'année en cours de modification dans le contrôle de chevauchement", () => {
    const result = checkAcademicYear({
      label: "2026-2027",
      startsOn: "2026-09-01",
      endsOn: "2027-06-30",
      existing: [year()],
      ignoreId: 1,
    });
    expect(result.ok).toBe(true);
  });

  it("propose le libellé suivant à partir du plus récent", () => {
    expect(nextYearLabel([year({ id: 1, label: "2024-2025" }), year({ id: 2, label: "2025-2026" })])).toBe("2026-2027");
    expect(nextYearLabel([])).toMatch(/^\d{4}-\d{4}$/);
  });

  it("nomme les statuts au lieu d'afficher un code", () => {
    expect(yearStatusLabel("active")).toContain("en cours");
    expect(yearStatusLabel("closed")).toContain("Clôturée");
    expect(yearStatusLabel("draft")).toContain("Préparée");
    expect(enrolmentStatusLabel("pending")).toContain("attente");
  });

  it("ne prend pas une date approximative pour une date réelle", () => {
    expect(isRealDate("2028-02-29")).toBe(true);
    expect(isRealDate("2027-02-29")).toBe(false);
    expect(isRealDate("01/09/2027")).toBe(false);
  });

  it("désigne l'année active, et une seule", () => {
    expect(activeYear([year({ id: 1, status: "closed" }), year({ id: 2, status: "active" })])?.id).toBe(2);
    expect(activeYear([year({ status: "closed" })])).toBeNull();
  });
});

describe("droit de réinscrire", () => {
  it("refuse une année clôturée : on ne réinscrit pas dans le passé", () => {
    const result = checkEnrolment({ year: year({ status: "closed" }), student: student(), existing: null });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("year_closed");
  });

  it("refuse un élève déjà réinscrit ou déjà en attente", () => {
    const enrolled = checkEnrolment({ year: year(), student: student(), existing: { id: 5, studentId: 10, yearId: 1, classId: null, status: "confirmed" } });
    expect(enrolled.ok).toBe(false);
    if (!enrolled.ok) expect(enrolled.code).toBe("already_enrolled");

    const pending = checkEnrolment({ year: year(), student: student(), existing: { id: 5, studentId: 10, yearId: 1, classId: null, status: "pending" } });
    expect(pending.ok).toBe(false);
    if (!pending.ok) expect(pending.code).toBe("already_pending");
  });

  it("réutilise la même ligne après un refus, sans créer de doublon", () => {
    const result = checkEnrolment({ year: year(), student: student(), existing: { id: 5, studentId: 10, yearId: 1, classId: null, status: "refused" } });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.action).toBe("update");
  });

  it("signale qu'un élève archivé sera réactivé", () => {
    const result = checkEnrolment({ year: year(), student: student({ status: "archived" }), existing: null });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.reactivates).toBe(true);
  });

  it("réactive un élève archivé à la validation, et rien d'autre", () => {
    expect(studentStatusAfterDecision({ studentStatus: "archived", decision: "confirmed" })).toBe("active");
    expect(studentStatusAfterDecision({ studentStatus: "graduated", decision: "confirmed" })).toBe("active");
    expect(studentStatusAfterDecision({ studentStatus: "archived", decision: "refused" })).toBe("archived");
    expect(studentStatusAfterDecision({ studentStatus: "paused", decision: "confirmed" })).toBe("paused");
  });
});

describe("tableau de réinscription", () => {
  const students = [
    student({ id: 1, name: "Amina", admissionNo: "NQS-1" }),
    student({ id: 2, name: "Bilal", admissionNo: "NQS-2", classId: 4 }),
    student({ id: 3, name: "Yusuf", admissionNo: "NQS-3", status: "archived" }),
  ];
  const classes = [{ id: 3, name: "Classe A" }, { id: 4, name: "Classe B" }];

  it("montre chaque élève avec son état de réinscription", () => {
    const roster = buildRoster({
      year: year(),
      students,
      enrollments: [
        { id: 11, studentId: 1, yearId: 1, classId: 3, status: "confirmed" },
        { id: 12, studentId: 2, yearId: 1, classId: 4, status: "pending" },
      ],
      classes,
    });
    expect(roster.counts).toEqual({ total: 3, notEnrolled: 1, pending: 1, confirmed: 1, refused: 0, withdrawn: 0 });
    expect(roster.entries.map((entry) => entry.name)).toEqual(["Amina", "Bilal", "Yusuf"]);
    expect(roster.entries[0].className).toBe("Classe A");
  });

  it("garde les élèves archivés dans la liste — ce sont ceux qu'on réinscrit", () => {
    const roster = buildRoster({ year: year(), students, enrollments: [], classes });
    const archived = roster.entries.find((entry) => entry.studentId === 3);
    expect(archived?.enrolmentStatus).toBe("not_enrolled");
    expect(archived?.reactivates).toBe(true);
  });

  it("ignore les inscriptions d'une autre année", () => {
    const roster = buildRoster({
      year: year(),
      students,
      enrollments: [{ id: 99, studentId: 1, yearId: 2, classId: 3, status: "confirmed" }],
      classes,
    });
    expect(roster.entries.find((entry) => entry.studentId === 1)?.enrolmentStatus).toBe("not_enrolled");
  });

  it("exporte un CSV lisible avec les compteurs", () => {
    const roster = buildRoster({
      year: year(),
      students,
      enrollments: [{ id: 11, studentId: 1, yearId: 1, classId: 3, status: "confirmed" }],
      classes,
    });
    const csv = rosterToCsv(roster);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Réinscrits,1");
    expect(csv).toContain("NQS-3,Yusuf");
    expect(csv).toContain("non réinscrit");
  });
});
