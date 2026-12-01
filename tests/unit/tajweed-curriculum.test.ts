import { describe, expect, it } from "vitest";
import {
  assessCurriculum,
  CURRICULUM,
  levelOfRule,
  MIN_ANSWERS_FOR_MASTERY,
  ruleKeys,
  type CurriculumAnswer,
  type CurriculumItem,
} from "@/lib/tajweed-curriculum";

/**
 * V5-6.33 — Le programme de Tajwid en quatre niveaux.
 *
 * Ce qui est vérifié ici n'est pas l'affichage : c'est ce que l'école a le droit
 * d'affirmer sur un élève.
 *
 *  - aucun acquis sans réponses réelles ;
 *  - une question ouverte (notée par un humain) ne fabrique pas un acquis ;
 *  - une règle tenue ne bascule pas sur une erreur, et deux réussites ne suffisent
 *    pas à la déclarer acquise ;
 *  - un niveau ne s'ouvre pas tant que le précédent n'est pas acquis.
 */
// Cinq questions différentes par règle du programme : c'est le minimum exigé
// pour déclarer une règle acquise, et il faut qu'elles soient différentes.
const RULES_WITH_ITEMS = ["tabeei", "mushaddadah", "ikhfa", "idgham", "iqlab", "muttasil", "munfasil", "lazim", "sughra", "kubra"];
const items: CurriculumItem[] = [
  ...RULES_WITH_ITEMS.flatMap((variant, ruleIndex) =>
    Array.from({ length: 6 }, (_, index) => ({
      id: ruleIndex * 10 + index + 1,
      rule: "famille",
      variant,
      correctIndex: 0,
      pairs: null,
    })),
  ),
  // Une question ouverte : jamais notée automatiquement.
  { id: 500, rule: "ghunnah", variant: "ikhfa", correctIndex: null },
  // Une association de quatre paires : toutes justes, ou rien.
  { id: 501, rule: "madd", variant: "muttasil", correctIndex: null, pairs: [{ correct: 0 }, { correct: 1 }, { correct: 2 }, { correct: 3 }] },
];

const right: CurriculumAnswer = { itemId: 1, choice: 0 };
const answersFor = (rule: string, count: number, correct: boolean): CurriculumAnswer[] => {
  const pool = items.filter((item) => item.variant === rule && item.correctIndex !== null);
  return Array.from({ length: count }, (_, index) => {
    const item = pool[index % pool.length];
    return { itemId: item.id, choice: correct ? item.correctIndex : (item.correctIndex === 0 ? 1 : 0) };
  });
};

describe("V5-6.33 — le référentiel", () => {
  it("range chaque règle dans un seul niveau, et couvre les dix variantes", () => {
    const keys = ruleKeys();
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(10);
    expect(new Set(keys)).toEqual(
      new Set(["tabeei", "mushaddadah", "ikhfa", "idgham", "iqlab", "muttasil", "munfasil", "lazim", "sughra", "kubra"]),
    );
  });

  it("garde quatre niveaux, tous non vides, dans l'ordre 1 → 4", () => {
    expect(CURRICULUM.map((level) => level.level)).toEqual([1, 2, 3, 4]);
    expect(CURRICULUM.every((level) => level.rules.length > 0)).toBe(true);
  });

  it("situe une variante dans son niveau", () => {
    expect(levelOfRule("tabeei")).toBe(1);
    expect(levelOfRule("iqlab")).toBe(2);
    expect(levelOfRule("munfasil")).toBe(3);
    expect(levelOfRule("kubra")).toBe(4);
    expect(levelOfRule("inconnue")).toBeNull();
    expect(levelOfRule(null)).toBeNull();
  });
});

describe("V5-6.33 — aucun acquis sans preuve", () => {
  it("dit « non testé » quand l'élève n'a rien passé", () => {
    const progress = assessCurriculum({ items, answers: [] });
    expect(progress.levels[0].status).toBe("untested");
    expect(progress.levels[0].rules.every((rule) => rule.status === "untested" && rule.rate === null)).toBe(true);
    expect(progress.masteredLevels).toBe(0);
    expect(progress.next).toEqual({ level: 1, rule: "tabeei" });
  });

  it("n'accorde rien pour une question ouverte", () => {
    const progress = assessCurriculum({ items, answers: [{ itemId: 500, choice: 0 }] });
    const ikhfa = progress.levels[1].rules.find((rule) => rule.rule === "ikhfa")!;
    expect(ikhfa.answered).toBe(0);
    expect(ikhfa.status).toBe("untested");
  });

  it("exige plusieurs réponses justes avant de déclarer une règle acquise", () => {
    const few = assessCurriculum({ items, answers: answersFor("tabeei", MIN_ANSWERS_FOR_MASTERY - 1, true) });
    expect(few.levels[0].rules.find((rule) => rule.rule === "tabeei")!.status).toBe("learning");

    const enough = assessCurriculum({ items, answers: answersFor("tabeei", MIN_ANSWERS_FOR_MASTERY, true) });
    expect(enough.levels[0].rules.find((rule) => rule.rule === "tabeei")!.status).toBe("mastered");
    expect(enough.levels[0].rules.find((rule) => rule.rule === "tabeei")!.rate).toBe(100);
  });

  it("ne se laisse pas convaincre par dix fois la même question", () => {
    const sameItem = Array.from({ length: 10 }, () => ({ itemId: 1, choice: 0 }));
    const rule = assessCurriculum({ items, answers: sameItem }).levels[0].rules.find((entry) => entry.rule === "tabeei")!;
    expect(rule.answered).toBe(10);
    expect(rule.distinct).toBe(1);
    expect(rule.status).toBe("learning");
  });

  it("ne déclare pas acquise une règle échouée une fois sur deux", () => {
    const mixed = [
      ...answersFor("tabeei", 3, true),
      ...answersFor("tabeei", 3, false),
    ];
    const rule = assessCurriculum({ items, answers: mixed }).levels[0].rules.find((entry) => entry.rule === "tabeei")!;
    expect(rule.answered).toBe(6);
    expect(rule.correct).toBe(3);
    expect(rule.status).toBe("learning");
  });

  it("compte une association juste seulement si toutes les paires le sont", () => {
    const all = assessCurriculum({ items, answers: [{ itemId: 501, choice: null, pairs: [0, 1, 2, 3] }] });
    expect(all.levels[2].rules.find((rule) => rule.rule === "muttasil")!.correct).toBe(1);

    const partial = assessCurriculum({ items, answers: [{ itemId: 501, choice: null, pairs: [0, 1, 3, 2] }] });
    expect(partial.levels[2].rules.find((rule) => rule.rule === "muttasil")!.correct).toBe(0);
  });

  it("ignore une réponse dont la question n'existe plus", () => {
    const progress = assessCurriculum({ items, answers: [{ itemId: 999, choice: 0 }, right] });
    expect(progress.answered).toBe(2);
    expect(progress.levels[0].rules.find((rule) => rule.rule === "tabeei")!.answered).toBe(1);
  });
});

describe("V5-6.33 — le déblocage des niveaux", () => {
  const fullLevelOne = [
    ...answersFor("tabeei", MIN_ANSWERS_FOR_MASTERY, true),
    ...answersFor("mushaddadah", MIN_ANSWERS_FOR_MASTERY, true),
  ];

  it("verrouille le niveau suivant tant que le précédent n'est pas acquis", () => {
    const progress = assessCurriculum({ items, answers: answersFor("tabeei", MIN_ANSWERS_FOR_MASTERY, true) });
    // Niveau 1 : une règle sur deux acquise → niveau 2 verrouillé.
    expect(progress.levels[0].status).toBe("in_progress");
    expect(progress.levels[1].status).toBe("locked");
    expect(progress.levels[2].status).toBe("locked");
    expect(progress.levels[3].status).toBe("locked");
  });

  it("ouvre le niveau suivant quand le précédent est acquis", () => {
    const progress = assessCurriculum({ items, answers: fullLevelOne });
    expect(progress.levels[0].status).toBe("mastered");
    expect(progress.levels[1].status).toBe("untested");
    expect(progress.masteredLevels).toBe(1);
    expect(progress.next).toEqual({ level: 2, rule: "ikhfa" });
  });

  it("annonce la première règle à travailler, pas la plus difficile", () => {
    const progress = assessCurriculum({
      items,
      answers: [...answersFor("mushaddadah", MIN_ANSWERS_FOR_MASTERY, true), ...answersFor("tabeei", 2, false)],
    });
    expect(progress.next).toEqual({ level: 1, rule: "tabeei" });
  });

  it("n'annonce plus rien quand tout est acquis", () => {
    const everything = ruleKeys().flatMap((rule) => answersFor(rule, MIN_ANSWERS_FOR_MASTERY, true));
    const progress = assessCurriculum({ items, answers: everything });
    expect(progress.masteredLevels).toBe(4);
    expect(progress.next).toBeNull();
  });
});
