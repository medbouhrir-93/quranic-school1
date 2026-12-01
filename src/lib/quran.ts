import { quranData } from "@/lib/quran-data";
import { reciterAudioUrl } from "@/lib/reciters";

export type Ayah = {
  number: number;
  arabic: string;
  translation: string;
  globalNumber: number;
};

export type Surah = {
  number: number;
  name: string;
  arabicName: string;
  meaning: string;
  revelation: "Meccan" | "Medinan";
  page: number;
  difficulty: number;
  description: string;
  ayahs: Ayah[];
};

// Display details for each Surah. The Quran text itself lives in quran-data.ts, which is
// generated from published sources by scripts/generate-quran.mjs and is never typed by hand.
// [name, Arabic name, meaning, difficulty 1–5, description]
const details: Record<number, [string, string, string, number, string]> = {
  1: ["Al-Fatihah", "الفاتحة", "The Opening", 2, "The seven oft-repeated verses: praise, mercy, worship and guidance."],
  78: ["An-Naba", "النبأ", "The Great News", 4, "The great news of the Day of Decision, signs in creation and the reward of the mindful."],
  79: ["An-Nazi'at", "النازعات", "Those Who Pull Out", 5, "Oaths by the angels, the story of Musa and Pharaoh, and the certainty of the Hour."],
  80: ["'Abasa", "عبس", "He Frowned", 4, "Honouring the sincere seeker, then reflection on food, creation and the Day of return."],
  81: ["At-Takwir", "التكوير", "The Folding Up", 4, "Vivid scenes of the Last Day and the truth of the revelation."],
  82: ["Al-Infitar", "الانفطار", "The Cleaving", 3, "The sky splits open; noble recording angels and personal accountability."],
  83: ["Al-Mutaffifin", "المطففين", "Those Who Give Less", 5, "A warning against cheating in measure, and the two contrasting records."],
  84: ["Al-Inshiqaq", "الانشقاق", "The Splitting Open", 4, "Sky and earth obey their Lord, and each person meets their record. Contains a prostration."],
  85: ["Al-Buruj", "البروج", "The Great Stars", 4, "The people of the trench, steadfast faith and the Preserved Tablet."],
  86: ["At-Tariq", "الطارق", "The Night Comer", 3, "The piercing star, the creation of the human being and the decisive word."],
  87: ["Al-A'la", "الأعلى", "The Most High", 3, "Glorify the Most High; success lies in purification, remembrance and prayer."],
  88: ["Al-Ghashiyah", "الغاشية", "The Overwhelming", 3, "Two groups on that Day, and signs in the camel, sky, mountains and earth."],
  89: ["Al-Fajr", "الفجر", "The Dawn", 4, "Oaths by the dawn, the fate of earlier nations and the soul at peace."],
  90: ["Al-Balad", "البلد", "The City", 4, "The steep path: freeing the captive, feeding the hungry, patience and compassion."],
  91: ["Ash-Shams", "الشمس", "The Sun", 3, "Oaths by the sun and the soul; success belongs to the one who purifies it."],
  92: ["Al-Layl", "الليل", "The Night", 3, "Two paths: giving with mindfulness of Allah, or withholding in self-sufficiency."],
  93: ["Ad-Duha", "الضحى", "The Morning Brightness", 2, "Comfort and reassurance, with care for the orphan and the one who asks."],
  94: ["Ash-Sharh", "الشرح", "The Relief", 2, "With hardship comes ease; turn to your Lord with devotion."],
  95: ["At-Tin", "التين", "The Fig", 2, "The human being created in the best form, and the justice of the wisest Judge."],
  96: ["Al-'Alaq", "العلق", "The Clinging Clot", 3, "The first revelation: read in the name of your Lord. Ends with a prostration."],
  97: ["Al-Qadr", "القدر", "The Night of Decree", 2, "The night better than a thousand months, full of peace until dawn."],
  98: ["Al-Bayyinah", "البينة", "The Clear Proof", 4, "The clear proof, sincere worship and the best of creation."],
  99: ["Az-Zalzalah", "الزلزلة", "The Earthquake", 2, "The earth reports its news; every atom's weight of good and evil is seen."],
  100: ["Al-'Adiyat", "العاديات", "The Chargers", 3, "The charging horses, human ingratitude and what the hearts contain."],
  101: ["Al-Qari'ah", "القارعة", "The Striking Calamity", 3, "The Day people are like scattered moths, and the weighing of deeds."],
  102: ["At-Takathur", "التكاثر", "Competing for More", 2, "Rivalry for more distracts until the grave; you will be asked about blessings."],
  103: ["Al-'Asr", "العصر", "The Declining Day", 2, "A concise reminder of time, faith, good action, truth and patience."],
  104: ["Al-Humazah", "الهمزة", "The Slanderer", 4, "A warning against mocking others and trusting in accumulated wealth."],
  105: ["Al-Fil", "الفيل", "The Elephant", 3, "The account of the elephant and a reminder of divine protection."],
  106: ["Quraysh", "قريش", "The Quraysh", 3, "Gratitude for safety and provision, connected to worship of the Lord of the House."],
  107: ["Al-Ma'un", "الماعون", "Small Kindnesses", 4, "Faith made visible through care for orphans, the poor and sincere prayer."],
  108: ["Al-Kawthar", "الكوثر", "The Abundance", 2, "Three short verses of gratitude, prayer and trust."],
  109: ["Al-Kafirun", "الكافرون", "The Disbelievers", 3, "A clear declaration of sincere and uncompromised worship."],
  110: ["An-Nasr", "النصر", "Divine Support", 2, "Victory, gratitude and seeking forgiveness."],
  111: ["Al-Masad", "المسد", "The Palm Fiber", 4, "A five-verse passage requiring careful endings and clear qalqalah."],
  112: ["Al-Ikhlas", "الإخلاص", "Sincerity", 1, "Four verses affirming the absolute oneness of Allah."],
  113: ["Al-Falaq", "الفلق", "The Daybreak", 2, "A prayer for protection from every form of harm."],
  114: ["An-Nas", "الناس", "Mankind", 2, "The final Surah: seeking refuge in Allah, Lord and King of mankind."],
};

/** Used only for Surahs that have text but no hand-written details yet (when more of the Quran is added). */
function estimateDifficulty(verses: [string, string][]) {
  const words = verses.reduce((sum, [arabic]) => sum + arabic.split(" ").length, 0);
  return words < 30 ? 2 : words < 90 ? 3 : words < 260 ? 4 : 5;
}

// Al-Fatihah followed by Juz 30 in Mushaf order (An-Naba 78 → An-Nas 114).
export const surahs: Surah[] = quranData.map((data) => {
  const info = details[data.n];
  return {
    number: data.n,
    name: info?.[0] ?? data.en,
    arabicName: info?.[1] ?? data.en,
    meaning: info?.[2] ?? data.meaning,
    revelation: data.rev,
    page: data.page,
    difficulty: info?.[3] ?? estimateDifficulty(data.verses),
    description: info?.[4] ?? `${data.rev} Surah of ${data.verses.length} ayahs.`,
    ayahs: data.verses.map(([arabic, translation], index) => ({
      number: index + 1,
      arabic,
      translation,
      globalNumber: data.first + index,
    })),
  };
});

export function getSurah(number: number) {
  return surahs.find((surah) => surah.number === number) ?? surahs[0];
}

export function audioUrl(globalAyah: number, reciterId?: string | null) {
  return reciterAudioUrl(reciterId, globalAyah);
}
