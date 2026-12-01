import { eq } from "drizzle-orm";
import { db } from "@/db";
import { quranSurahCache } from "@/db/schema";
import { surahs } from "@/lib/quran";
import { getSurahMeta } from "@/lib/surah-index";

export const dynamic = "force-dynamic";

const skeleton = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/\s+/g, " ")
    .trim();

function stripBismillah(text: string, surah: number, ayah: number) {
  if (ayah !== 1 || surah === 1 || surah === 9) return text;
  const words = text.split(/\s+/);
  if (skeleton(words.slice(0, 4).join(" ")) === "بسم الله الرحمن الرحيم") {
    return words.slice(4).join(" ");
  }
  return text;
}

/**
 * Returns verified Surah text (1–114).
 * Uses bundled Juz 30 + Al-Fatihah immediately, checks PostgreSQL cache next,
 * and fetches & caches any remaining Surah from Tanzil quran-simple + Saheeh International.
 */
export async function GET(request: Request) {
  const num = Number(new URL(request.url).searchParams.get("n") || 1);
  if (!Number.isInteger(num) || num < 1 || num > 114) {
    return Response.json({ error: "Choose a Surah between 1 and 114." }, { status: 400 });
  }

  // 1. Offline bundled Surah (1 and 78..114)
  const local = surahs.find((s) => s.number === num);
  if (local) {
    return Response.json({ surah: local, source: "bundled" });
  }

  const meta = getSurahMeta(num);

  // 2. PostgreSQL verified cache
  const [cached] = await db
    .select()
    .from(quranSurahCache)
    .where(eq(quranSurahCache.surahNumber, num))
    .limit(1);

  if (cached) {
    return Response.json({
      surah: {
        number: meta.number,
        name: meta.name,
        arabicName: meta.arabicName,
        meaning: meta.meaning,
        revelation: meta.revelation,
        page: cached.page,
        difficulty: meta.ayahCount > 100 ? 5 : meta.ayahCount > 45 ? 4 : 3,
        description: `${meta.revelation} Surah · ${meta.ayahCount} Ayahs`,
        ayahs: cached.verses.map(([arabic, translation], i) => ({
          number: i + 1,
          arabic,
          translation,
          globalNumber: meta.firstGlobalAyah + i,
        })),
      },
      source: "cache",
    });
  }

  // 3. Verified upstream Tanzil quran-simple + en.sahih
  try {
    const res = await fetch(
      `https://api.alquran.cloud/v1/surah/${num}/editions/quran-simple,en.sahih`,
      { signal: AbortSignal.timeout(15000) },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as {
      data?: [
        { ayahs: { text: string; numberInSurah: number; number: number; page: number }[] },
        { ayahs: { text: string }[] },
      ];
    };
    const ar = payload.data?.[0]?.ayahs;
    const en = payload.data?.[1]?.ayahs;
    if (!ar || !en || ar.length !== meta.ayahCount) {
      throw new Error("Ayah count verification mismatch");
    }

    const verses: [string, string][] = ar.map((a, idx) => [
      stripBismillah(a.text.replace(/\uFEFF/g, "").replace(/\s+/g, " ").trim(), num, a.numberInSurah),
      (en[idx]?.text ?? "").replace(/\uFEFF/g, "").replace(/\s+/g, " ").trim(),
    ]);
    const page = ar[0]?.page ?? meta.page;

    await db
      .insert(quranSurahCache)
      .values({
        surahNumber: num,
        name: meta.name,
        arabicName: meta.arabicName,
        meaning: meta.meaning,
        revelation: meta.revelation,
        page,
        firstGlobalAyah: meta.firstGlobalAyah,
        verses,
      })
      .onConflictDoNothing();

    return Response.json({
      surah: {
        number: meta.number,
        name: meta.name,
        arabicName: meta.arabicName,
        meaning: meta.meaning,
        revelation: meta.revelation,
        page,
        difficulty: meta.ayahCount > 100 ? 5 : meta.ayahCount > 45 ? 4 : 3,
        description: `${meta.revelation} Surah · ${meta.ayahCount} Ayahs`,
        ayahs: verses.map(([arabic, translation], i) => ({
          number: i + 1,
          arabic,
          translation,
          globalNumber: meta.firstGlobalAyah + i,
        })),
      },
      source: "verified-fetch",
    });
  } catch (err) {
    console.error(`Failed loading Surah ${num}:`, err);
    return Response.json(
      { error: "Could not load this Surah right now. The 38 bundled Surahs remain available offline." },
      { status: 503 },
    );
  }
}
