import { describe, expect, it } from "vitest";
import { daysInMonth, firstWeekday, isWithin, monthKey, parseMonth, shiftMonth } from "@/lib/calendar-days";

/**
 * The replacement calendar must be a pure function of its "YYYY-MM" month key:
 * no Date object, no clock. These tests pin the Gregorian arithmetic that the
 * month grid relies on.
 */
describe("calendar-days", () => {
  it("counts days per month, including leap years", () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it("finds the weekday of the 1st with Monday = 0", () => {
    // 2026-11-01 is a Sunday; 2026-06-01 is a Monday.
    expect(firstWeekday(2026, 11)).toBe(6);
    expect(firstWeekday(2026, 6)).toBe(0);
    // 2024-02-01 was a Thursday.
    expect(firstWeekday(2024, 2)).toBe(3);
  });

  it("parses and rejects month keys", () => {
    expect(parseMonth("2026-11")).toEqual({ year: 2026, month: 11 });
    expect(parseMonth("2026-13")).toBeNull();
    expect(parseMonth("2026-1")).toBeNull();
    expect(parseMonth("not-a-month")).toBeNull();
    expect(monthKey(2026, 3)).toBe("2026-03");
  });

  it("shifts months across year boundaries in both directions", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-06", 7)).toBe("2027-01");
    expect(shiftMonth("2026-06", -18)).toBe("2024-12");
    expect(shiftMonth("garbage", 1)).toBe("garbage");
  });

  it("covers days inclusively for chip placement", () => {
    expect(isWithin("2026-03-02", "2026-03-01", "2026-03-03")).toBe(true);
    expect(isWithin("2026-03-01", "2026-03-01", "2026-03-03")).toBe(true);
    expect(isWithin("2026-03-03", "2026-03-01", "2026-03-03")).toBe(true);
    expect(isWithin("2026-03-04", "2026-03-01", "2026-03-03")).toBe(false);
  });
});
