// Verified metadata for all 114 Surahs of the Noble Quran (Hafs / Madani count: 6,236 ayahs).
// [number, arabicName, name, meaning, revelation, ayahCount, page]
export type SurahMeta = {
  number: number;
  arabicName: string;
  name: string;
  meaning: string;
  revelation: "Meccan" | "Medinan";
  ayahCount: number;
  page: number;
  firstGlobalAyah: number;
};

const RAW_SURAHS: [number, string, string, string, "Meccan" | "Medinan", number, number][] = [
  [1, "الفاتحة", "Al-Fatihah", "The Opening", "Meccan", 7, 1],
  [2, "البقرة", "Al-Baqarah", "The Cow", "Medinan", 286, 2],
  [3, "آل عمران", "Ali 'Imran", "Family of Imran", "Medinan", 200, 50],
  [4, "النساء", "An-Nisa", "The Women", "Medinan", 176, 77],
  [5, "المائدة", "Al-Ma'idah", "The Table Spread", "Medinan", 120, 106],
  [6, "الأنعام", "Al-An'am", "The Cattle", "Meccan", 165, 128],
  [7, "الأعراف", "Al-A'raf", "The Heights", "Meccan", 206, 151],
  [8, "الأنفال", "Al-Anfal", "The Spoils of War", "Medinan", 75, 177],
  [9, "التوبة", "At-Tawbah", "The Repentance", "Medinan", 129, 187],
  [10, "يونس", "Yunus", "Jonah", "Meccan", 109, 208],
  [11, "هود", "Hud", "Hud", "Meccan", 123, 221],
  [12, "يوسف", "Yusuf", "Joseph", "Meccan", 111, 235],
  [13, "الرعد", "Ar-Ra'd", "The Thunder", "Medinan", 43, 249],
  [14, "إبراهيم", "Ibrahim", "Abraham", "Meccan", 52, 255],
  [15, "الحجر", "Al-Hijr", "The Rocky Tract", "Meccan", 99, 262],
  [16, "النحل", "An-Nahl", "The Bee", "Meccan", 128, 267],
  [17, "الإسراء", "Al-Isra", "The Night Journey", "Meccan", 111, 282],
  [18, "الكهف", "Al-Kahf", "The Cave", "Meccan", 110, 293],
  [19, "مريم", "Maryam", "Mary", "Meccan", 98, 305],
  [20, "طه", "Taha", "Ta-Ha", "Meccan", 135, 312],
  [21, "الأنبياء", "Al-Anbya", "The Prophets", "Meccan", 112, 322],
  [22, "الحج", "Al-Hajj", "The Pilgrimage", "Medinan", 78, 332],
  [23, "المؤمنون", "Al-Mu'minun", "The Believers", "Meccan", 118, 342],
  [24, "النور", "An-Nur", "The Light", "Medinan", 64, 350],
  [25, "الفرقان", "Al-Furqan", "The Criterion", "Meccan", 77, 359],
  [26, "الشعراء", "Ash-Shu'ara", "The Poets", "Meccan", 227, 367],
  [27, "النمل", "An-Naml", "The Ant", "Meccan", 93, 377],
  [28, "القصص", "Al-Qasas", "The Stories", "Meccan", 88, 385],
  [29, "العنكبوت", "Al-'Ankabut", "The Spider", "Meccan", 69, 396],
  [30, "الروم", "Ar-Rum", "The Romans", "Meccan", 60, 404],
  [31, "لقمان", "Luqman", "Luqman", "Meccan", 34, 411],
  [32, "السجدة", "As-Sajdah", "The Prostration", "Meccan", 30, 415],
  [33, "الأحزاب", "Al-Ahzab", "The Combined Forces", "Medinan", 73, 418],
  [34, "سبأ", "Saba", "Sheba", "Meccan", 54, 428],
  [35, "فاطر", "Fatir", "Originator", "Meccan", 45, 434],
  [36, "يس", "Ya-Sin", "Ya Sin", "Meccan", 83, 440],
  [37, "الصافات", "As-Saffat", "Those Who Set the Ranks", "Meccan", 182, 446],
  [38, "ص", "Sad", "The Letter Sad", "Meccan", 88, 453],
  [39, "الزمر", "Az-Zumar", "The Troops", "Meccan", 75, 458],
  [40, "غافر", "Ghafir", "The Forgiver", "Meccan", 85, 467],
  [41, "فصلت", "Fussilat", "Explained in Detail", "Meccan", 54, 477],
  [42, "الشورى", "Ash-Shuraa", "The Consultation", "Meccan", 53, 483],
  [43, "الزخرف", "Az-Zukhruf", "The Ornaments of Gold", "Meccan", 89, 489],
  [44, "الدخان", "Ad-Dukhan", "The Smoke", "Meccan", 59, 496],
  [45, "الجاثية", "Al-Jathiyah", "The Crouching", "Meccan", 37, 499],
  [46, "الأحقاف", "Al-Ahqaf", "The Wind-Curved Sandhills", "Meccan", 35, 502],
  [47, "محمد", "Muhammad", "Muhammad", "Medinan", 38, 507],
  [48, "الفتح", "Al-Fath", "The Victory", "Medinan", 29, 511],
  [49, "الحجرات", "Al-Hujurat", "The Rooms", "Medinan", 18, 515],
  [50, "ق", "Qaf", "The Letter Qaf", "Meccan", 45, 518],
  [51, "الذاريات", "Adh-Dhariyat", "The Winnowing Winds", "Meccan", 60, 520],
  [52, "الطور", "At-Tur", "The Mount", "Meccan", 49, 523],
  [53, "النجم", "An-Najm", "The Star", "Meccan", 62, 526],
  [54, "القمر", "Al-Qamar", "The Moon", "Meccan", 55, 528],
  [55, "الرحمن", "Ar-Rahman", "The Beneficent", "Medinan", 78, 531],
  [56, "الواقعة", "Al-Waqi'ah", "The Inevitable", "Meccan", 96, 534],
  [57, "الحديد", "Al-Hadid", "The Iron", "Medinan", 29, 537],
  [58, "المجادلة", "Al-Mujadila", "The Pleading Woman", "Medinan", 22, 542],
  [59, "الحشر", "Al-Hashr", "The Exile", "Medinan", 24, 545],
  [60, "الممتحنة", "Al-Mumtahanah", "She That Is to Be Examined", "Medinan", 13, 549],
  [61, "الصف", "As-Saf", "The Ranks", "Medinan", 14, 551],
  [62, "الجمعة", "Al-Jumu'ah", "The Congregation, Friday", "Medinan", 11, 553],
  [63, "المنافقون", "Al-Munafiqun", "The Hypocrites", "Medinan", 11, 554],
  [64, "التغابن", "At-Taghabun", "The Mutual Disillusion", "Medinan", 18, 556],
  [65, "الطلاق", "At-Talaq", "The Divorce", "Medinan", 12, 558],
  [66, "التحريم", "At-Tahrim", "The Prohibition", "Medinan", 12, 560],
  [67, "الملك", "Al-Mulk", "The Sovereignty", "Meccan", 30, 562],
  [68, "القلم", "Al-Qalam", "The Pen", "Meccan", 52, 564],
  [69, "الحاقة", "Al-Haqqah", "The Reality", "Meccan", 52, 566],
  [70, "المعارج", "Al-Ma'arij", "The Ascending Stairways", "Meccan", 44, 568],
  [71, "نوح", "Nuh", "Noah", "Meccan", 28, 570],
  [72, "الجن", "Al-Jinn", "The Jinn", "Meccan", 28, 572],
  [73, "المزمل", "Al-Muzzammil", "The Enshrouded One", "Meccan", 20, 574],
  [74, "المدثر", "Al-Muddaththir", "The Cloaked One", "Meccan", 56, 575],
  [75, "القيامة", "Al-Qiyamah", "The Resurrection", "Meccan", 40, 577],
  [76, "الإنسان", "Al-Insan", "The Man", "Medinan", 31, 578],
  [77, "المرسلات", "Al-Mursalat", "The Emissaries", "Meccan", 50, 580],
  [78, "النبأ", "An-Naba", "The Great News", "Meccan", 40, 582],
  [79, "النازعات", "An-Nazi'at", "Those Who Pull Out", "Meccan", 46, 583],
  [80, "عبس", "'Abasa", "He Frowned", "Meccan", 42, 585],
  [81, "التكوير", "At-Takwir", "The Folding Up", "Meccan", 29, 586],
  [82, "الانفطار", "Al-Infitar", "The Cleaving", "Meccan", 19, 587],
  [83, "المطففين", "Al-Mutaffifin", "Those Who Give Less", "Meccan", 36, 587],
  [84, "الانشقاق", "Al-Inshiqaq", "The Splitting Open", "Meccan", 25, 589],
  [85, "البروج", "Al-Buruj", "The Great Stars", "Meccan", 22, 590],
  [86, "الطارق", "At-Tariq", "The Night Comer", "Meccan", 17, 591],
  [87, "الأعلى", "Al-A'la", "The Most High", "Meccan", 19, 591],
  [88, "الغاشية", "Al-Ghashiyah", "The Overwhelming", "Meccan", 26, 592],
  [89, "الفجر", "Al-Fajr", "The Dawn", "Meccan", 30, 593],
  [90, "البلد", "Al-Balad", "The City", "Meccan", 20, 594],
  [91, "الشمس", "Ash-Shams", "The Sun", "Meccan", 15, 595],
  [92, "الليل", "Al-Layl", "The Night", "Meccan", 21, 595],
  [93, "الضحى", "Ad-Duha", "The Morning Brightness", "Meccan", 11, 596],
  [94, "الشرح", "Ash-Sharh", "The Relief", "Meccan", 8, 596],
  [95, "التين", "At-Tin", "The Fig", "Meccan", 8, 597],
  [96, "العلق", "Al-'Alaq", "The Clinging Clot", "Meccan", 19, 597],
  [97, "القدر", "Al-Qadr", "The Night of Decree", "Meccan", 5, 598],
  [98, "البينة", "Al-Bayyinah", "The Clear Proof", "Medinan", 8, 598],
  [99, "الزلزلة", "Az-Zalzalah", "The Earthquake", "Medinan", 8, 599],
  [100, "العاديات", "Al-'Adiyat", "The Chargers", "Meccan", 11, 599],
  [101, "القارعة", "Al-Qari'ah", "The Striking Calamity", "Meccan", 11, 600],
  [102, "التكاثر", "At-Takathur", "Competing for More", "Meccan", 8, 600],
  [103, "العصر", "Al-'Asr", "The Declining Day", "Meccan", 3, 601],
  [104, "الهمزة", "Al-Humazah", "The Slanderer", "Meccan", 9, 601],
  [105, "الفيل", "Al-Fil", "The Elephant", "Meccan", 5, 601],
  [106, "قريش", "Quraysh", "The Quraysh", "Meccan", 4, 602],
  [107, "الماعون", "Al-Ma'un", "Small Kindnesses", "Meccan", 7, 602],
  [108, "الكوثر", "Al-Kawthar", "The Abundance", "Meccan", 3, 602],
  [109, "الكافرون", "Al-Kafirun", "The Disbelievers", "Meccan", 6, 603],
  [110, "النصر", "An-Nasr", "Divine Support", "Medinan", 3, 603],
  [111, "المسد", "Al-Masad", "The Palm Fiber", "Meccan", 5, 603],
  [112, "الإخلاص", "Al-Ikhlas", "Sincerity", "Meccan", 4, 604],
  [113, "الفلق", "Al-Falaq", "The Daybreak", "Meccan", 5, 604],
  [114, "الناس", "An-Nas", "Mankind", "Meccan", 6, 604],
];

let running = 1;
export const ALL_SURAHS: SurahMeta[] = RAW_SURAHS.map(([number, arabicName, name, meaning, revelation, ayahCount, page]) => {
  const entry: SurahMeta = { number, arabicName, name, meaning, revelation, ayahCount, page, firstGlobalAyah: running };
  running += ayahCount;
  return entry;
});

export function getSurahMeta(numberOrName: number | string): SurahMeta {
  if (typeof numberOrName === "number") {
    return ALL_SURAHS.find((s) => s.number === numberOrName) ?? ALL_SURAHS[0];
  }
  const q = numberOrName.trim().toLowerCase();
  return (
    ALL_SURAHS.find((s) => s.name.toLowerCase() === q || s.arabicName === numberOrName.trim()) ??
    ALL_SURAHS[0]
  );
}
