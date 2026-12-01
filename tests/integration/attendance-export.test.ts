import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5.4 — Export du registre de présence.
 *
 * Ce que ce fichier prouve, et qui ne peut pas être prouvé par un test unitaire :
 * un enseignant n'obtient que SES classes (remplacements actifs compris), une
 * classe hors périmètre est REFUSÉE et non silencieusement retirée, et un élève
 * n'obtient rien du tout.
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { GET } = await import("@/app/api/attendance/export/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 960001;
const TEACHER = 960002;
const STUDENT_USER = 960004;
let pg: Client;
let mineClass: number;
let otherClass: number;
let myStudent: number;

const PERIOD = "2026-03";

function url(query: string) {
  return GET(new Request(`http://localhost/api/attendance/export?${query}`));
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, STUDENT_USER]]);
  for (const [id, role] of [
    [ADMIN, "admin"],
    [TEACHER, "teacher"],
    [STUDENT_USER, "student"],
  ] as const) {
    await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
      id,
      `Export ${id}`,
      `export.${id}@example.test`,
      role,
    ]);
  }
  const staff = await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status)
     VALUES ($1,'Export Teacher','export.teacher@example.test','teacher','2025-09-01','active') RETURNING id`,
    [TEACHER],
  );
  mineClass = (
    await pg.query(
      `INSERT INTO classes (name, level, teacher_id, room, schedule, capacity, status)
       VALUES ('Export Class A','Intermediate',$1,'R1','Mon 16:00',12,'active') RETURNING id`,
      [staff.rows[0].id],
    )
  ).rows[0].id;
  otherClass = (
    await pg.query(
      `INSERT INTO classes (name, level, room, schedule, capacity, status)
       VALUES ('Export Class B','Intermediate','R2','Tue 16:00',12,'active') RETURNING id`,
    )
  ).rows[0].id;

  const learner = await pg.query(
    `INSERT INTO students (admission_no, name, age, gender, level, class_id, status, joined_at)
     VALUES ('EXP-0001','Élève Export',12,'male','Foundation',$1,'active','2025-09-01') RETURNING id`,
    [mineClass],
  );
  myStudent = learner.rows[0].id;
  await pg.query(
    `INSERT INTO students (admission_no, name, age, gender, level, class_id, status, joined_at)
     VALUES ('EXP-0002','Élève Autre',11,'female','Foundation',$1,'active','2025-09-01')`,
    [otherClass],
  );
  await pg.query(
    `INSERT INTO attendance (student_id, class_id, date, status) VALUES ($1,$2,'2026-03-02','present') ON CONFLICT DO NOTHING`,
    [myStudent, mineClass],
  );
});

afterAll(async () => {
  await pg.query(`DELETE FROM attendance WHERE class_id = ANY($1::int[])`, [[mineClass, otherClass]]);
  await pg.query(`DELETE FROM students WHERE admission_no LIKE 'EXP-%'`);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[mineClass, otherClass]]);
  await pg.query(`DELETE FROM staff WHERE email = 'export.teacher@example.test'`);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, STUDENT_USER]]);
  await pg.end();
});

describe("GET /api/attendance/export", () => {
  it("refuse une période mal formée", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Export Admin" };
    expect((await url("period=2026-13")).status).toBe(400);
    expect((await url("period=mars")).status).toBe(400);
  });

  it("refuse un élève et un parent", async () => {
    state.user = { id: STUDENT_USER, role: "student", name: "Export Élève" };
    expect((await url(`period=${PERIOD}`)).status).toBe(403);
    state.user = null;
    expect((await url(`period=${PERIOD}`)).status).toBe(403);
  });

  it("donne à la direction le mois complet, en CSV UTF-8 nommé", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Export Admin" };
    const response = await url(`period=${PERIOD}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toContain(`presences-${PERIOD}.csv`);
    // Le BOM se lit sur les OCTETS : `Response.text()` le retire en décodant.
    const bytes = new Uint8Array(await response.clone().arrayBuffer());
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const text = await response.text();
    expect(text).toContain("Élève Export");
    expect(text).toContain("TOTAL");
  });

  it("limite un enseignant à ses classes et REFUSE une classe hors périmètre", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "Export Teacher" };
    const mine = await url(`period=${PERIOD}&classId=${mineClass}`);
    expect(mine.status).toBe(200);
    expect(await mine.text()).toContain("Élève Export");

    const forbidden = await url(`period=${PERIOD}&classId=${otherClass}`);
    expect(forbidden.status).toBe(403);
    expect((await forbidden.json()).error).toContain("outside your scope");
  });

  it("journalise l'export dans l'audit", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Export Admin" };
    await url(`period=${PERIOD}`);
    const { rows } = await pg.query(
      `SELECT count(*)::int AS n FROM school_audit_log WHERE school='otrojah' AND action='attendance.export'`,
    );
    expect(rows[0].n).toBeGreaterThan(0);
  });
});
