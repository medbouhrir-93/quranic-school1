import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";

/**
 * V5-3.2 — Teacher directory.
 *
 * Reproduces the field report: a teacher added from "Teachers & employees" only
 * writes a `staff` row, while hours are keyed on users.id, so the teacher was
 * invisible in "Teacher attendance" (and in the hours board) although payroll —
 * keyed on staff.id — kept working.
 *
 * Also covers the class ⇄ teacher linkage used by the attendance panel.
 */
const {
  ensureTeacherAccounts,
  isInactiveStatus,
  listActiveTeachers,
  listGroupTeacherLinks,
  listTeacherDirectory,
} = await import("@/lib/school-access");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;
const PREFIX = "dir.test";
const NEW_TEACHER_EMAIL = `${PREFIX}.nouveau@example.test`;
const INACTIVE_EMAIL = `${PREFIX}.parti@example.test`;
const LINKED_EMAIL = `${PREFIX}.lie@example.test`;
const MIGRATION_EMAIL = `${PREFIX}.migration@example.test`;

async function cleanup() {
  await pg.query(`DELETE FROM classes WHERE name LIKE 'DIR-TEST%'`);
  await pg.query(`DELETE FROM staff WHERE email LIKE $1`, [`${PREFIX}%`]);
  await pg.query(`DELETE FROM users WHERE email LIKE $1`, [`${PREFIX}%`]);
  await pg.query(
    `DELETE FROM aq_halaqa_teachers WHERE teacher_id IN (SELECT id FROM aq_users WHERE email LIKE $1)`,
    [`${PREFIX}%`],
  );
  await pg.query(`DELETE FROM aq_halaqas WHERE name LIKE 'DIR-AQ%'`);
  await pg.query(`DELETE FROM aq_users WHERE email LIKE $1`, [`${PREFIX}%`]);
}

async function seedStaff(email: string, name: string, opts: { userId?: number | null; status?: string | null } = {}) {
  const { rows } = await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status)
     VALUES ($1,$2,$3,'teacher','2025-09-01',coalesce($4,'active')) RETURNING id`,
    [opts.userId ?? null, name, email, opts.status ?? null],
  );
  return rows[0].id as number;
}

async function seedAqUser(email: string, name: string, role = "teacher") {
  const { rows } = await pg.query(
    `INSERT INTO aq_users (name, email, password_hash, role, status) VALUES ($1,$2,'x',$3,'active') RETURNING id`,
    [name, email, role],
  );
  return rows[0].id as number;
}

async function seedUser(email: string, name: string, role = "teacher") {
  const { rows } = await pg.query(
    `INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,'x',$3) RETURNING id`,
    [name, email, role],
  );
  return rows[0].id as number;
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
});

afterAll(async () => {
  await cleanup();
  await pg.end();
});

beforeEach(cleanup);

describe("teacher directory (Otrojah)", () => {
  it("lists a teacher created from the staff form, even without an account", async () => {
    await seedStaff(NEW_TEACHER_EMAIL, "DIR-TEST Nouveau", { status: "Active" });

    const directory = await listTeacherDirectory("otrojah");
    const row = directory.find((entry) => entry.email === NEW_TEACHER_EMAIL);
    expect(row, "the new teacher must appear in the directory").toBeTruthy();
    expect(row?.hasAccount).toBe(false);
    // Legacy data stores 'Active' with a capital A: it must not be treated as inactive.
    expect(row?.active).toBe(true);

    // ...and must NOT be offered as someone who can own hours yet.
    const selectable = await listActiveTeachers("otrojah");
    expect(selectable.some((entry) => entry.name === "DIR-TEST Nouveau")).toBe(false);
  });

  it("links (or creates) the account on demand and is idempotent", async () => {
    const staffId = await seedStaff(NEW_TEACHER_EMAIL, "DIR-TEST Nouveau");

    const first = await ensureTeacherAccounts("otrojah");
    expect(first.created + first.linked).toBeGreaterThan(0);

    const after = await listTeacherDirectory("otrojah");
    const row = after.find((entry) => entry.email === NEW_TEACHER_EMAIL);
    expect(row?.hasAccount).toBe(true);
    expect(row?.userId).toBeTypeOf("number");

    const { rows } = await pg.query(`SELECT user_id FROM staff WHERE id = $1`, [staffId]);
    expect(rows[0].user_id).toBe(row?.userId);

    // The account is a real `users` row with role teacher, unusable password.
    const created = await pg.query(`SELECT role, password_hash FROM users WHERE id = $1`, [row?.userId]);
    expect(created.rows[0].role).toBe("teacher");
    // Unusable marker: no "salt:key", so verifySchoolPassword() always refuses it.
    expect(created.rows[0].password_hash).not.toContain(":");
    expect(row?.userId).toBeTypeOf("number");

    const selectable = await listActiveTeachers("otrojah");
    expect(selectable.some((entry) => entry.id === row?.userId)).toBe(true);

    // Second run: nothing new, no duplicate account.
    const second = await ensureTeacherAccounts("otrojah");
    expect(second.created).toBe(0);
    const count = await pg.query(`SELECT count(*)::int AS n FROM users WHERE email = $1`, [NEW_TEACHER_EMAIL]);
    expect(count.rows[0].n).toBe(1);
  });

  it("reuses an existing account with the same e-mail instead of duplicating it", async () => {
    const userId = await seedUser(LINKED_EMAIL, "DIR-TEST Lie");
    await seedStaff(LINKED_EMAIL, "DIR-TEST Lie");

    await ensureTeacherAccounts("otrojah");

    const { rows } = await pg.query(`SELECT user_id FROM staff WHERE email = $1`, [LINKED_EMAIL]);
    expect(rows[0].user_id).toBe(userId);
    const count = await pg.query(`SELECT count(*)::int AS n FROM users WHERE email = $1`, [LINKED_EMAIL]);
    expect(count.rows[0].n).toBe(1);
  });

  it("keeps departed teachers visible but not proposable", async () => {
    await seedStaff(INACTIVE_EMAIL, "DIR-TEST Parti", { status: "inactive" });

    const row = (await listTeacherDirectory("otrojah")).find((entry) => entry.email === INACTIVE_EMAIL);
    expect(row?.active).toBe(false);
    expect(isInactiveStatus(null)).toBe(false);
    expect(isInactiveStatus("")).toBe(false);
    expect(isInactiveStatus("Active")).toBe(false);
    expect(isInactiveStatus("Terminated")).toBe(true);
  });

  it("links a class to its teacher in both directions", async () => {
    const userId = await seedUser(LINKED_EMAIL, "DIR-TEST Lie");
    const staffId = await seedStaff(LINKED_EMAIL, "DIR-TEST Lie", { userId });
    const { rows } = await pg.query(
      `INSERT INTO classes (name, level, teacher_id, room, schedule)
       VALUES ('DIR-TEST Classe','1',$1,'A','Mon') RETURNING id`,
      [staffId],
    );
    const classId = rows[0].id as number;

    const { groups, teachers } = await listGroupTeacherLinks("otrojah");
    const group = groups.find((entry) => entry.id === classId);
    expect(group?.teacherIds).toEqual([userId]);
    // V5-6.27 : le nom du titulaire accompagne la classe, pour que le formulaire
    // de remplacement puisse le nommer même quand il n'a pas de compte.
    expect(group?.holderNames).toEqual(["DIR-TEST Lie"]);
    const teacher = teachers.find((entry) => entry.id === userId);
    expect(teacher?.groupIds).toContain(classId);
  });

  it("names a class teacher who has no account yet, without making them selectable", async () => {
    const staffId = await seedStaff(`${PREFIX}.sanscompte@example.test`, "DIR-TEST Sans Compte");
    const { rows } = await pg.query(
      `INSERT INTO classes (name, level, teacher_id, room, schedule)
       VALUES ('DIR-TEST Classe sans compte','1',$1,'A','Mon') RETURNING id`,
      [staffId],
    );
    const classId = rows[0].id as number;

    const { groups } = await listGroupTeacherLinks("otrojah");
    const group = groups.find((entry) => entry.id === classId);
    // Le nom est connu — l'écran pourra dire qui est le titulaire…
    expect(group?.holderNames).toEqual(["DIR-TEST Sans Compte"]);
    // …mais sans compte, il ne peut être ni choisi ni remplacé nominativement.
    expect(group?.teacherIds).toEqual([]);
  });
});

describe("teacher directory (Ahl Al-Quran)", () => {
  it("includes teachers promoted through a Halaqa and maps both directions", async () => {
    const teacherId = await seedAqUser("dir.test.aq@example.test", "DIR-TEST AQ Prof", "teacher");
    const studentTeacherId = await seedAqUser("dir.test.aq2@example.test", "DIR-TEST AQ Promu", "student");
    const { rows } = await pg.query(
      `INSERT INTO aq_halaqas (name, schedule) VALUES ('DIR-AQ Halaqa','Mon') RETURNING id`,
    );
    const halaqaId = rows[0].id as number;
    await pg.query(`INSERT INTO aq_halaqa_teachers (halaqa_id, teacher_id) VALUES ($1,$2),($1,$3)`, [
      halaqaId,
      teacherId,
      studentTeacherId,
    ]);

    const directory = await listTeacherDirectory("ahl-alquran");
    const promoted = directory.find((entry) => entry.userId === studentTeacherId);
    expect(promoted?.hasAccount).toBe(true);
    expect(promoted?.groupIds).toContain(halaqaId);

    const { groups, teachers } = await listGroupTeacherLinks("ahl-alquran");
    const group = groups.find((entry) => entry.id === halaqaId);
    expect(group?.teacherIds.sort()).toEqual([teacherId, studentTeacherId].sort());
    expect(group?.holderNames.sort()).toEqual(["DIR-TEST AQ Prof", "DIR-TEST AQ Promu"].sort());
    expect(teachers.find((entry) => entry.id === teacherId)?.groupIds).toContain(halaqaId);
  });
});

describe("migration 0004 (backfill)", () => {
  it("gives existing teachers an account and can be replayed safely", async () => {
    const staffId = await seedStaff(MIGRATION_EMAIL, "DIR-TEST Migration");
    const sql = readFileSync(new URL("../../drizzle/0004_v5_teacher_accounts.sql", import.meta.url), "utf-8");

    await pg.query(sql);
    const first = await pg.query(`SELECT user_id FROM staff WHERE id = $1`, [staffId]);
    expect(first.rows[0].user_id).toBeTypeOf("number");

    await pg.query(sql);
    const second = await pg.query(`SELECT user_id FROM staff WHERE id = $1`, [staffId]);
    expect(second.rows[0].user_id).toBe(first.rows[0].user_id);
    const count = await pg.query(`SELECT count(*)::int AS n FROM users WHERE email = $1`, [MIGRATION_EMAIL]);
    expect(count.rows[0].n).toBe(1);
  });
});
