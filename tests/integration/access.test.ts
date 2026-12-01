import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import {
  canTeachGroup,
  getActiveReplacementGroupIds,
  getEffectiveGroupIds,
  groupExists,
  groupName,
  hasActiveReplacement,
  isActiveTeacher,
  isPayrollPaidForPeriod,
  listActiveTeachers,
  writeAudit,
} from "@/lib/school-access";
import { canAccessStudent, getScopedStudentIds } from "@/lib/student-access";
import { db } from "@/db";

const url = process.env.DATABASE_URL!;
const parsed = new URL(url);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;

// Deterministic fixture ids, created once for this suite.
const ids = {
  holderUser: 910001,
  substituteUser: 910002,
  outsiderUser: 910003,
  adminUser: 910004,
};

async function makeUser(userId: number, name: string, role = "teacher") {
  await pg.query(`DELETE FROM users WHERE id = $1`, [userId]);
  await pg.query(
    `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`,
    [userId, name, `v5.${userId}@example.test`, role],
  );
}

async function makeStaff(userId: number, name: string, role = "teacher") {
  await makeUser(userId, name, role);
  const { rows } = await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status) VALUES ($1,$2,$3,$4,'2025-09-01','active') RETURNING id`,
    [userId, name, `v5.${userId}@example.test`, role],
  );
  return rows[0].id as number;
}

let holderStaffId: number;
let substituteStaffId: number;
let classA: number;
let classB: number;
let studentA: number;
let studentB: number;
let aqHalaqa: number;

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM school_audit_log`);
  await pg.query(`DELETE FROM teacher_replacements`);
  await pg.query(`DELETE FROM teacher_attendance`);
  await pg.query(`DELETE FROM teacher_payroll`);
  await pg.query(`DELETE FROM attendance`).catch(() => undefined);

  holderStaffId = await makeStaff(ids.holderUser, "Holder Teacher");
  substituteStaffId = await makeStaff(ids.substituteUser, "Substitute Teacher");
  await makeStaff(ids.outsiderUser, "Outsider Teacher");
  await makeStaff(ids.adminUser, "School Admin", "admin");

  classA = (await pg.query(`INSERT INTO classes (name, teacher_id, level, room, schedule) VALUES ('Classe A', $1, 'Beginner', 'Salle 1', 'lundi') RETURNING id`, [holderStaffId])).rows[0].id;
  classB = (await pg.query(`INSERT INTO classes (name, teacher_id, level, room, schedule) VALUES ('Classe B', $1, 'Beginner', 'Salle 2', 'mardi') RETURNING id`, [substituteStaffId])).rows[0].id;

  studentA = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, class_id, teacher_id, status, gender, joined_at)
       VALUES ('TEST-A', 'Élève A', 9, $1, $2, 'active', 'male', '2025-09-01') RETURNING id`,
      [classA, holderStaffId],
    )
  ).rows[0].id;
  studentB = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, class_id, teacher_id, status, gender, joined_at)
       VALUES ('TEST-B', 'Élève B', 10, $1, $2, 'active', 'male', '2025-09-01') RETURNING id`,
      [classB, substituteStaffId],
    )
  ).rows[0].id;

  aqHalaqa = (await pg.query(`INSERT INTO aq_halaqas (name, schedule) VALUES ('حلقة V5', 'samedi') RETURNING id`)).rows[0].id;
});

afterAll(async () => {
  await pg.query(`DELETE FROM school_audit_log`);
  await pg.query(`DELETE FROM teacher_replacements`);
  await pg.query(`DELETE FROM teacher_payroll`);
  await pg.query(`DELETE FROM students WHERE admission_no IN ('TEST-A','TEST-B')`);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[classA, classB]]);
  await pg.query(`DELETE FROM staff WHERE user_id = ANY($1::int[])`, [[ids.holderUser, ids.substituteUser, ids.outsiderUser, ids.adminUser]]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ids.holderUser, ids.substituteUser, ids.outsiderUser, ids.adminUser]]);
  await pg.query(`DELETE FROM aq_halaqas WHERE id = $1`, [aqHalaqa]);
  await pg.end();
  await db.$client.end?.().catch(() => undefined);
});

async function addReplacement(opts: {
  groupId?: number;
  holder?: number;
  substitute?: number;
  startsAt: string;
  endsAt: string;
  status?: string;
}) {
  const { rows } = await pg.query(
    `INSERT INTO teacher_replacements (school, group_id, holder_user_id, substitute_user_id, starts_at, ends_at, status, created_by)
     VALUES ('otrojah', $1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      opts.groupId ?? classA,
      opts.holder ?? ids.holderUser,
      opts.substitute ?? ids.substituteUser,
      opts.startsAt,
      opts.endsAt,
      opts.status ?? "active",
      ids.adminUser,
    ],
  );
  return rows[0].id as number;
}

const daysFromNow = (n: number) => new Date(Date.now() + n * 86400000).toISOString();

describe("temporary replacements grant scoped, time-boxed access", () => {
  it("gives a substitute access to the replaced class only", async () => {
    await pg.query(`DELETE FROM teacher_replacements`);
    await addReplacement({ startsAt: daysFromNow(-1), endsAt: daysFromNow(7) });

    const effective = await getEffectiveGroupIds("otrojah", ids.substituteUser);
    expect(effective).toContain(classA); // replaced
    expect(effective).toContain(classB); // permanent
    expect(await canTeachGroup("otrojah", { id: ids.substituteUser, role: "teacher" }, classA)).toBe(true);

    const outsider = { id: ids.outsiderUser, role: "teacher" };
    expect(await canTeachGroup("otrojah", outsider, classA)).toBe(false);
    expect(await canTeachGroup("otrojah", { id: ids.substituteUser, role: "teacher" }, 999999)).toBe(false);
  });

  it("never removes the permanent holder's access", async () => {
    expect(await canTeachGroup("otrojah", { id: ids.holderUser, role: "teacher" }, classA)).toBe(true);
  });

  it("expires automatically once endsAt passes (no cron required)", async () => {
    await pg.query(`DELETE FROM teacher_replacements`);
    await addReplacement({ startsAt: daysFromNow(-10), endsAt: daysFromNow(-1) });
    expect(await getActiveReplacementGroupIds("otrojah", ids.substituteUser)).toEqual([]);
    expect(await hasActiveReplacement("otrojah", classA, ids.substituteUser)).toBe(false);
  });

  it("ignores replacements that have not started yet", async () => {
    await pg.query(`DELETE FROM teacher_replacements`);
    await addReplacement({ startsAt: daysFromNow(2), endsAt: daysFromNow(9) });
    expect(await hasActiveReplacement("otrojah", classA, ids.substituteUser)).toBe(false);
  });

  it("stops access immediately when revoked, even mid-window", async () => {
    await pg.query(`DELETE FROM teacher_replacements`);
    await addReplacement({ startsAt: daysFromNow(-1), endsAt: daysFromNow(7), status: "revoked" });
    expect(await hasActiveReplacement("otrojah", classA, ids.substituteUser)).toBe(false);
  });

  it("admins always teach every group; students never", async () => {
    expect(await canTeachGroup("otrojah", { id: ids.adminUser, role: "admin" }, classA)).toBe(true);
    expect(await canTeachGroup("otrojah", { id: 1, role: "student" }, classA)).toBe(false);
  });

  it("works for Ahl Al-Quran halaqas as well", async () => {
    const teacher = await pg.query(
      `INSERT INTO aq_users (name, email, password_hash, role) VALUES ('أستاذ', 'v5-teacher@example.test', 'x', 'teacher') RETURNING id`,
    );
    const teacherId = teacher.rows[0].id as number;
    await pg.query(`INSERT INTO aq_halaqa_teachers (halaqa_id, teacher_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [aqHalaqa, teacherId]);
    expect(await getEffectiveGroupIds("ahl-alquran", teacherId)).toContain(aqHalaqa);
    expect(await groupExists("ahl-alquran", aqHalaqa)).toBe(true);
    expect(await groupExists("ahl-alquran", 999999)).toBe(false);
    await pg.query(`DELETE FROM aq_halaqa_teachers WHERE teacher_id = $1`, [teacherId]);
    await pg.query(`DELETE FROM aq_users WHERE id = $1`, [teacherId]);
  });
});

describe("teacher directory and groups", () => {
  it("lists active teachers by authenticated user id", async () => {
    const teachers = await listActiveTeachers("otrojah");
    expect(teachers.map((t) => t.id)).toEqual(expect.arrayContaining([ids.holderUser, ids.substituteUser]));
    expect(await isActiveTeacher("otrojah", ids.holderUser)).toBe(true);
    expect(await isActiveTeacher("otrojah", 424242)).toBe(false);
  });

  it("resolves group names and rejects unknown groups", async () => {
    expect(await groupName("otrojah", classA)).toBe("Classe A");
    expect(await groupName("otrojah", 999999)).toBeNull();
    expect(await groupExists("otrojah", classA)).toBe(true);
    expect(await groupExists("otrojah", 0)).toBe(false);
  });
});

describe("payroll guard for approved hours", () => {
  it("flags a month whose payroll is already paid", async () => {
    await pg.query(
      `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status, paid_at)
       VALUES ('otrojah', $1, '2026-10', 1200, 'paid', '2026-10-31')`,
      [holderStaffId],
    );
    expect(await isPayrollPaidForPeriod("otrojah", ids.holderUser, "2026-10-15")).toBe(true);
    // A different month is untouched.
    expect(await isPayrollPaidForPeriod("otrojah", ids.holderUser, "2026-11-15")).toBe(false);
    // A different teacher is untouched.
    expect(await isPayrollPaidForPeriod("otrojah", ids.substituteUser, "2026-10-15")).toBe(false);
    // Invalid dates never block anything.
    expect(await isPayrollPaidForPeriod("otrojah", ids.holderUser, "not-a-date")).toBe(false);
  });

  it("does not block when payroll is only due, not paid", async () => {
    await pg.query(
      `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status)
       VALUES ('otrojah', $1, '2026-09', 900, 'due')`,
      [holderStaffId],
    );
    expect(await isPayrollPaidForPeriod("otrojah", ids.holderUser, "2026-09-10")).toBe(false);
  });

  it("resolves submitted (user id) for Ahl Al-Quran payroll", async () => {
    const teacher = await pg.query(
      `INSERT INTO aq_users (name, email, password_hash, role) VALUES ('أستاذ 2', 'v5-pay@example.test', 'x', 'teacher') RETURNING id`,
    );
    const teacherId = teacher.rows[0].id as number;
    expect(await isPayrollPaidForPeriod("ahl-alquran", teacherId, "2026-10-05")).toBe(false);
    await pg.query(
      `INSERT INTO teacher_payroll (school, aq_teacher_id, period, amount, status, paid_at) VALUES ('ahl-alquran', $1, '2026-10', 500, 'paid', '2026-10-31')`,
      [teacherId],
    );
    expect(await isPayrollPaidForPeriod("ahl-alquran", teacherId, "2026-10-05")).toBe(true);
    await pg.query(`DELETE FROM teacher_payroll WHERE aq_teacher_id = $1`, [teacherId]);
    await pg.query(`DELETE FROM aq_users WHERE id = $1`, [teacherId]);
  });
});

describe("student scoping (Otrojah)", () => {
  it("scopes a substitute to the students of the replaced class", async () => {
    await pg.query(`DELETE FROM teacher_replacements`);
    await addReplacement({ startsAt: daysFromNow(-1), endsAt: daysFromNow(5) });

    // Substitute permanently owns class B; replacement adds class A.
    const scoped = await getScopedStudentIds({ id: ids.substituteUser, role: "teacher" } as never);
    expect(scoped).toEqual(expect.arrayContaining([studentA, studentB]));

    expect(await canAccessStudent({ id: ids.substituteUser, role: "teacher" } as never, studentA)).toBe(true);
    // Outsider keeps no access.
    expect(await canAccessStudent({ id: ids.outsiderUser, role: "teacher" } as never, studentA)).toBe(false);
    expect(await getScopedStudentIds({ id: ids.outsiderUser, role: "teacher" } as never)).toEqual([]);
  });

  it("drops the substitute's extra scope when the replacement ends", async () => {
    await pg.query(`UPDATE teacher_replacements SET ends_at = now() - interval '1 minute'`);
    expect(await canAccessStudent({ id: ids.substituteUser, role: "teacher" } as never, studentA)).toBe(false);
    expect(await canAccessStudent({ id: ids.substituteUser, role: "teacher" } as never, studentB)).toBe(true);
  });

  it("keeps parents and students limited to their own records", async () => {
    const parent = { id: 910099, role: "parent" } as never;
    expect(await canAccessStudent(parent, studentA)).toBe(false);
    expect(await getScopedStudentIds(parent)).toEqual([]);
  });

  it("gives admins the full school scope", async () => {
    const scoped = await getScopedStudentIds({ id: ids.adminUser, role: "admin" } as never);
    expect(scoped).toEqual(expect.arrayContaining([studentA, studentB]));
  });
});

describe("audit history", () => {
  it("records actor, action, before/after and reason", async () => {
    await writeAudit({
      school: "otrojah",
      actorUserId: ids.adminUser,
      actorRole: "admin",
      action: "teacher_attendance.edit",
      entityType: "teacher_attendance",
      entityId: 1234,
      groupId: classA,
      before: { durationMinutes: 60 },
      after: { durationMinutes: 90 },
      reason: "Erreur de saisie",
    });
    const { rows } = await pg.query(
      `SELECT * FROM school_audit_log WHERE entity_type='teacher_attendance' AND entity_id=1234 ORDER BY id DESC LIMIT 1`,
    );
    expect(rows[0].actor_user_id).toBe(ids.adminUser);
    expect(rows[0].before).toEqual({ durationMinutes: 60 });
    expect(rows[0].after).toEqual({ durationMinutes: 90 });
    expect(rows[0].reason).toBe("Erreur de saisie");
    expect(rows[0].metadata).toEqual({});
  });

  it("is append-only in practice: repeated writes add rows, never overwrite", async () => {
    const before = (await pg.query(`SELECT count(*)::int AS n FROM school_audit_log`)).rows[0].n;
    for (let i = 0; i < 3; i += 1) {
      await writeAudit({
        school: "otrojah",
        actorUserId: ids.holderUser,
        actorRole: "teacher",
        action: "teacher_attendance.declare",
        entityType: "teacher_attendance",
        entityId: 1234,
      });
    }
    const after = (await pg.query(`SELECT count(*)::int AS n FROM school_audit_log`)).rows[0].n;
    expect(after).toBe(before + 3);
  });
});
