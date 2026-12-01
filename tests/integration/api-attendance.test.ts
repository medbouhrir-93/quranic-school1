import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * HTTP-level tests for the teacher-attendance and replacements endpoints.
 * Authentication is mocked (cookie sessions are out of scope here); every other
 * layer - validation, authorization, transaction, audit, DB constraints - runs
 * for real against the scratch database.
 */
type Identity = { id: number; role: "admin" | "teacher" | "parent" | "student" } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => state.user,
}));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { POST: attendancePost, GET: attendanceGet } = await import("@/app/api/teacher-attendance/route");
const { POST: replacementPost, GET: replacementGet } = await import("@/app/api/replacements/route");
const { canTeachGroup } = await import("@/lib/school-access");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;
const ADMIN = 920001;
const TEACHER = 920002;
const OTHER_TEACHER = 920003;
let staffId: number;
let otherStaffId: number;
let classId: number;
let otherClassId: number;

const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

function jsonRequest(url: string, body?: unknown, method = "POST") {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function seedUser(id: number, role: string) {
  await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
  await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
    id,
    `API ${id}`,
    `api.${id}@example.test`,
    role,
  ]);
}

async function seedStaff(userId: number, name: string) {
  const { rows } = await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status) VALUES ($1,$2,$3,'teacher','2025-09-01','active') RETURNING id`,
    [userId, name, `api.${userId}@example.test`],
  );
  return rows[0].id as number;
}

async function countRows(table: string, where = "1=1", params: unknown[] = []) {
  const { rows } = await pg.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, params);
  return rows[0].n as number;
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM teacher_replacements`);
  await pg.query(`DELETE FROM teacher_attendance`);
  await pg.query(`DELETE FROM school_audit_log`);
  await pg.query(`DELETE FROM teacher_payroll WHERE otrojah_staff_id IN (SELECT id FROM staff WHERE user_id = ANY($1::int[]))`, [[ADMIN, TEACHER, OTHER_TEACHER]]);
  await seedUser(ADMIN, "admin");
  await seedUser(TEACHER, "teacher");
  await seedUser(OTHER_TEACHER, "teacher");
  await pg.query(`INSERT INTO staff (user_id, name, email, role, hired_at, status) VALUES ($1,'Admin','api.admin@example.test','admin','2025-01-01','active') ON CONFLICT DO NOTHING`, [ADMIN]);
  staffId = await seedStaff(TEACHER, "Teacher API");
  otherStaffId = await seedStaff(OTHER_TEACHER, "Other Teacher API");
  classId = (await pg.query(`INSERT INTO classes (name, level, room, schedule, teacher_id) VALUES ('API Classe','Beginner','S1','lundi',$1) RETURNING id`, [staffId])).rows[0].id;
  otherClassId = (await pg.query(`INSERT INTO classes (name, level, room, schedule, teacher_id) VALUES ('API Autre','Beginner','S2','mardi',$1) RETURNING id`, [otherStaffId])).rows[0].id;
});

afterAll(async () => {
  await pg.query(`DELETE FROM teacher_replacements`);
  await pg.query(`DELETE FROM teacher_attendance`);
  await pg.query(`DELETE FROM school_audit_log`);
  await pg.query(`DELETE FROM teacher_payroll WHERE otrojah_staff_id = ANY($1::int[])`, [[staffId, otherStaffId]]);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[classId, otherClassId]]);
  await pg.query(`DELETE FROM staff WHERE id = ANY($1::int[])`, [[staffId, otherStaffId]]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, OTHER_TEACHER]]);
  await pg.end();
});

beforeEach(async () => {
  await pg.query(`DELETE FROM teacher_attendance`);
  await pg.query(`DELETE FROM teacher_replacements`);
  await pg.query(`DELETE FROM school_audit_log`);
  state.user = { id: TEACHER, role: "teacher" };
});

describe("POST /api/teacher-attendance - declaration", () => {
  const declare = (overrides: Record<string, unknown> = {}) =>
    attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "declare",
        groupId: classId,
        workDate: day(-1),
        minutes: 90,
        note: "Séance du soir",
        ...overrides,
      }),
    );

  it("creates a pending declaration for the signed-in teacher and audits it", async () => {
    const response = await declare();
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.record.status).toBe("pending");
    expect(body.record.teacherId).toBe(TEACHER);
    expect(body.record.declaredBy).toBe(TEACHER);
    expect(body.record.durationMinutes).toBe(90);
    expect(await countRows("school_audit_log", "action = 'teacher_attendance.declare'")).toBe(1);
  });

  it("ignores a forged teacherId sent by a teacher (never trust client IDs)", async () => {
    const response = await declare({ teacherId: OTHER_TEACHER });
    expect(response.status).toBe(201);
    expect((await response.json()).record.teacherId).toBe(TEACHER);
  });

  it("is idempotent for a repeated idempotency key", async () => {
    const key = "retry-key-1";
    const first = await declare({ idempotencyKey: key });
    const second = await declare({ idempotencyKey: key });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    const body = await second.json();
    expect(body.deduplicated).toBe(true);
    expect(body.record.id).toBe((await first.clone().json()).record.id);
    expect(await countRows("teacher_attendance")).toBe(1);
  });

  it("returns 409 with duplicateOf for an identical session without a key", async () => {
    expect((await declare()).status).toBe(201);
    const duplicate = await declare();
    expect(duplicate.status).toBe(409);
    const body = await duplicate.json();
    expect(body.duplicateOf).toBeTypeOf("number");
    expect(await countRows("teacher_attendance")).toBe(1);
  });

  it("accepts a genuinely separate identical session only when explicitly allowed", async () => {
    await declare();
    const response = await declare({ allowDuplicate: true });
    expect(response.status).toBe(201);
    expect(await countRows("teacher_attendance")).toBe(2);
  });

  it("refuses a teacher declaring hours for a class they do not hold", async () => {
    const response = await declare({ groupId: otherClassId });
    expect(response.status).toBe(403);
    expect(await countRows("teacher_attendance")).toBe(0);
  });

  it("rejects future dates, invalid durations and unknown teachers", async () => {
    expect((await declare({ workDate: day(1) })).status).toBe(400);
    expect((await declare({ minutes: 0 })).status).toBe(400);
    expect((await declare({ minutes: 1441 })).status).toBe(400);
    expect((await declare({ workDate: "2026-02-30" })).status).toBe(400);
    expect((await declare({ idempotencyKey: "" })).status).toBe(400);
    expect(await countRows("teacher_attendance")).toBe(0);
  });

  it("rejects unauthenticated and student callers", async () => {
    state.user = null;
    expect((await declare()).status).toBe(403);
    state.user = { id: 920099, role: "student" };
    expect((await declare()).status).toBe(403);
  });
});

describe("review, edit and correction workflow", () => {
  async function declared(minutes = 60) {
    const response = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "declare",
        groupId: classId,
        workDate: day(-2),
        minutes,
      }),
    );
    return (await response.json()).record as { id: number; status: string };
  }

  it("lets a teacher edit their own pending hours and audits the before/after", async () => {
    const record = await declared(60);
    const response = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "edit",
        recordId: record.id,
        groupId: classId,
        workDate: day(-2),
        minutes: 75,
      }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).record.durationMinutes).toBe(75);
    const { rows } = await pg.query(`SELECT before, after FROM school_audit_log WHERE action='teacher_attendance.edit'`);
    expect(rows[0].before.durationMinutes).toBe(60);
    expect(rows[0].after.durationMinutes).toBe(75);
  });

  it("blocks a teacher from silently editing approved hours (correction flow instead)", async () => {
    const record = await declared(60);
    state.user = { id: ADMIN, role: "admin" };
    expect(
      (
        await attendancePost(
          jsonRequest("http://test/api/teacher-attendance", {
            school: "otrojah",
            action: "approve",
            recordId: record.id,
          }),
        )
      ).status,
    ).toBe(200);

    state.user = { id: TEACHER, role: "teacher" };
    const edit = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "edit",
        recordId: record.id,
        groupId: classId,
        workDate: day(-2),
        minutes: 240,
      }),
    );
    expect(edit.status).toBe(409);

    const correction = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "request-correction",
        recordId: record.id,
        note: "J'ai réellement travaillé 240 minutes",
      }),
    );
    expect(correction.status).toBe(200);
    expect((await correction.json()).record.correctionPending).toBe(true);
  });

  it("refuses to modify approved hours when the month is already paid", async () => {
    const month = day(-2).slice(0, 7);
    const record = await declared(60);
    state.user = { id: ADMIN, role: "admin" };
    await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", { school: "otrojah", action: "approve", recordId: record.id }),
    );
    await pg.query(
      `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status, paid_at) VALUES ('otrojah',$1,$2,1000,'paid','2026-10-31')`,
      [staffId, month],
    );
    const edit = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "edit",
        recordId: record.id,
        groupId: classId,
        workDate: day(-2),
        minutes: 200,
      }),
    );
    expect(edit.status).toBe(409);
    expect((await edit.json()).error).toMatch(/payroll/i);

    const cancel = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "cancel",
        recordId: record.id,
        reason: "doublon",
      }),
    );
    expect(cancel.status).toBe(409);
  });

  it("requires management for approval and a reason for cancellation", async () => {
    const record = await declared();
    const teacherApprove = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", { school: "otrojah", action: "approve", recordId: record.id }),
    );
    expect(teacherApprove.status).toBe(403);

    state.user = { id: ADMIN, role: "admin" };
    const noReason = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", { school: "otrojah", action: "cancel", recordId: record.id }),
    );
    expect(noReason.status).toBe(400);

    const cancel = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "cancel",
        recordId: record.id,
        reason: "Déclaration erronée",
      }),
    );
    expect(cancel.status).toBe(200);
    expect((await cancel.json()).record.status).toBe("cancelled");
    expect(
      (
        await attendancePost(
          jsonRequest("http://test/api/teacher-attendance", { school: "otrojah", action: "approve", recordId: record.id }),
        )
      ).status,
    ).toBe(409);
  });

  it("rejects double approval of the same record", async () => {
    const record = await declared();
    state.user = { id: ADMIN, role: "admin" };
    const first = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", { school: "otrojah", action: "approve", recordId: record.id }),
    );
    const second = await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", { school: "otrojah", action: "approve", recordId: record.id }),
    );
    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
  });
});

describe("GET /api/teacher-attendance - scoping and CSV", () => {
  it("shows a teacher only their own hours", async () => {
    state.user = { id: TEACHER, role: "teacher" };
    await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "declare",
        groupId: classId,
        workDate: day(-3),
        minutes: 60,
      }),
    );
    state.user = { id: ADMIN, role: "admin" };
    await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "declare",
        groupId: otherClassId,
        teacherId: OTHER_TEACHER,
        workDate: day(-3),
        minutes: 60,
      }),
    );

    state.user = { id: TEACHER, role: "teacher" };
    const response = await attendanceGet(new Request("http://test/api/teacher-attendance?school=otrojah"));
    const body = await response.json();
    expect(body.records).toHaveLength(1);
    expect(body.records[0].teacherId).toBe(TEACHER);

    state.user = { id: ADMIN, role: "admin" };
    const adminBody = await (await attendanceGet(new Request("http://test/api/teacher-attendance?school=otrojah"))).json();
    expect(adminBody.records).toHaveLength(2);
    expect(adminBody.teachers.length).toBeGreaterThan(0);
  });

  it("exports a UTF-8 CSV with BOM and neutralised cells", async () => {
    state.user = { id: TEACHER, role: "teacher" };
    await attendancePost(
      jsonRequest("http://test/api/teacher-attendance", {
        school: "otrojah",
        action: "declare",
        groupId: classId,
        workDate: day(-3),
        minutes: 45,
        note: "=HYPERLINK(\"http://evil\")",
      }),
    );
    const response = await attendanceGet(
      new Request("http://test/api/teacher-attendance?school=otrojah&format=csv"),
    );
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toContain("teacher-attendance-otrojah.csv");
    const bytes = new Uint8Array(await response.arrayBuffer());
    // UTF-8 BOM so Excel opens Arabic/French accents correctly.
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = new TextDecoder("utf-8").decode(bytes);
    expect(csv).toContain("teacherName");
    expect(csv).toContain("'=HYPERLINK");
    expect(csv.split("\r\n").filter(Boolean)).toHaveLength(2);
  });

  it("rejects an unknown school", async () => {
    state.user = { id: ADMIN, role: "admin" };
    expect((await attendanceGet(new Request("http://test/api/teacher-attendance?school=ahl"))).status).toBe(400);
  });

  // ── V5-3.2: the panel links the two selects in both directions ────────────
  it("returns each class with its teacher and each teacher with their classes", async () => {
    state.user = { id: ADMIN, role: "admin" };
    const body = await (await attendanceGet(new Request("http://test/api/teacher-attendance?school=otrojah"))).json();

    const group = body.groups.find((g: { id: number }) => g.id === classId);
    expect(group.teacherIds).toEqual([TEACHER]);
    const teacher = body.teachers.find((t: { id: number }) => t.id === TEACHER);
    expect(teacher.groupIds).toContain(classId);
  });

  it("lists a teacher added without an account and repairs it on demand", async () => {
    let orphanClassId: number | null = null;
    const email = "api.directory@example.test";
    const { rows } = await pg.query(
      `INSERT INTO staff (user_id, name, email, role, hired_at, status)
       VALUES (NULL,'Teacher Sans Compte',$1,'teacher','2025-09-01','active') RETURNING id`,
      [email],
    );
    const orphanStaffId = rows[0].id as number;

    try {
      state.user = { id: ADMIN, role: "admin" };
      let body = await (await attendanceGet(new Request("http://test/api/teacher-attendance?school=otrojah"))).json();
      expect(body.unlinked.map((row: { email: string | null }) => row.email)).toContain(email);
      expect(body.teachers.some((t: { name: string }) => t.name === "Teacher Sans Compte")).toBe(false);

      // A teacher cannot trigger the repair.
      state.user = { id: TEACHER, role: "teacher" };
      const denied = await attendancePost(
        jsonRequest("http://test/api/teacher-attendance", { school: "otrojah", action: "repair-teacher-accounts" }),
      );
      expect(denied.status).toBe(403);

      state.user = { id: ADMIN, role: "admin" };
      const repaired = await attendancePost(
        jsonRequest("http://test/api/teacher-attendance", { school: "otrojah", action: "repair-teacher-accounts" }),
      );
      expect(repaired.status).toBe(200);
      const report = (await repaired.json()).report;
      expect(report.created + report.linked).toBeGreaterThan(0);

      body = await (await attendanceGet(new Request("http://test/api/teacher-attendance?school=otrojah"))).json();
      const fixed = body.teachers.find((t: { name: string }) => t.name === "Teacher Sans Compte");
      expect(fixed).toBeTruthy();
      expect(body.unlinked.map((row: { email: string | null }) => row.email)).not.toContain(email);
      // ...and the hours can now be attached to that account, on a class the
      // teacher is actually responsible for.
      const classForOrphan = (
        await pg.query(
          `INSERT INTO classes (name, level, room, schedule, teacher_id)
           VALUES ('API Classe Nouveau','Beginner','S9','mercredi',$1) RETURNING id`,
          [orphanStaffId],
        )
      ).rows[0].id as number;
      orphanClassId = classForOrphan;
      const declared = await attendancePost(
        jsonRequest("http://test/api/teacher-attendance", {
          school: "otrojah",
          action: "declare",
          teacherId: fixed.id,
          groupId: classForOrphan,
          workDate: day(-2),
          minutes: 90,
        }),
      );
      expect(declared.status).toBe(201);
    } finally {
      await pg.query(`DELETE FROM teacher_attendance WHERE teacher_id NOT IN ($1,$2)`, [TEACHER, OTHER_TEACHER]);
      if (orphanClassId) await pg.query(`DELETE FROM classes WHERE id = $1`, [orphanClassId]);
      await pg.query(`DELETE FROM staff WHERE id = $1`, [orphanStaffId]);
      await pg.query(`DELETE FROM users WHERE email = $1`, [email]);
      await pg.query(`DELETE FROM school_audit_log`);
    }
  });
});

describe("POST /api/replacements - delegated access lifecycle", () => {
  const create = (overrides: Record<string, unknown> = {}) =>
    replacementPost(
      jsonRequest("http://test/api/replacements", {
        school: "otrojah",
        action: "create",
        groupId: classId,
        holderUserId: TEACHER,
        substituteUserId: OTHER_TEACHER,
        startsAt: new Date(Date.now() - 3600000).toISOString(),
        endsAt: new Date(Date.now() + 7 * 86400000).toISOString(),
        reason: "Congé maladie",
        ...overrides,
      }),
    );

  it("is management-only", async () => {
    const response = await create();
    expect(response.status).toBe(403);
  });

  it("grants then revokes access for the substitute", async () => {
    state.user = { id: ADMIN, role: "admin" };
    expect(await canTeachGroup("otrojah", { id: OTHER_TEACHER, role: "teacher" }, classId)).toBe(false);

    const created = await create();
    expect(created.status).toBe(201);
    const replacement = (await created.json()).replacement;
    expect(replacement.effectiveActive).toBe(true);
    expect(replacement.groupName).toBe("API Classe");
    expect(await canTeachGroup("otrojah", { id: OTHER_TEACHER, role: "teacher" }, classId)).toBe(true);

    const duplicate = await create();
    expect(duplicate.status).toBe(409);

    const revoked = await replacementPost(
      jsonRequest("http://test/api/replacements", {
        school: "otrojah",
        action: "revoke",
        id: replacement.id,
        revokedReason: "Retour anticipé",
      }),
    );
    expect(revoked.status).toBe(200);
    expect((await revoked.json()).replacement.status).toBe("revoked");
    expect(await canTeachGroup("otrojah", { id: OTHER_TEACHER, role: "teacher" }, classId)).toBe(false);
  });

  it("validates the window, teachers and group", async () => {
    state.user = { id: ADMIN, role: "admin" };
    expect((await create({ endsAt: new Date(Date.now() - 7200000).toISOString() })).status).toBe(400);
    expect((await create({ holderUserId: OTHER_TEACHER, substituteUserId: OTHER_TEACHER })).status).toBe(400);
    expect((await create({ holderUserId: 999999 })).status).toBe(403);
    expect((await create({ groupId: 999999 })).status).toBe(404);
  });

  it("lists replacements for admins and exports CSV with the reason", async () => {
    state.user = { id: ADMIN, role: "admin" };
    await create();
    const list = await (await replacementGet(new Request("http://test/api/replacements?school=otrojah"))).json();
    expect(list.replacements.length).toBe(1);

    const csv = await (
      await replacementGet(new Request("http://test/api/replacements?school=otrojah&format=csv"))
    ).text();
    expect(csv).toContain("substituteName");
    expect(csv).toContain("Congé maladie");
    expect(csv).toContain("Other Teacher API");
  });

  it("hides other teachers' replacements from a teacher", async () => {
    state.user = { id: ADMIN, role: "admin" };
    await create();
    state.user = { id: 920098, role: "teacher" };
    const body = await (await replacementGet(new Request("http://test/api/replacements?school=otrojah"))).json();
    expect(body.replacements).toHaveLength(0);
  });
});
