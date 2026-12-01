import { describe, expect, it } from "vitest";
import { allowedStudentIds, scopeSchoolData } from "@/lib/data-scope";
import type { SchoolData } from "@/lib/types";

/**
 * V5.1 — Ce qu'un navigateur reçoit, il peut le lire.
 *
 * Ces tests portent sur le PÉRIMÈTRE, pas sur l'affichage : ils vérifient qu'une
 * donnée interdite n'est pas seulement cachée à l'écran, mais absente du payload.
 */
type Row = Record<string, unknown>;

function data(overrides: Partial<Record<keyof SchoolData, unknown[]>> = {}): SchoolData {
  const base: Record<string, unknown[]> = {
    students: [
      { id: 1, name: "Yusuf", classId: 10, teacherId: 100, parentId: 500, userId: 900 },
      { id: 2, name: "Maryam", classId: 20, teacherId: 200, parentId: 501, userId: 901 },
      { id: 3, name: "Bilal", classId: 10, teacherId: null, parentId: 500, userId: 902 },
    ],
    staff: [{ id: 100, name: "Ustadh A" }, { id: 200, name: "Ustadh B" }],
    classes: [{ id: 10, name: "Classe A" }, { id: 20, name: "Classe B" }],
    memorizations: [{ id: 1, studentId: 1 }, { id: 2, studentId: 2 }],
    attendance: [{ id: 1, studentId: 1 }, { id: 2, studentId: 2 }],
    payments: [{ id: 1, studentId: 1, amount: 1000 }, { id: 2, studentId: 2, amount: 2000 }],
    expenses: [{ id: 1, amount: 5000 }],
    paymentReminders: [{ id: 1, studentId: 1 }],
    assignments: [
      { id: 1, studentId: 1, classId: 10 },
      { id: 2, studentId: null, classId: 20 },
    ],
    announcements: [{ id: 1, title: "Rentrée" }],
    events: [{ id: 1, title: "Examen" }],
    notifications: [{ id: 1, studentId: 1 }, { id: 2, studentId: 2 }],
  };
  return { ...base, ...overrides } as unknown as SchoolData;
}

const ids = (rows: unknown[]) => (rows as Row[]).map((row) => Number((row as Row).id ?? (row as Row).studentId)).sort();

describe("périmètre d'un enseignant", () => {
  const scope = { role: "teacher", userId: 7, staffIds: [100], classIds: [10] };
  const scoped = scopeSchoolData(data(), scope);

  it("ne reçoit que ses élèves", () => {
    expect(ids(scoped.students)).toEqual([1, 3]);
  });

  it("ne reçoit aucune ligne rattachée à un élève d'une autre classe", () => {
    expect(ids(scoped.memorizations)).toEqual([1]);
    expect(ids(scoped.attendance)).toEqual([1]);
    expect(ids(scoped.notifications)).toEqual([1]);
    expect(ids(scoped.assignments)).toEqual([1]);
  });

  it("ne reçoit aucune donnée financière", () => {
    expect(scoped.payments).toEqual([]);
    expect(scoped.expenses).toEqual([]);
    expect(scoped.paymentReminders).toEqual([]);
  });

  it("ne reçoit que ses classes, mais garde les annonces et événements", () => {
    expect(ids(scoped.classes)).toEqual([10]);
    expect(scoped.announcements).toHaveLength(1);
    expect(scoped.events).toHaveLength(1);
  });
});

describe("périmètre de la famille", () => {
  it("un parent ne reçoit que ses enfants et leurs lignes", () => {
    const scoped = scopeSchoolData(data(), { role: "parent", userId: 500, staffIds: [], classIds: [] });
    expect(ids(scoped.students)).toEqual([1, 3]);
    expect(ids(scoped.attendance)).toEqual([1]);
    expect(ids(scoped.payments)).toEqual([1]);
    expect(scoped.expenses).toEqual([]);
  });

  it("un élève ne se reçoit que lui-même, et aucune finance", () => {
    const scoped = scopeSchoolData(data(), { role: "student", userId: 901, staffIds: [], classIds: [] });
    expect(ids(scoped.students)).toEqual([2]);
    expect(ids(scoped.attendance)).toEqual([2]);
    expect(scoped.payments).toEqual([]);
    expect(scoped.expenses).toEqual([]);
  });
});

describe("périmètre de la direction", () => {
  it("reçoit tout, sans filtrage", () => {
    const full = data();
    expect(scopeSchoolData(full, { role: "admin", userId: 1, staffIds: [], classIds: [] })).toBe(full);
  });
});

describe("règle de rattachement", () => {
  it("rattache par professeur titulaire OU par classe, jamais par simple existence", () => {
    const allowed = allowedStudentIds(data(), { role: "teacher", userId: 7, staffIds: [200], classIds: [] });
    expect([...allowed]).toEqual([2]);
  });
});
