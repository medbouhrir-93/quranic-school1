/**
 * Rendu bilingue des textes de Tajwid — une seule source pour les deux banques.
 *
 * Deux défauts signalés par le client en recette (2026-11-25), corrigés ici une
 * fois pour toutes, banque adulte **et** banque enfant :
 *
 *   - des mots latins dans une phrase arabe : « استمع إلى Al-Ikhlas 4 » ;
 *   - des chiffres occidentaux dans un texte arabe : « 2 حركات » ;
 *   - une lettre nue au milieu d'une phrase française : « sur ن dans … ».
 *
 * Règles appliquées, sans exception :
 *   - un texte arabe ne contient que de l'arabe (nom de sourate arabe, chiffres
 *     arabo-indiens, formes correctes comme حركتان) ;
 *   - un texte français nomme la lettre (nūn, mīm…), il ne laisse pas un glyphe
 *     isolé au milieu de la phrase.
 */

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

/** 4 → « ٤ ». */
export function arNum(value: number): string {
  return String(value)
    .split("")
    .map((char) => (/\d/.test(char) ? AR_DIGITS[Number(char)] : char))
    .join("");
}

/** « حركتان » plutôt que « 2 حركات » : c'est la forme correcte en arabe. */
export function arMora(value: number): string {
  if (value === 1) return "حركة واحدة";
  if (value === 2) return "حركتان";
  return `${arNum(value)} حركات`;
}

/** « 2 temps » — jamais « 1 temps**s** ». */
export function frMora(value: number): string {
  return value === 1 ? "1 temps" : `${value} temps`;
}

/** Nom latin des lettres rencontrées par les deux banques. */
const LETTER_FR: Record<string, string> = {
  "ء": "hamza", "أ": "alif", "إ": "alif", "ؤ": "wāw", "ئ": "yāʾ",
  "ا": "alif", "ب": "bāʾ", "ت": "tāʾ", "ث": "thāʾ", "ج": "jīm", "ح": "ḥāʾ",
  "خ": "khāʾ", "د": "dāl", "ذ": "dhāl", "ر": "rāʾ", "ز": "zāy", "س": "sīn",
  "ش": "shīn", "ص": "ṣād", "ض": "ḍād", "ط": "ṭāʾ", "ظ": "ẓāʾ", "ع": "'ayn",
  "غ": "ghayn", "ف": "fāʾ", "ق": "qāf", "ك": "kāf", "ل": "lām", "م": "mīm",
  "ن": "nūn", "ه": "hāʾ", "و": "wāw", "ي": "yāʾ", "ى": "alif maqṣūrah", "ة": "tāʾ marbūṭah",
};

/** Nom arabe défini : « النون » et non un glyphe nu dans la phrase arabe. */
const LETTER_AR: Record<string, string> = {
  "ء": "الهمزة", "أ": "الألف", "إ": "الألف", "ؤ": "الواو", "ئ": "الياء",
  "ا": "الألف", "ب": "الباء", "ت": "التاء", "ث": "الثاء", "ج": "الجيم", "ح": "الحاء",
  "خ": "الخاء", "د": "الدال", "ذ": "الذال", "ر": "الراء", "ز": "الزاي", "س": "السين",
  "ش": "الشين", "ص": "الصاد", "ض": "الضاد", "ط": "الطاء", "ظ": "الظاء", "ع": "العين",
  "غ": "الغين", "ف": "الفاء", "ق": "القاف", "ك": "الكاف", "ل": "اللام", "م": "الميم",
  "ن": "النون", "ه": "الهاء", "و": "الواو", "ي": "الياء", "ى": "الألف المقصورة", "ة": "التاء المربوطة",
};

/** « la lettre nūn (ن) ». */
export function frLetter(letter: string): string {
  const name = LETTER_FR[letter.trim()];
  return name ? `la lettre ${name} (${letter})` : `la lettre ${letter}`;
}

/** « النون ». */
export function arLetter(letter: string): string {
  return LETTER_AR[letter.trim()] ?? `حرف ${letter}`;
}

/** « sourate Al-Ikhlas, verset 4 ». */
export function frRef(surahName: string, ayah: number): string {
  return `sourate ${surahName}, verset ${ayah}`;
}

/** « سورة الإخلاص، الآية ٤ ». */
export function arRef(surahArabic: string, ayah: number): string {
  return `سورة ${surahArabic}، الآية ${arNum(ayah)}`;
}
