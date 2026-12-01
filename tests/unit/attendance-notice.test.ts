import { describe, expect, it } from "vitest";
import { noticeTag, planAbsenceNotices } from "@/lib/attendance-notice";

/**
 * V5.4 — Qui est prévenu, et de quoi.
 *
 * Le point délicat n'est pas d'envoyer un message : c'est de ne pas en envoyer
 * là où il faut. Une notification par retard, ou une par réenregistrement du
 * registre, transforme la boîte du parent en bruit — et le jour où l'absence est
 * réelle, personne ne lit plus.
 */
const students = [
  { id: 1, name: "Yusuf", parentId: 101 },
  { id: 2, name: "Maryam", parentId: null },
  { id: 3, name: "Bilal", parentId: 103 },
];

describe("planification des avis d'absence", () => {
  it("prévient la famille pour une absence injustifiée", () => {
    const notices = planAbsenceNotices({
      date: "2026-11-26",
      records: [{ studentId: 1, status: "absent" }],
      students,
    });
    expect(notices).toHaveLength(1);
    expect(notices[0].parentId).toBe(101);
    expect(notices[0].title).toBe("Absence enregistrée");
    expect(notices[0].body).toContain("absence signalée");
    expect(notices[0].body).toContain(noticeTag(1, "2026-11-26"));
  });

  it("distingue une absence justifiée, sans la réclamer", () => {
    const [notice] = planAbsenceNotices({
      date: "2026-11-26",
      records: [{ studentId: 1, status: "excused" }],
      students,
    });
    expect(notice.title).toBe("Absence justifiée enregistrée");
    expect(notice.body).toContain("absence justifiée");
    expect(notice.body).not.toContain("Contactez l'école si elle est justifiée");
  });

  it("ne prévient personne pour une présence ni pour un retard", () => {
    expect(
      planAbsenceNotices({
        date: "2026-11-26",
        records: [
          { studentId: 1, status: "present" },
          { studentId: 3, status: "late" },
        ],
        students,
      }),
    ).toEqual([]);
  });

  it("n'envoie rien quand aucun parent n'est rattaché à l'élève", () => {
    expect(
      planAbsenceNotices({ date: "2026-11-26", records: [{ studentId: 2, status: "absent" }], students }),
    ).toEqual([]);
  });

  it("ne produit qu'un message par élève, même si le registre le répète", () => {
    const notices = planAbsenceNotices({
      date: "2026-11-26",
      records: [
        { studentId: 1, status: "absent" },
        { studentId: 1, status: "absent" },
      ],
      students,
    });
    expect(notices).toHaveLength(1);
  });

  it("utilise une marque stable qui contient la date", () => {
    expect(noticeTag(7, "2026-11-26")).toBe("absence:7:2026-11-26");
  });
});
