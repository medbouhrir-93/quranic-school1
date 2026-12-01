// Core Tajweed Knowledge Base, Game Catalog, Verified Question Bank, Specialized Exercises,
// Avatars, Quran Empire Buildings, and Quran Adventure Realms.
// Every Quranic verse snippet references verified Juz 30 + Al-Fatihah text and globalAyah IDs.

export type QgCategory = "tajweed" | "hifz" | "morajaa" | "letters" | "knowledge" | "classroom";

export type QgGameDef = {
  key: string;
  number: number;
  category: QgCategory;
  titleEn: string;
  titleFr: string;
  titleAr: string;
  objectiveEn: string;
  objectiveFr: string;
  objectiveAr: string;
  difficulty: 1 | 2 | 3;
  durationMin: number;
  rewardXp: number;
  accent: string; // tailwind hex accent
  art: string;
  featured?: boolean;
  defaultTopic: string;
};

export const QG_CATEGORIES: { id: QgCategory; en: string; fr: string; ar: string; color: string }[] = [
  { id: "tajweed", en: "Tajweed Games", fr: "Jeux de Tajwid", ar: "ألعاب التجويد", color: "#0F4C3A" },
  { id: "hifz", en: "Hifz & Memorization", fr: "Hifz & Mémorisation", ar: "ألعاب الحفظ", color: "#0D9488" },
  { id: "morajaa", en: "Morajaa & Revision", fr: "Morajaa & Révision", ar: "ألعاب المراجعة", color: "#D99B26" },
  { id: "letters", en: "Arabic Letters & Reading", fr: "Lettres & Lecture", ar: "الحروف والقراءة", color: "#2563EB" },
  { id: "knowledge", en: "Quran Knowledge", fr: "Culture Coranique", ar: "معرفة القرآن", color: "#7C3AED" },
  { id: "classroom", en: "Classroom Challenges", fr: "Défis de Classe", ar: "تحديات الفصل", color: "#EA580C" },
];

export const QG_GAMES: QgGameDef[] = [
  // 15 Original Core Games
  { key: "spin-wheel", number: 1, category: "tajweed", titleEn: "Spin the Wheel", titleFr: "Roue du Tajwid", titleAr: "عجلة التجويد", objectiveEn: "Spin custom Tajweed categories & master random Quranic rules", objectiveFr: "Tourner la roue des règles de Tajwid avec exemples coraniques", objectiveAr: "أدر العجلة وأجب عن أحكام التجويد من أمثلة قرآنية", difficulty: 1, durationMin: 5, rewardXp: 45, accent: "#0D9488", art: "wheel", featured: true, defaultTopic: "noon-sakinah" },
  { key: "quick-fire", number: 2, category: "classroom", titleEn: "Quick-Fire Quiz", titleFr: "Quiz Éclair", titleAr: "الاختبار السريع", objectiveEn: "Beat the countdown clock with accuracy and steady focus", objectiveFr: "Répondre avant la fin du chrono avec précision", objectiveAr: "أجب بدقة قبل انتهاء المؤقت مع تتبع سرعة الاستجابة", difficulty: 2, durationMin: 4, rewardXp: 50, accent: "#EA580C", art: "timer", featured: true, defaultTopic: "noon-sakinah" },
  { key: "millionaire", number: 3, category: "tajweed", titleEn: "Tajweed Millionaire", titleFr: "Millionnaire du Tajwid", titleAr: "مليونير التجويد", objectiveEn: "Climb 10 progressive Tajweed stages using strategic lifelines", objectiveFr: "Gravir 10 paliers progressifs avec indices et jokers", objectiveAr: "اصعد 10 مراحل متدرجة في التجويد بمساعدة التلميحات", difficulty: 2, durationMin: 8, rewardXp: 80, accent: "#D99B26", art: "crown", featured: true, defaultTopic: "madd" },
  { key: "fill-blank", number: 4, category: "tajweed", titleEn: "Fill in the Blank", titleFr: "Compléter la Règle", titleAr: "أكمل الفراغ", objectiveEn: "Drag and drop missing Arabic letters, words, and rule names", objectiveFr: "Glisser-déposer lettres, mots coraniques et règles manquantes", objectiveAr: "اسحب وأفلت الحروف والكلمات وأسماء الأحكام الناقصة", difficulty: 1, durationMin: 5, rewardXp: 45, accent: "#2563EB", art: "blocks", defaultTopic: "meem-sakinah" },
  { key: "flashcards", number: 5, category: "tajweed", titleEn: "Tajweed Flashcards", titleFr: "Cartes Mémoire Tajwid", titleAr: "بطاقات التجويد", objectiveEn: "Spaced-repetition study cards with audio & rule explanations", objectiveFr: "Répétition espacée des règles avec audio et exemples", objectiveAr: "بطاقات تكرار متباعد لحفظ أحكام التجويد بالصوت", difficulty: 1, durationMin: 5, rewardXp: 35, accent: "#0F4C3A", art: "cards", defaultTopic: "makharij" },
  { key: "birds", number: 6, category: "tajweed", titleEn: "Tajweed Birds", titleFr: "Oiseaux du Tajwid", titleAr: "طيور التجويد", objectiveEn: "Guide the courtyard bird cleanly through the correct answer gate", objectiveFr: "Guider l'oiseau à travers la porte de la bonne réponse", objectiveAr: "وجّه الطائر عبر بوابة الإجابة الصحيحة", difficulty: 2, durationMin: 5, rewardXp: 60, accent: "#0D9488", art: "bird", featured: true, defaultTopic: "qalqalah" },
  { key: "turbo", number: 7, category: "classroom", titleEn: "Tajweed Turbo", titleFr: "Tajwid Turbo", titleAr: "سباق التجويد", objectiveEn: "Accelerate across the oasis track with accurate Tajweed answers", objectiveFr: "Accélérer sur la piste grâce à des réponses justes", objectiveAr: "زِد سرعتك في المضمار بإجابات تجويد دقيقة", difficulty: 2, durationMin: 6, rewardXp: 65, accent: "#EA580C", art: "racer", defaultTopic: "ghunnah" },
  { key: "maze", number: 8, category: "tajweed", titleEn: "Tajweed Maze Runner", titleFr: "Labyrinthe du Tajwid", titleAr: "متاهة التجويد", objectiveEn: "Navigate geometric labyrinths and unlock glowing intersection gates", objectiveFr: "Traverser le labyrinthe en déverrouillant chaque porte", objectiveAr: "تخطَّ المتاهة الهندسية وافتح البوابات بحل الأسئلة", difficulty: 2, durationMin: 7, rewardXp: 70, accent: "#7C3AED", art: "maze", featured: true, defaultTopic: "tafkheem" },
  { key: "brick-breaker", number: 9, category: "tajweed", titleEn: "Brick Breaker Challenge", titleFr: "Casse-Briques Tajwid", titleAr: "تحدي كسر الطوب", objectiveEn: "Bounce the emerald orb and break bonus Tajweed blocks", objectiveFr: "Rebondir la bille et casser les briques bonus de Tajwid", objectiveAr: "حرّك المضرب واكسر قوالب التجويد والمكافآت", difficulty: 2, durationMin: 6, rewardXp: 65, accent: "#2563EB", art: "bricks", defaultTopic: "sifaat" },
  { key: "chase", number: 10, category: "classroom", titleEn: "Tajweed Chase", titleFr: "Course-Poursuite", titleAr: "مطاردة التجويد", objectiveEn: "Outpace the desert sandstorm across three timed stages", objectiveFr: "Échapper à la tempête de sable à travers 3 étapes", objectiveAr: "ابتعد عن العاصفة الرملية بإجابات صحيحة عبر 3 مراحل", difficulty: 3, durationMin: 6, rewardXp: 75, accent: "#EA580C", art: "runner", defaultTopic: "waqf" },
  { key: "madd-measure", number: 11, category: "tajweed", titleEn: "Madd Measure", titleFr: "Mesure du Madd", titleAr: "ميزان المدود", objectiveEn: "Identify Madd types and measure 2, 4, 5, or 6 harakat beats", objectiveFr: "Identifier le type de Madd et mesurer 2, 4, 5 ou 6 temps", objectiveAr: "حدّد نوع المدّ ومقداره بدقة (2 أو 4 أو 5 أو 6 حركات)", difficulty: 2, durationMin: 6, rewardXp: 70, accent: "#0D9488", art: "wave", featured: true, defaultTopic: "madd" },
  { key: "qalqalah-sort", number: 12, category: "tajweed", titleEn: "Qalqalah Sort", titleFr: "Tri de la Qalqalah", titleAr: "تصنيف القلقلة", objectiveEn: "Sort Qalqalah letters & Quran words into Sughra, Kubra, or None", objectiveFr: "Classer lettres et mots coraniques en Sughra, Kubra ou Aucune", objectiveAr: "صنّف الكلمات القرآنية إلى قلقلة صغرى أو كبرى أو بدون قلقلة", difficulty: 2, durationMin: 5, rewardXp: 60, accent: "#7C3AED", art: "sort", defaultTopic: "qalqalah" },
  { key: "tajweed-lab", number: 13, category: "tajweed", titleEn: "Tajweed Lab", titleFr: "Laboratoire Tajwid", titleAr: "مختبر التجويد", objectiveEn: "Combine letters and symbols to discover live Tajweed rulings", objectiveFr: "Combiner lettres et signes pour découvrir les règles", objectiveAr: "ادمج الحروف والحركات واكتشف أحكام التجويد تفاعلياً", difficulty: 1, durationMin: 7, rewardXp: 55, accent: "#2563EB", art: "flask", featured: true, defaultTopic: "noon-sakinah" },
  { key: "quran-empire", number: 14, category: "knowledge", titleEn: "Quran Empire", titleFr: "Cité du Coran", titleAr: "واحة القرآن", objectiveEn: "Build & upgrade a sanctuary using scrolls earned from learning", objectiveFr: "Construire et améliorer une cité grâce aux progrès d'étude", objectiveAr: "ابنِ وطوّر واحتك العلمية بمكافآت الحفظ والتجويد", difficulty: 1, durationMin: 8, rewardXp: 60, accent: "#D99B26", art: "castle", featured: true, defaultTopic: "knowledge" },
  { key: "quran-adventure", number: 15, category: "knowledge", titleEn: "Quran Adventure", titleFr: "Aventure Coranique", titleAr: "مغامرة القرآن", objectiveEn: "Complete 6 progressive story realms uniting Tajweed, Hifz & Morajaa", objectiveFr: "Parcourir 6 mondes mêlant Tajwid, Hifz et Morajaa", objectiveAr: "أكمل 6 مراحل قصصية تجمع بين التجويد والحفظ والمراجعة", difficulty: 2, durationMin: 10, rewardXp: 90, accent: "#0F4C3A", art: "compass", featured: true, defaultTopic: "noon-sakinah" },

  // 6 Dedicated Hifz, Morajaa & Letters/Knowledge Games
  { key: "hifz-continue", number: 16, category: "hifz", titleEn: "Continue the Ayah", titleFr: "Continuer le Verset", titleAr: "أكمل الآية", objectiveEn: "Continue ayahs from your own memorized Surahs by tap or voice", objectiveFr: "Poursuivre un verset mémorisé au choix ou à la voix", objectiveAr: "أكمل بداية الآية من محفوظاتك بالاختيار أو بالتلاوة الصوتية", difficulty: 2, durationMin: 5, rewardXp: 65, accent: "#0D9488", art: "scroll", featured: true, defaultTopic: "hifz-retention" },
  { key: "hifz-missing", number: 17, category: "hifz", titleEn: "Missing Words", titleFr: "Mots Manquants", titleAr: "الكلمات المفقودة", objectiveEn: "Restore hidden words inside ayahs from your Hifz tracker", objectiveFr: "Retrouver les mots cachés dans vos versets mémorisés", objectiveAr: "أعد الكلمات المخفية داخل آياتك المحفوظة", difficulty: 2, durationMin: 5, rewardXp: 60, accent: "#0F4C3A", art: "puzzle", defaultTopic: "hifz-retention" },
  { key: "hifz-order", number: 18, category: "hifz", titleEn: "Surah & Ayah Order", titleFr: "Ordre des Versets", titleAr: "ترتيب الآيات والسور", objectiveEn: "Arrange verified Ayahs or Surahs in authentic Mushaf sequence", objectiveFr: "Ordonner versets et sourates selon l'ordre du Mushaf", objectiveAr: "رتّب الآيات أو السور وفق ترتيب المصحف الصحيح", difficulty: 2, durationMin: 6, rewardXp: 65, accent: "#2563EB", art: "layers", defaultTopic: "hifz-retention" },
  { key: "hifz-complete", number: 19, category: "hifz", titleEn: "Complete the Surah", titleFr: "Compléter la Sourate", titleAr: "أتمّ السورة", objectiveEn: "Walk verse by verse through a memorized Surah filling every gap", objectiveFr: "Parcourir une sourate mémorisée verset par verset", objectiveAr: "أكمل السورة المحفوظة آيةً بعد آية دون أخطاء", difficulty: 3, durationMin: 7, rewardXp: 80, accent: "#0D9488", art: "book", defaultTopic: "hifz-retention" },
  { key: "hifz-recitation", number: 20, category: "morajaa", titleEn: "Recitation Challenge", titleFr: "Défi de Récitation", titleAr: "تحدي التلاوة", objectiveEn: "Recite assigned ayahs aloud with live AI word-alignment feedback", objectiveFr: "Réciter à voix haute avec retour d'analyse mot à mot", objectiveAr: "اتلُ الآيات المقررة بصوتك مع تحليل فوري للكلمات", difficulty: 3, durationMin: 6, rewardXp: 85, accent: "#D99B26", art: "mic", defaultTopic: "morajaa-fluency" },
  { key: "morajaa-challenge", number: 21, category: "morajaa", titleEn: "Morajaa Challenge", titleFr: "Défi Morajaa", titleAr: "تحدي المراجعة الذكية", objectiveEn: "Targets your lowest-mastery and overdue memorized ayahs directly", objectiveFr: "Cible vos versets en retard ou à consolider", objectiveAr: "يختبرك تلقائياً في الآيات التي تحتاج إلى تثبيت ومراجعة", difficulty: 2, durationMin: 6, rewardXp: 75, accent: "#D99B26", art: "refresh", featured: true, defaultTopic: "morajaa-fluency" },
  { key: "letters-reading", number: 22, category: "letters", titleEn: "Arabic Letters Sprint", titleFr: "Sprint des Lettres", titleAr: "تحدي الحروف والقراءة", objectiveEn: "Recognize Arabic letters, harakat & articulation points quickly", objectiveFr: "Reconnaître lettres, voyelles et points d'articulation", objectiveAr: "تعرّف على الحروف العربية وحركاتها ومخارجها بسرعة", difficulty: 1, durationMin: 4, rewardXp: 45, accent: "#2563EB", art: "arabic", defaultTopic: "makharij" },
  { key: "quran-trivia", number: 23, category: "knowledge", titleEn: "Quran Knowledge Quest", titleFr: "Quête du Savoir Coranique", titleAr: "مسابقة المعرفة القرآنية", objectiveEn: "Explore Surah meanings, Meccan/Medinan revelation & Tajweed foundations", objectiveFr: "Découvrir les sourates, révélations et bases du Tajwid", objectiveAr: "اكتشف معاني السور والمكي والمدني وأساسيات علوم القرآن", difficulty: 1, durationMin: 5, rewardXp: 50, accent: "#7C3AED", art: "star", defaultTopic: "knowledge" },
];

export const getGameDef = (key: string) => QG_GAMES.find((g) => g.key === key) ?? QG_GAMES[0];

// ───────────────────────── Structured Tajweed Knowledge Base ─────────────────────────

export type SeedTopic = {
  slug: string;
  category: QgCategory;
  titleEn: string;
  titleFr: string;
  titleAr: string;
  summaryEn: string;
  summaryFr: string;
  summaryAr: string;
  subtopics: string[];
  letters: string[];
  sortOrder: number;
};

export const SEED_TOPICS: SeedTopic[] = [
  {
    slug: "noon-sakinah", category: "tajweed", sortOrder: 1,
    titleEn: "Noon Sakinah & Tanween", titleFr: "Nûn Sâkinah & Tanwîn", titleAr: "أحكام النون الساكنة والتنوين",
    summaryEn: "Four rulings governing unvowelled Noon (نْ) and Tanween: Izhar (clear), Idgham (merging), Iqlab (converting to Meem), and Ikhfa (concealing with ghunnah).",
    summaryFr: "Quatre règles pour le Nûn Sâkinah (نْ) et le Tanwîn : Izhâr (clarté), Idghâm (fusion), Iqlâb (transformation) et Ikhfâ (dissimulation).",
    summaryAr: "أربعة أحكام للنون الساكنة والتنوين: الإظهار الحلقي، الإدغام، الإقلاب، والإخفاء الحقيقي.",
    subtopics: ["Izhar Halqi", "Idgham bi Ghunnah", "Idgham bila Ghunnah", "Iqlab", "Ikhfa Haqiqi"],
    letters: ["ء", "ه", "ع", "ح", "غ", "خ", "ي", "ر", "م", "ل", "و", "ن", "ب"],
  },
  {
    slug: "meem-sakinah", category: "tajweed", sortOrder: 2,
    titleEn: "Meem Sakinah", titleFr: "Mîm Sâkinah", titleAr: "أحكام الميم الساكنة",
    summaryEn: "Three labial rulings for unvowelled Meem (مْ): Ikhfa Shafawi before Baa, Idgham Mithlayn before Meem, and Izhar Shafawi before all remaining letters.",
    summaryFr: "Trois règles pour le Mîm Sâkinah (مْ) : Ikhfâ Shafawî devant Bâ, Idghâm Mithlayn devant Mîm et Izhâr Shafawî devant les autres lettres.",
    summaryAr: "ثلاثة أحكام للميم الساكنة: الإخفاء الشفوي عند الباء، الإدغام الشفوي عند الميم، والإظهار الشفوي عند بقية الحروف.",
    subtopics: ["Izhar Shafawi", "Ikhfa Shafawi", "Idgham Mithlayn"],
    letters: ["م", "ب"],
  },
  {
    slug: "ghunnah", category: "tajweed", sortOrder: 3,
    titleEn: "Ghunnah (Nasalization)", titleFr: "La Ghunnah (Nasalisation)", titleAr: "الغنة ومراتبها",
    summaryEn: "A resonant nasal sound coming from the Khayshoom (nasal passage), held for 2 harakat especially on Noon and Meem Mushaddadah (نّ، مّ).",
    summaryFr: "Son nasal provenant du Khayshûm tenu 2 temps, particulièrement sur Nûn et Mîm avec Shaddah (نّ، مّ).",
    summaryAr: "صوت أغنّ يخرج من الخيشوم بمقدار حركتين، وأكمل ما يكون في النون والميم المشددتين (نّ، مّ).",
    subtopics: ["Noon Mushaddadah", "Meem Mushaddadah", "Khayshoom"],
    letters: ["ن", "م"],
  },
  {
    slug: "madd", category: "tajweed", sortOrder: 4,
    titleEn: "Madd (Elongation Rules)", titleFr: "Règles du Madd (Prolongation)", titleAr: "أحكام المدود ومقاديرها",
    summaryEn: "Natural elongation (Tabii, 2 counts) and secondary elongations caused by Hamzah or Sukoon: Muttasil (4-5), Munfasil (4-5), Arid Lissukun (2/4/6), and Lazim (6).",
    summaryFr: "Prolongation naturelle (Tabî'î, 2 temps) et dérivées : Muttasil (4-5), Munfasil (4-5), 'Ârid lis-Sukûn (2/4/6) et Lâzim (6).",
    summaryAr: "المد الطبيعي (حركتان) والمد الفرعي بسبب الهمز أو السكون: المتصل والمنفصل (4-5) والعارض للسكون (2 أو 4 أو 6) واللازم (6).",
    subtopics: ["Madd Tabii", "Madd Muttasil", "Madd Munfasil", "Madd Lazim", "Madd Arid Lissukun"],
    letters: ["ا", "و", "ي"],
  },
  {
    slug: "qalqalah", category: "tajweed", sortOrder: 5,
    titleEn: "Qalqalah (Echoing Bounce)", titleFr: "La Qalqalah (Rebond)", titleAr: "القلقلة الصغرى والكبرى",
    summaryEn: "Gentle echoing release on the 5 letters ق ط ب ج د (قُطْبُ جَدٍّ) when vowelless: Sughra in the middle of a word/reading, Kubra when stopping at the end.",
    summaryFr: "Écho léger sur les 5 lettres ق ط ب ج د sans voyelle : Sughrâ au milieu, Kubrâ à l'arrêt en fin de mot.",
    summaryAr: "اضطراب المخرج عند النطق بأحد حروف (قطب جد) ساكناً: صغرى في وسط الكلمة أو الوصل، وكبرى عند الوقف.",
    subtopics: ["Qalqalah Sughra", "Qalqalah Kubra", "Qutbu Jaddin"],
    letters: ["ق", "ط", "ب", "ج", "د"],
  },
  {
    slug: "makharij", category: "letters", sortOrder: 6,
    titleEn: "Makharij Al-Huruf (Articulation Points)", titleFr: "Makhârij Al-Hurûf (Points d'articulation)", titleAr: "مخارج الحروف",
    summaryEn: "The five main speech regions: Al-Jawf (oral/throat cavity), Al-Halq (throat), Al-Lisan (tongue), Ash-Shafatan (lips), and Al-Khayshoom (nasal cavity).",
    summaryFr: "Les cinq zones principales : Al-Jawf (cavité), Al-Halq (gorge), Al-Lisân (langue), Ash-Shafatân (lèvres) et Al-Khayshûm (nez).",
    summaryAr: "المخارج العامة الخمسة: الجوف، الحلق، اللسان، الشفتان، والخيشوم.",
    subtopics: ["Al-Jawf", "Al-Halq", "Al-Lisan", "Ash-Shafatan", "Al-Khayshoom"],
    letters: ["ء", "ه", "ع", "ح", "غ", "خ", "ق", "ك", "ب", "م", "و", "ف"],
  },
  {
    slug: "sifaat", category: "tajweed", sortOrder: 7,
    titleEn: "Sifaat Al-Huruf (Characteristics)", titleFr: "Sifât Al-Hurûf (Qualités des lettres)", titleAr: "صفات الحروف",
    summaryEn: "Qualities distinguishing letters sharing an articulation point: Hams (whispering breath) vs Jahr, Shiddah vs Rakhawah, Isti'la vs Istifal, and Safir.",
    summaryFr: "Qualités distinguant les lettres : Hams (souffle) vs Jahr, Shiddah vs Rakhâwah, Isti'lâ (élévation) et Safîr.",
    summaryAr: "الصفات التي تميز الحروف المشتركة في المخرج: الهمس والجهر، الشدة والرخاوة، الاستعلاء والاستفال، والصفير.",
    subtopics: ["Hams", "Jahr", "Shiddah", "Isti'la", "Safir"],
    letters: ["ف", "ح", "ث", "ه", "ش", "خ", "ص", "س", "ك", "ت"],
  },
  {
    slug: "tafkheem", category: "tajweed", sortOrder: 8,
    titleEn: "Tafkheem & Tarqeeq (Heavy & Light)", titleFr: "Tafkhîm & Tarqîq (Emphatique & Doux)", titleAr: "التفخيم والترقيق",
    summaryEn: "Seven permanently heavy letters (خ ص ض غ ط ق ظ — خُصَّ ضَغْطٍ قِظْ), plus contextual heaviness in Laam of Allah and Raa.",
    summaryFr: "Sept lettres toujours emphatiques (خ ص ض غ ط ق ظ), plus les cas du Râ et du Lâm du nom d'Allah.",
    summaryAr: "حروف الاستعلاء المفخمة دائماً (خص ضغط قظ)، وأحكام تفخيم وترقيق الراء ولام لفظ الجلالة.",
    subtopics: ["Always Heavy (Isti'la)", "Raa Rules", "Laam of Allah"],
    letters: ["خ", "ص", "ض", "غ", "ط", "ق", "ظ", "ر", "ل"],
  },
  {
    slug: "waqf", category: "tajweed", sortOrder: 9,
    titleEn: "Waqf & Ibtida (Stopping & Starting)", titleFr: "Waqf & Ibtidâ (Arrêt et Reprise)", titleAr: "الوقف والابتداء",
    summaryEn: "Stopping cleanly with sukoon at verse endings, respecting Mushaf pause symbols (مـ obligatory, ج permissible, لا do not stop, صلى continue preferred, قلى stop preferred).",
    summaryFr: "S'arrêter proprement sur un sukûn en respectant les signes du Mushaf (مـ obligatoire, ج permis, لا ne pas s'arrêter, قلى arrêt préférable).",
    summaryAr: "الوقف الصحيح بالسكون واحترام علامات الوقف في المصحف (مـ لازم، ج جائز، لا ممنوع، صلى الوصل أولى، قلى الوقف أولى).",
    subtopics: ["Waqf Lazim (مـ)", "Waqf Jaiz (ج)", "Waqf Mamnu (لا)", "Qila / Sila"],
    letters: ["م", "ج", "ل", "ق", "ص"],
  },
  {
    slug: "knowledge", category: "knowledge", sortOrder: 10,
    titleEn: "Quranic Sciences & Juz 30", titleFr: "Sciences du Coran & Juz 30", titleAr: "علوم القرآن وجزء عمّ",
    summaryEn: "Surah names, meanings, Meccan and Medinan revelations, opening verses, and core Quranic recitation etiquette.",
    summaryFr: "Noms et sens des sourates, révélations mecquoises et médinoises, et éthique de la récitation.",
    summaryAr: "أسماء السور ومعانيها والمكي والمدني وآداب التلاوة.",
    subtopics: ["Meccan & Medinan", "Surah Meanings", "Recitation Adab"],
    letters: [],
  },
];

// ───────────────────────── Verified Seed Question Bank ─────────────────────────

export type SeedQuestion = {
  topicSlug: string;
  category: QgCategory;
  difficulty: 1 | 2 | 3;
  ageGroup: string;
  promptEn: string;
  promptFr: string;
  promptAr: string;
  quranicText?: string;
  surahRef?: string;
  globalAyah?: number;
  options: { en: string; fr: string; ar: string }[];
  correctIndex: number;
  explanationEn: string;
  explanationFr: string;
  explanationAr: string;
  meta?: Record<string, string | number>;
};

export const SEED_QUESTIONS: SeedQuestion[] = [
  // NOON SAKINAH & TANWEEN
  {
    topicSlug: "noon-sakinah", category: "tajweed", difficulty: 1, ageGroup: "6-18",
    promptEn: "What Tajweed rule applies to the Noon Sakinah in «مِنْ خَوْفٍ»?",
    promptFr: "Quelle règle de Tajwid s'applique au Nûn Sâkinah dans «مِنْ خَوْفٍ» ?",
    promptAr: "ما حكم النون الساكنة في قوله تعالى «مِنْ خَوْفٍ»؟",
    quranicText: "الَّذِي أَطْعَمَهُمْ مِنْ جُوعٍ وَآمَنَهُمْ مِنْ خَوْفٍ", surahRef: "Quraysh 106:4", globalAyah: 6197,
    options: [
      { en: "Izhar Halqi (Clear pronunciation)", fr: "Izhâr Halqî (Prononciation claire)", ar: "إظهار حلقي" },
      { en: "Idgham (Merging)", fr: "Idghâm (Fusion)", ar: "إدغام" },
      { en: "Iqlab (Changing to Meem)", fr: "Iqlâb (Transformation en Mîm)", ar: "إقلاب" },
      { en: "Ikhfa (Concealing)", fr: "Ikhfâ (Dissimulation)", ar: "إخفاء حقيقي" },
    ],
    correctIndex: 0,
    explanationEn: "Khaa (خ) is one of the 6 throat letters (ء ه ع ح غ خ), so Noon Sakinah is pronounced clearly without extra ghunnah.",
    explanationFr: "Khâ (خ) est l'une des 6 lettres de la gorge (ء ه ع ح غ خ) : on prononce le Nûn clairement (Izhâr).",
    explanationAr: "حرف الخاء (خ) من حروف الإظهار الحلقي الستة (ء ه ع ح غ خ)، فتُظهر النون الساكنة بوضوح.",
    meta: { rule: "Izhar Halqi" },
  },
  {
    topicSlug: "noon-sakinah", category: "tajweed", difficulty: 1, ageGroup: "6-18",
    promptEn: "Which rule applies to the Noon Sakinah in «مِنْ شَرِّ»?",
    promptFr: "Quelle règle s'applique au Nûn Sâkinah dans «مِنْ شَرِّ» ?",
    promptAr: "ما حكم النون الساكنة في قوله تعالى «مِنْ شَرِّ»؟",
    quranicText: "مِنْ شَرِّ مَا خَلَقَ", surahRef: "Al-Falaq 113:2", globalAyah: 6227,
    options: [
      { en: "Izhar Halqi", fr: "Izhâr Halqî", ar: "إظهار حلقي" },
      { en: "Ikhfa Haqiqi (Concealing with ghunnah)", fr: "Ikhfâ Haqîqî (Dissimulation nasale)", ar: "إخفاء حقيقي" },
      { en: "Iqlab", fr: "Iqlâb", ar: "إقلاب" },
      { en: "Idgham bila Ghunnah", fr: "Idghâm sans Ghunnah", ar: "إدغام بغير غنة" },
    ],
    correctIndex: 1,
    explanationEn: "Sheen (ش) is one of the 15 letters of Ikhfa, so Noon Sakinah is concealed with a 2-count ghunnah.",
    explanationFr: "Shîn (ش) fait partie des 15 lettres d'Ikhfâ : on dissimule le Nûn avec une Ghunnah de 2 temps.",
    explanationAr: "حرف الشين (ش) من حروف الإخفاء الخمسة عشر، فتُخفى النون الساكنة مع غنة بمقدار حركتين.",
    meta: { rule: "Ikhfa Haqiqi" },
  },
  {
    topicSlug: "noon-sakinah", category: "tajweed", difficulty: 2, ageGroup: "9-18",
    promptEn: "Identify the Noon Sakinah / Tanween rule in «لَهَبٍ وَتَبَّ»:",
    promptFr: "Identifiez la règle du Tanwîn dans «لَهَبٍ وَتَبَّ» :",
    promptAr: "ما حكم التنوين في قوله تعالى «لَهَبٍ وَتَبَّ»؟",
    quranicText: "تَبَّتْ يَدَا أَبِي لَهَبٍ وَتَبَّ", surahRef: "Al-Masad 111:1", globalAyah: 6217,
    options: [
      { en: "Idgham bi Ghunnah (Merging with nasalization)", fr: "Idghâm avec Ghunnah", ar: "إدغام بغنة" },
      { en: "Idgham bila Ghunnah", fr: "Idghâm sans Ghunnah", ar: "إدغام بغير غنة" },
      { en: "Izhar Halqi", fr: "Izhâr Halqî", ar: "إظهار حلقي" },
      { en: "Iqlab", fr: "Iqlâb", ar: "إقلاب" },
    ],
    correctIndex: 0,
    explanationEn: "Waw (و) belongs to ي ن م و (Yanmu), so the Tanween merges into Waw with a 2-count ghunnah.",
    explanationFr: "Le Wâw (و) fait partie de « يَنْمُو » : le Tanwîn fusionne dans le Wâw avec Ghunnah.",
    explanationAr: "الواو (و) من حروف الإدغام بغنة المجموعة في كلمة (ينمو)، فيُدغم التنوين في الواو مع غنة.",
    meta: { rule: "Idgham bi Ghunnah" },
  },
  {
    topicSlug: "noon-sakinah", category: "tajweed", difficulty: 2, ageGroup: "9-18",
    promptEn: "What rule occurs between «وَيْلٌ» and «لِكُلِّ» in Surah Al-Humazah?",
    promptFr: "Quelle règle se produit entre «وَيْلٌ» et «لِكُلِّ» dans Al-Humazah ?",
    promptAr: "ما حكم التنوين عند اللام في «وَيْلٌ لِكُلِّ»؟",
    quranicText: "وَيْلٌ لِكُلِّ هُمَزَةٍ لُمَزَةٍ", surahRef: "Al-Humazah 104:1", globalAyah: 6180,
    options: [
      { en: "Idgham bila Ghunnah (Complete merge, no ghunnah)", fr: "Idghâm sans Ghunnah", ar: "إدغام بغير غنة" },
      { en: "Ikhfa Haqiqi", fr: "Ikhfâ Haqîqî", ar: "إخفاء حقيقي" },
      { en: "Iqlab", fr: "Iqlâb", ar: "إقلاب" },
      { en: "Izhar Halqi", fr: "Izhâr Halqî", ar: "إظهار حلقي" },
    ],
    correctIndex: 0,
    explanationEn: "Laam (ل) and Raa (ر) cause Idgham bila Ghunnah — complete merging with no nasal sound.",
    explanationFr: "Lâm (ل) et Râ (ر) produisent un Idghâm complet sans Ghunnah.",
    explanationAr: "اللام والراء (ل، ر) هما حرفا الإدغام الكامل بغير غنة.",
    meta: { rule: "Idgham bila Ghunnah" },
  },
  {
    topicSlug: "noon-sakinah", category: "tajweed", difficulty: 2, ageGroup: "9-18",
    promptEn: "What happens when Noon Sakinah is followed by Baa (ب) as in «لَيُنْبَذَنَّ»?",
    promptFr: "Que se passe-t-il quand Nûn Sâkinah est suivi de Bâ (ب) dans «لَيُنْبَذَنَّ» ?",
    promptAr: "ما حكم النون الساكنة قبل الباء في قوله تعالى «لَيُنْبَذَنَّ»؟",
    quranicText: "كَلَّا ۖ لَيُنْبَذَنَّ فِي الْحُطَمَةِ", surahRef: "Al-Humazah 104:4", globalAyah: 6183,
    options: [
      { en: "Iqlab (Noon turns into a hidden Meem with ghunnah)", fr: "Iqlâb (Nûn devient Mîm avec Ghunnah)", ar: "إقلاب (قلب النون ميماً مخفاة بغنة)" },
      { en: "Izhar Halqi", fr: "Izhâr Halqî", ar: "إظهار حلقي" },
      { en: "Qalqalah", fr: "Qalqalah", ar: "قلقلة" },
      { en: "Idgham bila Ghunnah", fr: "Idghâm sans Ghunnah", ar: "إدغام بغير غنة" },
    ],
    correctIndex: 0,
    explanationEn: "Baa (ب) is the sole letter of Iqlab: Noon Sakinah converts into a concealed Meem with 2 counts of ghunnah.",
    explanationFr: "Bâ (ب) est l'unique lettre d'Iqlâb : le Nûn se transforme en Mîm dissimulé avec Ghunnah.",
    explanationAr: "الباء (ب) هو الحرف الوحيد للإقلاب، فتُقلب النون الساكنة ميماً مخفاة مع غنة.",
    meta: { rule: "Iqlab" },
  },
  {
    topicSlug: "noon-sakinah", category: "tajweed", difficulty: 1, ageGroup: "6-14",
    promptEn: "Which rule applies to the Tanween in «كُفُوًا أَحَدٌ»?",
    promptFr: "Quelle règle s'applique au Tanwîn dans «كُفُوًا أَحَدٌ» ?",
    promptAr: "ما حكم التنوين قبل الهمزة في «كُفُوًا أَحَدٌ»؟",
    quranicText: "وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ", surahRef: "Al-Ikhlas 112:4", globalAyah: 6225,
    options: [
      { en: "Izhar Halqi", fr: "Izhâr Halqî", ar: "إظهار حلقي" },
      { en: "Ikhfa Haqiqi", fr: "Ikhfâ Haqîqî", ar: "إخفاء حقيقي" },
      { en: "Idgham bi Ghunnah", fr: "Idghâm avec Ghunnah", ar: "إدغام بغنة" },
      { en: "Iqlab", fr: "Iqlâb", ar: "إقلاب" },
    ],
    correctIndex: 0,
    explanationEn: "Hamzah (أ) is a throat letter, requiring clear Izhar on the Tanween.",
    explanationFr: "La Hamzah (أ) est une lettre de la gorge : le Tanwîn se prononce clairement (Izhâr).",
    explanationAr: "الهمزة من حروف الحلق، فيجب إظهار التنوين إظهاراً حلقياً.",
    meta: { rule: "Izhar Halqi" },
  },

  // MEEM SAKINAH
  {
    topicSlug: "meem-sakinah", category: "tajweed", difficulty: 1, ageGroup: "6-18",
    promptEn: "What Meem Sakinah rule occurs in «تَرْمِيهِمْ بِحِجَارَةٍ»?",
    promptFr: "Quelle règle du Mîm Sâkinah s'applique dans «تَرْمِيهِمْ بِحِجَارَةٍ» ?",
    promptAr: "ما حكم الميم الساكنة قبل الباء في «تَرْمِيهِمْ بِحِجَارَةٍ»؟",
    quranicText: "تَرْمِيهِمْ بِحِجَارَةٍ مِنْ سِجِّيلٍ", surahRef: "Al-Fil 105:4", globalAyah: 6192,
    options: [
      { en: "Ikhfa Shafawi (Labial concealing with ghunnah)", fr: "Ikhfâ Shafawî (Dissimulation labiale)", ar: "إخفاء شفوي" },
      { en: "Izhar Shafawi", fr: "Izhâr Shafawî", ar: "إظهار شفوي" },
      { en: "Idgham Mithlayn", fr: "Idghâm Mithlayn", ar: "إدغام شفوي (مثلين)" },
      { en: "Iqlab", fr: "Iqlâb", ar: "إقلاب" },
    ],
    correctIndex: 0,
    explanationEn: "When Meem Sakinah (مْ) is followed by Baa (ب), apply Ikhfa Shafawi with a gentle 2-count ghunnah.",
    explanationFr: "Mîm Sâkinah (مْ) suivi de Bâ (ب) donne Ikhfâ Shafawî avec 2 temps de Ghunnah.",
    explanationAr: "إذا جاءت الباء بعد الميم الساكنة يكون الحكم إخفاءً شفوياً مع غنة حركتين.",
    meta: { rule: "Ikhfa Shafawi" },
  },
  {
    topicSlug: "meem-sakinah", category: "tajweed", difficulty: 2, ageGroup: "9-18",
    promptEn: "Which rule applies to the Meem Sakinah in «أَطْعَمَهُمْ مِنْ»?",
    promptFr: "Quelle règle s'applique au Mîm Sâkinah dans «أَطْعَمَهُمْ مِنْ» ?",
    promptAr: "ما حكم الميم الساكنة قبل الميم في «أَطْعَمَهُمْ مِنْ»؟",
    quranicText: "الَّذِي أَطْعَمَهُمْ مِنْ جُوعٍ وَآمَنَهُمْ مِنْ خَوْفٍ", surahRef: "Quraysh 106:4", globalAyah: 6197,
    options: [
      { en: "Idgham Mithlayn Saghir (Merging two Meems with ghunnah)", fr: "Idghâm Mithlayn (Fusion des deux Mîm)", ar: "إدغام مثلين صغير (شفوي)" },
      { en: "Izhar Shafawi", fr: "Izhâr Shafawî", ar: "إظهار شفوي" },
      { en: "Ikhfa Shafawi", fr: "Ikhfâ Shafawî", ar: "إخفاء شفوي" },
      { en: "Qalqalah", fr: "Qalqalah", ar: "قلقلة" },
    ],
    correctIndex: 0,
    explanationEn: "Meem Sakinah followed by another Meem merges into one doubled Meem with 2 counts of ghunnah.",
    explanationFr: "Un Mîm Sâkinah suivi d'un Mîm fusionne en un Mîm doublé avec Ghunnah.",
    explanationAr: "الميم الساكنة إذا تلتها ميم متحركة تُدغم فيها إدغام مثلين صغير بغنة.",
    meta: { rule: "Idgham Mithlayn" },
  },
  {
    topicSlug: "meem-sakinah", category: "tajweed", difficulty: 1, ageGroup: "6-18",
    promptEn: "What rule applies to the Meem Sakinah in «أَلَمْ تَرَ»?",
    promptFr: "Quelle règle s'applique au Mîm Sâkinah dans «أَلَمْ تَرَ» ?",
    promptAr: "ما حكم الميم الساكنة في قوله تعالى «أَلَمْ تَرَ»؟",
    quranicText: "أَلَمْ تَرَ كَيْفَ فَعَلَ رَبُّكَ بِأَصْحَابِ الْفِيلِ", surahRef: "Al-Fil 105:1", globalAyah: 6189,
    options: [
      { en: "Izhar Shafawi (Pronounced clearly)", fr: "Izhâr Shafawî (Clair)", ar: "إظهار شفوي" },
      { en: "Ikhfa Shafawi", fr: "Ikhfâ Shafawî", ar: "إخفاء شفوي" },
      { en: "Idgham Mithlayn", fr: "Idghâm Mithlayn", ar: "إدغام شفوي" },
      { en: "Iqlab", fr: "Iqlâb", ar: "إقلاب" },
    ],
    correctIndex: 0,
    explanationEn: "Taa (ت) is neither Meem nor Baa, so Meem Sakinah is pronounced clearly (Izhar Shafawi).",
    explanationFr: "Tâ (ت) n'est ni Mîm ni Bâ : le Mîm se prononce clairement (Izhâr Shafawî).",
    explanationAr: "التاء ليست ميماً ولا باءً، فيكون الحكم إظهاراً شفوياً.",
    meta: { rule: "Izhar Shafawi" },
  },
  {
    topicSlug: "meem-sakinah", category: "tajweed", difficulty: 3, ageGroup: "11-18",
    promptEn: "Why must we be extra careful with Izhar Shafawi in «عَلَيْهِمْ وَلَا»?",
    promptFr: "Pourquoi faut-il faire très attention à l'Izhâr Shafawî dans «عَلَيْهِمْ وَلَا» ?",
    promptAr: "لماذا يشتد الإظهار الشفوي في «عَلَيْهِمْ وَلَا»؟",
    quranicText: "غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ", surahRef: "Al-Fatihah 1:7", globalAyah: 7,
    options: [
      { en: "Waw shares the lips with Meem, so it is easy to accidentally hide the Meem", fr: "Le Wâw partage les lèvres avec le Mîm, d'où le risque de le cacher", ar: "لاتحاد مخرج الواو مع الميم من الشفتين فيُخشى إخفاؤها" },
      { en: "Waw requires a 6-count Madd", fr: "Le Wâw demande 6 temps de Madd", ar: "لأن الواو تحتاج إلى مد 6 حركات" },
      { en: "Meem becomes Qalqalah before Waw", fr: "Le Mîm devient Qalqalah", ar: "لأن الميم تُقلقل قبل الواو" },
      { en: "It turns into Iqlab", fr: "Cela devient Iqlâb", ar: "لأنها تنقلب إقلاباً" },
    ],
    correctIndex: 0,
    explanationEn: "Scholars warn especially about Meem Sakinah before Waw (و) and Faa (ف) because all three are articulated at the lips.",
    explanationFr: "Les savants insistent sur l'Izhâr devant Wâw (و) et Fâ (ف) en raison de leur proximité labiale.",
    explanationAr: "ينبه العلماء على أشد الإظهار عند الواو والفاء لاتحاد المخرج مع الواو وقربه مع الفاء.",
  },

  // GHUNNAH
  {
    topicSlug: "ghunnah", category: "tajweed", difficulty: 1, ageGroup: "6-18",
    promptEn: "Where does the sound of Ghunnah come from in «إِنَّ الْإِنْسَانَ»?",
    promptFr: "D'où provient le son de la Ghunnah dans «إِنَّ الْإِنْسَانَ» ?",
    promptAr: "من أين يخرج صوت الغنة في «إِنَّ الْإِنْسَانَ»؟",
    quranicText: "إِنَّ الْإِنْسَانَ لَفِي خُسْرٍ", surahRef: "Al-'Asr 103:2", globalAyah: 6178,
    options: [
      { en: "Al-Khayshoom (Nasal passage)", fr: "Al-Khayshûm (Cavité nasale)", ar: "الخيشوم (أقصى الأنف)" },
      { en: "The bottom of the throat", fr: "Le fond de la gorge", ar: "أقصى الحلق" },
      { en: "The tip of the tongue", fr: "Le bout de la langue", ar: "طرف اللسان" },
      { en: "The front teeth", fr: "Les dents de devant", ar: "الثنايا العليا" },
    ],
    correctIndex: 0,
    explanationEn: "Ghunnah is a nasal resonance emerging from Al-Khayshoom, held for 2 harakat on Noon Mushaddadah (نّ).",
    explanationFr: "La Ghunnah est une résonance nasale issue du Khayshûm, tenue 2 temps sur نّ.",
    explanationAr: "الغنة صوت يخرج من الخيشوم بمقدار حركتين في النون والميم المشددتين.",
  },
  {
    topicSlug: "ghunnah", category: "tajweed", difficulty: 1, ageGroup: "6-16",
    promptEn: "Which word in Surah An-Naba begins with a 2-count Meem Mushaddadah Ghunnah?",
    promptFr: "Quel mot de Sourate An-Naba commence avec une Ghunnah sur Mîm Mushaddadah ?",
    promptAr: "أي كلمة في سورة النبأ فيها ميم مشددة بغنة حركتين؟",
    quranicText: "عَمَّ يَتَسَاءَلُونَ", surahRef: "An-Naba 78:1", globalAyah: 5673,
    options: [
      { en: "عَمَّ (Meem with Shaddah)", fr: "عَمَّ (Mîm avec Shaddah)", ar: "عَمَّ (ميم مشددة)" },
      { en: "يَتَسَاءَلُونَ", fr: "يَتَسَاءَلُونَ", ar: "يَتَسَاءَلُونَ" },
      { en: "الْعَظِيمِ", fr: "الْعَظِيمِ", ar: "الْعَظِيمِ" },
      { en: "مُخْتَلِفُونَ", fr: "مُخْتَلِفُونَ", ar: "مُخْتَلِفُونَ" },
    ],
    correctIndex: 0,
    explanationEn: "Whenever Noon (نّ) or Meem (مّ) carries a Shaddah, Ghunnah is held clearly for 2 counts.",
    explanationFr: "Dès que Nûn (نّ) ou Mîm (مّ) porte une Shaddah, la Ghunnah est tenue 2 temps.",
    explanationAr: "في كلمة «عَمَّ» ميم مشددة يجب إظهار غنتها بمقدار حركتين.",
  },

  // MADD
  {
    topicSlug: "madd", category: "tajweed", difficulty: 1, ageGroup: "6-18",
    promptEn: "How many harakat (counts) is Madd Tabii (Natural Madd) such as «مَا» in «مَا خَلَقَ»?",
    promptFr: "Combien de temps dure le Madd Tabî'î (naturel) comme «مَا» dans «مَا خَلَقَ» ?",
    promptAr: "ما مقدار المد الطبيعي مثل «مَا» في «مَا خَلَقَ»؟",
    quranicText: "مِنْ شَرِّ مَا خَلَقَ", surahRef: "Al-Falaq 113:2", globalAyah: 6227,
    options: [
      { en: "2 harakat", fr: "2 temps", ar: "حركتان (2)" },
      { en: "4 harakat", fr: "4 temps", ar: "4 حركات" },
      { en: "6 harakat", fr: "6 temps", ar: "6 حركات" },
      { en: "1 harakah", fr: "1 temps", ar: "حركة واحدة" },
    ],
    correctIndex: 0,
    explanationEn: "Natural Madd (Alif after Fatha, Waw after Damma, Yaa after Kasra with no Hamzah/Sukoon after) is always 2 counts.",
    explanationFr: "Le Madd naturel dure toujours exactement 2 temps.",
    explanationAr: "المد الطبيعي يُمد دائماً بمقدار حركتين لا غير.",
    meta: { maddType: "Tabii", counts: 2 },
  },
  {
    topicSlug: "madd", category: "tajweed", difficulty: 2, ageGroup: "9-18",
    promptEn: "What type of Madd is in «إِذَا جَاءَ» (Hamzah in the same word after Alif)?",
    promptFr: "Quel type de Madd se trouve dans «جَاءَ» (Hamzah dans le même mot) ?",
    promptAr: "ما نوع المد في كلمة «جَاءَ» في سورة النصر؟",
    quranicText: "إِذَا جَاءَ نَصْرُ اللَّهِ وَالْفَتْحُ", surahRef: "An-Nasr 110:1", globalAyah: 6214,
    options: [
      { en: "Madd Wajib Muttasil (4–5 harakat)", fr: "Madd Wâjib Muttasil (4–5 temps)", ar: "مد واجب متصل (4–5 حركات)" },
      { en: "Madd Tabii (2 harakat)", fr: "Madd Tabî'î (2 temps)", ar: "مد طبيعي (حركتان)" },
      { en: "Madd Jaiz Munfasil", fr: "Madd Jâ'iz Munfasil", ar: "مد جائز منفصل" },
      { en: "Madd Lazim (6 harakat)", fr: "Madd Lâzim (6 temps)", ar: "مد لازم (6 حركات)" },
    ],
    correctIndex: 0,
    explanationEn: "The Madd Alif and Hamzah appear together inside one word (جاء), making it Madd Muttasil (4–5 counts).",
    explanationFr: "La lettre de Madd et la Hamzah sont dans le même mot : c'est un Madd Muttasil (4 ou 5 temps).",
    explanationAr: "اجتمع حرف المد والهمزة في كلمة واحدة «جَاءَ»، فهو مد واجب متصل يُمد 4 أو 5 حركات.",
    meta: { maddType: "Muttasil", counts: 4 },
  },
  {
    topicSlug: "madd", category: "tajweed", difficulty: 2, ageGroup: "9-18",
    promptEn: "Identify the Madd between two words in «إِنَّا أَعْطَيْنَاكَ»:",
    promptFr: "Identifiez le Madd entre deux mots dans «إِنَّا أَعْطَيْنَاكَ» :",
    promptAr: "ما نوع المد بين الكلمتين في «إِنَّا أَعْطَيْنَاكَ»؟",
    quranicText: "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ", surahRef: "Al-Kawthar 108:1", globalAyah: 6205,
    options: [
      { en: "Madd Jaiz Munfasil (4–5 harakat)", fr: "Madd Jâ'iz Munfasil (4–5 temps)", ar: "مد جائز منفصل (4–5 حركات)" },
      { en: "Madd Wajib Muttasil", fr: "Madd Wâjib Muttasil", ar: "مد واجب متصل" },
      { en: "Madd Lazim (6 harakat)", fr: "Madd Lâzim (6 temps)", ar: "مد لازم" },
      { en: "Madd Arid Lissukun", fr: "Madd 'Ârid lis-Sukûn", ar: "مد عارض للسكون" },
    ],
    correctIndex: 0,
    explanationEn: "The Madd Alif ends «إِنَّا» and the Hamzah begins «أَعْطَيْنَاكَ» — separated across two words = Madd Munfasil.",
    explanationFr: "Le Madd termine le premier mot et la Hamzah débute le second : c'est le Madd Munfasil (4–5 temps en Hafs).",
    explanationAr: "حرف المد في آخر الكلمة الأولى والهمزة في أول الثانية، فهو مد جائز منفصل.",
    meta: { maddType: "Munfasil", counts: 4 },
  },
  {
    topicSlug: "madd", category: "tajweed", difficulty: 3, ageGroup: "10-18",
    promptEn: "How many harakat is the Madd Lazim Kalimi Muthaqqal in «الضَّالِّينَ»?",
    promptFr: "Combien de temps dure le Madd Lâzim dans «الضَّالِّينَ» ?",
    promptAr: "كم حركة يُمد المد اللازم الكلمي المثقل في «الضَّالِّينَ»؟",
    quranicText: "غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ", surahRef: "Al-Fatihah 1:7", globalAyah: 7,
    options: [
      { en: "6 harakat (compulsory)", fr: "6 temps (obligatoire)", ar: "6 حركات لزوماً" },
      { en: "2 harakat", fr: "2 temps", ar: "حركتان" },
      { en: "3 harakat", fr: "3 temps", ar: "3 حركات" },
      { en: "4 harakat only", fr: "4 temps seulement", ar: "4 حركات فقط" },
    ],
    correctIndex: 0,
    explanationEn: "An original Shaddah (لّ) immediately follows the Madd Alif in «الضَّالِّينَ», requiring 6 full counts.",
    explanationFr: "Une Shaddah suit directement le Madd Alif dans «الضَّالِّينَ» : on prolonge obligatoirement 6 temps.",
    explanationAr: "جاء بعد حرف المد حرف مشدد (لّ) في كلمة واحدة، فهو مد لازم كلمي مثقل يُمد 6 حركات.",
    meta: { maddType: "Lazim", counts: 6 },
  },
  {
    topicSlug: "madd", category: "tajweed", difficulty: 2, ageGroup: "9-18",
    promptEn: "When stopping on «الْعَالَمِينَ» at the end of the Ayah, which Madd occurs?",
    promptFr: "En s'arrêtant sur «الْعَالَمِينَ» en fin de verset, quel Madd se produit ?",
    promptAr: "عند الوقف على «الْعَالَمِينَ» في نهاية الآية، ما نوع المد؟",
    quranicText: "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", surahRef: "Al-Fatihah 1:2", globalAyah: 2,
    options: [
      { en: "Madd Arid Lissukun (2, 4, or 6 counts)", fr: "Madd 'Ârid lis-Sukûn (2, 4 ou 6 temps)", ar: "مد عارض للسكون (2 أو 4 أو 6 حركات)" },
      { en: "Madd Wajib Muttasil", fr: "Madd Muttasil", ar: "مد واجب متصل" },
      { en: "Madd Lazim", fr: "Madd Lâzim", ar: "مد لازم" },
      { en: "Madd Munfasil", fr: "Madd Munfasil", ar: "مد منفصل" },
    ],
    correctIndex: 0,
    explanationEn: "Stopping puts a temporary sukoon on Noon right after the Madd Yaa — this is Madd Arid Lissukun (2, 4, or 6 counts).",
    explanationFr: "L'arrêt crée un sukûn temporaire après le Yâ de Madd : c'est le Madd 'Ârid lis-Sukûn (2, 4 ou 6 temps).",
    explanationAr: "الوقف يُسكن النون سكوناً عارضاً بعد الياء المدية، فيجوز مده 2 أو 4 أو 6 حركات.",
    meta: { maddType: "Arid Lissukun", counts: 4 },
  },

  // QALQALAH
  {
    topicSlug: "qalqalah", category: "tajweed", difficulty: 1, ageGroup: "6-18",
    promptEn: "Which 5 letters belong to Qalqalah (قُطْبُ جَدٍّ)?",
    promptFr: "Quelles sont les 5 lettres de la Qalqalah (قُطْبُ جَدٍّ) ?",
    promptAr: "ما هي حروف القلقلة الخمسة؟",
    quranicText: "قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ", surahRef: "Al-Falaq 113:1", globalAyah: 6226,
    options: [
      { en: "ق ط ب ج د", fr: "ق ط ب ج د", ar: "ق ط ب ج د" },
      { en: "ي ر م ل و ن", fr: "ي ر م ل و ن", ar: "ي ر م ل و ن" },
      { en: "ء ه ع ح غ خ", fr: "ء ه ع ح غ خ", ar: "ء ه ع ح غ خ" },
      { en: "خ ص ض غ ط ق ظ", fr: "خ ص ض غ ط ق ظ", ar: "خ ص ض غ ط ق ظ" },
    ],
    correctIndex: 0,
    explanationEn: "The five Qalqalah letters are gathered in the classic phrase قُطْبُ جَدٍّ (ق ط ب ج د).",
    explanationFr: "Les 5 lettres de la Qalqalah forment l'expression قُطْبُ جَدٍّ (ق ط ب ج د).",
    explanationAr: "حروف القلقلة خمسة مجموعة في قولهم (قطب جد): ق، ط، ب، ج، د.",
  },
  {
    topicSlug: "qalqalah", category: "tajweed", difficulty: 2, ageGroup: "8-18",
    promptEn: "What kind of Qalqalah occurs when stopping at the end of «قُلْ هُوَ اللَّهُ أَحَدٌ»?",
    promptFr: "Quel type de Qalqalah se produit à l'arrêt sur «أَحَدٌ» ?",
    promptAr: "ما نوع القلقلة عند الوقف على الدال في «أَحَدٌ»؟",
    quranicText: "قُلْ هُوَ اللَّهُ أَحَدٌ", surahRef: "Al-Ikhlas 112:1", globalAyah: 6222,
    options: [
      { en: "Qalqalah Kubra (Major — at a stop)", fr: "Qalqalah Kubrâ (Majeure — à l'arrêt)", ar: "قلقلة كبرى (عند الوقف)" },
      { en: "Qalqalah Sughra (Minor — mid-word)", fr: "Qalqalah Sughrâ (Mineure)", ar: "قلقلة صغرى" },
      { en: "No Qalqalah", fr: "Aucune Qalqalah", ar: "لا توجد قلقلة" },
      { en: "Ghunnah", fr: "Ghunnah", ar: "غنة" },
    ],
    correctIndex: 0,
    explanationEn: "Stopping turns Daal (د) at the end of «أَحَدْ» into a resting Qalqalah letter — Qalqalah Kubra.",
    explanationFr: "À l'arrêt en fin de mot sur le Dâl (د), l'écho est plus marqué : c'est la Qalqalah Kubrâ.",
    explanationAr: "الدال في آخر الكلمة وسُكّنت للوقف فتكون قلقلة كبرى.",
  },
  {
    topicSlug: "qalqalah", category: "tajweed", difficulty: 2, ageGroup: "8-18",
    promptEn: "Which type of Qalqalah is on the Taa (طْ) in «أَطْعَمَهُمْ»?",
    promptFr: "Quel type de Qalqalah porte le Tâ (طْ) dans «أَطْعَمَهُمْ» ?",
    promptAr: "ما نوع القلقلة على الطاء الساكنة في وسط كلمة «أَطْعَمَهُمْ»؟",
    quranicText: "الَّذِي أَطْعَمَهُمْ مِنْ جُوعٍ وَآمَنَهُمْ مِنْ خَوْفٍ", surahRef: "Quraysh 106:4", globalAyah: 6197,
    options: [
      { en: "Qalqalah Sughra (Minor — middle of the word)", fr: "Qalqalah Sughrâ (Mineure — milieu du mot)", ar: "قلقلة صغرى (وسط الكلمة)" },
      { en: "Qalqalah Kubra (Major)", fr: "Qalqalah Kubrâ (Majeure)", ar: "قلقلة كبرى" },
      { en: "Idgham", fr: "Idghâm", ar: "إدغام" },
      { en: "Izhar", fr: "Izhâr", ar: "إظهار" },
    ],
    correctIndex: 0,
    explanationEn: "Because Taa (طْ) has an original sukoon inside the word, it receives a light Qalqalah Sughra.",
    explanationFr: "Le Tâ (طْ) porte un sukûn au milieu du mot : c'est une Qalqalah Sughrâ.",
    explanationAr: "الطاء ساكنة سكوناً أصلياً في وسط الكلمة فتُقلقل قلقلة صغرى.",
  },

  // MAKHARIJ
  {
    topicSlug: "makharij", category: "letters", difficulty: 1, ageGroup: "6-18",
    promptEn: "From which main region do the letters «ب م و ف» originate?",
    promptFr: "De quelle zone principale sortent les lettres «ب م و ف» ?",
    promptAr: "ما المخرج العام لحروف «ب م و ف»؟",
    quranicText: "فَلْيَعْبُدُوا رَبَّ هَٰذَا الْبَيْتِ", surahRef: "Quraysh 106:3", globalAyah: 6196,
    options: [
      { en: "Ash-Shafatan (The Lips)", fr: "Ash-Shafatân (Les lèvres)", ar: "الشفتان" },
      { en: "Al-Halq (The Throat)", fr: "Al-Halq (La gorge)", ar: "الحلق" },
      { en: "Al-Jawf (Oral cavity)", fr: "Al-Jawf (Cavité buccale)", ar: "الجوف" },
      { en: "Al-Khayshoom (Nasal cavity)", fr: "Al-Khayshûm (Nez)", ar: "الخيشوم" },
    ],
    correctIndex: 0,
    explanationEn: "Baa, Meem, Waw, and Faa all use the lips (Ash-Shafatan).",
    explanationFr: "Bâ, Mîm, Wâw et Fâ sont des lettres labiales (Ash-Shafatân).",
    explanationAr: "الباء والميم والواو والفاء تخرج جميعها من الشفتين.",
  },
  {
    topicSlug: "makharij", category: "letters", difficulty: 2, ageGroup: "8-18",
    promptEn: "Which pair of letters is articulated from the middle of the throat (Wasat al-Halq)?",
    promptFr: "Quelle paire sort du milieu de la gorge (Wasat al-Halq) ?",
    promptAr: "أي حرفين يخرجان من وسط الحلق؟",
    quranicText: "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ", surahRef: "Al-Fatihah 1:5", globalAyah: 5,
    options: [
      { en: "ع and ح", fr: "ع et ح", ar: "ع و ح" },
      { en: "ء and ه", fr: "ء et ه", ar: "ء و ه" },
      { en: "غ and خ", fr: "غ et خ", ar: "غ و خ" },
      { en: "ق and ك", fr: "ق et ك", ar: "ق و ك" },
    ],
    correctIndex: 0,
    explanationEn: "Throat order: bottom (ء ه), middle (ع ح), top (غ خ).",
    explanationFr: "Gorge : fond (ء ه), milieu (ع ح), haut (غ خ).",
    explanationAr: "الحلق ثلاثة مخارج: أقصاه (ء ه)، وسطه (ع ح)، وأدناه (غ خ).",
  },
  {
    topicSlug: "makharij", category: "letters", difficulty: 2, ageGroup: "8-18",
    promptEn: "Which articulation region produces the three Madd letters (ا و ي)?",
    promptFr: "Quelle zone produit les trois lettres de Madd (ا و ي) ?",
    promptAr: "ما مخرج حروف المد الثلاثة (ا و ي)؟",
    quranicText: "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ", surahRef: "Al-Kawthar 108:1", globalAyah: 6205,
    options: [
      { en: "Al-Jawf (Empty space of throat and mouth)", fr: "Al-Jawf (Espace vide bouche-gorge)", ar: "الجوف" },
      { en: "Ash-Shafatan (Lips only)", fr: "Les lèvres seulement", ar: "الشفتان فقط" },
      { en: "The edge of the tongue", fr: "Le bord de la langue", ar: "حافة اللسان" },
      { en: "Al-Khayshoom", fr: "Al-Khayshûm", ar: "الخيشوم" },
    ],
    correctIndex: 0,
    explanationEn: "The three vowel-lengthening Madd letters resonate through Al-Jawf (the open oral and throat cavity).",
    explanationFr: "Les trois lettres de prolongation résonnent dans Al-Jawf.",
    explanationAr: "حروف المد الثلاثة تخرج من الجوف (الخلاء الداخل في الحلق والفم).",
  },

  // SIFAAT
  {
    topicSlug: "sifaat", category: "tajweed", difficulty: 2, ageGroup: "10-18",
    promptEn: "Which characteristic means a gentle flow of breath on letters like ت، ك، ف، ح، ث، ه، ش، خ، ص، س?",
    promptFr: "Quelle qualité désigne l'écoulement du souffle sur فَحَثَّهُ شَخْصٌ سَكَتْ ?",
    promptAr: "ما الصفة التي تعني جريان النَّفَس عند النطق بحروف «فحثه شخص سكت»؟",
    quranicText: "فَسَبِّحْ بِحَمْدِ رَبِّكَ وَاسْتَغْفِرْهُ", surahRef: "An-Nasr 110:3", globalAyah: 6216,
    options: [
      { en: "Al-Hams (Whispering breath)", fr: "Al-Hams (Souffle léger)", ar: "الهمس" },
      { en: "Al-Jahr (Vocal clarity)", fr: "Al-Jahr (Voix sonore)", ar: "الجهر" },
      { en: "Qalqalah", fr: "Qalqalah", ar: "القلقلة" },
      { en: "Tafkheem", fr: "Tafkhîm", ar: "التفخيم" },
    ],
    correctIndex: 0,
    explanationEn: "Al-Hams (فَحَثَّهُ شَخْصٌ سَكَتْ) allows breath to flow gently when pronouncing these 10 letters, especially with sukoon.",
    explanationFr: "Al-Hams laisse passer un léger souffle sur ces 10 lettres, notamment avec sukûn.",
    explanationAr: "الهمس هو جريان النفس عند النطق بحروف (فحثه شخص سكت) وخاصة عند سكونها.",
  },
  {
    topicSlug: "sifaat", category: "tajweed", difficulty: 3, ageGroup: "10-18",
    promptEn: "Which three letters share the whistling characteristic called As-Safir (الصفير)?",
    promptFr: "Quelles trois lettres possèdent la qualité de sifflement (As-Safîr) ?",
    promptAr: "ما هي حروف الصفير الثلاثة؟",
    quranicText: "مِنْ شَرِّ الْوَسْوَاسِ الْخَنَّاسِ", surahRef: "An-Nas 114:4", globalAyah: 6234,
    options: [
      { en: "ص، ز، س", fr: "ص، ز، س", ar: "ص، ز، س" },
      { en: "ث، ذ، ظ", fr: "ث، ذ، ظ", ar: "ث، ذ، ظ" },
      { en: "ت، ط، د", fr: "ت، ط، د", ar: "ت، ط، د" },
      { en: "ق، ط، ب", fr: "ق، ط، ب", ar: "ق، ط، ب" },
    ],
    correctIndex: 0,
    explanationEn: "Saad (ص), Zaay (ز), and Seen (س) produce a sharp whistling resonance known as As-Safir.",
    explanationFr: "Sâd, Zây et Sîn produisent le sifflement caractéristique appelé Safîr.",
    explanationAr: "حروف الصفير الثلاثة هي الصاد والزاي والسين (ص، ز، س).",
  },

  // TAFKHEEM & TARQEEQ
  {
    topicSlug: "tafkheem", category: "tajweed", difficulty: 1, ageGroup: "7-18",
    promptEn: "Which group contains the 7 permanently heavy letters (حروف الاستعلاء)?",
    promptFr: "Quel groupe contient les 7 lettres toujours emphatiques ?",
    promptAr: "أي مجموعة تضم حروف التفخيم (الاستعلاء) السبعة؟",
    quranicText: "اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ", surahRef: "Al-Fatihah 1:6", globalAyah: 6,
    options: [
      { en: "خ ص ض غ ط ق ظ (خُصَّ ضَغْطٍ قِظْ)", fr: "خ ص ض غ ط ق ظ", ar: "خ ص ض غ ط ق ظ (خص ضغط قظ)" },
      { en: "ق ط ب ج د", fr: "ق ط ب ج د", ar: "ق ط ب ج د" },
      { en: "ي ر م ل و ن", fr: "ي ر م ل و ن", ar: "ي ر م ل و ن" },
      { en: "ب ت ث ج ح خ", fr: "ب ت ث ج ح خ", ar: "ب ت ث ج ح خ" },
    ],
    correctIndex: 0,
    explanationEn: "The back of the tongue rises for all 7 Isti'la letters (خُصَّ ضَغْطٍ قِظْ), making them permanently heavy.",
    explanationFr: "La racine de la langue s'élève pour ces 7 lettres qui restent toujours emphatiques.",
    explanationAr: "حروف الاستعلاء السبعة (خص ضغط قظ) مفخمة دائماً.",
  },
  {
    topicSlug: "tafkheem", category: "tajweed", difficulty: 2, ageGroup: "9-18",
    promptEn: "How is the Laam in «بِسْمِ اللَّهِ» pronounced?",
    promptFr: "Comment prononce-t-on le Lâm dans «بِسْمِ اللَّهِ» ?",
    promptAr: "كيف تُنطق لام لفظ الجلالة في «بِسْمِ اللَّهِ»؟",
    quranicText: "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", surahRef: "Al-Fatihah 1:1", globalAyah: 1,
    options: [
      { en: "Light (Tarqeeq) because it is preceded by Kasra", fr: "Douce (Tarqîq) car précédée d'une Kasra", ar: "مرققة لأن ما قبلها مكسور" },
      { en: "Heavy (Tafkheem) always", fr: "Emphatique toujours", ar: "مفخمة دائماً" },
      { en: "With Qalqalah", fr: "Avec Qalqalah", ar: "بالقلقلة" },
      { en: "With 4 counts of Madd", fr: "Avec 4 temps de Madd", ar: "بمد 4 حركات" },
    ],
    correctIndex: 0,
    explanationEn: "The Laam in Allah is light (Tarqeeq) after a Kasra (بِسْمِ اللَّهِ) and heavy (Tafkheem) after Fatha or Damma (قُلْ هُوَ اللَّهُ).",
    explanationFr: "Le Lâm du nom d'Allah est léger après une Kasra, et emphatique après Fatha ou Damma.",
    explanationAr: "تُرقق لام لفظ الجلالة إذا سبقتها كسرة (بِسْمِ اللَّهِ) وتُفخم بعد الفتح أو الضم (هُوَ اللَّهُ).",
  },
  {
    topicSlug: "tafkheem", category: "tajweed", difficulty: 2, ageGroup: "9-18",
    promptEn: "How is the Raa (ر) pronounced in «الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ»?",
    promptFr: "Comment se prononce le Râ (رَ) dans «رَبِّ الْعَالَمِينَ» ?",
    promptAr: "ما حكم الراء في «رَبِّ الْعَالَمِينَ»؟",
    quranicText: "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", surahRef: "Al-Fatihah 1:2", globalAyah: 2,
    options: [
      { en: "Heavy (Tafkheem) because it carries a Fatha", fr: "Emphatique (Tafkhîm) car elle porte une Fatha", ar: "مفخمة لأنها مفتوحة" },
      { en: "Light (Tarqeeq) because it is at the start", fr: "Légère car en début de mot", ar: "مرققة لأنها في أول الكلمة" },
      { en: "Silent", fr: "Muette", ar: "ساكنة" },
      { en: "Held with Ghunnah", fr: "Avec Ghunnah", ar: "بغنة" },
    ],
    correctIndex: 0,
    explanationEn: "A Raa with Fatha (رَ) or Damma (رُ) is pronounced heavy (Tafkheem); with Kasra (رِ) it is light (Tarqeeq).",
    explanationFr: "Un Râ portant Fatha ou Damma est emphatique ; portant Kasra il est léger.",
    explanationAr: "الراء المفتوحة أو المضمومة مفخمة، والمكسورة مرققة.",
  },

  // WAQF & IBTIDA
  {
    topicSlug: "waqf", category: "tajweed", difficulty: 1, ageGroup: "8-18",
    promptEn: "What does the Mushaf stopping symbol «مـ» (Waqf Lazim) instruct the reciter to do?",
    promptFr: "Qu'indique le signe de pause «مـ» (Waqf Lâzim) dans le Mushaf ?",
    promptAr: "علامَ تدل علامة الوقف «مـ» في المصحف الشريف؟",
    quranicText: "كَلَّا ۖ لَيُنْبَذَنَّ فِي الْحُطَمَةِ", surahRef: "Al-Humazah 104:4", globalAyah: 6183,
    options: [
      { en: "Obligatory stop — continuing could alter the meaning", fr: "Arrêt obligatoire pour préserver le sens", ar: "وقف لازم لحفظ المعنى" },
      { en: "Forbidden to stop", fr: "Arrêt interdit", ar: "ممنوع الوقف" },
      { en: "Must elongate 6 counts", fr: "Prolonger 6 temps", ar: "مد 6 حركات" },
      { en: "Prostration verse", fr: "Verset de prosternation", ar: "علامة سجدة" },
    ],
    correctIndex: 0,
    explanationEn: "«مـ» indicates a necessary pause (Waqf Lazim) so the meaning of two phrases does not run together.",
    explanationFr: "«مـ» marque un arrêt nécessaire pour ne pas altérer le sens.",
    explanationAr: "علامة (مـ) تدل على الوقف اللازم حتى لا يلتبس المعنى عند الوصل.",
  },
  {
    topicSlug: "waqf", category: "tajweed", difficulty: 2, ageGroup: "9-18",
    promptEn: "When stopping on «وَالْعَصْرِ» at the end of the Ayah, what happens to the final vowel?",
    promptFr: "En s'arrêtant sur «وَالْعَصْرِ», que devient la voyelle finale ?",
    promptAr: "عند الوقف على «وَالْعَصْرِ»، ماذا يحدث لحركة الراء الأخيرة؟",
    quranicText: "وَالْعَصْرِ", surahRef: "Al-'Asr 103:1", globalAyah: 6177,
    options: [
      { en: "It stops with a Sukoon (وَالْعَصْرْ)", fr: "Elle devient un Sukûn (وَالْعَصْرْ)", ar: "تُسكَّن للوقف (وَالْعَصْرْ)" },
      { en: "It becomes Fathatan", fr: "Elle devient Fathatân", ar: "تتحول إلى تنوين فتح" },
      { en: "The Raa is dropped", fr: "Le Râ est supprimé", ar: "تُحذف الراء" },
      { en: "It adds a Waw", fr: "On ajoute un Wâw", ar: "تُضاف واو" },
    ],
    correctIndex: 0,
    explanationEn: "In Arabic Quranic recitation, we do not stop on a short vowel — the last letter takes a Sukoon (except Fathatan which becomes Alif).",
    explanationFr: "En récitation coranique, on s'arrête sur un sukûn (sauf Fathatân qui devient Alif).",
    explanationAr: "العرب لا تقف على متحرك، فتُسكّن الراء عند الوقف.",
  },

  // QURAN KNOWLEDGE
  {
    topicSlug: "knowledge", category: "knowledge", difficulty: 1, ageGroup: "6-18",
    promptEn: "Which Surah is known as «The Opening» and is recited in every unit of prayer?",
    promptFr: "Quelle sourate s'appelle « L'Ouverture » et se récite dans chaque prière ?",
    promptAr: "ما السورة التي تُسمى أمّ الكتاب وتُقرأ في كل ركعة؟",
    quranicText: "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", surahRef: "Al-Fatihah 1:2", globalAyah: 2,
    options: [
      { en: "Surah Al-Fatihah", fr: "Sourate Al-Fâtihah", ar: "سورة الفاتحة" },
      { en: "Surah Al-Ikhlas", fr: "Sourate Al-Ikhlâs", ar: "سورة الإخلاص" },
      { en: "Surah An-Nas", fr: "Sourate An-Nâs", ar: "سورة الناس" },
      { en: "Surah An-Naba", fr: "Sourate An-Naba", ar: "سورة النبأ" },
    ],
    correctIndex: 0,
    explanationEn: "Surah Al-Fatihah is Surah #1 with 7 ayahs, opening the Quran.",
    explanationFr: "Sourate Al-Fâtihah est la 1re sourate du Coran et compte 7 versets.",
    explanationAr: "سورة الفاتحة هي السورة الأولى في المصحف وعدد آياتها سبع آيات.",
  },
  {
    topicSlug: "knowledge", category: "knowledge", difficulty: 1, ageGroup: "6-16",
    promptEn: "Which is the shortest Surah in the entire Noble Quran (3 Ayahs)?",
    promptFr: "Quelle est la plus courte sourate du Noble Coran (3 versets) ?",
    promptAr: "ما هي أقصر سورة في القرآن الكريم (3 آيات)؟",
    quranicText: "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ", surahRef: "Al-Kawthar 108:1", globalAyah: 6205,
    options: [
      { en: "Surah Al-Kawthar", fr: "Sourate Al-Kawthar", ar: "سورة الكوثر" },
      { en: "Surah Al-Ikhlas", fr: "Sourate Al-Ikhlâs", ar: "سورة الإخلاص" },
      { en: "Surah Quraysh", fr: "Sourate Quraysh", ar: "سورة قريش" },
      { en: "Surah Al-Falaq", fr: "Sourate Al-Falaq", ar: "سورة الفلق" },
    ],
    correctIndex: 0,
    explanationEn: "Surah Al-Kawthar (Surah 108) has 3 brief ayahs and is the shortest Surah in the Quran.",
    explanationFr: "Sourate Al-Kawthar (108) compte 3 courts versets : c'est la plus courte du Coran.",
    explanationAr: "سورة الكوثر (رقم 108) هي أقصر سورة في القرآن الكريم وعدد آياتها ثلاث.",
  },
  {
    topicSlug: "knowledge", category: "knowledge", difficulty: 2, ageGroup: "8-18",
    promptEn: "Which Surah in Juz 30 begins with the first word revealed to the Prophet ﷺ: «اقْرَأْ»?",
    promptFr: "Quelle sourate du Juz 30 commence par le premier mot révélé : «اقْرَأْ» ?",
    promptAr: "ما السورة في جزء عمّ التي تبدأ بأول كلمة نزلت من القرآن «اقْرَأْ»؟",
    quranicText: "اقْرَأْ بِاسْمِ رَبِّكَ الَّذِي خَلَقَ", surahRef: "Al-'Alaq 96:1", globalAyah: 6107,
    options: [
      { en: "Surah Al-'Alaq (96)", fr: "Sourate Al-'Alaq (96)", ar: "سورة العلق (96)" },
      { en: "Surah Al-Qadr (97)", fr: "Sourate Al-Qadr (97)", ar: "سورة القدر (97)" },
      { en: "Surah Ad-Duha (93)", fr: "Sourate Ad-Duhâ (93)", ar: "سورة الضحى (93)" },
      { en: "Surah Ash-Sharh (94)", fr: "Sourate Ash-Sharh (94)", ar: "سورة الشرح (94)" },
    ],
    correctIndex: 0,
    explanationEn: "The first five ayahs of Surah Al-'Alaq (96) were the very first verses revealed in Cave Hira.",
    explanationFr: "Les 5 premiers versets d'Al-'Alaq sont la toute première révélation reçue dans la grotte de Hirâ.",
    explanationAr: "أول خمس آيات من سورة العلق هي أول ما نزل من القرآن الكريم.",
  },
  {
    topicSlug: "knowledge", category: "knowledge", difficulty: 2, ageGroup: "8-18",
    promptEn: "Which Surah begins Juz 30 (Juz 'Amma)?",
    promptFr: "Quelle sourate ouvre le Juz 30 (Juz 'Amma) ?",
    promptAr: "بأي سورة يبدأ الجزء الثلاثون (جزء عمّ)؟",
    quranicText: "عَمَّ يَتَسَاءَلُونَ", surahRef: "An-Naba 78:1", globalAyah: 5673,
    options: [
      { en: "Surah An-Naba (78)", fr: "Sourate An-Naba (78)", ar: "سورة النبأ (78)" },
      { en: "Surah An-Nas (114)", fr: "Sourate An-Nâs (114)", ar: "سورة الناس (114)" },
      { en: "Surah Al-Fajr (89)", fr: "Sourate Al-Fajr (89)", ar: "سورة الفجر (89)" },
      { en: "Surah Al-A'la (87)", fr: "Sourate Al-A'lâ (87)", ar: "سورة الأعلى (87)" },
    ],
    correctIndex: 0,
    explanationEn: "Juz 30 begins with Surah An-Naba (78) — «عَمَّ يَتَسَاءَلُونَ» — and ends with Surah An-Nas (114).",
    explanationFr: "Le Juz 30 commence par An-Naba (78) et se termine par An-Nâs (114).",
    explanationAr: "يبدأ جزء عمّ بسورة النبأ (78) وينتهي بسورة الناس (114).",
  },
];

// ───────────────────────── Specialized Game 11: Madd Measure Items ─────────────────────────

export type MaddItem = {
  id: string;
  word: string;
  ayah: string;
  surahRef: string;
  globalAyah: number;
  maddType: "tabii" | "muttasil" | "munfasil" | "lazim" | "arid";
  counts: number[]; // valid harakat durations
  primaryCount: number;
  difficulty: 1 | 2 | 3;
  noteEn: string;
  noteFr: string;
  noteAr: string;
};

export const MADD_ITEMS: MaddItem[] = [
  { id: "m1", word: "مَا خَلَقَ", ayah: "مِنْ شَرِّ مَا خَلَقَ", surahRef: "Al-Falaq 113:2", globalAyah: 6227, maddType: "tabii", counts: [2], primaryCount: 2, difficulty: 1, noteEn: "Alif preceded by Fatha with no Hamzah or Sukoon after it → Natural Madd (2).", noteFr: "Alif après Fatha sans Hamzah ni Sukûn → Madd naturel (2 temps).", noteAr: "ألف ساكنة قبلها فتحة وليس بعدها همز أو سكون ← مد طبيعي حركتان." },
  { id: "m2", word: "فِي جِيدِهَا", ayah: "فِي جِيدِهَا حَبْلٌ مِنْ مَسَدٍ", surahRef: "Al-Masad 111:5", globalAyah: 6221, maddType: "tabii", counts: [2], primaryCount: 2, difficulty: 1, noteEn: "Yaa after Kasra in «فِي» and «جِيدِهَا» → Madd Tabii (2 counts).", noteFr: "Yâ après Kasra dans «فِي» → Madd naturel (2 temps).", noteAr: "ياء مدية قبلها كسرة في «فِي» ← مد طبيعي حركتان." },
  { id: "m3", word: "جَاءَ", ayah: "إِذَا جَاءَ نَصْرُ اللَّهِ وَالْفَتْحُ", surahRef: "An-Nasr 110:1", globalAyah: 6214, maddType: "muttasil", counts: [4, 5], primaryCount: 4, difficulty: 2, noteEn: "Madd Alif + Hamzah in the same word «جَاءَ» → Madd Wajib Muttasil (4 or 5 counts).", noteFr: "Madd + Hamzah dans le même mot «جَاءَ» → Madd Muttasil (4 ou 5 temps).", noteAr: "حرف المد والهمزة في كلمة واحدة «جَاءَ» ← مد واجب متصل (4 أو 5 حركات)." },
  { id: "m4", word: "السَّمَاءُ", ayah: "أَأَنْتُمْ أَشَدُّ خَلْقًا أَمِ السَّمَاءُ ۚ بَنَاهَا", surahRef: "An-Nazi'at 79:27", globalAyah: 5739, maddType: "muttasil", counts: [4, 5], primaryCount: 4, difficulty: 2, noteEn: "Hamzah follows Alif inside «السَّمَاءُ» → Madd Wajib Muttasil (4–5 counts).", noteFr: "Hamzah après Alif dans «السَّمَاءُ» → Madd Muttasil (4–5 temps).", noteAr: "الهمزة بعد الألف في نفس الكلمة «السَّمَاءُ» ← مد واجب متصل." },
  { id: "m5", word: "إِنَّا أَعْطَيْنَاكَ", ayah: "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ", surahRef: "Al-Kawthar 108:1", globalAyah: 6205, maddType: "munfasil", counts: [4, 5], primaryCount: 4, difficulty: 2, noteEn: "Alif at the end of «إِنَّا» + Hamzah at start of «أَعْطَيْنَاكَ» → Madd Munfasil (4–5 counts).", noteFr: "Madd en fin de mot + Hamzah au mot suivant → Madd Munfasil (4–5 temps).", noteAr: "حرف المد في آخر كلمة والهمزة في أول الكلمة التالية ← مد جائز منفصل." },
  { id: "m6", word: "وَلَا أَنْتُمْ", ayah: "وَلَا أَنْتُمْ عَابِدُونَ مَا أَعْبُدُ", surahRef: "Al-Kafirun 109:3", globalAyah: 6210, maddType: "munfasil", counts: [4, 5], primaryCount: 4, difficulty: 2, noteEn: "Separated across two words «وَلَا | أَنْتُمْ» → Madd Jaiz Munfasil (4–5 counts).", noteFr: "Séparé sur deux mots «وَلَا | أَنْتُمْ» → Madd Munfasil (4–5 temps).", noteAr: "منفصل بين كلمتين «وَلَا أَنْتُمْ» ← مد جائز منفصل (4–5 حركات)." },
  { id: "m7", word: "الضَّالِّينَ", ayah: "غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ", surahRef: "Al-Fatihah 1:7", globalAyah: 7, maddType: "lazim", counts: [6], primaryCount: 6, difficulty: 3, noteEn: "Shaddah on Laam directly after Alif in «الضَّالِّينَ» → Madd Lazim (6 compulsory counts).", noteFr: "Shaddah après Alif dans «الضَّالِّينَ» → Madd Lâzim (6 temps obligatoires).", noteAr: "بعد الألف لام مشددة في «الضَّالِّينَ» ← مد لازم كلمي مثقل (6 حركات)." },
  { id: "m8", word: "الْعَالَمِينَ", ayah: "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", surahRef: "Al-Fatihah 1:2", globalAyah: 2, maddType: "arid", counts: [2, 4, 6], primaryCount: 4, difficulty: 2, noteEn: "Stopping puts a temporary sukoon after Yaa → Madd Arid Lissukun (2, 4, or 6 counts).", noteFr: "Sukûn temporaire à l'arrêt sur «الْعَالَمِينَ» → Madd 'Ârid (2, 4 ou 6 temps).", noteAr: "سكون عارض للوقف بعد الياء المدية ← مد عارض للسكون (2 أو 4 أو 6 حركات)." },
  { id: "m9", word: "الْمُسْتَقِيمَ", ayah: "اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ", surahRef: "Al-Fatihah 1:6", globalAyah: 6, maddType: "arid", counts: [2, 4, 6], primaryCount: 4, difficulty: 2, noteEn: "Stopping on Meem after Yaa in «الْمُسْتَقِيمْ» creates Madd Arid Lissukun (2, 4, or 6).", noteFr: "Arrêt sur Mîm après Yâ → Madd 'Ârid lis-Sukûn (2, 4 ou 6 temps).", noteAr: "الوقف على الميم بعد الياء في «الْمُسْتَقِيمَ» ← مد عارض للسكون." },
];

// ───────────────────────── Specialized Game 12: Qalqalah Sort Items ─────────────────────────

export type QalqalahItem = {
  id: string;
  word: string;
  letter: string;
  surahRef: string;
  globalAyah: number;
  kind: "sughra" | "kubra" | "none";
  difficulty: 1 | 2 | 3;
  noteEn: string;
  noteFr: string;
  noteAr: string;
};

export const QALQALAH_ITEMS: QalqalahItem[] = [
  { id: "q1", word: "أَطْعَمَهُمْ", letter: "ط", surahRef: "Quraysh 106:4", globalAyah: 6197, kind: "sughra", difficulty: 1, noteEn: "Taa (طْ) carries sukoon inside the word → Qalqalah Sughra.", noteFr: "Tâ (طْ) avec sukûn au milieu du mot → Qalqalah Sughrâ.", noteAr: "الطاء ساكنة في وسط الكلمة ← قلقلة صغرى." },
  { id: "q2", word: "أَبْتَرُ", letter: "ب", surahRef: "Al-Kawthar 108:3", globalAyah: 6207, kind: "sughra", difficulty: 1, noteEn: "Baa (بْ) has sukoon inside «الْأَبْتَرُ» → Qalqalah Sughra.", noteFr: "Bâ (بْ) au milieu du mot → Qalqalah Sughrâ.", noteAr: "الباء ساكنة في وسط الكلمة ← قلقلة صغرى." },
  { id: "q3", word: "يَدْخُلُونَ", letter: "د", surahRef: "An-Nasr 110:2", globalAyah: 6215, kind: "sughra", difficulty: 1, noteEn: "Daal (دْ) is vowelless in the middle of the verb → Qalqalah Sughra.", noteFr: "Dâl (دْ) sans voyelle au milieu du mot → Qalqalah Sughrâ.", noteAr: "الدال ساكنة وسط الكلمة ← قلقلة صغرى." },
  { id: "q4", word: "يَجْعَلْ", letter: "ج", surahRef: "Al-Fil 105:2", globalAyah: 6190, kind: "sughra", difficulty: 2, noteEn: "Jeem (جْ) carries sukoon mid-word → Qalqalah Sughra.", noteFr: "Jîm (جْ) avec sukûn au milieu → Qalqalah Sughrâ.", noteAr: "الجيم ساكنة في وسط الكلمة ← قلقلة صغرى." },
  { id: "q5", word: "أَحَدٌ", letter: "د", surahRef: "Al-Ikhlas 112:1", globalAyah: 6222, kind: "kubra", difficulty: 1, noteEn: "Stopping at the end of «أَحَدْ» makes final Daal Qalqalah Kubra.", noteFr: "Arrêt sur Dâl final dans «أَحَدْ» → Qalqalah Kubrâ.", noteAr: "الوقف على الدال في آخر «أَحَدٌ» ← قلقلة كبرى." },
  { id: "q6", word: "الْفَلَقِ", letter: "ق", surahRef: "Al-Falaq 113:1", globalAyah: 6226, kind: "kubra", difficulty: 1, noteEn: "Stopping on final Qaaf (قْ) gives a clear Qalqalah Kubra.", noteFr: "Arrêt sur Qâf final dans «الْفَلَقْ» → Qalqalah Kubrâ.", noteAr: "الوقف على القاف في آخر «الْفَلَقِ» ← قلقلة كبرى." },
  { id: "q7", word: "وَقَبَ", letter: "ب", surahRef: "Al-Falaq 113:3", globalAyah: 6228, kind: "kubra", difficulty: 2, noteEn: "Stopping on final Baa (بْ) in «وَقَبْ» → Qalqalah Kubra.", noteFr: "Arrêt sur Bâ final dans «وَقَبْ» → Qalqalah Kubrâ.", noteAr: "الوقف على الباء في آخر «وَقَبَ» ← قلقلة كبرى." },
  { id: "q8", word: "الْبُرُوجِ", letter: "ج", surahRef: "Al-Buruj 85:1", globalAyah: 5910, kind: "kubra", difficulty: 2, noteEn: "Stopping on final Jeem (جْ) → Qalqalah Kubra.", noteFr: "Arrêt sur Jîm final → Qalqalah Kubrâ.", noteAr: "الوقف على الجيم في آخر «الْبُرُوجِ» ← قلقلة كبرى." },
  { id: "q9", word: "الْكَوْثَرَ", letter: "—", surahRef: "Al-Kawthar 108:1", globalAyah: 6205, kind: "none", difficulty: 1, noteEn: "No Qalqalah letter has a sukoon here (ك، و، ث، ر are not in قُطْبُ جَدٍّ).", noteFr: "Aucune lettre de Qalqalah sans voyelle ici.", noteAr: "لا يوجد حرف قلقلة ساكن في هذه الكلمة." },
  { id: "q10", word: "النَّاسِ", letter: "—", surahRef: "An-Nas 114:1", globalAyah: 6231, kind: "none", difficulty: 1, noteEn: "Noon and Seen are not Qalqalah letters.", noteFr: "Nûn et Sîn ne sont pas des lettres de Qalqalah.", noteAr: "النون والسين ليستا من حروف القلقلة." },
  { id: "q11", word: "يَلِدْ", letter: "د", surahRef: "Al-Ikhlas 112:3", globalAyah: 6224, kind: "sughra", difficulty: 3, noteEn: "When continuing «لَمْ يَلِدْ وَلَمْ يُولَدْ», Daal in «يَلِدْ» is Qalqalah Sughra (and «يُولَدْ» at the stop is Kubra!).", noteFr: "En continuant «يَلِدْ وَلَمْ», le Dâl de «يَلِدْ» est Sughrâ.", noteAr: "في الوصل «لَمْ يَلِدْ وَلَمْ» الدال في «يَلِدْ» قلقلة صغرى." },
  { id: "q12", word: "مَسَدٍ", letter: "د", surahRef: "Al-Masad 111:5", globalAyah: 6221, kind: "kubra", difficulty: 2, noteEn: "Stopping on final Daal «مَسَدْ» produces Qalqalah Kubra.", noteFr: "Arrêt sur le Dâl final «مَسَدْ» → Qalqalah Kubrâ.", noteAr: "الوقف على الدال في آخر «مَسَدٍ» ← قلقلة كبرى." },
];

// ───────────────────────── Specialized Game 13: Tajweed Lab Rule Engine ─────────────────────────

export type LabTrigger = "noon-sakinah" | "tanween" | "meem-sakinah" | "madd-alif" | "qalqalah-stop";
export type LabDiscovery = {
  ruleEn: string;
  ruleFr: string;
  ruleAr: string;
  topicSlug: string;
  counts?: string;
  explainEn: string;
  explainFr: string;
  explainAr: string;
  exampleArabic: string;
  surahRef: string;
  globalAyah: number;
};

const THROAT = new Set(["ء", "ه", "ع", "ح", "غ", "خ"]);
const YANMU = new Set(["ي", "ن", "م", "و"]);
const BILA = new Set(["ل", "ر"]);
const QALQ = new Set(["ق", "ط", "ب", "ج", "د"]);

export function evaluateTajweedLab(trigger: LabTrigger, letter: string): LabDiscovery {
  if (trigger === "noon-sakinah" || trigger === "tanween") {
    if (THROAT.has(letter)) {
      return {
        ruleEn: "Izhar Halqi (Clear Pronunciation)", ruleFr: "Izhâr Halqî (Clair)", ruleAr: "إظهار حلقي",
        topicSlug: "noon-sakinah", counts: "No extra ghunnah",
        explainEn: `${letter} is a throat letter (ء ه ع ح غ خ). Pronounce the Noon/Tanween crisply without pausing or extra nasalization.`,
        explainFr: `${letter} est une lettre de la gorge. Prononcez le Nûn/Tanwîn nettement sans prolonger la nasalisation.`,
        explainAr: `الحرف (${letter}) من حروف الحلق الستة، فتُظهر النون أو التنوين بوضوح دون غنة زائدة.`,
        exampleArabic: "وَمِنْ شَرِّ غَاسِقٍ إِذَا وَقَبَ", surahRef: "Al-Falaq 113:3", globalAyah: 6228,
      };
    }
    if (YANMU.has(letter)) {
      return {
        ruleEn: "Idgham bi Ghunnah (Merge + Nasalization)", ruleFr: "Idghâm avec Ghunnah", ruleAr: "إدغام بغنة",
        topicSlug: "noon-sakinah", counts: "2 harakat ghunnah",
        explainEn: `${letter} belongs to ي ن م و (Yanmu). Merge the Noon/Tanween smoothly into ${letter} with a 2-count nasal hum.`,
        explainFr: `${letter} appartient à « يَنْمُو ». Fusionnez le son dans ${letter} avec 2 temps de Ghunnah.`,
        explainAr: `الحرف (${letter}) من حروف (ينمو)، فتُدغم النون أو التنوين فيه مع غنة بمقدار حركتين.`,
        exampleArabic: "تَبَّتْ يَدَا أَبِي لَهَبٍ وَتَبَّ", surahRef: "Al-Masad 111:1", globalAyah: 6217,
      };
    }
    if (BILA.has(letter)) {
      return {
        ruleEn: "Idgham bila Ghunnah (Complete Merge)", ruleFr: "Idghâm sans Ghunnah", ruleAr: "إدغام بغير غنة",
        topicSlug: "noon-sakinah", counts: "No ghunnah",
        explainEn: `${letter} is one of the two complete-merging letters (ل، ر). Merge cleanly with zero nasalization.`,
        explainFr: `${letter} est l'une des deux lettres (ل، ر) d'Idghâm complet sans Ghunnah.`,
        explainAr: `الحرف (${letter}) من حرفي الإدغام الكامل (ل، ر)، فتُدغم النون أو التنوين بلا غنة.`,
        exampleArabic: "وَيْلٌ لِكُلِّ هُمَزَةٍ لُمَزَةٍ", surahRef: "Al-Humazah 104:1", globalAyah: 6180,
      };
    }
    if (letter === "ب") {
      return {
        ruleEn: "Iqlab (Transform to Concealed Meem)", ruleFr: "Iqlâb (Transformation en Mîm)", ruleAr: "إقلاب",
        topicSlug: "noon-sakinah", counts: "2 harakat ghunnah",
        explainEn: "Before Baa (ب), Noon/Tanween transforms into a soft Meem held for 2 counts of ghunnah.",
        explainFr: "Devant Bâ (ب), le Nûn/Tanwîn devient un Mîm doux tenu 2 temps.",
        explainAr: "عند الباء (ب) تُقلب النون الساكنة أو التنوين ميماً مخفاة بغنة حركتين.",
        exampleArabic: "كَلَّا ۖ لَيُنْبَذَنَّ فِي الْحُطَمَةِ", surahRef: "Al-Humazah 104:4", globalAyah: 6183,
      };
    }
    return {
      ruleEn: "Ikhfa Haqiqi (Concealing with Ghunnah)", ruleFr: "Ikhfâ Haqîqî (Dissimulation)", ruleAr: "إخفاء حقيقي",
      topicSlug: "noon-sakinah", counts: "2 harakat ghunnah",
      explainEn: `${letter} is one of the 15 Ikhfa letters. Prepare your mouth for ${letter} while holding a 2-count nasal ghunnah.`,
      explainFr: `${letter} est une lettre d'Ikhfâ. Préparez la bouche pour ${letter} en tenant 2 temps de Ghunnah.`,
      explainAr: `الحرف (${letter}) من حروف الإخفاء الـ 15، فتُخفى النون أو التنوين عنده بغنة حركتين.`,
      exampleArabic: "مِنْ شَرِّ مَا خَلَقَ", surahRef: "Al-Falaq 113:2", globalAyah: 6227,
    };
  }

  if (trigger === "meem-sakinah") {
    if (letter === "ب") {
      return {
        ruleEn: "Ikhfa Shafawi (Labial Concealing)", ruleFr: "Ikhfâ Shafawî", ruleAr: "إخفاء شفوي",
        topicSlug: "meem-sakinah", counts: "2 harakat ghunnah",
        explainEn: "Meem Sakinah + Baa (ب): conceal the Meem lightly between the lips with 2 counts of ghunnah.",
        explainFr: "Mîm Sâkinah + Bâ (ب) : dissimulez le Mîm avec 2 temps de Ghunnah.",
        explainAr: "الميم الساكنة قبل الباء حكمها إخفاء شفوي بغنة حركتين.",
        exampleArabic: "تَرْمِيهِمْ بِحِجَارَةٍ مِنْ سِجِّيلٍ", surahRef: "Al-Fil 105:4", globalAyah: 6192,
      };
    }
    if (letter === "م") {
      return {
        ruleEn: "Idgham Mithlayn Saghir (Meem Merge)", ruleFr: "Idghâm Mithlayn", ruleAr: "إدغام مثلين صغير",
        topicSlug: "meem-sakinah", counts: "2 harakat ghunnah",
        explainEn: "Two Meems meet (مْ + م): merge them into one emphasized Meem with 2 counts of ghunnah.",
        explainFr: "Deux Mîm se rencontrent : fusionnez-les avec 2 temps de Ghunnah.",
        explainAr: "التقت ميمان أولاهما ساكنة، فتُدغمان في ميم واحدة مشددة بغنة حركتين.",
        exampleArabic: "الَّذِي أَطْعَمَهُمْ مِنْ جُوعٍ", surahRef: "Quraysh 106:4", globalAyah: 6197,
      };
    }
    return {
      ruleEn: "Izhar Shafawi (Clear Labial Meem)", ruleFr: "Izhâr Shafawî (Clair)", ruleAr: "إظهار شفوي",
      topicSlug: "meem-sakinah", counts: "No extra ghunnah",
      explainEn: `Meem Sakinah + ${letter}: pronounce Meem clearly with closed lips and move cleanly into ${letter}.`,
      explainFr: `Mîm Sâkinah + ${letter} : prononcez le Mîm nettement sans prolonger la Ghunnah.`,
      explainAr: `الميم الساكنة قبل (${letter}) تُظهر إظهاراً شفوياً واضحاً.`,
      exampleArabic: "أَلَمْ تَرَ كَيْفَ فَعَلَ رَبُّكَ", surahRef: "Al-Fil 105:1", globalAyah: 6189,
    };
  }

  if (trigger === "madd-alif") {
    if (letter === "ء") {
      return {
        ruleEn: "Madd Muttasil / Munfasil", ruleFr: "Madd Muttasil / Munfasil", ruleAr: "مد بسبب الهمز (متصل / منفصل)",
        topicSlug: "madd", counts: "4–5 harakat",
        explainEn: "When Hamzah (ء) follows a Madd letter, elongate 4–5 counts (Muttasil in one word, Munfasil across two).",
        explainFr: "Quand la Hamzah suit une lettre de Madd, on prolonge 4 à 5 temps.",
        explainAr: "عندما تأتي الهمزة بعد حرف المد نمد 4 أو 5 حركات (متصلاً أو منفصلاً).",
        exampleArabic: "إِذَا جَاءَ نَصْرُ اللَّهِ وَالْفَتْحُ", surahRef: "An-Nasr 110:1", globalAyah: 6214,
      };
    }
    if (letter === "ل") {
      return {
        ruleEn: "Madd Lazim (if doubled) / Tabii (otherwise)", ruleFr: "Madd Lâzim (si doublé) / Tabî'î", ruleAr: "مد لازم (مع الشدة) أو طبيعي",
        topicSlug: "madd", counts: "6 or 2 harakat",
        explainEn: "If a Shaddah sits on Laam right after Alif (الضَّالِّينَ), hold 6 counts; otherwise hold 2 counts.",
        explainFr: "Avec une Shaddah sur Lâm après Alif (الضَّالِّينَ), on tient 6 temps ; sinon 2 temps.",
        explainAr: "إذا جاءت اللام مشددة بعد الألف (الضَّالِّينَ) يُمد 6 حركات، وإلا فحركتان.",
        exampleArabic: "غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ", surahRef: "Al-Fatihah 1:7", globalAyah: 7,
      };
    }
    return {
      ruleEn: "Madd Tabii (Natural Elongation)", ruleFr: "Madd Tabî'î (Naturel)", ruleAr: "مد طبيعي",
      topicSlug: "madd", counts: "2 harakat",
      explainEn: `Alif followed by an ordinary vowelled ${letter} keeps its balanced natural length of 2 harakat.`,
      explainFr: `Suivi d'une lettre ordinaire (${letter}), le Madd reste naturel : 2 temps.`,
      explainAr: `حرف المد متبوعاً بحرف (${letter}) متحرك يُمد مداً طبيعياً بمقدار حركتين.`,
      exampleArabic: "مَالِكِ يَوْمِ الدِّينِ", surahRef: "Al-Fatihah 1:4", globalAyah: 4,
    };
  }

  // qalqalah-stop
  if (QALQ.has(letter)) {
    return {
      ruleEn: "Qalqalah Kubra (Echoing Bounce)", ruleFr: "Qalqalah Kubrâ (Rebond)", ruleAr: "قلقلة كبرى عند الوقف",
      topicSlug: "qalqalah", counts: "Crisp bounce",
      explainEn: `${letter} is one of قُطْبُ جَدٍّ (ق ط ب ج د). Stopping on it gives a clear, vowel-free echo!`,
      explainFr: `${letter} appartient à قُطْبُ جَدٍّ : l'arrêt produit un rebond clair sans ajouter de voyelle.`,
      explainAr: `الحرف (${letter}) من حروف (قطب جد)، فيُقلقل قلقلة كبرى واضحة عند الوقف.`,
      exampleArabic: "قُلْ هُوَ اللَّهُ أَحَدٌ", surahRef: "Al-Ikhlas 112:1", globalAyah: 6222,
    };
  }
  return {
    ruleEn: "Clean Stop — No Qalqalah", ruleFr: "Arrêt net — Pas de Qalqalah", ruleAr: "وقف بالسكون بدون قلقلة",
    topicSlug: "qalqalah", counts: "Steady stop",
    explainEn: `${letter} is not in قُطْبُ جَدٍّ, so stop cleanly on a steady sukoon without bouncing.`,
    explainFr: `${letter} ne fait pas partie de قُطْبُ جَدٍّ : arrêtez-vous calmement sans rebond.`,
    explainAr: `الحرف (${letter}) ليس من حروف القلقلة، فنقف عليه بسكون ثابت دون اضطراب.`,
    exampleArabic: "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", surahRef: "Al-Fatihah 1:2", globalAyah: 2,
  };
}

// ───────────────────────── Avatars, Empire & Adventure Definitions ─────────────────────────

export const QG_AVATARS = [
  { id: "lantern", nameEn: "Emerald Lantern", nameFr: "Lanterne Émeraude", nameAr: "فانوس الزمرد", minXp: 0, bg: "#0F4C3A", accent: "#E2B54A" },
  { id: "compass", nameEn: "Golden Compass", nameFr: "Boussole Dorée", nameAr: "البوصلة الذهبية", minXp: 0, bg: "#0D9488", accent: "#FDE68A" },
  { id: "quill", nameEn: "Calligrapher Quill", nameFr: "Plume du Calligraphe", nameAr: "قلم الخطاط", minXp: 150, bg: "#2563EB", accent: "#FBBF24" },
  { id: "astrolabe", nameEn: "Star Astrolabe", nameFr: "Astrolabe Étoilé", nameAr: "الإسطرلاب النجمي", minXp: 350, bg: "#7C3AED", accent: "#F5D0FE" },
  { id: "olive", nameEn: "Olive Scholar", nameFr: "Rameau d'Olivier", nameAr: "غصن الزيتون", minXp: 600, bg: "#15803D", accent: "#FEF08A" },
  { id: "falcon", nameEn: "Oasis Falcon", nameFr: "Faucon de l'Oasis", nameAr: "صقر الواحة", minXp: 900, bg: "#EA580C", accent: "#FEF3C7" },
  { id: "scroll", nameEn: "Illuminated Scroll", nameFr: "Manuscrit Enluminé", nameAr: "المخطوطة المذهّبة", minXp: 1300, bg: "#B45309", accent: "#FEF9C3" },
  { id: "crescent", nameEn: "Turquoise Star", nameFr: "Étoile Turquoise", nameAr: "نجمة الفيروز", minXp: 1800, bg: "#0F766E", accent: "#E2B54A" },
];

export const EMPIRE_BUILDINGS = [
  { id: "library", nameEn: "House of Wisdom", nameFr: "Maison de la Sagesse", nameAr: "بيت الحكمة", descEn: "Stores your Tajweed rules & unlocks bonus scrolls.", descFr: "Conserve vos règles et offre des parchemins.", descAr: "يحفظ قواعد التجويد ويمنحك مخطوطات إضافية.", baseCost: { scrolls: 20, gold: 30, gems: 0 }, maxLevel: 5, color: "#0F4C3A" },
  { id: "garden", nameEn: "Garden of Reflection", nameFr: "Jardin de Méditation", nameAr: "حديقة التدبر", descEn: "Grows with every Morajaa revision you complete.", descFr: "Fleurit à chaque révision Morajaa accomplie.", descAr: "تزدهر مع كل جلسة مراجعة تُكملها.", baseCost: { scrolls: 15, gold: 25, gems: 0 }, maxLevel: 5, color: "#0D9488" },
  { id: "courtyard", nameEn: "Recitation Courtyard", nameFr: "Cour de Récitation", nameAr: "فناء التلاوة", descEn: "Celebrates Hifz milestones and daily consistency.", descFr: "Célèbre vos étapes de Hifz et votre constance.", descAr: "يحتفي بإنجازات الحفظ والاستمرارية اليومية.", baseCost: { scrolls: 25, gold: 40, gems: 5 }, maxLevel: 5, color: "#D99B26" },
  { id: "observatory", nameEn: "Astrolabe Observatory", nameFr: "Observatoire Astrolabe", nameAr: "مرصد الإسطرلاب", descEn: "Guides Madd timing and crisp articulation.", descFr: "Affine la mesure du Madd et l'articulation.", descAr: "يعين على ضبط مقادير المدود والمخارج.", baseCost: { scrolls: 30, gold: 45, gems: 8 }, maxLevel: 5, color: "#2563EB" },
  { id: "calligraphy", nameEn: "Calligraphy Atelier", nameFr: "Atelier de Calligraphie", nameAr: "مرسم الخط العربي", descEn: "Honors Arabic letter mastery and clean writing.", descFr: "Valorise la maîtrise des lettres arabes.", descAr: "يحتفي بإتقان الحروف العربية ورسم المصحف.", baseCost: { scrolls: 20, gold: 35, gems: 4 }, maxLevel: 5, color: "#7C3AED" },
  { id: "fountain", nameEn: "Emerald Fountain", nameFr: "Fontaine Émeraude", nameAr: "نافورة الزمرد", descEn: "Shared hub uniting classroom team challenges.", descFr: "Point de rencontre des défis collectifs.", descAr: "ساحة تجمع تحديات الفصل والعمل الجماعي.", baseCost: { scrolls: 35, gold: 50, gems: 10 }, maxLevel: 5, color: "#EA580C" },
];

export const EMPIRE_DECORATIONS = [
  { id: "palm-grove", nameEn: "Oasis Palm Grove", nameFr: "Palmeraie", nameAr: "بستان النخيل", costGems: 6 },
  { id: "lantern-arch", nameEn: "Golden Lantern Arch", nameFr: "Arche aux Lanternes", nameAr: "قوس الفوانيس الذهبي", costGems: 10 },
  { id: "tile-mosaic", nameEn: "Turquoise Star Mosaic", nameFr: "Mosaïque Turquoise", nameAr: "فسيفساء النجمة الفيروزية", costGems: 12 },
  { id: "book-pavilion", nameEn: "Reading Pavilion", nameFr: "Pavillon de Lecture", nameAr: "جناح القراءة", costGems: 16 },
];

export const ADVENTURE_REALMS = [
  { stage: 1, topicSlug: "makharij", mode: "tajweed", titleEn: "Valley of Letters", titleFr: "Vallée des Lettres", titleAr: "وادي الحروف", missionEn: "Master articulation points & clear sounds", missionFr: "Maîtriser les points d'articulation", missionAr: "أتقن مخارج الحروف وأصواتها الواضحة", color: "#2563EB" },
  { stage: 2, topicSlug: "noon-sakinah", mode: "tajweed", titleEn: "Bridge of Noon & Meem", titleFr: "Pont du Nûn et du Mîm", titleAr: "جسر النون والميم", missionEn: "Cross the four Noon Sakinah & three Meem gates", missionFr: "Franchir les portes du Nûn et du Mîm Sâkinah", missionAr: "اعبر بوابات أحكام النون والميم الساكنتين", color: "#0F4C3A" },
  { stage: 3, topicSlug: "madd", mode: "tajweed", titleEn: "Peaks of Madd", titleFr: "Sommets du Madd", titleAr: "قمم المدود", missionEn: "Balance 2, 4, 5, and 6-count elongations", missionFr: "Équilibrer les prolongations de 2 à 6 temps", missionAr: "اضبط مقادير المد الطبيعي والفرعي واللازم", color: "#0D9488" },
  { stage: 4, topicSlug: "qalqalah", mode: "tajweed", titleEn: "Citadel of Qalqalah", titleFr: "Citadelle de la Qalqalah", titleAr: "قلعة القلقلة", missionEn: "Distinguish Sughra and Kubra bounces", missionFr: "Distinguer Qalqalah Sughrâ et Kubrâ", missionAr: "ميّز بدقة بين القلقلة الصغرى والكبرى", color: "#7C3AED" },
  { stage: 5, topicSlug: "hifz-retention", mode: "hifz", titleEn: "Oasis of Hifz", titleFr: "Oasis du Hifz", titleAr: "واحة الحفظ", missionEn: "Complete missing words & continue your memorized Ayahs", missionFr: "Compléter les mots cachés de vos versets mémorisés", missionAr: "أكمل الآيات والكلمات المفقودة من محفوظاتك", color: "#D99B26" },
  { stage: 6, topicSlug: "morajaa-fluency", mode: "morajaa", titleEn: "Sanctuary of Juz 30", titleFr: "Sanctuaire du Juz 30", titleAr: "واحة جزء عمّ", missionEn: "Final revision quest uniting Tajweed & Morajaa", missionFr: "Quête finale alliant Tajwid et Morajaa", missionAr: "رحلة المراجعة الكبرى التي تجمع التجويد والتثبيت", color: "#EA580C" },
];
