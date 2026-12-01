import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-6.29 — Rapport mensuel consolidé, sur de vraies tables.
 *
 * Ce qu'un test unitaire ne peut pas prouver :
 *  - le périmètre est **celui du registre** : un enseignant ne voit que ses
 *    classes, une classe hors périmètre est refusée (403) et non retirée ;
 *  - une famille n'obtient rien, même en connaissant l'URL ;
 *  - les chiffres servis viennent bien des trois tables (présence, évaluations,
 *    révisions) et pas d'un calcul parallèle ;
 *  - l'export CSV porte le même contenu que l'écran.
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));

const { GET } = await import("@/app/api/reports/monthly/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 962001;
const TEACHER = 962002;
const PARENT = 962003;
const PERIOD = "2026-05";

let pg: Client;
let mineClass: number;
let otherClass: number;
let assiduous: number;
let struggling: number;

const url = (query: string) => GET(new Request(`http://localhost/api/reports/monthly?${query}`));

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
      `RPTM ${id}`,
      `rptm.${id}@example.test`,
      role,
    ]);
  }
  const staff = await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status)
     VALUES ($1,'RPTM Teacher','rptm.teacher@example.test','teacher','2025-09-01','active') RETURNING id`,
    [TEACHER],
  );
  mineClass = (
    await pg.query(
      `INSERT INTO classes (name, level, teacher_id, room, schedule, capacity, status)
       VALUES ('RPTM Classe A','Intermediate',$1,'R1','Mon 16:00',12,'active') RETURNING id`,
      [staff.rows[0].id],
    )
  ).rows[0].id;
  otherClass = (
    await pg.query(
      `INSERT INTO classes (name, level, room, schedule, capacity, status)
       VALUES ('RPTM Classe B','Intermediate','R2','Tue 16:00',12,'active') RETURNING id`,
    )
  ).rows[0].id;

  assiduous = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, gender, level, class_id, status, joined_at)
       VALUES ('RPTM-0001','RPTM Élève Assidu',12,'male','Foundation',$1,'active','2025-09-01') RETURNING id`,
      [mineClass],
    )
  ).rows[0].id;
  struggling = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, gender, level, class_id, status, joined_at)
       VALUES ('RPTM-0002','RPTM Élève Fragile',11,'female','Foundation',$1,'active','2025-09-01') RETURNING id`,
      [mineClass],
    )
  ).rows[0].id;

  // Assidu : trois présences et une note de 90.
  for (const date of ["2026-05-04", "2026-05-05", "2026-05-06"]) {
    await pg.query(
      `INSERT INTO attendance (student_id, class_id, date, status) VALUES ($1,$2,$3,'present')
       ON CONFLICT DO NOTHING`,
      [assiduous, mineClass, date],
    );
  }
  await pg.query(
    `INSERT INTO evaluations (student_id, scheduled_for, status, surah_name, score, tajweed, fluency)
     VALUES ($1,'2026-05-07','completed','Al-Fatiha',90,80,70)`,
    [assiduous],
  );
  // Fragile : trois absences injustifiées, évaluation planifiée jamais notée.
  for (const date of ["2026-05-04", "2026-05-05", "2026-05-06"]) {
    await pg.query(
      `INSERT INTO attendance (student_id, class_id, date, status) VALUES ($1,$2,$3,'absent')
       ON CONFLICT DO NOTHING`,
      [struggling, mineClass, date],
    );
  }
  await pg.query(
    `INSERT INTO evaluations (student_id, scheduled_for, status, surah_name)
     VALUES ($1,'2026-05-07','scheduled','Al-Baqara')`,
    [struggling],
  );
  // Une révision faite, une planifiée non faite.
  await pg.query(
    `INSERT INTO revisions (student_id, title, scheduled_for, completed_at, result)
     VALUES ($1,'RPTM révision','2026-05-08', now(), 'good')`,
    [assiduous],
  );
  await pg.query(`INSERT INTO revisions (student_id, title, scheduled_for) VALUES ($1,'RPTM oubliée','2026-05-09')`, [
    assiduous,
  ]);
});

afterAll(async () => {
  await pg.query(`DELETE FROM attendance WHERE class_id = ANY($1::int[])`, [[mineClass, otherClass]]);
  await pg.query(`DELETE FROM revisions WHERE title LIKE 'RPTM%'`);
  await pg.query(`DELETE FROM evaluations WHERE student_id IN (SELECT id FROM students WHERE admission_no LIKE 'RPTM-%')`);
  await pg.query(`DELETE FROM students WHERE admission_no LIKE 'RPTM-%'`);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[mineClass, otherClass]]);
  await pg.query(`DELETE FROM staff WHERE email = 'rptm.teacher@example.test'`);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, PARENT]]);
  await pg.end();
});

describe("GET /api/reports/monthly", () => {
  it("refuse une période mal formée", async () => {
    state.user = { id: ADMIN, role: "admin", name: "RPTM Admin" };
    expect((await url("period=2026-13")).status).toBe(400);
    expect((await url("period=mai")).status).toBe(400);
  });

  it("refuse une famille et un visiteur non connecté", async () => {
    state.user = { id: PARENT, role: "parent", name: "RPTM Parent" };
    expect((await url(`period=${PERIOD}`)).status).toBe(403);
    state.user = null;
    expect((await url(`period=${PERIOD}`)).status).toBe(403);
  });

  it("croise présence, évaluations et révisions pour la direction", async () => {
    state.user = { id: ADMIN, role: "admin", name: "RPTM Admin" };
    const response = await url(`period=${PERIOD}&classId=${mineClass}`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ period: PERIOD, from: "2026-05-01", to: "2026-05-31" });

    const good = body.students.find((row: { studentId: number }) => row.studentId === assiduous);
    expect(good.attendance).toMatchObject({ present: 3, recorded: 3, rate: 100 });
    expect(good.evaluations).toMatchObject({ count: 1, graded: 1, averageScore: 90 });
    // Une révision faite, l'autre restée planifiée : 1, pas 2.
    expect(good.revisionsCompleted).toBe(1);
    expect(good.attention).toEqual([]);

    const fragile = body.students.find((row: { studentId: number }) => row.studentId === struggling);
    expect(fragile.attendance).toMatchObject({ absent: 3, rate: 0 });
    expect(fragile.evaluations.graded).toBe(0);
    expect(fragile.attention).toEqual(["low_attendance", "unjustified_absences", "no_evaluation"]);

    // Couverture : un seul élève réellement noté sur deux.
    expect(body.totals).toMatchObject({ students: 2, evaluationCoverage: 50, attention: 1 });
    const klass = body.classes.find((row: { className: string }) => row.className === "RPTM Classe A");
    expect(klass).toMatchObject({ students: 2, attendanceRate: 50, evaluated: 1, coverage: 50 });
  });

  it("limite un enseignant à ses classes et refuse celles des autres", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "RPTM Teacher" };
    const mine = await (await url(`period=${PERIOD}`)).json();
    expect(mine.classIds).toEqual([mineClass]);
    expect(mine.classes.map((row: { className: string }) => row.className)).toEqual(["RPTM Classe A"]);

    const refused = await url(`period=${PERIOD}&classId=${otherClass}`);
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toContain("outside your scope");
  });

  it("exporte le même contenu en CSV", async () => {
    state.user = { id: ADMIN, role: "admin", name: "RPTM Admin" };
    const response = await url(`period=${PERIOD}&classId=${mineClass}&format=csv`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    // `text()` retire le BOM au décodage : on lit les octets pour vérifier qu'il
    // est bien là, c'est lui qui fait ouvrir les accents correctement dans Excel.
    const bytes = new Uint8Array(await response.clone().arrayBuffer());
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = await response.text();
    expect(csv).toContain("RPTM Élève Assidu");
    expect(csv).toContain("Absences injustifiées répétées");
    expect(csv).toContain("Rapport mensuel consolidé");
  });
});
