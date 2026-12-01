/**
 * V5-2 — pure Gregorian helpers for the replacement calendar.
 *
 * No Date object and no clock read anywhere: the calendar is a pure function of
 * a "YYYY-MM" month key, which makes it deterministic in tests and safe to call
 * during render under the react-hooks 7 purity rules.
 */

/** Days in a month, Gregorian arithmetic only (no Date, so it is pure). */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * Day of week of the 1st of a month, 0 = Monday … 6 = Sunday.
 * Sakamoto's algorithm — deterministic, no timezone, no Date object.
 */
export function firstWeekday(year: number, month: number): number {
  const offsets = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const y = month < 3 ? year - 1 : year;
  const sundayBased = (y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) + offsets[month - 1] + 1) % 7;
  return (sundayBased + 6) % 7;
}

export function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function monthKey(year: number, month: number): string {
  return `${year}-${pad(month)}`;
}

/** Parse "YYYY-MM", returning null when malformed. */
export function parseMonth(value: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

/** Shift a "YYYY-MM" month key by `delta` months. Pure. */
export function shiftMonth(value: string, delta: number): string {
  const parsed = parseMonth(value);
  if (!parsed) return value;
  const total = parsed.year * 12 + (parsed.month - 1) + delta;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return monthKey(year, month);
}

export function isWithin(value: string, startDay: string, endDay: string): boolean {
  return value >= startDay && value <= endDay;
}

