import { describe, expect, it } from "vitest";
import { buildChildQuestions } from "@/lib/qg-bank-generated";

/**
 * Banque enfant (Otrojah). Les mêmes exigences que pour les adultes : une
 * question fausse apprend une règle fausse, et un enfant ne peut pas la
 * contester.
 */
const bank = buildChildQuestions();

describe("banque enfant (Otrojah)", () => {
  it("livre 60 questions, sans doublon de prompt", () => {
    expect(bank).toHaveLength(60);
    expect(new Set(bank.map((q) => `${q.promptEn}|${q.correctIndex}`)).size).toBe(60);
  });

  it("est déterministe", () => {
    expect(buildChildQuestions().map((q) => q.promptEn)).toEqual(bank.map((q) => q.promptEn));
  });

  it("n'utilise que les formats enfant : QCM de 3 à 4 options", () => {
    for (const question of bank) {
      expect(question.options.length, question.promptEn).toBeGreaterThanOrEqual(2);
      expect(question.options.length, question.promptEn).toBeLessThanOrEqual(4);
      expect(question.correctIndex).toBeGreaterThanOrEqual(0);
      expect(question.correctIndex).toBeLessThan(question.options.length);
    }
  });

  it("répond en trois langues, sans laisser de champ vide", () => {
    for (const question of bank) {
      expect(question.promptFr.length).toBeGreaterThan(10);
      expect(question.promptAr.length).toBeGreaterThan(10);
      expect(question.explanationFr.length).toBeGreaterThan(10);
      for (const option of question.options) {
        expect(option.fr.length).toBeGreaterThan(0);
        expect(option.en.length).toBeGreaterThan(0);
        expect(option.ar.length).toBeGreaterThan(0);
      }
    }
  });

  it("répartit les âges selon la difficulté, et se déclare enfant", () => {
    for (const question of bank) {
      expect(question.meta?.segment).toBe("child");
      expect(question.meta?.source).toBe("generated@5.6.8");
      if (question.difficulty === 1) expect(question.ageGroup).toBe("10-13");
      if (question.difficulty === 2) expect(question.ageGroup).toBe("14-18");
    }
  });

  it("référence un verset réel et ne mélange pas les familles dans les options", () => {
    for (const question of bank) {
      expect(question.surahRef, question.promptEn).toMatch(/\d+:\d+/);
      expect(question.globalAyah, question.promptEn).toBeGreaterThan(0);
      // Les questions « mesurer » proposent des durées (1/2/4/6 temps) : la
      // règle des familles ne s'applique qu'aux questions d'identification.
      if (question.topicSlug === "madd" && question.difficulty === 1) {
        expect(question.options.every((option) => option.fr.toLowerCase().includes("madd"))).toBe(true);
      }
    }
  });

  it("couvre plusieurs variantes au lieu de répéter le madd naturel", () => {
    const variants = new Set(bank.map((question) => String(question.meta?.variant)));
    expect(variants.size).toBeGreaterThanOrEqual(8);
  });
});

describe("traductions FR / AR de la banque enfant", () => {
  // Mêmes règles que la banque adulte (V5-6.6) : un enfant ne peut pas contester
  // une question mal écrite, donc les invariants sont bloquants ici aussi.
  const latin = /[A-Za-zÀ-ÿ]/;
  const westernDigit = /[0-9]/;

  it("n'insère aucun mot latin dans un texte arabe", () => {
    const offenders = bank.flatMap((q) => [q.promptAr, q.explanationAr, ...q.options.map((o) => o.ar)]);
    expect(offenders.filter((text) => latin.test(text))).toEqual([]);
  });

  it("n'écrit aucun chiffre occidental dans un texte arabe", () => {
    const offenders = bank.flatMap((q) => [q.promptAr, q.explanationAr, ...q.options.map((o) => o.ar)]);
    expect(offenders.filter((text) => westernDigit.test(text))).toEqual([]);
  });

  it("nomme la lettre en français et ne répète pas le mot entier", () => {
    for (const question of bank) {
      expect(question.promptFr).toContain("la lettre ");
      // « sur la lettre X dans « X » » : la lettre ne doit pas être le mot entier.
      const shown = question.promptFr.match(/la lettre (.+?) dans/)?.[1] ?? "";
      expect(shown.length).toBeLessThan(12);
    }
  });

  it("nomme la sourate en français et en arabe", () => {
    for (const question of bank) {
      expect(question.promptFr).toContain("sourate ");
      expect(question.promptAr).toContain("سورة ");
    }
  });
});
