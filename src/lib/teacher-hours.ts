/**
 * V5-3 — pure helpers for the teacher-hours board, the payroll-correction
 * journal and the monthly statement.
 *
 * Everything here works on "YYYY-MM-DD" / "YYYY-MM" strings with civil-date
 * arithmetic (no Date object, no clock), so the week grid and the monthly
 * totals are reproducible and testable — the same discipline the replacement
 * calendar follows.
 */


/** Days since 1970-01-01 for a civil date (Howard Hinnant's algorithm). */
export function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

/** Inverse of daysFromCivil. */
export function civilFromDays(days: number): { year: number; month: number; day: number } {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const dayOfEra = z - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365,
  );
  const y = yearOfEra + era * 400;
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const mp = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  return { year: y + (month <= 2 ? 1 : 0), month, day };
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** "YYYY-MM-DD" → day number, or null when the string is not a real date. */
export function parseDay(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const days = daysFromCivil(year, month, day);
  const back = civilFromDays(days);
  if (back.year !== year || back.month !== month || back.day !== day) return null;
  return days;
}

export function dayKey(days: number): string {
  const { year, month, day } = civilFromDays(days);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Shift a "YYYY-MM-DD" by `delta` days (invalid input is returned unchanged). */
export function addDays(date: string, delta: number): string {
  const days = parseDay(date);
  if (days === null) return date;
  return dayKey(days + delta);
}

/** 0 = Monday … 6 = Sunday. Returns -1 for an invalid date. */
export function dayOfWeek(date: string): number {
  const days = parseDay(date);
  if (days === null) return -1;
  // 1970-01-01 was a Thursday (index 3 with Monday = 0).
  return (((days + 3) % 7) + 7) % 7;
}

/** Monday of the week containing `date`. */
export function mondayOf(date: string): string {
  const weekday = dayOfWeek(date);
  if (weekday < 0) return date;
  return addDays(date, -weekday);
}

/** The seven dates (Monday → Sunday) of the week containing `date`. */
export function weekDays(date: string): string[] {
  const monday = mondayOf(date);
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/** "YYYY-MM" of a date. */
export function monthOf(date: string): string {
  return /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : "";
}

/** First and last day of a "YYYY-MM" month, or null when malformed. */
export function monthRange(period: string): { from: string; to: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  const first = daysFromCivil(year, month, 1);
  const nextMonthYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const last = daysFromCivil(nextMonthYear, nextMonth, 1) - 1;
  return { from: dayKey(first), to: dayKey(last) };
}

/** Days in a "YYYY-MM" month, 0 when malformed. */
export function daysInPeriod(period: string): number {
  const range = monthRange(period);
  if (!range) return 0;
  const from = parseDay(range.from);
  const to = parseDay(range.to);
  if (from === null || to === null) return 0;
  return to - from + 1;
}

// ---------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------

export type HoursRecord = {
  teacherId: number;
  workDate: string;
  status: string;
  minutes: number;
  correctionPending?: boolean;
};

export type TeacherDayCell = {
  date: string;
  approvedMinutes: number;
  pendingMinutes: number;
  corrections: number;
  entries: number;
};

export type TeacherRow = {
  teacherId: number;
  approvedMinutes: number;
  pendingMinutes: number;
  corrections: number;
  days: TeacherDayCell[];
};

export type HoursSummary = {
  from: string;
  to: string;
  days: string[];
  teachers: TeacherRow[];
  totals: { approvedMinutes: number; pendingMinutes: number; corrections: number };
};

/**
 * Group records into teacher × day cells.
 * Only 'approved' counts as worked time; 'pending' is shown separately so a
 * manager can see what is still to review; 'cancelled'/'rejected' are ignored
 * (they are kept in the history but never paid).
 */
export function summarizeHours(records: HoursRecord[], days: string[], teacherIds: number[] = []): HoursSummary {
  const dayIndex = new Map(days.map((date, index) => [date, index]));
  const rows = new Map<number, TeacherRow>();

  const rowFor = (teacherId: number): TeacherRow => {
    const existing = rows.get(teacherId);
    if (existing) return existing;
    const created: TeacherRow = {
      teacherId,
      approvedMinutes: 0,
      pendingMinutes: 0,
      corrections: 0,
      days: days.map((date) => ({ date, approvedMinutes: 0, pendingMinutes: 0, corrections: 0, entries: 0 })),
    };
    rows.set(teacherId, created);
    return created;
  };

  for (const teacherId of teacherIds) rowFor(teacherId);

  for (const record of records) {
    const index = dayIndex.get(record.workDate);
    if (index === undefined) continue;
    const row = rowFor(record.teacherId);
    const cell = row.days[index];
    const minutes = Number.isFinite(record.minutes) && record.minutes > 0 ? Math.round(record.minutes) : 0;
    if (record.status === "approved") {
      cell.approvedMinutes += minutes;
      row.approvedMinutes += minutes;
    } else if (record.status === "pending") {
      cell.pendingMinutes += minutes;
      row.pendingMinutes += minutes;
    } else {
      continue;
    }
    cell.entries += 1;
    if (record.correctionPending) {
      cell.corrections += 1;
      row.corrections += 1;
    }
  }

  const teachers = [...rows.values()].sort((a, b) => a.teacherId - b.teacherId);
  const totals = teachers.reduce(
    (acc, row) => ({
      approvedMinutes: acc.approvedMinutes + row.approvedMinutes,
      pendingMinutes: acc.pendingMinutes + row.pendingMinutes,
      corrections: acc.corrections + row.corrections,
    }),
    { approvedMinutes: 0, pendingMinutes: 0, corrections: 0 },
  );

  return { from: days[0] ?? "", to: days[days.length - 1] ?? "", days, teachers, totals };
}

/** Hours with two decimals, safe for display and CSV. */
export function formatHours(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0.00";
  return (Math.round(minutes) / 60).toFixed(2);
}

/** Every day of a "YYYY-MM" period; [] when malformed. */
export function periodDays(period: string): string[] {
  const range = monthRange(period);
  if (!range) return [];
  const from = parseDay(range.from);
  const to = parseDay(range.to);
  if (from === null || to === null) return [];
  const output: string[] = [];
  for (let day = from; day <= to; day += 1) output.push(dayKey(day));
  return output;
}

