import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-6.26 — Les présences d'un mois à l'écran (`GET /api/attendance/report`).
 *
 * Ce qui ne peut pas être prouvé par un test unitaire :
 *  - un enseignant ne voit QUE ses classes, et une classe hors périmètre est
 *    REFUSÉE (403) au lieu d'être silencieusement retirée de la réponse ;
 *  - une famille n'obtient rien ;
 *  - les chiffres servis à l'écran sont ceux du même rapport que le CSV.
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));

const { GET } = await import("@/app/api/attendance/report/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 961001;
const TEACHER = 961002;
const PARENT = 961004;
let pg: Client;
let mineClass: number;
let otherClass: number;
let emptyClass: number;
let learnerA: number;
let learnerB: number;

const PERIOD = "2026-04";

const url = (query: string) => GET(new Request(`http://localhost/api/attendance/report?${query}`));

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, PARENT]]);
  for (const [id, role] of [
    [ADMIN, "admin"],
    [TEACHER, "teacher"],
    [PARENT, "parent"],
  ] as const) {
    await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
      id,
      `RPT ${id}`,
      `rpt.${id}@example.test`,
      role,
    ]);
  }
  const staff = await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status)
     VALUES ($1,'RPT Teacher','rpt.teacher@example.test','teacher','2025-09-01','active') RETURNING id`,
    [TEACHER],
  );
  mineClass = (
    await pg.query(
      `INSERT INTO classes (name, level, teacher_id, room, schedule, capacity, status)
       VALUES ('RPT Classe A','Intermediate',$1,'R1','Mon 16:00',12,'active') RETURNING id`,
      [staff.rows[0].id],
    )
  ).rows[0].id;
  otherClass = (
    await pg.query(
      `INSERT INTO classes (name, level, room, schedule, capacity, status)
       VALUES ('RPT Classe B','Intermediate','R2','Tue 16:00',12,'active') RETURNING id`,
    )
  ).rows[0].id;
  emptyClass = (
    await pg.query(
      `INSERT INTO classes (name, level, room, schedule, capacity, status)
       VALUES ('RPT Classe Vide','Foundation','R3','Wed 16:00',12,'active') RETURNING id`,
    )
  ).rows[0].id;

  learnerA = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, gender, level, class_id, status, joined_at)
       VALUES ('RPT-0001','RPT Élève A',12,'male','Foundation',$1,'active','2025-09-01') RETURNING id`,
      [mineClass],
    )
  ).rows[0].id;
  learnerB = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, gender, level, class_id, status, joined_at)
       VALUES ('RPT-0002','RPT Élève B',11,'female','Foundation',$1,'active','2025-09-01') RETURNING id`,
      [mineClass],
    )
  ).rows[0].id;

  // A : présent, retard, absent (3 jours renseignés). B : une absence justifiée.
  for (const [student, date, status] of [
    [learnerA, "2026-04-06", "present"],
    [learnerA, "2026-04-07", "late"],
    [learnerA, "2026-04-08", "absent"],
    [learnerB, "2026-04-06", "excused"],
  ] as const) {
    await pg.query(
      `INSERT INTO attendance (student_id, class_id, date, status) VALUES ($1,$2,$3,$4)
       ON CONFLICT DO NOTHING`,
      [student, mineClass, date, status],
    );
  }
});

afterAll(async () => {
  await pg.query(`DELETE FROM attendance WHERE class_id = ANY($1::int[])`, [[mineClass, otherClass, emptyClass]]);
  await pg.query(`DELETE FROM students WHERE admission_no LIKE 'RPT-%'`);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[mineClass, otherClass, emptyClass]]);
  await pg.query(`DELETE FROM staff WHERE email = 'rpt.teacher@example.test'`);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, PARENT]]);
  await pg.end();
});

describe("GET /api/attendance/report", () => {
  it("refuse une période mal formée, en le disant", async () => {
    state.user = { id: ADMIN, role: "admin", name: "RPT Admin" };
    const response = await url("period=2026-13");
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("YYYY-MM");
  });

  it("refuse une famille et un visiteur non connecté", async () => {
    state.user = { id: PARENT, role: "parent", name: "RPT Parent" };
    expect((await url(`period=${PERIOD}`)).status).toBe(403);
    state.user = null;
    expect((await url(`period=${PERIOD}`)).status).toBe(403);
  });

  it("sert à la direction les chiffres du mois, classe par classe", async () => {
    state.user = { id: ADMIN, role: "admin", name: "RPT Admin" };
    const response = await url(`period=${PERIOD}&classId=${mineClass}`);
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.period).toBe(PERIOD);
    expect(body.from).toBe("2026-04-01");
    expect(body.to).toBe("2026-04-30");

    const studentA = body.students.find((row: { studentId: number }) => row.studentId === learnerA);
    expect(studentA).toMatchObject({ present: 1, late: 1, absent: 1, excused: 0, recorded: 3 });
    // 2 journées de présence (dont un retard) sur 3 renseignées. Le rapport par
    // élève garde une décimale ; les totaux par classe arrondissent (voir plus bas).
    expect(studentA.rate).toBe(66.7);

    const studentB = body.students.find((row: { studentId: number }) => row.studentId === learnerB);
    // Une absence justifiée reste une absence : elle ne gonfle pas le taux.
    expect(studentB).toMatchObject({ absent: 0, excused: 1, recorded: 1, rate: 0 });

    expect(body.totals).toMatchObject({ present: 1, late: 1, absent: 1, excused: 1, recorded: 4 });
    const klass = body.classes.find((row: { className: string }) => row.className === "RPT Classe A");
    expect(klass).toMatchObject({ students: 2, recorded: 4, rate: 50 });
  });

  it("montre une classe sans présence, avec un taux vide plutôt que 0 %", async () => {
    state.user = { id: ADMIN, role: "admin", name: "RPT Admin" };
    const body = await (await url(`period=${PERIOD}&classId=${emptyClass}`)).json();
    expect(body.students).toEqual([]);
    expect(body.classes).toHaveLength(1);
    expect(body.classes[0]).toMatchObject({ className: "RPT Classe Vide", recorded: 0, rate: null });
  });

  it("limite un enseignant à ses propres classes", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "RPT Teacher" };
    const body = await (await url(`period=${PERIOD}`)).json();
    expect(body.classIds).toEqual([mineClass]);
    expect(body.classes.map((row: { className: string }) => row.className)).toEqual(["RPT Classe A"]);
  });

  it("refuse une classe hors du périmètre de l'enseignant, au lieu de l'ignorer", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "RPT Teacher" };
    const response = await url(`period=${PERIOD}&classId=${otherClass}`);
    expect(response.status).toBe(403);
    expect((await response.json()).error).toContain("outside your scope");
  });

  it("refuse un identifiant de classe absurde", async () => {
    state.user = { id: ADMIN, role: "admin", name: "RPT Admin" };
    expect((await url(`period=${PERIOD}&classId=abc`)).status).toBe(400);
  });
});
