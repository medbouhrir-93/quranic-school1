import { describe, expect, it } from "vitest";
import { buildQuizBank, scoreAttempt } from "@/lib/tajweed-quiz";
import {
  GRACE_SECONDS,
  checkTimeLimit,
  evaluateExamTiming,
  formatClock,
  remainingSeconds,
  timingMessage,
} from "@/lib/tajweed-exam";

/**
 * V5-6.18 — Vrai/faux, association, examen chronométré.
 *
 * Trois choses sont vérifiées ici, et aucune ne demande de base :
 *  1. la banque contient réellement les deux nouveaux formats, avec des
 *     affirmations fausses plausibles et des associations complètes ;
 *  2. une association ne vaut le point que si TOUTES les paires sont justes ;
 *  3. un dépassement de temps ne détruit jamais la copie.
 */

const bank = buildQuizBank();
const second = 1000;
const at = (offsetSeconds: number) => new Date(Date.UTC(2026, 10, 20, 9, 0, offsetSeconds));

describe("banque : deux nouveaux formats", () => {
  it("produit des items vrai/faux et association", () => {
    const trueFalse = bank.filter((item) => item.format === "true_false");
    const matching = bank.filter((item) => item.format === "matching");
    expect(trueFalse.length).toBeGreaterThanOrEqual(10);
    expect(matching.length).toBeGreaterThanOrEqual(4);
  });

  it("un vrai/faux a exactement deux réponses et une bonne réponse", () => {
    for (const item of bank.filter((entry) => entry.format === "true_false")) {
      expect(item.options).toHaveLength(2);
      expect([0, 1]).toContain(item.correctIndex);
      expect(item.options[0].fr).toBe("Vrai");
      expect(item.options[1].fr).toBe("Faux");
    }
  });

  it("les affirmations fausses ne sont pas absurdes : elles citent une autre variante réelle", () => {
    const falseItems = bank.filter((item) => item.format === "true_false" && item.correctIndex === 1);
    expect(falseItems.length).toBeGreaterThan(0);
    for (const item of falseItems) {
      expect(item.explanation.fr).toContain("Affirmation fausse");
      // La vraie variante est rappelée dans l'explication : l'élève apprend en lisant.
      expect(item.explanation.fr).toContain("c'est un");
    }
  });

  it("une association contient quatre paires complètes et une colonne de droite mélangée", () => {
    for (const item of bank.filter((entry) => entry.format === "matching")) {
      expect(item.pairs).toHaveLength(4);
      expect(item.options).toHaveLength(4);
      expect(item.correctIndex).toBeNull();
      const indices = item.pairs!.map((pair) => pair.correct).sort();
      // Chaque paire pointe une colonne différente : la correspondance est unique.
      expect(indices).toEqual([0, 1, 2, 3]);
      for (const pair of item.pairs!) {
        expect(pair.left.fr.length).toBeGreaterThan(0);
        expect(pair.left.ar.length).toBeGreaterThan(0);
        expect(pair.right?.fr.length).toBeGreaterThan(0);
      }
    }
  });

  it("les signatures restent uniques : le semis ne peut pas dupliquer", () => {
    const signatures = new Set(bank.map((item) => item.signature));
    expect(signatures.size).toBe(bank.length);
  });
});

describe("notation", () => {
  const matching = bank.find((item) => item.format === "matching")!;
  const trueFalse = bank.find((item) => item.format === "true_false")!;

  it("une association n'est juste que si les quatre paires le sont", () => {
    const correct = matching.pairs!.map((pair) => pair.correct);
    const partial = [correct[0], correct[1], correct[2], (correct[3] + 1) % 4];

    const perfect = scoreAttempt([{ id: 1, correctIndex: null, pairs: matching.pairs! }], [{ itemId: 1, choice: null, pairs: correct }]);
    expect(perfect.score).toBe(1);
    expect(perfect.maxScore).toBe(1);
    expect(perfect.openPending).toBe(0);

    const almost = scoreAttempt([{ id: 1, correctIndex: null, pairs: matching.pairs! }], [{ itemId: 1, choice: null, pairs: partial }]);
    expect(almost.score).toBe(0);
    expect(almost.maxScore).toBe(1);
  });

  it("une association sans réponse n'invente pas un point", () => {
    const empty = scoreAttempt([{ id: 1, correctIndex: null, pairs: matching.pairs! }], [{ itemId: 1, choice: null, pairs: [] }]);
    expect(empty.score).toBe(0);
    expect(empty.openPending).toBe(0);
  });

  it("un vrai/faux se note comme une question fermée", () => {
    const right = scoreAttempt([{ id: 2, correctIndex: trueFalse.correctIndex }], [{ itemId: 2, choice: trueFalse.correctIndex }]);
    expect(right.score).toBe(1);
    const wrong = scoreAttempt([{ id: 2, correctIndex: trueFalse.correctIndex }], [{ itemId: 2, choice: trueFalse.correctIndex === 0 ? 1 : 0 }]);
    expect(wrong.score).toBe(0);
    expect(wrong.openPending).toBe(0);
  });

  it("une question « justifier » reste en attente d'un enseignant", () => {
    const open = scoreAttempt([{ id: 3, correctIndex: null }], [{ itemId: 3, choice: null, text: "Parce que…" }]);
    expect(open.openPending).toBe(1);
    expect(open.maxScore).toBe(0);
  });
});

describe("durée d'examen", () => {
  it("accepte une durée raisonnable et refuse l'absurde", () => {
    expect(checkTimeLimit(null)).toEqual({ ok: true, seconds: 0 });
    expect(checkTimeLimit(0)).toEqual({ ok: true, seconds: 0 });
    expect(checkTimeLimit(1200)).toEqual({ ok: true, seconds: 1200 });
    expect(checkTimeLimit(30).ok).toBe(false);
    expect(checkTimeLimit(9000).ok).toBe(false);
    expect(checkTimeLimit(90.5).ok).toBe(false);
  });

  it("refuse une durée non numérique, en le disant", () => {
    const result = checkTimeLimit("quart d'heure");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("entier");
  });

  it("calcule le temps restant, jamais négatif", () => {
    const now = at(0);
    expect(remainingSeconds({ deadlineAt: at(90), now })).toBe(90);
    expect(remainingSeconds({ deadlineAt: at(-10), now })).toBe(0);
    expect(remainingSeconds({ deadlineAt: null, now })).toBeNull();
  });

  /**
   * V5-6.44 — l'incident réel : « expected 421 to be less than or equal to 420 ».
   *
   * `deadline_at` vient de la base (microseconde), `now` d'un `Date` JavaScript
   * (milliseconde, arrondie vers le bas) : l'écart vaut une fraction de
   * milliseconde, que `Math.ceil` transformait en seconde entière. Ces trois
   * tests fixent l'invariant : jamais plus que la durée, jamais moins que zéro.
   */
  it("ne dépasse jamais la durée de l'examen, même d'une seconde", () => {
    const now = at(0);
    // `at()` ne connaît que les secondes entières : la fraction se construit en
    // millisecondes, exactement comme la différence entre l'horloge de la base
    // et celle de JavaScript.
    const deadline = (offsetMs: number) => new Date(at(420).getTime() + offsetMs);
    expect(remainingSeconds({ deadlineAt: deadline(0), now, limitSeconds: 420 })).toBe(420);
    expect(remainingSeconds({ deadlineAt: deadline(50), now, limitSeconds: 420 })).toBe(420);
    expect(remainingSeconds({ deadlineAt: deadline(400), now, limitSeconds: 420 })).toBe(420);
    expect(remainingSeconds({ deadlineAt: deadline(1000), now, limitSeconds: 420 })).toBe(420);
  });

  it("n'écrase pas un décompte normal quand la durée est fournie", () => {
    const now = at(0);
    expect(remainingSeconds({ deadlineAt: at(200), now, limitSeconds: 420 })).toBe(200);
    expect(remainingSeconds({ deadlineAt: at(-1), now, limitSeconds: 420 })).toBe(0);
  });

  it("sans durée connue, reste le calcul d'avant", () => {
    const now = at(0);
    expect(remainingSeconds({ deadlineAt: at(90), now })).toBe(90);
    // Sans durée, la fonction ne peut pas savoir qu'elle dépasse : c'est à
    // l'appelant de fournir la borne (la route le fait depuis 6.44).
    expect(remainingSeconds({ deadlineAt: new Date(at(420).getTime() + 50), now })).toBe(421);
  });

  it("affiche un compte à rebours lisible", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(600)).toBe("10:00");
    expect(formatClock(-5)).toBe("0:00");
  });

  it("dans les temps : aucun drapeau", () => {
    const timing = evaluateExamTiming({ startedAt: at(0), submittedAt: at(600), limitSeconds: 900 });
    expect(timing.timedOut).toBe(false);
    expect(timing.durationSeconds).toBe(600);
    expect(timingMessage(timing)).toBeNull();
  });

  it("dans les temps mais dans la marge tolérée : toujours pas hors délai", () => {
    const timing = evaluateExamTiming({ startedAt: at(0), submittedAt: at(900 + GRACE_SECONDS - 1), limitSeconds: 900 });
    expect(timing.timedOut).toBe(false);
  });

  it("au-delà de la marge : hors délai, MAIS la copie est conservée", () => {
    const timing = evaluateExamTiming({ startedAt: at(0), submittedAt: at(1200), limitSeconds: 900 });
    expect(timing.accepted).toBe(true);
    expect(timing.timedOut).toBe(true);
    expect(timing.durationSeconds).toBe(1200);
    const message = timingMessage(timing);
    expect(message).toContain("conservée");
    expect(message).toContain("15:00");
  });

  it("sans durée, jamais hors délai", () => {
    const timing = evaluateExamTiming({ startedAt: at(0), submittedAt: at(3600), limitSeconds: 0 });
    expect(timing.timedOut).toBe(false);
    expect(timing.limitSeconds).toBe(0);
  });

  it("sans session, on horodate sans accuser l'élève", () => {
    const timing = evaluateExamTiming({ startedAt: null, submittedAt: at(0), limitSeconds: 600 });
    expect(timing.timedOut).toBe(false);
    expect(timing.durationSeconds).toBe(0);
  });

  it("ne dépend pas de l'horloge de la machine : les dates sont fournies", () => {
    const start = new Date(Date.now() - 7200 * second);
    const timing = evaluateExamTiming({ startedAt: start, submittedAt: new Date(), limitSeconds: 600 });
    expect(timing.timedOut).toBe(true);
    expect(timing.durationSeconds).toBeGreaterThanOrEqual(7199);
  });
});
