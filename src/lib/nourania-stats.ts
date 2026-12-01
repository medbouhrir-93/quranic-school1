// Learning analytics for the Nourania module, worked out from saved results and mastery tallies.
import { SKILLS, findItem, judgeSpeech, type GameType, type Item, type Skill } from "@/lib/nourania";
import type { NouraniaMastery, NouraniaResult } from "@/lib/types";

export type SkillKey = Skill | "pronunciation";
export const SKILL_KEYS: SkillKey[] = [...SKILLS, "pronunciation"];
const time = (value: string | Date) => new Date(value).getTime();

/** Accuracy per skill. `pct` is null until the student has answered something in that skill. */
export function skillMastery(mastery: NouraniaMastery[], studentId: number) {
  const out = Object.fromEntries(SKILL_KEYS.map((key) => [key, { correct: 0, wrong: 0, pct: null as number | null }])) as Record<SkillKey, { correct: number; wrong: number; pct: number | null }>;
  for (const row of mastery) {
    if (row.studentId !== studentId) continue;
    const skill = out[row.skill as Skill];
    if (skill) { skill.correct += row.correct; skill.wrong += row.wrong; }
    out.pronunciation.correct += row.spokenCorrect; out.pronunciation.wrong += row.spokenWrong;
  }
  for (const key of SKILL_KEYS) { const total = out[key].correct + out[key].wrong; out[key].pct = total ? Math.round((out[key].correct / total) * 100) : null; }
  return out;
}

export type WeakItem = { item: Item; wrong: number; correct: number; pct: number; spoken: boolean };
/** Items answered wrongly at least once and still under 75% — the most-missed first. */
export function weakItems(mastery: NouraniaMastery[], studentId: number, limit = 12): WeakItem[] {
  const out: WeakItem[] = [];
  for (const row of mastery) {
    if (row.studentId !== studentId) continue;
    const item = findItem(row.item);
    if (!item) continue;
    for (const [correct, wrong, spoken] of [[row.correct, row.wrong, false], [row.spokenCorrect, row.spokenWrong, true]] as const) {
      const pct = correct + wrong ? Math.round((correct / (correct + wrong)) * 100) : 100;
      if (wrong > 0 && pct < 75) out.push({ item, wrong, correct, pct, spoken });
    }
  }
  return out.sort((a, b) => b.wrong - a.wrong || a.pct - b.pct).slice(0, limit);
}

export type Recommendation = { lessonId: number; gameType: GameType; focus: string[]; skill: SkillKey };
const GAME_FOR: Record<Skill, GameType> = { letters: "sound", harakat: "dragdrop", tanween: "dragdrop", madd: "sound", sukoon: "blank", shaddah: "puzzle" };
/** Revision games chosen from the student's weak items: one per lesson, worst lesson first. */
export function recommendations(mastery: NouraniaMastery[], studentId: number, limit = 3): Recommendation[] {
  const byLesson = new Map<string, WeakItem[]>();
  for (const weak of weakItems(mastery, studentId, 60)) {
    const key = `${weak.item.lesson}:${weak.spoken ? "s" : "w"}`;
    byLesson.set(key, [...(byLesson.get(key) ?? []), weak]);
  }
  return [...byLesson.entries()]
    .sort((a, b) => b[1].reduce((sum, weak) => sum + weak.wrong, 0) - a[1].reduce((sum, weak) => sum + weak.wrong, 0))
    .slice(0, limit)
    .map(([key, list]) => ({ lessonId: Number(key.split(":")[0]), gameType: key.endsWith("s") ? "speak" as GameType : GAME_FOR[list[0].item.skill], focus: list.map((weak) => weak.item.text), skill: key.endsWith("s") ? "pronunciation" as SkillKey : list[0].item.skill }));
}

export function xpOf(results: NouraniaResult[], studentId: number, sinceMs = 0) {
  return results.reduce((sum, row) => (row.studentId === studentId && time(row.createdAt) >= sinceMs ? sum + row.xp : sum), 0);
}

const isSpoken = (row: NouraniaResult) => row.gameType === "speak" || row.mode === "tutor";
/** Pronunciation accuracy week by week (most recent last), for weeks with any voice exercise. */
export function pronunciationTrend(results: NouraniaResult[], studentId: number, weeks = 6) {
  const now = Date.now();
  return Array.from({ length: weeks }, (_, index) => {
    const from = now - (weeks - index) * 7 * 86400000;
    const rows = results.filter((row) => row.studentId === studentId && isSpoken(row) && time(row.createdAt) >= from && time(row.createdAt) < from + 7 * 86400000);
    const total = rows.reduce((sum, row) => sum + row.total, 0);
    return { weeksAgo: weeks - index - 1, total, pct: total ? Math.round((rows.reduce((sum, row) => sum + row.correct, 0) / total) * 100) : null };
  });
}

/** Letters the student may be saying in place of another, counted from voice exercises. */
export function mixups(results: NouraniaResult[], studentId: number) {
  const counts = new Map<string, number>();
  for (const row of results) {
    if (row.studentId !== studentId || !isSpoken(row)) continue;
    for (const detail of row.details) {
      const item = detail.heard && !detail.ok ? findItem(detail.item) : undefined;
      const confused = item ? judgeSpeech(item, detail.heard ?? "").confusedWith : undefined;
      if (item && confused) { const key = `${item.base ?? item.text}→${confused}`; counts.set(key, (counts.get(key) ?? 0) + 1); }
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([key, count]) => ({ expected: key.split("→")[0], heardAs: key.split("→")[1], count }));
}
