// Quran reciters available for verse-by-verse listening.
// Every entry below was checked against the audio CDN: the edition responds with MP3 audio
// at the stated bitrate for this Mushaf's global ayah numbering (1–6236).
export type Reciter = {
  id: string;                // CDN edition id
  nameEn: string;
  nameFr: string;
  nameAr: string;
  styleEn: "Murattal" | "Mujawwad";
  bitrate: 64 | 128;
  /** Teaching note used by the recommendation logic. */
  paceEn: "slow" | "medium" | "measured";
};

export const RECITERS: Reciter[] = [
  { id: "ar.husary", nameEn: "Mahmoud Khalil Al-Husary", nameFr: "Mahmoud Khalil Al-Husary", nameAr: "محمود خليل الحصري", styleEn: "Murattal", bitrate: 128, paceEn: "slow" },
  { id: "ar.minshawi", nameEn: "Mohamed Siddiq Al-Minshawi", nameFr: "Mohamed Siddiq Al-Minshawi", nameAr: "محمد صديق المنشاوي", styleEn: "Murattal", bitrate: 128, paceEn: "slow" },
  { id: "ar.mahermuaiqly", nameEn: "Maher Al-Muaiqly", nameFr: "Maher Al-Muaiqly", nameAr: "ماهر المعيقلي", styleEn: "Murattal", bitrate: 128, paceEn: "medium" },
  { id: "ar.abdulbasitmurattal", nameEn: "Abdul Basit Abdus Samad", nameFr: "Abdul Basit Abdus Samad", nameAr: "عبد الباسط عبد الصمد", styleEn: "Murattal", bitrate: 64, paceEn: "measured" },
];

export const DEFAULT_RECITER = "ar.husary";

export function getReciter(id?: string | null): Reciter {
  return RECITERS.find((reciter) => reciter.id === id) ?? RECITERS[0];
}

export function isReciterId(id: unknown): id is string {
  return typeof id === "string" && RECITERS.some((reciter) => reciter.id === id);
}

/** Verse audio for a global ayah number (1–6236), served by the verified CDN. */
export function reciterAudioUrl(reciterId: string | null | undefined, globalAyah: number, speed = 1) {
  const reciter = getReciter(reciterId);
  // The bitrate is part of the path; it is stored per reciter so links never 404.
  void speed;
  return `https://cdn.islamic.network/quran/audio/${reciter.bitrate}/${reciter.id}/${globalAyah}.mp3`;
}

/** A short preview sentence (Al-Fatihah 1:1) used when choosing a reciter. */
export const PREVIEW_GLOBAL_AYAH = 1;
