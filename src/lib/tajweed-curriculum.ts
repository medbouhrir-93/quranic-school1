/**
 * V5-6.33 — Le programme de Tajwid en quatre niveaux (point V6.2 de l'audit).
 *
 * Jusqu'ici les règles existaient, étiquetées et filtrables : on pouvait faire un
 * questionnaire sur le madd, un autre sur la ghunnah. Mais rien ne disait **dans
 * quel ordre les enseigner**, ni **ce qu'un élève sait déjà**. Un enseignant
 * devait reconstruire la progression de tête, élève par élève.
 *
 * Ce fichier est le référentiel : quatre niveaux, leurs règles, dans l'ordre, et
 * les prérequis qui les enchaînent. Il ne décrit que ce que l'école a décidé —
 * et c'est le seul endroit à modifier si l'ordre change : rien n'est enfoui dans
 * un écran.
 *
 * Trois refus, qui sont la raison d'être des règles ci-dessous :
 *
 *  1. **Aucun acquis sans preuve.** Un niveau n'est « acquis » que si des
 *     réponses réelles le montrent. Pas de questionnaire passé ⇒ « non testé »,
 *     jamais « acquis » et jamais « faible » non plus.
 *  2. **Une question non notée ne prouve rien.** Les formats ouverts
 *     (« justifier ») sont corrigés par un humain ; ils ne fabriquent pas un
 *     acquis automatique. Ils ne comptent donc pas ici.
 *  3. **Un acquis ne s'efface pas d'un coup.** Le seuil demande plusieurs
 *     réponses justes : rater une question ne fait pas redescendre une règle
 *     déjà tenue, et réussir deux questions ne suffit pas à la déclarer acquise.
 */

export type Localised = { fr: string; en: string; ar: string };

/** Les dix variantes du moteur de récitation (`RULE_VARIANT_LABELS`). */
export type RuleKey =
  | "tabeei"
  | "muttasil"
  | "munfasil"
  | "lazim"
  | "mushaddadah"
  | "ikhfa"
  | "idgham"
  | "iqlab"
  | "sughra"
  | "kubra";

export type CurriculumLevel = {
  level: 1 | 2 | 3 | 4;
  key: string;
  title: Localised;
  /** Pourquoi ce niveau vient là — ce que l'élève apprend à entendre. */
  intent: Localised;
  rules: RuleKey[];
};

/**
 * Le programme, dans l'ordre.
 *
 * L'ordre suit la difficulté d'**audition**, pas la classification des traités :
 * on commence par ce qui s'entend dans chaque mot lu (deux temps, un son tenu),
 * on ajoute les rencontres de lettres, puis les allongements, puis les cas qui
 * demandent de compter et de distinguer (six temps, qalqalah).
 */
export const CURRICULUM: CurriculumLevel[] = [
  {
    level: 1,
    key: "fondations",
    title: { fr: "Fondations", en: "Foundations", ar: "الأساسيات" },
    intent: {
      fr: "Les deux temps qu’on entend dans chaque mot : le madd naturel, et la ghunnah renforcée.",
      en: "The two counts heard in every word: natural madd and doubled ghunnah.",
      ar: "المدان اللذان يُسمعان في كل كلمة: المد الطبيعي والغنة المشددة.",
    },
    rules: ["tabeei", "mushaddadah"],
  },
  {
    level: 2,
    key: "rencontres",
    title: { fr: "Rencontres de lettres", en: "Letter encounters", ar: "التقاء الحروف" },
    intent: {
      fr: "Quand une lettre en rencontre une autre : la ghunnah se cache, s’assimile ou se change.",
      en: "When one letter meets another: ghunnah concealed, merged or converted.",
      ar: "عند لقاء الحروف: الغنة تُخفى أو تُدغم أو تُقلب.",
    },
    rules: ["ikhfa", "idgham", "iqlab"],
  },
  {
    level: 3,
    key: "allongements",
    title: { fr: "Allongements", en: "Elongations", ar: "المدود" },
    intent: {
      fr: "Le madd qui se prolonge dans le mot (connecté) ou à travers deux mots (séparé).",
      en: "Madd extended within a word (connected) or across two words (separated).",
      ar: "المد المتصل والمنفصل.",
    },
    rules: ["muttasil", "munfasil"],
  },
  {
    level: 4,
    key: "maitrise",
    title: { fr: "Cas de maîtrise", en: "Mastery cases", ar: "حالات الإتقان" },
    intent: {
      fr: "Compter jusqu’à six temps, et les lettres qui rebondissent — deux gestes qui demandent de l’oreille.",
      en: "Counting to six, and the letters that bounce — two gestures that need a trained ear.",
      ar: "العد إلى ست حركات وحروف القلقلة.",
    },
    rules: ["lazim", "sughra", "kubra"],
  },
];

/**
 * Nombre de questions **différentes** à réussir pour déclarer une règle acquise,
 * et le taux de réussite exigé. Répéter le même item ne prouve rien de plus.
 */
/** Le nom court de chaque règle, tel qu'il s'affiche aux élèves. */
export const RULE_LABELS: Record<RuleKey, Localised> = {
  tabeei: { fr: "Madd tabeei", en: "Natural madd", ar: "المد الطبيعي" },
  muttasil: { fr: "Madd muttasil", en: "Connected madd", ar: "المد المتصل" },
  munfasil: { fr: "Madd munfasil", en: "Separated madd", ar: "المد المنفصل" },
  lazim: { fr: "Madd lazim", en: "Obligatory madd", ar: "المد اللازم" },
  mushaddadah: { fr: "Ghunnah mushaddadah", en: "Doubled ghunnah", ar: "الغنة المشددة" },
  ikhfa: { fr: "Ikhfa", en: "Ikhfa", ar: "الإخفاء" },
  idgham: { fr: "Idgham", en: "Idgham", ar: "الإدغام" },
  iqlab: { fr: "Iqlab", en: "Iqlab", ar: "الإقلاب" },
  sughra: { fr: "Ghunnah sughra", en: "Minor ghunnah", ar: "الغنة الصغرى" },
  kubra: { fr: "Ghunnah kubra", en: "Major ghunnah", ar: "الغنة الكبرى" },
};

export const MIN_ANSWERS_FOR_MASTERY = 5;
export const MASTERY_RATE = 80;

export type RuleStatus = "untested" | "learning" | "mastered";
export type LevelStatus = "locked" | "untested" | "in_progress" | "mastered";

export type RuleProgress = {
  rule: RuleKey;
  answered: number;
  /** Questions **différentes** répondues : répondez cinq fois à la même, vous n'avez prouvé qu'une chose. */
  distinct: number;
  correct: number;
  /** Pourcentage de réponses justes, `null` si la règle n'a jamais été testée. */
  rate: number | null;
  status: RuleStatus;
};

export type LevelProgress = {
  level: 1 | 2 | 3 | 4;
  key: string;
  title: Localised;
  intent: Localised;
  status: LevelStatus;
  rules: RuleProgress[];
  masteredRules: number;
  totalRules: number;
};

export type CurriculumProgress = {
  levels: LevelProgress[];
  /** La règle à travailler ensuite — `null` quand tout est acquis. */
  next: { level: number; rule: RuleKey } | null;
  masteredLevels: number;
  answered: number;
};

/** Une question telle que la banque la connaît (le strict nécessaire). */
export type CurriculumItem = {
  id: number;
  rule: string;
  variant: string | null;
  correctIndex: number | null;
  pairs?: { correct: number }[] | null;
};

/** Une réponse telle que la table des tentatives la stocke. */
export type CurriculumAnswer = {
  itemId: number;
  choice: number | null;
  pairs?: (number | null)[];
};

export const ruleKeys = (): RuleKey[] => CURRICULUM.flatMap((level) => level.rules);

/** Le niveau auquel appartient une variante — `null` si elle n'est pas au programme. */
export function levelOfRule(variant: string | null | undefined): 1 | 2 | 3 | 4 | null {
  if (!variant) return null;
  for (const level of CURRICULUM) {
    if (level.rules.includes(variant as RuleKey)) return level.level;
  }
  return null;
}

/**
 * Calcule la progression à partir des seules réponses réelles.
 *
 * Les questions ouvertes (`correctIndex === null`) sont ignorées : elles sont
 * notées par un enseignant, pas par une machine, et ne peuvent donc pas fonder un
 * acquis automatique.
 */
export function assessCurriculum(input: {
  items: CurriculumItem[];
  answers: CurriculumAnswer[];
}): CurriculumProgress {
  const items = new Map(input.items.map((item) => [item.id, item]));
  const stats = new Map<RuleKey, { answered: number; correct: number; ids: Set<number> }>();
  for (const rule of ruleKeys()) stats.set(rule, { answered: 0, correct: 0, ids: new Set() });

  for (const answer of input.answers) {
    const item = items.get(answer.itemId);
    if (!item) continue; // question supprimée depuis : elle ne compte pas
    const rule = (item.variant ?? "") as RuleKey;
    if (!stats.has(rule)) continue; // hors programme
    const graded = Array.isArray(item.pairs) && item.pairs.length > 0 ? true : item.correctIndex !== null;
    if (!graded) continue;
    const entry = stats.get(rule)!;
    entry.answered += 1;
    entry.ids.add(item.id);
    if (isCorrect(item, answer)) entry.correct += 1;
  }

  const levels: LevelProgress[] = [];
  let previousMastered = true; // le niveau 1 n'a pas de prérequis
  let next: CurriculumProgress["next"] = null;

  for (const level of CURRICULUM) {
    const rules: RuleProgress[] = level.rules.map((rule) => {
      const entry = stats.get(rule)!;
      const rate = entry.answered ? Math.round((entry.correct / entry.answered) * 100) : null;
      const distinct = entry.ids.size;
      const status: RuleStatus =
        rate === null
          ? "untested"
          : rate >= MASTERY_RATE && distinct >= MIN_ANSWERS_FOR_MASTERY
            ? "mastered"
            : "learning";
      return { rule, answered: entry.answered, distinct, correct: entry.correct, rate, status };
    });

    const masteredRules = rules.filter((rule) => rule.status === "mastered").length;
    const anyTested = rules.some((rule) => rule.answered > 0);
    const allMastered = masteredRules === rules.length;
    const status: LevelStatus = !previousMastered
      ? "locked"
      : allMastered
        ? "mastered"
        : anyTested
          ? "in_progress"
          : "untested";

    if (status !== "locked" && !allMastered && next === null) {
      const pending = rules.find((rule) => rule.status !== "mastered");
      if (pending) next = { level: level.level, rule: pending.rule };
    }

    levels.push({
      level: level.level,
      key: level.key,
      title: level.title,
      intent: level.intent,
      status,
      rules,
      masteredRules,
      totalRules: rules.length,
    });
    previousMastered = allMastered;
  }

  return {
    levels,
    next,
    masteredLevels: levels.filter((level) => level.status === "mastered").length,
    answered: input.answers.length,
  };
}

/**
 * « Cette réponse est-elle juste ? » — la seule définition du dépôt.
 *
 * `scoreAttempt` s'appuie sur la même fonction : un acquis de programme et un
 * point de questionnaire ne peuvent pas se contredire. Une association n'est
 * juste que si **toutes** ses paires le sont : en relier deux sur quatre ne
 * prouve rien sur la règle.
 */
export function isCorrect(
  item: { correctIndex: number | null; pairs?: { correct: number }[] | null },
  answer: { choice: number | null; pairs?: (number | null)[] },
): boolean {
  if (item.pairs && item.pairs.length) {
    const given = answer.pairs ?? [];
    return given.length >= item.pairs.length && item.pairs.every((pair, index) => given[index] === pair.correct);
  }
  if (item.correctIndex === null) return false;
  return answer.choice === item.correctIndex;
}
