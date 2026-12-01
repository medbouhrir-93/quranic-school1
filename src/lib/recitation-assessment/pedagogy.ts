/**
 * V5-6 — Pedagogical layer.
 *
 * A finding is only useful if it turns into something the student does. This
 * module maps findings and tajweed targets to concrete drills, with a tone and a
 * dosage adapted to the two populations: children in Otrojah, adults in Ahl
 * Al-Quran.
 */
import { RULE_VARIANT_LABELS } from "./rules";
import type { Finding, FindingKind, PracticeExercise, RecitationAssessment, School, TajweedTarget } from "./types";

const KIND_INSTRUCTIONS: Record<FindingKind, { en: string; fr: string; ar: string }> = {
  missing_word: {
    en: "Read the ayah again slowly and do not skip this word.",
    fr: "Relis la ayah lentement en prononçant bien ce mot, sans le sauter.",
    ar: "أعد قراءة الآية بتمهّل مع النطق بهذه الكلمة دون تركها.",
  },
  repeated_word: {
    en: "Practise the link (wasl) between these two words so the flow is continuous.",
    fr: "Travaille l'enchaînement (wasl) entre ces deux mots pour garder la fluidité.",
    ar: "تدرّب على الوصل بين الكلمتين ليكون الأداء متصلاً.",
  },
  substituted_word: {
    en: "Listen to the reference reciter, then repeat this word exactly as heard.",
    fr: "Écoute le récitateur de référence, puis répète ce mot exactement comme entendu.",
    ar: "استمع إلى القارئ المرجعي ثم كرّر الكلمة كما سمعتها تماماً.",
  },
  extra_word: {
    en: "Recite only the words of the verse; nothing added, nothing removed.",
    fr: "Ne récite que les mots du verset, sans rien ajouter ni retirer.",
    ar: "اقتصر على كلمات الآية دون زيادة أو نقصان.",
  },
  verse_order: {
    en: "Recite the two verses back to back in the right order.",
    fr: "Récite les deux versets à la suite, dans le bon ordre.",
    ar: "اقرأ الآيتين متتاليتين بالترتيب الصحيح.",
  },
  letter_substitution: {
    en: "Articulate this letter from its correct point of articulation (makhraj).",
    fr: "Prononce cette lettre depuis son point d'articulation (makhraj) correct.",
    ar: "انطق هذا الحرف من مخرجه الصحيح.",
  },
  tashkeel: {
    en: "Check the vowel marking on this letter: the haraka changes the meaning.",
    fr: "Vérifie la voyelle de cette lettre : la haraka change le sens.",
    ar: "تحقّق من حركة هذا الحرف، فالحركة تغيّر المعنى.",
  },
  madd: {
    en: "Hold this madd for its full count before moving on.",
    fr: "Tiens ce madd pendant toute sa durée avant de continuer.",
    ar: "امدد هذا الموضع بمقداره الكامل قبل المتابعة.",
  },
  ghunnah: {
    en: "Let the nasal sound resonate for two counts.",
    fr: "Fais résonner la nasalisation pendant deux temps.",
    ar: "أعطِ الغنة زمنها (حركتين) مع الرنين.",
  },
  qalqalah: {
    en: "Make the letter bounce clearly without adding a vowel.",
    fr: "Fais rebondir la lettre nettement, sans ajouter de voyelle.",
    ar: "قلقل الحرف بوضوح دون إضافة حركة.",
  },
};

const CHILD_TONE = {
  en: (text: string) => `Well done for reciting — now: ${text}`,
  fr: (text: string) => `Bravo pour ta récitation — maintenant : ${text}`,
  ar: (text: string) => `أحسنت التلاوة — والآن: ${text}`,
};

const ADULT_TONE = {
  en: (text: string) => text,
  fr: (text: string) => text,
  ar: (text: string) => text,
};

function repetitionsFor(segment: "child" | "adult", kind: FindingKind, severity: number): number {
  const base = kind === "madd" || kind === "ghunnah" || kind === "qalqalah" ? 5 : 3;
  const adjusted = segment === "child" ? Math.max(2, base - 1) : base;
  return Math.min(8, adjusted + Math.min(2, Math.max(0, severity - 1)));
}

/** Group findings by kind, keeping the most frequent/confident first. */
export function rankFocus(findings: Finding[]): { kind: FindingKind; count: number; words: string[] }[] {
  const byKind = new Map<FindingKind, { count: number; words: string[]; score: number }>();
  for (const finding of findings) {
    const entry = byKind.get(finding.kind) ?? { count: 0, words: [], score: 0 };
    entry.count += 1;
    entry.score += finding.confidence;
    if (entry.words.length < 5 && !entry.words.includes(finding.expected)) entry.words.push(finding.expected);
    byKind.set(finding.kind, entry);
  }
  return [...byKind]
    .sort((a, b) => b[1].count - a[1].count || b[1].score - a[1].score)
    .slice(0, 4)
    .map(([kind, entry]) => ({ kind, count: entry.count, words: entry.words }));
}

export function buildPractice(args: {
  segment: "child" | "adult";
  findings: Finding[];
  targets: TajweedTarget[];
  /** Ayah numbers whose tajweed targets deserve a drill (usually the first ones). */
  maxExercises?: number;
}): PracticeExercise[] {
  const { segment, findings, targets } = args;
  const tone = segment === "child" ? CHILD_TONE : ADULT_TONE;
  const exercises: PracticeExercise[] = [];

  for (const focus of rankFocus(findings)) {
    const instruction = KIND_INSTRUCTIONS[focus.kind];
    exercises.push({
      kind: focus.kind,
      focus: `${focus.count}× ${focus.kind.replace(/_/g, " ")}`,
      instruction: {
        en: tone.en(instruction.en),
        fr: tone.fr(instruction.fr),
        ar: tone.ar(instruction.ar),
      },
      repetitions: repetitionsFor(segment, focus.kind, focus.count),
      ayahNumber: findings.find((finding) => finding.kind === focus.kind)?.ayahNumber ?? null,
      words: focus.words,
    });
  }

  // Tajweed: only propose a drill when the passage really owes the rule.
  const targetRules: ("madd" | "ghunnah" | "qalqalah")[] = ["ghunnah", "qalqalah", "madd"];
  for (const rule of targetRules) {
    const ruleTargets = targets.filter((target) => target.rule === rule);
    if (!ruleTargets.length) continue;
    if (exercises.length >= (args.maxExercises ?? 6)) break;
    const variant = ruleTargets[0].variant;
    const label = RULE_VARIANT_LABELS[variant];
    const instruction = KIND_INSTRUCTIONS[rule];
    exercises.push({
      kind: "tajweed_target",
      focus: `${rule} · ${label ? label.fr : variant} (${ruleTargets.length})`,
      instruction: {
        en: `${tone.en(instruction.en)} (${label ? label.en : variant}, ${ruleTargets[0].mora ?? 2} counts)`,
        fr: `${tone.fr(instruction.fr)} (${label ? label.fr : variant}, ${ruleTargets[0].mora ?? 2} temps)`,
        ar: `${tone.ar(instruction.ar)} (${label ? label.ar : variant}، ${ruleTargets[0].mora ?? 2} حركات)`,
      },
      repetitions: repetitionsFor(segment, rule, ruleTargets.length),
      ayahNumber: ruleTargets[0].ayahNumber,
      words: [],
    });
  }

  return exercises;
}

/** Honest description of what this run actually measured. */
export function describeLimits(input: {
  hasAcousticHeads: boolean;
  hasWordTimings: boolean;
  engine: string;
  school: School;
}): RecitationAssessment["limits"] {
  const common = {
    en: [
      "Word-level findings come from the recognised transcript, not from a teacher's ear: they are marked for review.",
    ],
    fr: [
      "Les constats au niveau des mots proviennent de la transcription reconnue, non de l'oreille d'un enseignant : ils sont marqués « à vérifier ».",
    ],
    ar: [
      "نتائج مستوى الكلمات مأخوذة من النص المنسوخ آليًا، لا من سماع المعلم، وهي موسومة للمراجعة.",
    ],
  };
  if (!input.hasAcousticHeads) {
    common.en.push("No acoustic Tajweed head was returned, so madd/ghunnah/qalqalah are listed as TARGETS to listen for, never as mistakes.");
    common.fr.push("Aucune tête acoustique de Tajweed n'a été retournée : madd/ghunnah/qalqalah sont listés comme ATTENDUS à écouter, jamais comme fautes.");
    common.ar.push("لم تُرجع رؤوس التجويد الصوتية، لذا تُعرض أحكام المد والغنة والقلقلة كمطلوبات للاستماع لا كأخطاء.");
  }
  if (!input.hasWordTimings) {
    common.en.push("No word timings were provided: audio positions are approximate.");
    common.fr.push("Aucune synchronisation mot par mot : les positions audio sont approximatives.");
    common.ar.push("لا توجد أزمنة للكلمات: مواضع الصوت تقريبية.");
  }
  if (input.engine !== "tajweedformer") {
    common.en.push(`Recognition engine "${input.engine}" is not phoneme-level; letter-level precision is limited.`);
    common.fr.push(`Le moteur de reconnaissance « ${input.engine} » n'est pas phonétique ; la précision au niveau des lettres est limitée.`);
    common.ar.push(`محرّك التعرف « ${input.engine} » ليس صوتيًا؛ دقة مستوى الحروف محدودة.`);
  }
  return common;
}
