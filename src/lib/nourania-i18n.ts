// Nourania strings live in the central dictionary (src/i18n/dict/generated/nourania.ts).
import { tr } from "@/i18n";
import type { Locale } from "@/i18n/locales";

export type Lang = Locale;

export const translate = (lang: Lang, key: string, vars?: Record<string, string | number>) => tr(lang, `nr.${key}`, vars);
export const lessonTitle = (lang: Lang, id: number) => tr(lang, `nr.lesson.${id}.title`);
export const lessonGoal = (lang: Lang, id: number) => tr(lang, `nr.lesson.${id}.goal`);
export const gameName = (lang: Lang, type: string) => tr(lang, `nr.game.${type}.name`);
export const gameBlurb = (lang: Lang, type: string) => tr(lang, `nr.game.${type}.blurb`);

const GAME_ICONS: Record<string, string> = {
  flashcards: "🃏", quiz: "⚡", sound: "👂", match: "🧩", dragdrop: "🧺", blank: "✏️", puzzle: "🔤", speak: "🎙️",
  wheel: "🎡", millionaire: "💎", race: "🏎️", chase: "🏃", maze: "🚪", birds: "🐦", bricks: "🧱", lab: "🔬", live: "🏫", tutor: "🎓",
};
export const gameIcon = (type: string) => GAME_ICONS[type] ?? "🎮";
