import { describe, expect, it } from "vitest";
import { defaultHolder, holderOptions, substituteOptions } from "@/lib/replacement-holders";

/**
 * V5-6.27 — Le titulaire absent, et les remplaçants.
 *
 * Ce qui est vérifié ici est une règle de l'école, pas une mise en forme :
 *  - on ne peut déclarer absent que le titulaire de la classe choisie ;
 *  - n'importe quel autre enseignant peut le remplacer ;
 *  - et quand la règle ne peut pas s'appliquer (classe sans titulaire, titulaire
 *    sans compte), l'écran le dit au lieu de faire semblant.
 */
const teachers = [
  { id: 3, name: "Sœur Amina" },
  { id: 1, name: "Frère Youssef" },
  { id: 2, name: "Frère Karim" },
];

const classA = { id: 10, name: "Classe A", teacherIds: [1], holderNames: ["Frère Youssef"] };
const halaqa = { id: 20, name: "Halaqa B", teacherIds: [3, 2], holderNames: ["Sœur Amina", "Frère Karim"] };
const orphanClass = { id: 30, name: "Classe C", teacherIds: [], holderNames: [] };
const unlinkedClass = { id: 40, name: "Classe D", teacherIds: [], holderNames: ["Sœur Fatima"] };

describe("V5-6.27 — titulaire absent", () => {
  it("ne propose que le titulaire de la classe choisie", () => {
    const selection = holderOptions(classA, teachers);
    expect(selection.options.map((t) => t.name)).toEqual(["Frère Youssef"]);
    expect(selection.fallback).toBe(false);
  });

  it("propose les co-titulaires d'une Halaqa, dans l'ordre des noms", () => {
    const selection = holderOptions(halaqa, teachers);
    expect(selection.options.map((t) => t.name)).toEqual(["Frère Karim", "Sœur Amina"]);
    expect(selection.fallback).toBe(false);
  });

  it("ne propose personne tant qu'aucune classe n'est choisie", () => {
    expect(holderOptions(undefined, teachers).options).toEqual([]);
  });

  it("retombe sur tous les enseignants si la classe n'a pas de titulaire, en le signalant", () => {
    const selection = holderOptions(orphanClass, teachers);
    expect(selection.fallback).toBe(true);
    expect(selection.options).toHaveLength(3);
    expect(selection.missingAccounts).toEqual([]);
  });

  it("nomme le titulaire sans compte, qui ne peut donc pas être choisi", () => {
    const selection = holderOptions(unlinkedClass, teachers);
    expect(selection.fallback).toBe(true);
    expect(selection.missingAccounts).toEqual(["Sœur Fatima"]);
    // Elle n'apparaît pas dans la liste : on ne peut pas être absent sans compte.
    expect(selection.options.map((t) => t.name)).not.toContain("Sœur Fatima");
  });

  it("ignore un titulaire qui n'est plus un enseignant actif", () => {
    const former = { id: 11, name: "Ancien Prof", teacherIds: [99], holderNames: [] };
    const selection = holderOptions(former, teachers);
    expect(selection.fallback).toBe(true);
    expect(selection.options).toHaveLength(3);
  });
});

describe("V5-6.27 — remplaçants", () => {
  it("laisse choisir tout enseignant de l'école, sauf le titulaire", () => {
    const options = substituteOptions(teachers, 1);
    expect(options.map((t) => t.name)).toEqual(["Frère Karim", "Sœur Amina"]);
  });

  it("n'enlève personne quand aucun titulaire n'est encore choisi", () => {
    expect(substituteOptions(teachers, 0)).toHaveLength(3);
  });

  it("garde un ordre stable, pour que la liste ne bouge pas d'un écran à l'autre", () => {
    expect(substituteOptions(teachers, 0).map((t) => t.id)).toEqual([2, 1, 3]);
  });
});

describe("V5-6.27 — choix automatique à la sélection d'une classe", () => {
  it("retient le titulaire unique sans le demander", () => {
    expect(defaultHolder(classA, teachers)).toBe(1);
  });

  it("ne devine pas entre plusieurs titulaires", () => {
    expect(defaultHolder(halaqa, teachers)).toBe(0);
  });

  it("ne présélectionne rien sans titulaire connu", () => {
    expect(defaultHolder(orphanClass, teachers)).toBe(0);
    expect(defaultHolder(undefined, teachers)).toBe(0);
  });
});
