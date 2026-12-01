import { describe, expect, it } from "vitest";
import {
  csvCell,
  isFutureWorkDate,
  isReplacementActive,
  isValidDurationMinutes,
  isValidIdempotencyKey,
  isValidWorkDate,
  isSchool,
  parseReplacementWindow,
  toCsv,
  todayInSchoolTimezone,
} from "@/lib/school-access";

const day = 86400000;

describe("isSchool", () => {
  it("accepts only the two real schools", () => {
    expect(isSchool("otrojah")).toBe(true);
    expect(isSchool("ahl-alquran")).toBe(true);
    expect(isSchool("ahl")).toBe(false);
    expect(isSchool("")).toBe(false);
    expect(isSchool(null)).toBe(false);
    expect(isSchool(42)).toBe(false);
  });
});

describe("isValidWorkDate", () => {
  it("accepts real ISO calendar dates", () => {
    expect(isValidWorkDate("2026-11-24")).toBe(true);
    expect(isValidWorkDate("2024-02-29")).toBe(true);
  });

  it("rejects malformed and impossible dates", () => {
    for (const value of ["2026-2-3", "2026-13-01", "2025-02-29", "2026-00-10", "24-11-2026", "", null, 20261124]) {
      expect(isValidWorkDate(value), String(value)).toBe(false);
    }
  });
});

describe("isFutureWorkDate", () => {
  const now = new Date("2026-11-24T17:00:00Z"); // 12:00 in Toronto
  it("treats today as allowed and tomorrow as future", () => {
    expect(isFutureWorkDate("2026-11-24", now)).toBe(false);
    expect(isFutureWorkDate("2026-11-25", now)).toBe(true);
    expect(isFutureWorkDate("2026-11-23", now)).toBe(false);
  });
});

describe("isValidDurationMinutes", () => {
  it("accepts 1..1440 whole minutes", () => {
    expect(isValidDurationMinutes(1)).toBe(true);
    expect(isValidDurationMinutes(90)).toBe(true);
    expect(isValidDurationMinutes(1440)).toBe(true);
  });

  it("rejects zero, negatives, fractions and overflow", () => {
    for (const value of [0, -30, 1441, 30.5, Number.NaN, "60", null]) {
      expect(isValidDurationMinutes(value), String(value)).toBe(false);
    }
  });
});

describe("isValidIdempotencyKey", () => {
  it("accepts sane opaque keys", () => {
    expect(isValidIdempotencyKey("9f1c2b3d-4e5f-6789-abcd-ef0123456789")).toBe(true);
  });
  it("rejects empty, oversized or non-string keys", () => {
    expect(isValidIdempotencyKey("")).toBe(false);
    expect(isValidIdempotencyKey("x".repeat(129))).toBe(false);
    expect(isValidIdempotencyKey(123)).toBe(false);
    expect(isValidIdempotencyKey(null)).toBe(false);
  });
});

describe("isReplacementActive (automatic expiration)", () => {
  const base = {
    status: "active",
    startsAt: new Date("2026-11-01T00:00:00Z"),
    endsAt: new Date("2026-11-30T00:00:00Z"),
  };

  it("is active strictly inside [startsAt, endsAt)", () => {
    expect(isReplacementActive(base, new Date("2026-11-15T12:00:00Z"))).toBe(true);
    expect(isReplacementActive(base, new Date("2026-11-01T00:00:00Z"))).toBe(true);
  });

  it("is inactive at the exact end instant and after", () => {
    expect(isReplacementActive(base, new Date("2026-11-30T00:00:00Z"))).toBe(false);
    expect(isReplacementActive(base, new Date("2026-12-01T00:00:00Z"))).toBe(false);
  });

  it("is inactive before the start", () => {
    expect(isReplacementActive(base, new Date("2026-10-31T23:59:59Z"))).toBe(false);
  });

  it("never grants access once revoked/cancelled/expired, even mid-window", () => {
    const mid = new Date("2026-11-15T12:00:00Z");
    for (const status of ["revoked", "cancelled", "expired"]) {
      expect(isReplacementActive({ ...base, status }, mid), status).toBe(false);
    }
  });
});

describe("parseReplacementWindow", () => {
  it("accepts an ordered window", () => {
    const w = parseReplacementWindow("2026-11-01T00:00:00Z", "2026-11-10T00:00:00Z");
    expect(w?.startsAt.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(w?.endsAt.toISOString()).toBe("2026-11-10T00:00:00.000Z");
  });

  it("rejects inverted, equal, unparsable and over-long windows", () => {
    expect(parseReplacementWindow("2026-11-10T00:00:00Z", "2026-11-01T00:00:00Z")).toBeNull();
    expect(parseReplacementWindow("2026-11-01T00:00:00Z", "2026-11-01T00:00:00Z")).toBeNull();
    expect(parseReplacementWindow("not-a-date", "2026-11-01T00:00:00Z")).toBeNull();
    expect(parseReplacementWindow(null, "2026-11-01T00:00:00Z")).toBeNull();
    const tooLong = parseReplacementWindow("2026-01-01T00:00:00Z", new Date(Date.parse("2026-01-01T00:00:00Z") + 367 * day).toISOString());
    expect(tooLong).toBeNull();
  });
});

describe("todayInSchoolTimezone", () => {
  it("uses the Montreal/Toronto calendar day, not UTC", () => {
    // 02:00 UTC on the 25th is still the 24th in Toronto (EST, UTC-5).
    expect(todayInSchoolTimezone(new Date("2026-11-25T02:00:00Z"))).toBe("2026-11-24");
  });
});

describe("CSV export hardening", () => {
  it("neutralises spreadsheet formula injection", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@cmd")).toBe("'@cmd");
  });

  it("escapes quotes, commas and newlines per RFC 4180", () => {
    expect(csvCell('Said "hi"')).toBe('"Said ""hi"""');
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("renders null/undefined as an empty cell", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("keeps Arabic text intact and emits BOM + CRLF", () => {
    const csv = toCsv(["name", "hours"], [{ name: "سعاد", hours: 3 }]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("سعاد");
    expect(csv).toContain("\r\n");
    expect(csv.trimEnd().split("\r\n")).toHaveLength(2);
  });

  it("escapes header cells too, and leaves harmless '=' inside text alone", () => {
    expect(toCsv(["=cmd"], [])).toContain("'=cmd");
    expect(csvCell("a=b")).toBe("a=b");
  });
});
