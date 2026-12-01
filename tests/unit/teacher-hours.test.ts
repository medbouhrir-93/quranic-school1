import { describe, expect, it } from "vitest";
import {
  addDays,
  dayOfWeek,
  formatHours,
  mondayOf,
  monthOf,
  monthRange,
  periodDays,
  summarizeHours,
  weekDays,
} from "@/lib/teacher-hours";

/**
 * V5-3 board arithmetic: everything is a pure function of "YYYY-MM-DD" strings,
 * so the weekly grid and the monthly statement are reproducible without a clock.
 */
describe("teacher-hours dates", () => {
  it("shifts days across month and year boundaries", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("nope", 1)).toBe("nope");
  });

  it("knows the weekday with Monday = 0", () => {
    // 2026-11-23 is a Monday.
    expect(dayOfWeek("2026-11-23")).toBe(0);
    expect(dayOfWeek("2026-11-29")).toBe(6);
    expect(dayOfWeek("2026-11-24")).toBe(1);
    expect(dayOfWeek("bad")).toBe(-1);
  });

  it("returns the Monday and the seven days of a week", () => {
    expect(mondayOf("2026-11-24")).toBe("2026-11-23");
    expect(mondayOf("2026-11-23")).toBe("2026-11-23");
    expect(weekDays("2026-11-24")).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
    ]);
    // A week straddling two months stays contiguous.
    expect(weekDays("2026-12-31").slice(0, 3)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30"]);
  });

  it("computes month ranges and their days", () => {
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthRange("2026-13")).toBeNull();
    expect(periodDays("2026-11")).toHaveLength(30);
    expect(periodDays("bad")).toEqual([]);
    expect(monthOf("2026-11-24")).toBe("2026-11");
  });
});

describe("summarizeHours", () => {
  const days = ["2026-11-23", "2026-11-24", "2026-11-25"];

  it("separates approved from pending and ignores cancelled rows", () => {
    const summary = summarizeHours(
      [
        { teacherId: 1, workDate: "2026-11-23", status: "approved", minutes: 90 },
        { teacherId: 1, workDate: "2026-11-23", status: "approved", minutes: 30 },
        { teacherId: 1, workDate: "2026-11-24", status: "pending", minutes: 60, correctionPending: true },
        { teacherId: 1, workDate: "2026-11-25", status: "cancelled", minutes: 120 },
        { teacherId: 2, workDate: "2026-11-25", status: "approved", minutes: 45 },
        { teacherId: 2, workDate: "2026-11-30", status: "approved", minutes: 45 },
      ],
      days,
      [1, 2, 3],
    );

    const first = summary.teachers.find((row) => row.teacherId === 1);
    expect(first?.approvedMinutes).toBe(120);
    expect(first?.pendingMinutes).toBe(60);
    expect(first?.corrections).toBe(1);
    expect(first?.days[0].approvedMinutes).toBe(120);
    expect(first?.days[2].approvedMinutes).toBe(0);

    const second = summary.teachers.find((row) => row.teacherId === 2);
    // 2026-11-30 is outside the window and must be ignored.
    expect(second?.approvedMinutes).toBe(45);

    // Teachers without any record still appear (an empty row is information).
    const third = summary.teachers.find((row) => row.teacherId === 3);
    expect(third?.approvedMinutes).toBe(0);
    expect(summary.totals).toEqual({ approvedMinutes: 165, pendingMinutes: 60, corrections: 1 });
  });

  it("renders hours with two decimals", () => {
    expect(formatHours(90)).toBe("1.50");
    expect(formatHours(0)).toBe("0.00");
    expect(formatHours(-5)).toBe("0.00");
    expect(formatHours(Number.NaN)).toBe("0.00");
  });
});
