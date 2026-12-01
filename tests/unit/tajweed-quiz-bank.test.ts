import { describe, expect, it } from "vitest";
import { buildQuizBank, itemAudioUrl, scoreAttempt, selectQuizItems, type QuizFormat } from "@/lib/tajweed-quiz";

/**
 * Lot 4.1 — la banque de questionnaires doit être juste avant d'être abondante.
 *
 * Ces tests vérifient d'abord la correction des règles (une question fausse
 * enseigne une règle fausse), puis seulement la forme : nombre d'items, formats
 * présents, options cohérentes, déterminisme du semis.
 */
const bank = buildQuizBank();
const byFormat = (format: QuizFormat) => bank.filter((item) => item.format === format);

describe("banque de questionnaires — contenu", () => {
  it("livre la banque promis, répartie sur les 7 formats", () => {
    // V5-6.18 : 140 items d'origine + 15 vrai/faux + 8 associations.
    expect(bank).toHaveLength(163);
    expect(byFormat("identify_variant")).toHaveLength(100);
    expect(byFormat("measure")).toHaveLength(15);
    expect(byFormat("listen_name")).toHaveLength(10);
    expect(byFormat("find_error")).toHaveLength(10);
    expect(byFormat("justify")).toHaveLength(5);
    expect(byFormat("true_false")).toHaveLength(15);
    expect(byFormat("matching")).toHaveLength(8);
  });

  it("est déterministe : deux constructions donnent les mêmes signatures", () => {
    const again = buildQuizBank();
    expect(again.map((item) => item.signature)).toEqual(bank.map((item) => item.signature));
    expect(new Set(bank.map((item) => item.signature)).size).toBe(bank.length);
  });

  it("ne propose que des options de la même famille, avec la bonne réponse présente", () => {
    // Vrai/faux et association ont leurs propres garanties (deux réponses fixes,
    // quatre paires) et sont vérifiés dans `tajweed-exam.test.ts`.
    for (const item of bank.filter((entry) => entry.options.length > 0 && entry.format !== "true_false" && entry.format !== "matching")) {
      expect(item.correctIndex).not.toBeNull();
      const index = item.correctIndex as number;
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(item.options.length);
      const correct = item.options[index].fr;
      expect(correct).toBe(item.answerText?.fr);
      // Un item de ghunnah ne doit jamais proposer « madd connecté » comme option.
      const foreign = item.options.filter((option) => {
        const text = option.fr.toLowerCase();
        if (item.rule === "ghunnah") return text.includes("madd") || text.includes("qalqalah");
        if (item.rule === "madd") return text.includes("ghunnah") || text.includes("qalqalah");
        if (item.rule === "qalqalah") return text.includes("ghunnah") || text.includes("madd");
        return false;
      });
      // Le format « trouver l'erreur » décrit des fautes, pas des variantes : exclu.
      if (item.format !== "find_error") expect(foreign, item.signature).toHaveLength(0);
    }
  });

  it("n'annonce jamais de ghunnah sur un mîm suivi d'une lettre autre que ب ou م", () => {
    // Régression du bug corrigé en V5-6.2 : « ٱلْحَمْدُ » est un izhâr shafawî.
    const wrong = bank.filter(
      (item) => item.quranicWord?.includes("ٱلْحَمْدُ") && item.rule === "ghunnah",
    );
    expect(wrong).toHaveLength(0);
  });

  it("référence toujours un verset réel pour les items fermés", () => {
    for (const item of bank.filter((entry) => entry.correctIndex !== null)) {
      expect(item.surah, item.signature).toBeGreaterThan(0);
      expect(item.ayah, item.signature).toBeGreaterThan(0);
      expect(item.globalAyah, item.signature).toBeGreaterThan(0);
      expect(item.quranicWord?.length, item.signature).toBeGreaterThan(0);
    }
  });

  it("pointe l'audio vers Al-Husary, jamais vers un autre récitateur", () => {
    const withAudio = byFormat("listen_name");
    expect(withAudio.length).toBeGreaterThan(0);
    for (const item of withAudio) {
      const url = itemAudioUrl(item);
      expect(url).toContain("ar.husary");
      expect(url).not.toContain("alafasy");
      expect(url).not.toContain("sudais");
    }
  });

  it("ne pose jamais de question sur une lettre absente du mot", () => {
    // Un item dont la lettre n'appartient pas au mot est invérifiable par l'élève :
    // il révèle un décalage d'alignement, pas une règle.
    for (const item of bank.filter((entry) => entry.quranicWord && entry.letter)) {
      expect(item.quranicWord, item.signature).toContain(item.letter as string);
    }
  });

  it("n'interroge jamais sur l'alef de l'article défini", () => {
    // Régression : cet alef n'est pas une lettre de madd (voir rules.ts).
    for (const item of bank) {
      if (!item.quranicWord || item.rule !== "madd") continue;
      const startsWithArticle = item.quranicWord.startsWith("ٱل") || item.quranicWord.startsWith("ال");
      if (!startsWithArticle) continue;
      const firstLetter = item.quranicWord.replace(/^[ٱا]/, "");
      expect(firstLetter.startsWith(item.letter ?? "\u0000"), item.signature).toBe(false);
    }
  });

  it("garde les questions ouvertes hors de toute notation automatique", () => {
    for (const item of byFormat("justify")) {
      expect(item.correctIndex).toBeNull();
      expect(item.options).toHaveLength(0);
      expect(item.answerText?.fr.length).toBeGreaterThan(40);
    }
  });
});

describe("notation", () => {
  const items = [
    { id: 1, correctIndex: 2 },
    { id: 2, correctIndex: null },
    { id: 3, correctIndex: 0 },
  ];

  it("compte juste, laisse les réponses libres en attente", () => {
    const result = scoreAttempt(items, [
      { itemId: 1, choice: 2 },
      { itemId: 2, choice: null, text: "parce que" },
      { itemId: 3, choice: 1 },
    ]);
    expect(result).toEqual({ score: 1, maxScore: 2, openPending: 1, answersCount: 3 });
  });

  it("ignore une réponse à un item qui n'est pas dans le questionnaire", () => {
    const result = scoreAttempt(items, [{ itemId: 99, choice: 0 }]);
    expect(result.answersCount).toBe(0);
    expect(result.maxScore).toBe(0);
  });
});

describe("sélection d'un questionnaire", () => {
  it("équilibre les règles au lieu de servir 10 madd d'affilée", () => {
    const picked = selectQuizItems(bank.filter((item) => item.correctIndex !== null), { count: 6 });
    expect(picked).toHaveLength(6);
    expect(new Set(picked.map((item) => item.rule)).size).toBeGreaterThan(1);
    expect(new Set(picked.map((item) => item.signature)).size).toBe(6);
  });

  it("respecte un filtre de règle", () => {
    const picked = selectQuizItems(bank, { count: 5, rules: ["qalqalah"] });
    expect(picked.every((item) => item.rule === "qalqalah")).toBe(true);
  });
});

describe("traductions FR / AR de la banque", () => {
  // Reproche du client (2026-11-25) : « la traduction fr ar est mal faite ».
  // Trois défauts constatés, une règle par défaut pour chacun :
  const arabicOnly = /^[\u0600-\u06FF\u0750-\u077F\s\u060C\u061B\u061F«»()\u0640\u0670\u06D6-\u06ED.,:!?0-9\-]*$/;
  const latin = /[A-Za-zÀ-ÿ]/;
  const westernDigit = /[0-9]/;

  it("n'insère aucun mot latin dans un texte arabe", () => {
    const offenders = bank
      .flatMap((item) => [item.prompt, item.explanation, item.answerText, ...item.options])
      .filter((text): text is { fr: string; en: string; ar: string } => Boolean(text))
      .filter((text) => latin.test(text.ar));
    expect(offenders.map((text) => text.ar)).toEqual([]);
  });

  it("n'écrit aucun chiffre occidental dans un texte arabe", () => {
    const offenders = bank
      .flatMap((item) => [item.prompt, item.explanation, item.answerText, ...item.options])
      .filter((text): text is { fr: string; en: string; ar: string } => Boolean(text))
      .filter((text) => westernDigit.test(text.ar));
    expect(offenders.map((text) => text.ar)).toEqual([]);
  });

  it("respecte l'alphabet arabe et la ponctuation arabe", () => {
    const offenders = bank
      .map((item) => item.prompt.ar)
      .filter((text) => !arabicOnly.test(text));
    expect(offenders).toEqual([]);
  });

  it("nomme la lettre en français au lieu de laisser un glyphe isolé", () => {
    const withLetter = bank.filter((item) => item.format === "identify_variant" || item.format === "measure");
    expect(withLetter.length).toBeGreaterThan(0);
    const offenders = withLetter.filter((item) => !/la lettre /.test(item.prompt.fr));
    expect(offenders.map((item) => item.prompt.fr)).toEqual([]);
  });

  it("écrit les durées en toutes lettres en arabe (حركتان / أربع حركات)", () => {
    const measures = bank.filter((item) => item.format === "measure");
    expect(measures.length).toBeGreaterThan(0);
    // Les durées sont dans les réponses (« حركتان », « أربع حركات »), pas dans l'énoncé.
    const bad = measures.filter((item) => !item.options.every((option) => /حركتان|حركة واحدة|حركات/.test(option.ar)));
    expect(bad.map((item) => item.options.map((option) => option.ar))).toEqual([]);
  });
});
