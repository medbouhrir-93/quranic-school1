import { describe, expect, it } from "vitest";
import {
  alignWords,
  assessRecitation,
  buildExpectedWords,
  buildPractice,
  collectTajweedTargets,
  decideVerdict,
  letterDiff,
  phonetiseWord,
  readAssessmentFlags,
  skeleton,
  splitReceived,
  type AssessmentFlags,
} from "@/lib/recitation-assessment";

const FATIHA = [
  { number: 1, arabic: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ" },
  { number: 2, arabic: "ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ" },
];

const flagsOn = (overrides: Partial<AssessmentFlags> = {}): AssessmentFlags => ({
  enabled: true,
  acoustic: "off",
  allowExternalAudio: false,
  serviceUrl: null,
  confidenceThreshold: 0.8,
  maxWords: 400,
  ...overrides,
});

describe("phonetic skeleton", () => {
  it("keeps a letter map so findings can point back at the Uthmani text", () => {
    const word = phonetiseWord("قَالَ");
    expect(word.letters).toEqual(["ق", "ا", "ل"]);
    expect(word.tokens.map((token) => token.phoneme)).toEqual(["ق", "a", "aa", "ل", "a"]);
    // Every token refers to a real letter of the word.
    expect(word.tokens.every((token) => token.letterIndex >= 0 && token.letterIndex < word.letters.length)).toBe(true);
  });

  it("silences the lam of the definite article before a sun letter", () => {
    const withSun = phonetiseWord("ٱلشَّمْسُ");
    const withMoon = phonetiseWord("ٱلْقَمَرُ");
    expect(withSun.letters).toContain("ل");
    // The lam is in the letters (we never rewrite the mushaf) but not in the phonemes.
    expect(withSun.tokens.filter((token) => token.phoneme === "ل" && token.letterIndex === 1)).toHaveLength(0);
    expect(withMoon.tokens.filter((token) => token.phoneme === "ل" && token.letterIndex === 1)).toHaveLength(1);
  });

  it("doubles a shaddah", () => {
    const word = phonetiseWord("إِنَّ");
    expect(word.tokens.filter((token) => token.phoneme === "ن")).toHaveLength(2);
  });
});

describe("tajweed targets (expectations, never accusations)", () => {
  const targetsFor = (words: string[]) =>
    collectTajweedTargets([{ ayahNumber: 1, words }]).map((target) => `${target.rule}:${target.variant}`);

  it("detects a doubled nasal ghunnah and an iqlab", () => {
    expect(targetsFor(["إِنَّ"])).toContain("ghunnah:mushaddadah");
    expect(targetsFor(["أَنْبِئْهُمْ"])).toContain("ghunnah:iqlab");
  });

  it("detects a concealed nasal (ikhfa) but ignores a clear one (izhar)", () => {
    expect(targetsFor(["مِنْ", "قَبْلِ"])).toContain("ghunnah:ikhfa");
    // "مِن شَرِّ" was asserted here as an izhar case, which is wrong: ش IS one of the
    // fifteen ikhfa letters (that assertion only held because the nun carried no
    // explicit sukun and was therefore never examined). The izhar letters are
    // ء ه ع ح غ خ, so "مِنْ عِلْمٍ" is the honest example.
    expect(targetsFor(["مِن", "شَرِّ"])).toContain("ghunnah:ikhfa");
    expect(targetsFor(["مِنْ", "عِلْمٍ"])).not.toContain("ghunnah:ikhfa");
  });

  it("classifies qalqalah and the three madd lengths", () => {
    expect(targetsFor(["يَقْطَعُونَ"])).toContain("qalqalah:sughra");
    expect(targetsFor(["جَآءَ"])).toContain("madd:muttasil");
    expect(targetsFor(["ٱلرَّحْمَٰنِ"])).toContain("madd:tabeei");
    // A word ending on a qalqalah letter at the end of the verse is qalqalah kubra.
    expect(targetsFor(["أَحَدْ"])).toContain("qalqalah:kubra");
  });
});

describe("word alignment", () => {
  const expected = buildExpectedWords(FATIHA);

  it("reads a perfect recitation without a single finding", () => {
    const assessment = assessRecitation({
      school: "otrojah",
      ayahs: FATIHA,
      transcript: "بسم الله الرحمن الرحيم الحمد لله رب العالمين",
      engine: "browser-speech",
      flags: flagsOn(),
    });
    expect(assessment.findings).toHaveLength(0);
    expect(assessment.metrics.wordErrorRate).toBe(0);
    expect(assessment.metrics.coverage).toBe(1);
  });

  it("does not flag the Uthmani dagger alif spelling difference", () => {
    // العالمين (imla'i) vs ٱلْعَٰلَمِينَ (Uthmani) must match.
    const pairs = alignWords(expected, splitReceived("بسم الله الرحمن الرحيم الحمد لله رب العالمين"));
    expect(pairs.filter((pair) => pair.op !== "match")).toHaveLength(0);
  });

  it("reports a skipped word as missing", () => {
    const assessment = assessRecitation({
      school: "otrojah",
      ayahs: FATIHA,
      transcript: "بسم الله الرحيم الحمد لله رب العالمين",
      engine: "browser-speech",
      flags: flagsOn(),
    });
    const missing = assessment.findings.filter((finding) => finding.kind === "missing_word");
    expect(missing).toHaveLength(1);
    expect(missing[0].expected).toContain("ٱلرَّحْمَٰنِ");
    // Below the confidence threshold it must stay a question for the teacher.
    expect(missing[0].verdict).toBe("review");
  });

  it("labels a word recited twice as a repetition, not an error", () => {
    const assessment = assessRecitation({
      school: "otrojah",
      ayahs: FATIHA,
      transcript: "بسم الله الرحمن الرحمن الرحيم الحمد لله رب العالمين",
      engine: "tajweedformer",
      flags: flagsOn(),
    });
    expect(assessment.findings.some((finding) => finding.kind === "repeated_word")).toBe(true);
    expect(assessment.findings.some((finding) => finding.kind === "extra_word")).toBe(false);
  });

  it("separates a substituted word from a tashkeel-only difference", () => {
    const tashkeel = assessRecitation({
      school: "otrojah",
      ayahs: [{ number: 1, arabic: "ٱلْحَمْدُ لِلَّهِ" }],
      transcript: "الحمد لله",
      engine: "browser-speech",
      flags: flagsOn(),
    });
    expect(tashkeel.findings.filter((finding) => finding.kind === "substituted_word")).toHaveLength(0);

    const substituted = assessRecitation({
      school: "otrojah",
      ayahs: [{ number: 1, arabic: "ٱلْحَمْدُ لِلَّهِ" }],
      transcript: "الحمد للهرب",
      engine: "browser-speech",
      flags: flagsOn(),
    });
    expect(substituted.findings.some((finding) => finding.kind === "substituted_word" || finding.kind === "extra_word")).toBe(true);
  });

  it("detects a jump back to a previous verse", () => {
    const passage = [
      { number: 1, arabic: "قُلْ هُوَ ٱللَّهُ أَحَدٌ" },
      { number: 2, arabic: "ٱللَّهُ ٱلصَّمَدُ" },
    ];
    const assessment = assessRecitation({
      school: "otrojah",
      ayahs: passage,
      // Verse 2 recited first, then verse 1: a real order regression.
      transcript: "الله الصمد قل هو الله أحد",
      engine: "manual-transcript",
      flags: flagsOn(),
    });
    expect(assessment.findings.some((finding) => finding.kind === "verse_order")).toBe(true);
  });
});

describe("evidence and confidence", () => {
  it("never confirms a phonetic-only finding", () => {
    expect(decideVerdict("phonetic", 0.99, 0.8)).toBe("review");
    expect(decideVerdict("expected_only", 0.99, 0.8)).toBe("review");
  });

  it("confirms an acoustic finding only above the threshold", () => {
    expect(decideVerdict("acoustic", 0.9, 0.8)).toBe("confirmed");
    expect(decideVerdict("acoustic", 0.6, 0.8)).toBe("review");
  });

  it("ignores Tajweed rules when no acoustic head was returned", () => {
    const assessment = assessRecitation({
      school: "otrojah",
      ayahs: [{ number: 1, arabic: "إِنَّ ٱللَّهَ مَعَ ٱلصَّٰبِرِينَ" }],
      transcript: "إن الله مع الصابرين",
      engine: "browser-speech",
      flags: flagsOn({ acoustic: "tajweedformer" }),
    });
    expect(assessment.findings.filter((finding) => ["madd", "ghunnah", "qalqalah"].includes(finding.kind))).toHaveLength(0);
    expect(assessment.tajweedTargets.length).toBeGreaterThan(0);
    expect(assessment.limits.fr.join(" ")).toContain("ATTENDUS");
  });

  it("turns a low acoustic head score into a reviewable finding", () => {
    const assessment = assessRecitation({
      school: "otrojah",
      ayahs: [{ number: 1, arabic: "إِنَّ ٱللَّهَ مَعَ ٱلصَّٰبِرِينَ" }],
      transcript: "إن الله مع الصابرين",
      engine: "tajweedformer",
      acousticHeads: { madd: 0.1, ghunnah: 0.1, confidence: 0.7 },
      flags: flagsOn({ acoustic: "tajweedformer" }),
    });
    const acoustic = assessment.findings.filter((finding) => finding.evidence === "acoustic");
    expect(acoustic.length).toBeGreaterThan(0);
    expect(acoustic.every((finding) => finding.verdict === "confirmed")).toBe(true);
  });
});

describe("flags and fallback", () => {
  it("defaults to the local engine with every risky capability off", () => {
    const flags = readAssessmentFlags({});
    expect(flags.enabled).toBe(true);
    expect(flags.acoustic).toBe("off");
    expect(flags.allowExternalAudio).toBe(false);
    expect(flags.serviceUrl).toBeNull();
  });

  it("ignores a service URL unless the external-audio guard is on", () => {
    const flags = readAssessmentFlags({
      QURAN_ASSESSMENT_ACOUSTIC: "service",
      QURAN_ASSESSMENT_SERVICE_URL: "http://127.0.0.1:8080",
    });
    expect(flags.acoustic).toBe("service");
    expect(flags.allowExternalAudio).toBe(false);
  });

  it("degrades to the text layer when the service is not configured", () => {
    const flags = readAssessmentFlags({ QURAN_ASSESSMENT_ACOUSTIC: "service" });
    expect(flags.acoustic).toBe("off");
  });

  it("can be switched off entirely", () => {
    const assessment = assessRecitation({
      school: "otrojah",
      ayahs: FATIHA,
      transcript: "texte totalement faux",
      engine: "browser-speech",
      flags: flagsOn({ enabled: false }),
    });
    expect(assessment.findings).toHaveLength(0);
    expect(assessment.practice).toHaveLength(0);
  });
});

describe("letter level helpers", () => {
  it("returns null when only harakat differ", () => {
    expect(skeleton("ٱلْحَمْدُ")).toBe(skeleton("الحمد"));
    expect(letterDiff("ٱلْحَمْدُ", "الحمد")).toBeNull();
  });

  it("points at the first differing letter", () => {
    const diff = letterDiff("قَالَ", "كَتَبَ");
    expect(diff).not.toBeNull();
    expect(diff?.expectedLetter).toBe("ق");
    expect(diff?.receivedLetter).toBe("ك");
  });
});

describe("pedagogical plan", () => {
  it("adapts dosage to children and adults", () => {
    const targets = collectTajweedTargets([{ ayahNumber: 1, words: ["إِنَّ"] }]);
    const child = buildPractice({ segment: "child", findings: [], targets });
    const adult = buildPractice({ segment: "adult", findings: [], targets });
    expect(child[0].repetitions).toBeLessThan(adult[0].repetitions);
    expect(child[0].instruction.fr).toContain("Bravo");
    expect(adult[0].instruction.fr).not.toContain("Bravo");
  });
});

describe("no double counting", () => {
  const passage = [
    { number: 1, arabic: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ" },
  ];

  it("reports one substitution, never a substitution plus a letter finding", () => {
    const assessment = assessRecitation({
      school: "ahl-alquran",
      ayahs: passage,
      // "الكتاب" replaced "ٱللَّهِ": the whole word changed, so the letter
      // difference is already inside the substitution — counting it twice would
      // give the student two mistakes for one hesitation.
      transcript: "بسم الكتاب الرحمن الرحيم",
      engine: "manual-transcript",
      flags: flagsOn(),
    });
    const kinds = assessment.findings.map((finding) => finding.kind);
    expect(kinds.filter((kind) => kind === "substituted_word")).toHaveLength(1);
    expect(kinds).not.toContain("letter_substitution");
  });

  it("does not call a word missing when the verse order was simply swapped", () => {
    const twoVerses = [
      { number: 1, arabic: "قُلْ هُوَ ٱللَّهُ أَحَدٌ" },
      { number: 2, arabic: "ٱللَّهُ ٱلصَّمَدُ" },
    ];
    const assessment = assessRecitation({
      school: "otrojah",
      ayahs: twoVerses,
      transcript: "الله الصمد قل هو الله أحد",
      engine: "manual-transcript",
      flags: flagsOn(),
    });
    expect(assessment.findings.some((finding) => finding.kind === "verse_order")).toBe(true);
    // The child recited every word: only the order is wrong.
    expect(assessment.findings.filter((finding) => finding.kind === "missing_word")).toHaveLength(0);
  });
});

describe("the article alef is not a madd letter", () => {
  const targets = (words: string[]) =>
    collectTajweedTargets([{ ayahNumber: 1, words }]).filter((target) => target.rule === "madd");

  it("never demands a madd on the alef of the definite article", () => {
    // « ٱللَّهِ » et « ٱلرَّحْمَٰنِ » : l'alef de l'article (index 0) n'est pas un madd.
    // Le madd de « رَحْمَٰنِ » est porté par le petit alef, donc par le م.
    const found = targets(["بِسْمِ", "ٱللَّهِ", "ٱلرَّحْمَٰنِ"]);
    expect(found.some((target) => target.wordPositionInAyah === 1)).toBe(false);
    const rahman = found.filter((target) => target.wordPositionInAyah === 2);
    expect(rahman).toHaveLength(1);
    expect(rahman[0].variant).toBe("tabeei");
    expect(rahman[0].mora).toBe(2);
  });

  it("keeps a real madd on an alef preceded by a vowel", () => {
    const found = targets(["قَالَ"]);
    expect(found).toHaveLength(1);
    expect(found[0].variant).toBe("tabeei");
  });
});

describe("meem sakinah follows its own (shafawi) rules", () => {
  const targetsFor = (arabic: string) =>
    collectTajweedTargets([{ ayahNumber: 1, words: arabic.split(/\s+/).filter(Boolean) }]).map(
      (target) => `${target.rule}:${target.variant}`,
    );

  it("does not invent a ghunnah on a clear meem", () => {
    // الْحَمْدُ : مْ before د = izhar shafawi — nothing to warn about. Treating meem
    // like noon used to announce an ikhfa here, i.e. a rule that does not exist.
    expect(targetsFor("ٱلْحَمْدُ لِلَّهِ")).not.toContain("ghunnah:ikhfa");
    expect(targetsFor("أَنْعَمْتَ")).not.toContain("ghunnah:ikhfa");
    expect(targetsFor("عَلَيْهِمْ")).toHaveLength(0);
  });

  it("keeps ikhfa shafawi before ب and idgham shafawi before م", () => {
    expect(targetsFor("تَرْمِيهِم بِحِجَارَةٍ")).toContain("ghunnah:ikhfa");
    expect(targetsFor("لَهُم مَّآ")).toContain("ghunnah:idgham");
  });

  it("still applies the noon rules where they belong", () => {
    expect(targetsFor("مِنْ قَبْلِ")).toContain("ghunnah:ikhfa");
    expect(targetsFor("مِن بَعْدِ")).toContain("ghunnah:iqlab");
    // ش fait partie des lettres d'ikhfa ; les lettres d'izhar sont ء ه ع ح غ خ.
    expect(targetsFor("مِنْ عِلْمٍ")).not.toContain("ghunnah:ikhfa");
  });
});
