import { audioUrl, getSurah } from "@/lib/quran";
import { DEFAULT_RECITER } from "@/lib/reciters";
import { collectTajweedTargets, RULE_VARIANT_LABELS, splitLetters } from "@/lib/recitation-assessment";
import { isCorrect } from "@/lib/tajweed-curriculum";

/**
 * Lot 4.1 — Banque de questionnaires de Tajwid (adultes).
 *
 * Décisions du client appliquées :
 *   - les **5 formats** sont produits : identifier la variante, mesurer, écouter
 *     et nommer, trouver l'erreur, justifier ;
 *   - rien n'est publié sans validation : tout sort en `draft`, l'enseignant
 *     propose, la direction publie (voir la route API) ;
 *   - les questions portent `evidence: "expected_only"` : la règle est calculée
 *     sur le mushaf, la prononciation de l'élève n'est PAS mesurée ici. Le
 *     questionnaire mesure la connaissance, pas la récitation (deux colonnes
 *     distinctes au bulletin).
 *
 * La banque est déterministe : même mushaf + même version de moteur ⇒ mêmes
 * items, mêmes signatures. C'est ce qui rend le semis idempotent.
 */

export type QuizFormat =
  | "identify_variant"
  | "measure"
  | "listen_name"
  | "find_error"
  | "justify"
  // V5-6.18 — deux formats demandés par le client :
  //  * vrai/faux : trancher une affirmation, en une seconde de lecture ;
  //  * association : relier quatre extraits à leur règle, ce qui oblige à
  //    comparer au lieu de reconnaître.
  | "true_false"
  | "matching";

/** V5-6.18 — une paire d'association : un extrait (gauche) et sa règle (droite). */
export type QuizPair = {
  /** Texte affiché à gauche (extrait du mushaf + référence). */
  left: Localised;
  /** Étiquette de droite (nom de la règle). */
  right: Localised;
  /** Index de `right` dans la colonne de droite affichée. */
  correct: number;
};

export type Localised = { fr: string; en: string; ar: string };
export type QuizOption = Localised;

export type QuizItem = {
  /** Clé d'idempotence du semis : deux items identiques ne sont jamais insérés deux fois. */
  signature: string;
  format: QuizFormat;
  rule: string;
  variant: string | null;
  topicSlug: string;
  difficulty: 1 | 2 | 3;
  prompt: Localised;
  options: QuizOption[];
  /** `null` pour un format ouvert (« justifier ») : aucune machine ne le note. */
  correctIndex: number | null;
  answerText: Localised | null;
  explanation: Localised;
  surah: number | null;
  ayah: number | null;
  globalAyah: number | null;
  quranicWord: string | null;
  letter: string | null;
  mora: number | null;
  /** V5-6.18 : paires de l'association ; `null`/absent pour tous les autres formats. */
  pairs?: QuizPair[] | null;
};

/** Variantes comparables entre elles : une question ne mélange jamais madd et ghunnah. */
const FAMILY: Record<string, string[]> = {
  madd: ["tabeei", "muttasil", "munfasil", "lazim"],
  ghunnah: ["mushaddadah", "ikhfa", "idgham", "iqlab"],
  qalqalah: ["sughra", "kubra"],
};

const ASK: Record<string, Localised> = {
  madd: { fr: "Quelle est la nature du madd sur", en: "Which kind of madd applies to", ar: "ما نوع المد في" },
  ghunnah: { fr: "Quel est le ghunnah applicable sur", en: "Which ghunnah applies to", ar: "ما نوع الغنة في" },
  qalqalah: { fr: "Quelle est la qalqalah sur", en: "Which qalqalah applies to", ar: "ما نوع القلقلة في" },
};

/**
 * Sourates servant à alimenter la banque.
 *
 * Le corpus embarqué dans l'application couvre la Fâtiha et le juz 'amma
 * (sourates 78 à 114). Inutile de demander la sourate 2 : elle n'est pas dans le
 * paquet, et `getSurah()` retombe alors *silencieusement* sur la Fâtiha — ce qui
 * dupliquerait les items au lieu d'enrichir la banque. Le garde-fou est dans
 * `gather()`.
 */
const SOURCES = [1, 112, 113, 114, 108, 103, 105, 106, 107, 101, 100, 99, 98, 97, 95, 94, 93, 104, 102, 109, 110, 111, 96, 92, 91, 90, 89, 88, 87, 86, 85, 84, 83, 82, 81, 80, 79, 78];

const SUHUR_LABEL: Record<string, Localised> = {
  // Formes définies : elles s'insèrent telles quelles dans « نوع الغنة ».
  madd: { fr: "madd", en: "madd", ar: "المدّ" },
  ghunnah: { fr: "ghunnah", en: "ghunnah", ar: "الغنة" },
  qalqalah: { fr: "qalqalah", en: "qalqalah", ar: "القلقلة" },
};

import { arLetter, arMora, arNum, arRef, frLetter, frMora, frRef } from "@/lib/tajweed-text";

/** « sourate Al-Ikhlas, verset 4 » à partir d'un mot de la banque. */
function frRefOf(word: Word): string {
  return frRef(word.surahName, word.ayah);
}

/** « سورة الإخلاص، الآية ٤ ». */
function arRefOf(word: Word): string {
  return arRef(word.surahArabic, word.ayah);
}

function label(variant: string | null): Localised | null {
  if (!variant) return null;
  return RULE_VARIANT_LABELS[variant] ?? null;
}

function optionsFor(rule: string, variant: string): { options: QuizOption[]; correctIndex: number } {
  const variants = FAMILY[rule] ?? [variant];
  const options = variants.map((key) => RULE_VARIANT_LABELS[key]).filter(Boolean) as QuizOption[];
  const correctIndex = variants.indexOf(variant);
  return { options, correctIndex: correctIndex < 0 ? 0 : correctIndex };
}

type Target = ReturnType<typeof collectTajweedTargets>[number];
type Word = {
  word: string;
  letter: string;
  surah: number;
  surahName: string;
  /** Nom arabe : indispensable pour qu'une phrase arabe ne contienne aucun mot latin. */
  surahArabic: string;
  ayah: number;
  globalAyah: number | null;
  /**
   * Le mot suivant, indispensable pour la ghunnah : le nûn/mîm sâkin est jugé par
   * la lettre qui le suit. Sans elle, la question serait invérifiable.
   */
  nextWord: string | null;
};

function gather(): { target: Target; word: Word }[] {
  const found: { target: Target; word: Word }[] = [];
  for (const number of SOURCES) {
    const surah = getSurah(number);
    // `getSurah` renvoie la première sourate quand le numéro est absent : sans ce
    // contrôle, la banque se remplirait de doublons de la Fâtiha.
    if (!surah || surah.number !== number) continue;
    const passage = surah.ayahs.map((ayah) => ({ ayahNumber: ayah.number, words: ayah.arabic.split(/\s+/).filter(Boolean) }));
    for (const target of collectTajweedTargets(passage)) {
      const words = passage[target.ayahNumber - 1]?.words ?? [];
      const word = words[target.wordPositionInAyah];
      if (!word) continue;
      // La lettre suivante peut se trouver au mot suivant, ou au début du verset suivant.
      const nextWord =
        words[target.wordPositionInAyah + 1] ??
        passage[target.ayahNumber]?.words[0] ??
        null;
      found.push({
        target,
        word: {
          word,
          letter: splitLetters(word)[target.letterIndex]?.base ?? "",
          surah: number,
          surahName: surah.name,
          surahArabic: surah.arabicName,
          ayah: target.ayahNumber,
          globalAyah: surah.ayahs.find((ayah) => ayah.number === target.ayahNumber)?.globalNumber ?? null,
          nextWord,
        },
      });
    }
  }
  return found;
}

function identifyItem(entry: { target: Target; word: Word }, format: "identify_variant" | "listen_name"): QuizItem {
  const { target, word } = entry;
  // `mora` est optionnel dans le contrat du moteur : pour un madd ou un ghunnah
  // l'attente par défaut est 2 temps, jamais 0.
  const mora = target.mora ?? 2;
  const variantLabels = label(target.variant);
  const ruleLabels = SUHUR_LABEL[target.rule];
  if (!variantLabels || !ruleLabels) throw new Error(`variante inconnue: ${target.rule}:${target.variant}`);
  const { options, correctIndex } = optionsFor(target.rule, target.variant);
  // Ikhfâ, idghâm et iqlâb se décident sur la lettre SUIVANTE : on montre le
  // groupe de mots. La ghunnah renforcée (shadda) n'en dépend pas : mot seul.
  const needsNextWord = ["ikhfa", "idgham", "iqlab"].includes(target.variant);
  const shown = needsNextWord && word.nextWord ? `${word.word} ${word.nextWord}` : word.word;
  const listening = format === "listen_name";
  const prompt: Localised = listening
    ? {
        fr: `Écoutez la récitation d'Al-Ḥuṣarī (${frRefOf(word)}), puis nommez ${ruleLabels.fr} sur ${frLetter(word.letter)} dans « ${shown} ».`,
        en: `Listen to Al-Ḥuṣarī (${word.surahName}, verse ${word.ayah}), then name the ${ruleLabels.en} on ${word.letter} in "${shown}".`,
        ar: `استمع إلى تلاوة الحصري (${arRefOf(word)}) ثم بيّن نوع ${ruleLabels.ar} في ${arLetter(word.letter)} من « ${shown} ».`,
      }
    : {
        fr: `${ASK[target.rule].fr} ${frLetter(word.letter)} dans « ${shown} » ? (${frRefOf(word)})`,
        en: `${ASK[target.rule].en} ${word.letter} in "${shown}"? (${word.surahName}, verse ${word.ayah})`,
        ar: `${ASK[target.rule].ar} ${arLetter(word.letter)} في « ${shown} »؟ (${arRefOf(word)})`,
      };
  return {
    signature: `${format}:${word.surah}:${word.ayah}:${target.wordPositionInAyah}:${target.rule}:${target.variant}`,
    format,
    rule: target.rule,
    variant: target.variant,
    topicSlug: target.rule,
    difficulty: target.rule === "madd" ? 1 : 2,
    prompt,
    options,
    correctIndex,
    answerText: variantLabels,
    explanation: {
      fr: `${variantLabels.fr} : tenue de ${frMora(mora)}. Référence : ${frRefOf(word)}, mot ${target.wordPositionInAyah + 1}.`,
      en: `${variantLabels.en}: held for ${mora} beat${mora > 1 ? "s" : ""}. Reference: ${word.surahName}, verse ${word.ayah}, word ${target.wordPositionInAyah + 1}.`,
      ar: `${arLetter(word.letter)}: ${variantLabels.ar}، والمقدار ${arMora(mora)}. المرجع: ${arRefOf(word)}، الكلمة ${arNum(target.wordPositionInAyah + 1)}.`,
    },
    surah: word.surah,
    ayah: word.ayah,
    globalAyah: word.globalAyah,
    quranicWord: word.word,
    letter: word.letter,
    mora,
  };
}

function measureItem(entry: { target: Target; word: Word }): QuizItem {
  const { target, word } = entry;
  const ruleLabels = SUHUR_LABEL[target.rule];
  const variantLabels = label(target.variant);
  if (!ruleLabels || !variantLabels) throw new Error(`variante inconnue: ${target.rule}:${target.variant}`);
  const mora = target.mora ?? 2;
  const values = [1, 2, 4, 6];
  const correctIndex = Math.max(0, values.indexOf(mora));
  // Une qalqalah kubra n'existe qu'à l'arrêt : le dire, sinon la question est ambiguë.
  const stoppingFr = target.rule === "qalqalah" && target.variant === "kubra" ? " (arrêt en fin de verset)" : "";
  const stoppingAr = target.rule === "qalqalah" && target.variant === "kubra" ? " (وقوفًا على آخر الآية)" : "";
  const stoppingEn = target.rule === "qalqalah" && target.variant === "kubra" ? " (stopping at the end of the verse)" : "";
  const asOption = (n: number): QuizOption => ({
    fr: frMora(n),
    en: `${n} beat${n > 1 ? "s" : ""}`,
    ar: arMora(n),
  });
  return {
    signature: `measure:${word.surah}:${word.ayah}:${target.wordPositionInAyah}:${target.rule}:${target.variant}`,
    format: "measure",
    rule: target.rule,
    variant: target.variant,
    topicSlug: target.rule,
    difficulty: 2,
    prompt: {
      fr: `Combien de temps faut-il tenir sur ${frLetter(word.letter)} dans « ${word.word} » ? (${frRefOf(word)})${stoppingFr}`,
      en: `How many beats must be held on ${word.letter} in "${word.word}"? (${word.surahName}, verse ${word.ayah})${stoppingEn}`,
      ar: `كم حركةً تُمَدُّ فيها ${arLetter(word.letter)} في « ${word.word} »؟ (${arRefOf(word)})${stoppingAr}`,
    },
    options: values.map(asOption),
    correctIndex,
    answerText: asOption(mora),
    explanation: {
      fr: `${variantLabels.fr} : tenue de ${frMora(mora)}. Référence : ${frRefOf(word)}.`,
      en: `${variantLabels.en}: held for ${mora} beat${mora > 1 ? "s" : ""}. Reference: ${word.surahName}, verse ${word.ayah}.`,
      ar: `${variantLabels.ar}، والمقدار ${arMora(mora)}. المرجع: ${arRefOf(word)}.`,
    },
    surah: word.surah,
    ayah: word.ayah,
    globalAyah: word.globalAyah,
    quranicWord: word.word,
    letter: word.letter,
    mora: target.mora ?? 2,
  };
}

/**
 * Constructions fautives volontaires. Chacune est une transformation mécanique
 * d'un mot réel, vérifiable, et l'item nomme l'erreur qui a été commise — pas une
 * faute inventée par un modèle.
 */
const FAULTS: Record<string, { apply: (word: string) => string | null; explain: Localised }> = {
  "ghunnah:mushaddadah": {
    apply: (word) => (word.includes("\u0651") ? word.replace("\u0651", "") : null),
    explain: {
      fr: "La shadda a été retirée : la ghunnah renforcée a disparu.",
      en: "The shadda was removed: the doubled ghunnah is gone.",
      ar: "حُذفت الشدة فضاعت الغنة المشددة.",
    },
  },
  "madd:tabeei": {
    apply: (word) => (word.includes("\u0670") ? word.replace("\u0670", "") : null),
    explain: {
      fr: "L'alif de madd (petit alif) a été retiré : le madd naturel a disparu.",
      en: "The madd alif (dagger alif) was removed: the natural madd is gone.",
      ar: "حُذف ألف المدّ الصغير فضاع المدّ الطبيعي.",
    },
  },
  "qalqalah:sughra": {
    apply: (word) => (word.includes("\u0652") ? word.replace("\u0652", "\u064E") : null),
    explain: {
      fr: "Le soukoun a été remplacé par une fatha : la qalqalah a disparu.",
      en: "The sukun became a fatha: the qalqalah is gone.",
      ar: "استُبدل السكون بفتحة فضاعت القلقلة.",
    },
  },
};

function findErrorItem(entry: { target: Target; word: Word }): QuizItem | null {
  const fault = FAULTS[`${entry.target.rule}:${entry.target.variant}`];
  if (!fault) return null;
  const faulty = fault.apply(entry.word.word);
  if (!faulty || faulty === entry.word.word) return null;
  const options: QuizOption[] = [
    fault.explain,
    { fr: "Une lettre a été remplacée par une autre.", en: "One letter was replaced by another.", ar: "استُبدل حرف بآخر." },
    { fr: "Une voyelle (tashkeel) a été déplacée.", en: "A vowel mark was moved.", ar: "نُقلت حركة من موضعها." },
    { fr: "Un mot a été ajouté.", en: "A word was added.", ar: "أُضيفت كلمة." },
  ];
  return {
    signature: `find_error:${entry.word.surah}:${entry.word.ayah}:${entry.target.wordPositionInAyah}:${entry.target.rule}:${entry.target.variant}`,
    format: "find_error",
    rule: entry.target.rule,
    variant: entry.target.variant,
    topicSlug: entry.target.rule,
    difficulty: 3,
    prompt: {
      fr: `Quelle erreur a été commise dans « ${faulty} » ? (${frRefOf(entry.word)})`,
      en: `Which mistake was made in "${faulty}"? (${entry.word.surahName}, verse ${entry.word.ayah})`,
      ar: `ما الخطأ في « ${faulty} »؟ (${arRefOf(entry.word)})`,
    },
    options,
    correctIndex: 0,
    answerText: fault.explain,
    explanation: {
      fr: `${fault.explain.fr} Forme correcte : « ${entry.word.word} » (${frRefOf(entry.word)}).`,
      en: `${fault.explain.en} Correct form: "${entry.word.word}" (${entry.word.surahName}, verse ${entry.word.ayah}).`,
      ar: `${fault.explain.ar} الصواب: « ${entry.word.word} » (${arRefOf(entry.word)}).`,
    },
    surah: entry.word.surah,
    ayah: entry.word.ayah,
    globalAyah: entry.word.globalAyah,
    quranicWord: entry.word.word,
    letter: entry.word.letter,
    mora: entry.target.mora ?? 2,
  };
}

/**
 * Questions ouvertes : rédigées, à réponse libre. Aucune n'est notée par une
 * machine — l'enseignant les corrige (colonne `open_pending`).
 */
const JUSTIFY_ITEMS: QuizItem[] = [
  {
    signature: "justify:madd-vs-ghunnah",
    format: "justify",
    rule: "madd",
    variant: null,
    topicSlug: "madd",
    difficulty: 2,
    prompt: {
      fr: "Explique la différence entre un madd naturel et un madd connecté, avec un exemple de chacun.",
      en: "Explain the difference between natural madd and connected madd, with one example of each.",
      ar: "اشرح الفرق بين المدّ الطبيعي والمدّ المتصل مع مثال لكل منهما.",
    },
    options: [],
    correctIndex: null,
    answerText: {
      fr: "Le madd naturel est tenu 2 temps, sans hamza ni soukoun après la lettre de madd (ex. « قَالَ »). Le madd connecté est tenu 4 temps quand une hamza suit dans le même mot (ex. « جَآءَ »).",
      en: "Natural madd is held 2 beats with no hamza or sukun after the madd letter (e.g. « قَالَ »). Connected madd is held 4 beats when a hamza follows in the same word (e.g. « جَآءَ »).",
      ar: "المدّ الطبيعي مقداره حركتان ولا همز بعده (مثل « قَالَ »)، والمتصل مقداره أربع حركات إذا جاءت الهمزة بعده في الكلمة نفسها (مثل « جَآءَ »).",
    },
    explanation: {
      fr: "Réponse attendue : 2 temps sans hamza / 4 temps avec hamza dans le même mot.",
      en: "Expected answer: 2 beats without hamza / 4 beats with hamza inside the same word.",
      ar: "الجواب المتوقع: حركتان بدون همز / أربع حركات مع الهمز في الكلمة نفسها.",
    },
    surah: null, ayah: null, globalAyah: null, quranicWord: null, letter: null, mora: null,
  },
  {
    signature: "justify:qalqalah-sughra-kubra",
    format: "justify",
    rule: "qalqalah",
    variant: null,
    topicSlug: "qalqalah",
    difficulty: 2,
    prompt: {
      fr: "Quand dit-on qalqalah sughra et quand dit-on kubra ? Donne un exemple.",
      en: "When is qalqalah sughra and when is it kubra? Give an example.",
      ar: "متى تكون القلقلة صغرى ومتى تكون كبرى؟ اذكر مثالاً.",
    },
    options: [],
    correctIndex: null,
    answerText: {
      fr: "Sughra : lettre de qalqalah avec soukoun au milieu du mot (ex. « يَقْطَعُونَ »). Kubra : la lettre porte la qalqalah en fin de verset, à l'arrêt (ex. « أَحَدْ »).",
      en: "Sughra: qalqalah letter with sukun inside the word (e.g. « يَقْطَعُونَ »). Kubra: at the end of a verse when stopping (e.g. « أَحَدْ »).",
      ar: "الصغرى: حرف القلقلة ساكن في وسط الكلمة (مثل « يَقْطَعُونَ »)، والكبرى: في آخر الآية عند الوقف (مثل « أَحَدْ »).",
    },
    explanation: {
      fr: "Réponse attendue : soukoun au milieu du mot vs arrêt en fin de verset.",
      en: "Expected answer: sukun inside the word vs stopping at the end of the verse.",
      ar: "الجواب المتوقع: سكون في وسط الكلمة مقابل الوقف في آخر الآية.",
    },
    surah: null, ayah: null, globalAyah: null, quranicWord: null, letter: null, mora: null,
  },
  {
    signature: "justify:meem-shafawi",
    format: "justify",
    rule: "ghunnah",
    variant: null,
    topicSlug: "ghunnah",
    difficulty: 3,
    prompt: {
      fr: "Pourquoi ne fait-on pas de ghunnah sur le mîm de « ٱلْحَمْدُ » alors qu'on en fait sur « لَهُم مَّآ » ?",
      en: "Why is there no ghunnah on the meem of « ٱلْحَمْدُ », while there is one in « لَهُم مَّآ »?",
      ar: "لماذا لا غنة في ميم « ٱلْحَمْدُ » وتوجد في « لَهُم مَّآ »؟",
    },
    options: [],
    correctIndex: null,
    answerText: {
      fr: "Le mîm sâkin suivi d'une autre lettre que ب ou م est un izhâr shafawî : pas de nasalisation. Suivi de م, c'est un idghâm shafawî, avec ghunnah ; suivi de ب, un ikhfâ shafawî, avec ghunnah.",
      en: "A sakin meem followed by anything other than ب or م is izhar shafawi: no nasalisation. Followed by م it is idgham shafawi (with ghunnah); followed by ب it is ikhfa shafawi (with ghunnah).",
      ar: "الميم الساكنة إذا جاء بعدها غير الباء والميم فهي إظهار شفوي بلا غنة، وإن جاء بعدها ميم فإدغام شفوي بغنة، وإن جاء بعدها باء فإخفاء شفوي بغنة.",
    },
    explanation: {
      fr: "Réponse attendue : izhâr shafawî (rien à nasaliser) vs idghâm/ikhfâ shafawî (ghunnah de 2 temps).",
      en: "Expected answer: izhar shafawi (nothing to nasalise) vs idgham/ikhfa shafawi (2-beat ghunnah).",
      ar: "الجواب المتوقع: إظهار شفوي مقابل إدغام أو إخفاء شفوي بغنة حركتين.",
    },
    surah: null, ayah: null, globalAyah: null, quranicWord: null, letter: null, mora: null,
  },
  {
    signature: "justify:waqf-wasl",
    format: "justify",
    rule: "madd",
    variant: null,
    topicSlug: "waqf",
    difficulty: 3,
    prompt: {
      fr: "Un élève s'arrête au milieu d'un verset à un endroit licite, puis reprend. Est-ce une faute ? Justifie.",
      en: "A student stops mid-verse at a lawful place, then resumes. Is that a mistake? Justify.",
      ar: "توقّف الطالب في وسط الآية عند موضع يجوز الوقف عليه ثم استأنف؛ هل هذا خطأ؟ علّل.",
    },
    options: [],
    correctIndex: null,
    answerText: {
      fr: "Non : le waqf à un endroit licite suivi d'un wasl est autorisé et n'altère pas le sens. On ne compte comme faute qu'un arrêt qui coupe le sens ou une reprise qui modifie le texte.",
      en: "No: waqf at a lawful place followed by wasl is allowed and does not alter the meaning. Only a stop that breaks the meaning, or a resumption that changes the text, counts as a mistake.",
      ar: "لا، فالوقف على موضع جائز ثم الابتداء منه سائغ ولا يغيّر المعنى، وإنما يُعدّ خطأً الوقف الذي يفسد المعنى أو الابتداء بما يغيّر النص.",
    },
    explanation: {
      fr: "Réponse attendue : non, si le waqf est licite et la reprise correcte.",
      en: "Expected answer: no, provided the stop is lawful and the resumption correct.",
      ar: "الجواب المتوقع: لا، إذا كان الوقف جائزاً والابتداء صحيحاً.",
    },
    surah: null, ayah: null, globalAyah: null, quranicWord: null, letter: null, mora: null,
  },
  {
    signature: "justify:tarqeeq-tafkheem",
    format: "justify",
    rule: "madd",
    variant: null,
    topicSlug: "tafkheem",
    difficulty: 3,
    prompt: {
      fr: "Explique pourquoi le lâm de « ٱللَّهِ » est emphatique (tafkhîm) et celui de « بِسْمِ ٱللَّهِ » ne l'est pas toujours selon le contexte.",
      en: "Explain why the lam of « ٱللَّهِ » is emphatic (tafkhim), while its degree varies with the preceding vowel.",
      ar: "اشرح سبب تفخيم لام لفظ الجلالة، واختلاف درجته بحسب الحركة قبله.",
    },
    options: [],
    correctIndex: null,
    answerText: {
      fr: "Le lâm du nom d'Allah est emphatique après une fatha ou une damma (ex. « قَالَ ٱللَّهُ », « نَصْرُ ٱللَّهِ ») et fin (tarqîq) après une kasra (ex. « بِسْمِ ٱللَّهِ »). La règle dépend de la voyelle qui précède, pas du mot lui-même.",
      en: "The lam of Allah's name is emphatic after a fatha or damma (e.g. « قَالَ ٱللَّهُ », « نَصْرُ ٱللَّهِ ») and light (tarqiq) after a kasra (e.g. « بِسْمِ ٱللَّهِ »).",
      ar: "لام لفظ الجلالة مفخّمة بعد الفتح أو الضم (مثل « قَالَ ٱللَّهُ » و« نَصْرُ ٱللَّهِ ») ومرقّقة بعد الكسر (مثل « بِسْمِ ٱللَّهِ »).",
    },
    explanation: {
      fr: "Réponse attendue : tafkhîm après fatha/damma, tarqîq après kasra.",
      en: "Expected answer: tafkhim after fatha/damma, tarqiq after kasra.",
      ar: "الجواب المتوقع: التفخيم بعد الفتح والضم، والترقيق بعد الكسر.",
    },
    surah: null, ayah: null, globalAyah: null, quranicWord: null, letter: null, mora: null,
  },
];

/**
 * V5-6.18 — Vrai/faux.
 *
 * L'affirmation est construite sur un mot réel du mushaf. Quand elle est FAUSSE,
 * ce n'est pas une absurdité : on remplace la variante par une autre de la même
 * famille (un madd muttasil devient un madd tabeei, un ikhfâ devient un idghâm).
 * C'est exactement la confusion que l'élève doit apprendre à trancher — une
 * affirmation fausse mais invraisemblable n'apprendrait rien.
 */
function trueFalseItem(entry: { target: Target; word: Word }, assertTrue: boolean): QuizItem | null {
  const { target, word } = entry;
  const variantLabels = label(target.variant);
  const ruleLabels = SUHUR_LABEL[target.rule];
  if (!variantLabels || !ruleLabels) return null;
  const family = FAMILY[target.rule] ?? [target.variant];
  const asserted = assertTrue
    ? target.variant
    : family[(family.indexOf(target.variant) + 1) % family.length];
  const assertedLabels = label(asserted);
  if (!assertedLabels) return null;
  // Une famille à une seule variante ne peut pas produire d'affirmation fausse.
  if (!assertTrue && asserted === target.variant) return null;

  const needsNextWord = ["ikhfa", "idgham", "iqlab"].includes(target.variant);
  const shown = needsNextWord && word.nextWord ? `${word.word} ${word.nextWord}` : word.word;
  const trueOption: Localised = { fr: "Vrai", en: "True", ar: "صحيح" };
  const falseOption: Localised = { fr: "Faux", en: "False", ar: "خطأ" };
  return {
    signature: `true_false:${word.surah}:${word.ayah}:${target.wordPositionInAyah}:${target.rule}:${asserted}`,
    format: "true_false",
    rule: target.rule,
    variant: target.variant,
    topicSlug: target.rule,
    difficulty: 1,
    prompt: {
      fr: `Vrai ou faux : dans « ${shown} », la lettre ${frLetter(word.letter)} porte un ${ruleLabels.fr} ${assertedLabels.fr}. (${frRefOf(word)})`,
      en: `True or false: in "${shown}", the letter ${word.letter} carries a ${ruleLabels.en} ${assertedLabels.en}. (${word.surahName}, verse ${word.ayah})`,
      ar: `صحيح أم خطأ: في « ${shown} »، ${arLetter(word.letter)} عليها ${ruleLabels.ar} ${assertedLabels.ar}. (${arRefOf(word)})`,
    },
    options: [trueOption, falseOption],
    correctIndex: assertTrue ? 0 : 1,
    answerText: variantLabels,
    explanation: {
      fr: assertTrue
        ? `Affirmation exacte : ${variantLabels.fr}. ${ruleLabels.fr} de la lettre ${frLetter(word.letter)}.`
        : `Affirmation fausse : c'est un ${ruleLabels.fr} ${variantLabels.fr}, et non un ${assertedLabels.fr}.`,
      en: assertTrue
        ? `Correct: ${variantLabels.en}.`
        : `False: it is a ${ruleLabels.en} ${variantLabels.en}, not ${assertedLabels.en}.`,
      ar: assertTrue
        ? `العبارة صحيحة: ${variantLabels.ar}.`
        : `العبارة خاطئة: الصواب ${ruleLabels.ar} ${variantLabels.ar}، وليس ${assertedLabels.ar}.`,
    },
    surah: word.surah,
    ayah: word.ayah,
    globalAyah: word.globalAyah,
    quranicWord: word.word,
    letter: word.letter,
    mora: target.mora ?? 2,
  };
}

/**
 * V5-6.18 — Association.
 *
 * Quatre extraits de la MÊME famille (madd, ghunnah, qalqalah), quatre règles :
 * l'élève doit relier chaque extrait à sa règle. La colonne de droite est
 * mélangée dans un ordre fixe (trié par clé), différent de celui de gauche :
 * sans cela, la correspondance serait déjà donnée par la position.
 */
const MATCHING_LIMIT = 8;
const MATCHING_PAIRS = 4;

function matchingItems(entries: { target: Target; word: Word }[], limit: number): QuizItem[] {
  const items: QuizItem[] = [];
  for (const rule of Object.keys(FAMILY)) {
    const variants = FAMILY[rule];
    // Une association a besoin d'au moins quatre règles distinctes à relier.
    if (variants.length < MATCHING_PAIRS) continue;
    const chosenVariants = variants.slice(0, MATCHING_PAIRS);
    // Plusieurs manches avec des mots DIFFÉRENTS : une deuxième association sur
    // les mêmes quatre extraits n'apprendrait rien de plus.
    for (let round = 0; round < 4; round += 1) {
      const picked: { target: Target; word: Word }[] = [];
      for (const variant of chosenVariants) {
        const matches = entries.filter((entry) => entry.target.rule === rule && entry.target.variant === variant);
        const entry = matches[round];
        if (!entry) break;
        picked.push(entry);
      }
      if (picked.length < MATCHING_PAIRS) break;
      // Colonne de droite : ordre alphabétique de la clé, volontairement
      // différent de celui de gauche, sinon la position donnerait la réponse.
      const rightOrder = chosenVariants.slice().sort();
      const pairs: QuizPair[] = picked.map((entry) => {
        const shown =
          ["ikhfa", "idgham", "iqlab"].includes(entry.target.variant ?? "") && entry.word.nextWord
            ? `${entry.word.word} ${entry.word.nextWord}`
            : entry.word.word;
        return {
          left: {
            fr: `« ${shown} » — ${frRefOf(entry.word)}`,
            en: `"${shown}" — ${entry.word.surahName}, verse ${entry.word.ayah}`,
            ar: `« ${shown} » — ${arRefOf(entry.word)}`,
          },
          right: RULE_VARIANT_LABELS[entry.target.variant as string],
          correct: rightOrder.indexOf(entry.target.variant as string),
        };
      });
      if (pairs.some((pair) => !pair.right)) continue;
      const refs = picked.map((entry) => `${entry.word.surah}:${entry.word.ayah}:${entry.target.wordPositionInAyah}`).join(",");
      items.push({
        signature: `matching:${rule}:${chosenVariants.join("-")}:${refs}`,
        format: "matching",
        rule,
        variant: null,
        topicSlug: rule,
        difficulty: 2,
        prompt: {
          fr: "Reliez chaque extrait du mushaf à la règle qui s'y applique.",
          en: "Match each passage to the rule that applies to it.",
          ar: "اربط كل مقطع من المصحف بالحكم الذي ينطبق عليه.",
        },
        options: rightOrder.map((variantKey) => RULE_VARIANT_LABELS[variantKey]).filter(Boolean) as QuizOption[],
        // Association : la correction est portée par `pairs`, jamais par un index unique.
        correctIndex: null,
        answerText: null,
        explanation: {
          fr: "Chaque extrait est jugé avec la même règle calculée que dans les autres questions : la correspondance exacte est vérifiée, pas la préférence de l'élève. Un point n'est accordé que si les quatre paires sont justes.",
          en: "Each passage is judged with the same computed rule as the other questions; the point is granted only if all four pairs are correct.",
          ar: "يُحكم على كل مقطع بالقاعدة المحسوبة نفسها المستخدمة في بقية الأسئلة، ولا تُمنح النقطة إلا إذا صحّت الأزواج الأربعة.",
        },
        surah: null,
        ayah: null,
        globalAyah: null,
        quranicWord: null,
        letter: null,
        mora: null,
        pairs,
      });
      if (items.length >= limit) return items.slice(0, limit);
    }
  }
  return items.slice(0, limit);
}

/** Construit la banque complète.
 *
 * Objectif : 140 items — 100 « identifier la variante », 15 « mesurer »,
 * 10 « écouter et nommer », 10 « trouver l'erreur », 5 « justifier ».
 * Le plafond par (règle, variante) évite un questionnaire monotone ; les
 * formats avancés privilégient les premières occurrences, les plus connues.
 */
export function buildQuizBank(): QuizItem[] {
  const entries = gather();
  const groups = new Map<string, { target: Target; word: Word }[]>();
  for (const entry of entries) {
    const key = `${entry.target.rule}:${entry.target.variant}`;
    const bucket = groups.get(key) ?? [];
    bucket.push(entry);
    groups.set(key, bucket);
  }
  const keys = [...groups.keys()].sort();
  const used = new Set<string>();
  const items: QuizItem[] = [];

  /**
   * Rotation entre variantes : on donne une question à chaque variante avant
   * d'en donner une deuxième à la même. Un plafond fixe produisait l'inverse —
   * 20 questions de madd naturel et 2 d'iqlâb, alors que l'iqlâb est justement
   * la règle que les élèves confondent le plus.
   */
  const rotate = (quota: number, build: (entry: { target: Target; word: Word }) => QuizItem | null) => {
    const cursors = new Map(keys.map((key) => [key, 0]));
    let guard = 0;
    while (items.length < quota && guard < entries.length * 4 + 50) {
      let progressed = false;
      for (const key of keys) {
        if (items.length >= quota) break;
        const pool = groups.get(key) ?? [];
        let cursor = cursors.get(key) ?? 0;
        while (cursor < pool.length) {
          const entry = pool[cursor];
          cursor += 1;
          const item = build(entry);
          if (!item || used.has(item.signature)) continue;
          used.add(item.signature);
          items.push(item);
          progressed = true;
          break;
        }
        cursors.set(key, cursor);
      }
      guard += 1;
      if (!progressed) break;
    }
  };

  // 100 — identifier la variante
  rotate(100, (entry) => identifyItem(entry, "identify_variant"));
  // 15 — mesurer la tenue
  rotate(115, (entry) => measureItem(entry));
  // 10 — écouter et nommer (audio Al-Husary du verset)
  rotate(125, (entry) => identifyItem(entry, "listen_name"));
  // 10 — trouver l'erreur (transformations vérifiables)
  rotate(135, (entry) => findErrorItem(entry));
  // 15 — vrai/faux : une affirmation sur deux est fausse, et jamais absurde
  let toggle = 0;
  rotate(150, (entry) => {
    toggle += 1;
    return trueFalseItem(entry, toggle % 2 === 1);
  });
  // 10 — association : quatre extraits à relier à leur règle
  for (const item of matchingItems(entries, MATCHING_LIMIT)) {
    if (used.has(item.signature)) continue;
    used.add(item.signature);
    items.push(item);
  }
  // 5 — justifier (réponse libre, corrigée par l'enseignant)
  for (const item of JUSTIFY_ITEMS) {
    if (used.has(item.signature)) continue;
    used.add(item.signature);
    items.push(item);
  }

  return items;
}

/** URL d'écoute du verset, récitateur de référence Al-Husary (jamais Alafasy). */
export function itemAudioUrl(item: Pick<QuizItem, "globalAyah">): string | null {
  if (!item.globalAyah) return null;
  return audioUrl(item.globalAyah, DEFAULT_RECITER);
}

export type AttemptAnswer = {
  itemId: number;
  choice: number | null;
  text?: string;
  /**
   * V5-6.18 — association : une entrée par paire de gauche, valeur = index choisi
   * dans la colonne de droite (`null` si l'élève n'a pas répondu à cette paire).
   */
  pairs?: (number | null)[];
};

/**
 * Notation d'une passation. Les items fermés sont corrigés, les items
 * « justifier » restent en attente d'un enseignant — jamais notés par une machine.
 */
export function scoreAttempt(
  items: { id: number; correctIndex: number | null; pairs?: { correct: number }[] | null }[],
  answers: AttemptAnswer[],
): { score: number; maxScore: number; openPending: number; answersCount: number } {
  const byId = new Map(items.map((item) => [item.id, item]));
  let score = 0;
  let maxScore = 0;
  let openPending = 0;
  let answersCount = 0;

  for (const answer of answers) {
    const item = byId.get(answer.itemId);
    if (!item) continue;
    answersCount += 1;
    // V5-6.18 — association : un point si TOUTES les paires sont justes. Une
    // association partiellement correcte ne vaut pas la moitié d'une réponse :
    // relier juste deux extraits sur quatre ne prouve rien sur la règle.
    if (item.pairs && item.pairs.length) {
      maxScore += 1;
      // V5-6.33 — même définition du « juste » que le programme de Tajwid.
      if (isCorrect(item, answer)) score += 1;
      continue;
    }
    if (item.correctIndex === null) {
      openPending += 1;
      continue;
    }
    maxScore += 1;
    if (isCorrect(item, answer)) score += 1;
  }

  return { score, maxScore, openPending, answersCount };
}

/** Sélection d'un questionnaire : équilibrée par règle, déterministe. */
export function selectQuizItems(items: QuizItem[], options: { count: number; rules?: string[] }): QuizItem[] {
  const pool = options.rules?.length ? items.filter((item) => options.rules!.includes(item.rule)) : items;
  const byRule = new Map<string, QuizItem[]>();
  for (const item of pool) {
    const bucket = byRule.get(item.rule) ?? [];
    bucket.push(item);
    byRule.set(item.rule, bucket);
  }
  const picked: QuizItem[] = [];
  const ruleKeys = [...byRule.keys()].sort();
  let index = 0;
  while (picked.length < Math.min(options.count, pool.length)) {
    const rule = ruleKeys[index % ruleKeys.length];
    const bucket = byRule.get(rule) ?? [];
    const next = bucket.shift();
    if (next) picked.push(next);
    index += 1;
    if (index > options.count * (ruleKeys.length + 1)) break;
  }
  return picked;
}
