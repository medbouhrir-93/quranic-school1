import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-3 — weekly hours board, monthly statement and payroll-correction journal.
 * Authentication is mocked; the queries, the payroll freeze and the audit trail
 * all run for real against the scratch database.
 */
type Identity = { id: number; role: "admin" | "teacher" | "parent" | "student" } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { GET: attendanceGet, POST: attendancePost } = await import("@/app/api/teacher-attendance/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;
const ADMIN = 950001;
const TEACHER_A = 950002;
const TEACHER_B = 950003;
let classId: number;

function jsonRequest(url: string, body: unknown, method = "POST") {
  return new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

async function seedUser(id: number, role = "teacher") {
  await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
  await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
    id,
    `Hours ${id}`,
    `hours.${id}@example.test`,
    role,
  ]);
}

async function seedStaff(userId: number) {
  await seedUser(userId);
  const { rows } = await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status) VALUES ($1,$2,$3,'teacher','2025-09-01','active') RETURNING id`,
    [userId, `Hours ${userId}`, `hours.${userId}@example.test`],
  );
  return rows[0].id as number;
}

/** Insert one teacher_attendance row directly (bypasses the declare rules). */
async function seedRecord(userId: number, workDate: string, minutes: number, status = "approved", extra: Record<string, unknown> = {}) {
  const columns = ["school", "teacher_id", "group_id", "work_date", "duration_minutes", "status"];
  const values: unknown[] = ["otrojah", userId, classId, workDate, minutes, status];
  for (const [key, value] of Object.entries(extra)) {
    columns.push(key);
    values.push(value);
  }
  const placeholders = values.map((_, index) => `$${index + 1}`).join(",");
  const { rows } = await pg.query(
    `INSERT INTO teacher_attendance (${columns.join(",")}) VALUES (${placeholders}) RETURNING id`,
    values,
  );
  return rows[0].id as number;
}

async function summary(query: string) {
  const response = await attendanceGet(new Request(`http://localhost/api/teacher-attendance?view=summary&school=otrojah&${query}`));
  const data = await response.json().catch(() => null);
  return { response, data };
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await seedUser(ADMIN, "admin");
  const staffA = await seedStaff(TEACHER_A);
  await seedStaff(TEACHER_B);
  const { rows } = await pg.query(
    `INSERT INTO classes (name, level, teacher_id, room, schedule, capacity, status)
     VALUES ('Hours Class','Foundation',$1,'R1','Mon 16:00',10,'active') RETURNING id`,
    [staffA],
  );
  classId = rows[0].id as number;
});

beforeEach(async () => {
  state.user = { id: ADMIN, role: "admin" };
  await pg.query(`DELETE FROM teacher_attendance`);
  await pg.query(`DELETE FROM school_audit_log`);
  await pg.query(`DELETE FROM teacher_payroll WHERE period LIKE '2026-1%'`);
  state.user = { id: ADMIN, role: "admin" };
});

afterAll(async () => {
  await pg.query(`DELETE FROM teacher_attendance`);
  await pg.end();
});

describe("weekly board", () => {
  it("returns a teacher × day matrix with approved and pending hours", async () => {
    await seedRecord(TEACHER_A, "2026-11-23", 90, "approved");
    await seedRecord(TEACHER_A, "2026-11-23", 30, "approved");
    await seedRecord(TEACHER_A, "2026-11-25", 60, "pending");
    await seedRecord(TEACHER_B, "2026-11-24", 120, "approved");
    await seedRecord(TEACHER_A, "2026-11-30", 600, "approved"); // hors fenêtre

    const { response, data } = await summary("anchor=2026-11-24");
    expect(response.status).toBe(200);
    expect(data.from).toBe("2026-11-23");
    expect(data.to).toBe("2026-11-29");
    expect(data.days).toHaveLength(7);

    const teacherA = data.teachers.find((row: { teacherId: number }) => row.teacherId === TEACHER_A);
    expect(teacherA.approvedMinutes).toBe(120);
    expect(teacherA.pendingMinutes).toBe(60);
    expect(teacherA.approvedHours).toBe("2.00");
    expect(teacherA.days[0].approvedMinutes).toBe(120);
    expect(teacherA.days[2].pendingMinutes).toBe(60);

    const teacherB = data.teachers.find((row: { teacherId: number }) => row.teacherId === TEACHER_B);
    expect(teacherB.approvedMinutes).toBe(120);

    expect(data.totals.approvedMinutes).toBe(240);
  });

  it("never shows another teacher's row to a teacher", async () => {
    await seedRecord(TEACHER_A, "2026-11-23", 60, "approved");
    await seedRecord(TEACHER_B, "2026-11-24", 90, "approved");

    state.user = { id: TEACHER_B, role: "teacher" };
    const { data } = await summary("anchor=2026-11-24");
    expect(data.teachers).toHaveLength(1);
    expect(data.teachers[0].teacherId).toBe(TEACHER_B);
    expect(data.teachers[0].approvedMinutes).toBe(90);
  });

  it("refuses an oversized window and malformed dates", async () => {
    const tooWide = await summary("from=2026-01-01&to=2026-12-31");
    expect(tooWide.response.status).toBe(400);

    const malformed = await summary("from=2026-13-01&to=2026-13-07");
    expect(malformed.response.status).toBe(400);
  });
});

describe("monthly statement", () => {
  it("aggregates the whole month and exposes the payroll status", async () => {
    await seedRecord(TEACHER_A, "2026-11-02", 120, "approved");
    await seedRecord(TEACHER_A, "2026-11-09", 60, "approved");
    await pg.query(
      `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status, paid_at)
       VALUES ('otrojah', $1, '2026-11', 50000, 'paid', '2026-11-15')`,
      [(await pg.query(`SELECT id FROM staff WHERE user_id = $1`, [TEACHER_A])).rows[0].id],
    );

    const { response, data } = await summary("period=2026-11");
    expect(response.status).toBe(200);
    expect(data.days).toHaveLength(30);
    expect(data.periods).toEqual(["2026-11"]);

    const teacherA = data.teachers.find((row: { teacherId: number }) => row.teacherId === TEACHER_A);
    expect(teacherA.approvedHours).toBe("3.00");

    const payroll = data.payroll.find((row: { period: string }) => row.period === "2026-11");
    expect(payroll.status).toBe("paid");
    expect(payroll.amount).toBe(50000);
  });
});

describe("correction journal", () => {
  it("resolves a request by adjusting the hours, with an audit trail", async () => {
    const id = await seedRecord(TEACHER_A, "2026-11-18", 60, "approved", {
      correction_pending: true,
      correction_requested_by: TEACHER_A,
      correction_reason: "I stayed 30 minutes longer",
    });

    const { data } = await summary("anchor=2026-11-18");
    expect(data.corrections).toHaveLength(1);
    expect(data.corrections[0].id).toBe(id);
    expect(data.corrections[0].correctionReason).toMatch(/30 minutes/);

    const resolved = await attendancePost(
      jsonRequest("http://localhost/api/teacher-attendance", {
        school: "otrojah",
        action: "resolve-correction",
        recordId: id,
        minutes: 90,
        note: "Verified with the register",
      }),
    );
    expect(resolved.status).toBe(200);
    const body = await resolved.json();
    expect(body.record.durationMinutes).toBe(90);
    expect(body.record.correctionPending).toBe(false);

    const { rows } = await pg.query(
      `SELECT action, reason, before, after FROM school_audit_log WHERE entity_id = $1 AND action = 'teacher_attendance.resolve_correction'`,
      [id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toBe("Verified with the register");
    expect(rows[0].before.durationMinutes).toBe(60);
    expect(rows[0].after.durationMinutes).toBe(90);
  });

  it("requires a written reason and only accepts approved hours", async () => {
    const id = await seedRecord(TEACHER_A, "2026-11-19", 60, "approved", { correction_pending: true });

    const noReason = await attendancePost(
      jsonRequest("http://localhost/api/teacher-attendance", {
        school: "otrojah",
        action: "resolve-correction",
        recordId: id,
        minutes: 90,
        note: "",
      }),
    );
    expect(noReason.status).toBe(400);

    const pendingId = await seedRecord(TEACHER_A, "2026-11-20", 60, "pending");
    const wrongStatus = await attendancePost(
      jsonRequest("http://localhost/api/teacher-attendance", {
        school: "otrojah",
        action: "resolve-correction",
        recordId: pendingId,
        minutes: 90,
        note: "Should be rejected",
      }),
    );
    expect(wrongStatus.status).toBe(409);
  });

  it("refuses a correction once the payroll of the month is paid", async () => {
    const id = await seedRecord(TEACHER_A, "2026-11-21", 60, "approved", { correction_pending: true });
    await pg.query(
      `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status, paid_at)
       VALUES ('otrojah', $1, '2026-11', 50000, 'paid', '2026-11-22')`,
      [(await pg.query(`SELECT id FROM staff WHERE user_id = $1`, [TEACHER_A])).rows[0].id],
    );

    const frozen = await attendancePost(
      jsonRequest("http://localhost/api/teacher-attendance", {
        school: "otrojah",
        action: "resolve-correction",
        recordId: id,
        minutes: 90,
        note: "Late correction",
      }),
    );
    expect(frozen.status).toBe(409);
    expect((await frozen.json()).error).toMatch(/payroll/i);

    const { rows } = await pg.query(`SELECT correction_pending, duration_minutes FROM teacher_attendance WHERE id = $1`, [id]);
    expect(rows[0].correction_pending).toBe(true);
    expect(rows[0].duration_minutes).toBe(60);
  });

  it("lets management dismiss a request without touching the hours", async () => {
    const id = await seedRecord(TEACHER_A, "2026-11-22", 60, "approved", { correction_pending: true });
    const dismissed = await attendancePost(
      jsonRequest("http://localhost/api/teacher-attendance", {
        school: "otrojah",
        action: "reject-correction",
        recordId: id,
        note: "Declared hours are correct",
      }),
    );
    expect(dismissed.status).toBe(200);
    const { rows } = await pg.query(`SELECT correction_pending, duration_minutes FROM teacher_attendance WHERE id = $1`, [id]);
    expect(rows[0].correction_pending).toBe(false);
    expect(rows[0].duration_minutes).toBe(60);
  });

  it("forbids a teacher from resolving their own correction", async () => {
    const id = await seedRecord(TEACHER_A, "2026-11-17", 60, "approved", { correction_pending: true });
    state.user = { id: TEACHER_A, role: "teacher" };
    const forbidden = await attendancePost(
      jsonRequest("http://localhost/api/teacher-attendance", {
        school: "otrojah",
        action: "resolve-correction",
        recordId: id,
        minutes: 120,
        note: "Self approved",
      }),
    );
    expect(forbidden.status).toBe(403);
  });
});
