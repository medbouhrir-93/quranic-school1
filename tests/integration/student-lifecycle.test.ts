import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5.4 / V5.5 — Vie d'un élève : absence signalée à la famille, transfert de
 * classe, archivage.
 *
 * Trois choses ne peuvent être prouvées qu'ici, contre la vraie base :
 *  - l'absence crée UNE notification, et une seule, même après correction ;
 *  - un transfert respecte la capacité et laisse une trace d'audit ;
 *  - un archivage ne supprime ni les présences ni l'historique.
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { POST: attendancePost } = await import("@/app/api/attendance/route");
const { POST: transferPost } = await import("@/app/api/students/transfer/route");
const { POST: archivePost } = await import("@/app/api/students/archive/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 950001;
const PARENT = 950002;
const TEACHER_USER = 950003;
const LEARNER = 950010;
const LEARNER_2 = 950011;
let pg: Client;
let sourceClass: number;
let targetClass: number;
let fullClass: number;

const DATE = "2026-04-07";

const json = (body: unknown) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM notifications WHERE student_id = ANY($1::int[])`, [[LEARNER, LEARNER_2]]);
  await pg.query(`DELETE FROM students WHERE id = ANY($1::int[])`, [[LEARNER, LEARNER_2]]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, PARENT, TEACHER_USER]]);

  for (const [id, role, name] of [
    [ADMIN, "admin", "Life Admin"],
    [PARENT, "parent", "Life Parent"],
    [TEACHER_USER, "teacher", "Life Teacher"],
  ] as const) {
    await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
      id,
      name,
      `life.${id}@example.test`,
      role,
    ]);
  }

  sourceClass = (
    await pg.query(
      `INSERT INTO classes (name, level, room, schedule, capacity, status)
       VALUES ('Life Source','Foundation','L1','Mon 10:00',12,'active') RETURNING id`,
    )
  ).rows[0].id;
  targetClass = (
    await pg.query(
      `INSERT INTO classes (name, level, room, schedule, capacity, status)
       VALUES ('Life Target','Foundation','L2','Mon 11:00',2,'active') RETURNING id`,
    )
  ).rows[0].id;
  fullClass = (
    await pg.query(
      `INSERT INTO classes (name, level, room, schedule, capacity, status)
       VALUES ('Life Full','Foundation','L3','Mon 12:00',1,'active') RETURNING id`,
    )
  ).rows[0].id;

  for (const [id, admission, classId, parentId] of [
    [LEARNER, "LIFE-001", sourceClass, PARENT],
    [LEARNER_2, "LIFE-002", fullClass, null],
  ] as const) {
    await pg.query(
      `INSERT INTO students (id, admission_no, name, age, gender, level, class_id, status, joined_at, parent_id)
       VALUES ($1,$2,$3,11,'male','Foundation',$4,'active','2025-09-01',$5)`,
      [id, admission, `Life Learner ${id}`, classId, parentId],
    );
  }
});

afterAll(async () => {
  await pg.query(`DELETE FROM notifications WHERE student_id = ANY($1::int[])`, [[LEARNER, LEARNER_2]]);
  await pg.query(`DELETE FROM attendance WHERE student_id = ANY($1::int[])`, [[LEARNER, LEARNER_2]]);
  await pg.query(`DELETE FROM students WHERE id = ANY($1::int[])`, [[LEARNER, LEARNER_2]]);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[sourceClass, targetClass, fullClass]]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, PARENT, TEACHER_USER]]);
  await pg.end();
});

describe("absence signalée à la famille", () => {
  it("crée une notification unique, même si le registre est réenregistré", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Life Admin" };
    const body = {
      classId: sourceClass,
      date: DATE,
      records: [{ studentId: LEARNER, status: "absent" }],
    };
    const first = await attendancePost(json(body));
    expect(first.status).toBe(200);
    expect((await first.clone().json()).notified).toBe(1);

    const second = await attendancePost(json(body));
    expect(second.status).toBe(200);
    expect((await second.json()).notified).toBe(0);

    const { rows } = await pg.query(
      `SELECT count(*)::int AS n FROM notifications WHERE student_id = $1 AND type = 'absence'`,
      [LEARNER],
    );
    expect(rows[0].n).toBe(1);
  });

  it("ne prévient pas la famille d'un retard", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Life Admin" };
    const response = await attendancePost(
      json({
        classId: sourceClass,
        date: "2026-04-08",
        records: [{ studentId: LEARNER, status: "late" }],
      }),
    );
    expect((await response.json()).notified).toBe(0);
  });
});

describe("transfert d'élève", () => {
  it("refuse un enseignant et exige un motif", async () => {
    state.user = { id: TEACHER_USER, role: "teacher", name: "Life Teacher" };
    const refused = await transferPost(json({ studentId: LEARNER, classId: targetClass, reason: "essai" }));
    expect(refused.status).toBe(403);

    state.user = { id: ADMIN, role: "admin", name: "Life Admin" };
    const noReason = await transferPost(json({ studentId: LEARNER, classId: targetClass }));
    expect(noReason.status).toBe(400);
  });

  it("refuse une classe pleine et une classe identique", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Life Admin" };
    // fullClass a une capacité de 1 et contient déjà LEARNER_2.
    const full = await transferPost(json({ studentId: LEARNER, classId: fullClass, reason: "test capacité" }));
    expect(full.status).toBe(409);
    expect((await full.json()).error).toContain("full");

    const same = await transferPost(json({ studentId: LEARNER, classId: sourceClass, reason: "test doublon" }));
    expect(same.status).toBe(409);
  });

  it("transfère, journalise ancienne et nouvelle classe, et déplace l'élève", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Life Admin" };
    const response = await transferPost(
      json({ studentId: LEARNER, classId: targetClass, reason: "Passage au niveau suivant" }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.student.classId).toBe(targetClass);

    const { rows } = await pg.query(
      `SELECT before, after, reason FROM school_audit_log
        WHERE school='otrojah' AND action='student.transfer' AND entity_id = $1
        ORDER BY id DESC LIMIT 1`,
      [LEARNER],
    );
    expect(rows[0].before.classId).toBe(sourceClass);
    expect(rows[0].after.classId).toBe(targetClass);
    expect(rows[0].reason).toBe("Passage au niveau suivant");
  });
});

describe("archivage", () => {
  it("exige un motif, archive une seule fois, et conserve les présences", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Life Admin" };
    expect((await archivePost(json({ studentId: LEARNER }))).status).toBe(400);

    const archived = await archivePost(json({ studentId: LEARNER, reason: "Déménagement de la famille" }));
    expect(archived.status).toBe(200);
    expect((await archived.json()).student.status).toBe("archived");

    const twice = await archivePost(json({ studentId: LEARNER, reason: "Déménagement de la famille" }));
    expect(twice.status).toBe(409);

    // Rien n'est supprimé : les présences et la notification restent lisibles.
    const attendance = await pg.query(`SELECT count(*)::int AS n FROM attendance WHERE student_id = $1`, [LEARNER]);
    expect(attendance.rows[0].n).toBeGreaterThan(0);
    const notices = await pg.query(
      `SELECT count(*)::int AS n FROM notifications WHERE student_id = $1 AND type = 'absence'`,
      [LEARNER],
    );
    expect(notices.rows[0].n).toBe(1);

    // Et l'archivage est tracé.
    const audit = await pg.query(
      `SELECT count(*)::int AS n FROM school_audit_log WHERE action='student.archive' AND entity_id = $1`,
      [LEARNER],
    );
    expect(audit.rows[0].n).toBe(1);
  });
});
