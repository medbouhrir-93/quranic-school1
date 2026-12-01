import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5.1 — « L'enseignant ne voit que ses élèves. »
 *
 * Deux verrous, testés séparément :
 *  1. le tableau de bord (`getSchoolData`) ne SÉRIALISE pas les élèves des autres ;
 *  2. l'écriture reste refusée côté API même si un élève étranger est nommé à la main.
 *
 * Un test d'affichage ne suffirait pas : ce qui n'est pas masqué à l'écran reste
 * lisible dans le navigateur.
 */
type Identity = { id: number; role: "admin" | "teacher" | "parent" | "student" } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));

const { getSchoolData } = await import("@/lib/data");
const { GET: resourcesGet, POST: resourcesPost, PATCH: resourcesPatch } = await import("@/app/api/resources/[resource]/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;
const ADMIN = 930001;
const TEACHER = 930002;
const OTHER_TEACHER = 930003;
let staffId: number;
let otherStaffId: number;
let classId: number;
let otherClassId: number;
let ownStudent: number;
let foreignStudent: number;

const ctx = (resource: string) => ({ params: Promise.resolve({ resource }) });

async function seedUser(id: number, role: string) {
  await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
  await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
    id,
    `V51 ${id}`,
    `v51.${id}@example.test`,
    role,
  ]);
}

async function seedStaff(id: number, name: string) {
  await seedUser(id, "teacher");
  const { rows } = await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status) VALUES ($1,$2,$3,'teacher','2025-09-01','active') RETURNING id`,
    [id, name, `v51.${id}@example.test`],
  );
  return rows[0].id as number;
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM teacher_replacements`);
  await seedUser(ADMIN, "admin");
  staffId = await seedStaff(TEACHER, "Titulaire V51");
  otherStaffId = await seedStaff(OTHER_TEACHER, "Autre titulaire V51");

  classId = (
    await pg.query(
      `INSERT INTO classes (name, teacher_id, level, room, schedule) VALUES ('V51 Classe A', $1, 'Beginner', 'S1', 'lundi') RETURNING id`,
      [staffId],
    )
  ).rows[0].id;
  otherClassId = (
    await pg.query(
      `INSERT INTO classes (name, teacher_id, level, room, schedule) VALUES ('V51 Classe B', $1, 'Beginner', 'S2', 'mardi') RETURNING id`,
      [otherStaffId],
    )
  ).rows[0].id;

  ownStudent = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, class_id, teacher_id, status, gender, joined_at)
       VALUES ('V51-A', 'Élève de la classe A', 9, $1, $2, 'active', 'male', '2025-09-01') RETURNING id`,
      [classId, staffId],
    )
  ).rows[0].id;
  foreignStudent = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, class_id, teacher_id, status, gender, joined_at)
       VALUES ('V51-B', 'Élève de la classe B', 10, $1, $2, 'active', 'male', '2025-09-01') RETURNING id`,
      [otherClassId, otherStaffId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  await pg.query(`DELETE FROM teacher_replacements`);
  await pg.query(`DELETE FROM attendance WHERE student_id = ANY($1::int[])`, [[ownStudent, foreignStudent]]);
  await pg.query(`DELETE FROM memorizations WHERE student_id = ANY($1::int[])`, [[ownStudent, foreignStudent]]);
  await pg.query(`DELETE FROM daily_goals WHERE student_id = ANY($1::int[])`, [[ownStudent, foreignStudent]]);
  await pg.query(`DELETE FROM learning_plans WHERE student_id = ANY($1::int[])`, [[ownStudent, foreignStudent]]);
  await pg.query(`DELETE FROM notifications WHERE student_id = ANY($1::int[])`, [[ownStudent, foreignStudent]]);
  await pg.query(`DELETE FROM payments WHERE student_id = ANY($1::int[])`, [[ownStudent, foreignStudent]]);
  await pg.query(`DELETE FROM students WHERE id = ANY($1::int[])`, [[ownStudent, foreignStudent]]);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[classId, otherClassId]]);
  await pg.query(`DELETE FROM staff WHERE user_id = ANY($1::int[])`, [[TEACHER, OTHER_TEACHER]]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, OTHER_TEACHER]]);
  await pg.end();
});

beforeEach(async () => {
  await pg.query(`DELETE FROM teacher_replacements`);
  state.user = { id: TEACHER, role: "teacher" };
});

describe("tableau de bord : ce qui part vers le navigateur", () => {
  it("un enseignant ne reçoit que ses propres élèves", async () => {
    const data = await getSchoolData(state.user);
    const ids = data.students.map((student) => student.id);
    expect(ids).toContain(ownStudent);
    expect(ids).not.toContain(foreignStudent);
  });

  it("un enseignant ne reçoit ni paiements, ni dépenses, ni rappels d'impayés", async () => {
    const data = await getSchoolData(state.user);
    expect(data.payments).toEqual([]);
    expect(data.expenses).toEqual([]);
    expect(data.paymentReminders).toEqual([]);
  });

  it("les lignes rattachées à un élève étranger ne fuient pas non plus", async () => {
    await pg.query(`INSERT INTO attendance (student_id, date, status) VALUES ($1, '2026-01-05', 'present')`, [ownStudent]);
    await pg.query(`INSERT INTO attendance (student_id, date, status) VALUES ($1, '2026-01-05', 'present')`, [foreignStudent]);
    const data = await getSchoolData(state.user);
    const studentIds = data.attendance.map((row) => row.studentId);
    expect(studentIds).toContain(ownStudent);
    expect(studentIds).not.toContain(foreignStudent);
    await pg.query(`DELETE FROM attendance WHERE date = '2026-01-05'`);
  });

  it("un remplacement actif élargit le périmètre, sa révocation le referme", async () => {
    await pg.query(
      `INSERT INTO teacher_replacements (school, group_id, holder_user_id, substitute_user_id, starts_at, ends_at, status, created_by)
       VALUES ('otrojah', $1, $2, $3, $4, $5, 'active', $6)`,
      [otherClassId, OTHER_TEACHER, TEACHER, new Date(Date.now() - 86400000).toISOString(), new Date(Date.now() + 604800000).toISOString(), ADMIN],
    );
    const withReplacement = await getSchoolData(state.user);
    expect(withReplacement.students.map((student) => student.id)).toContain(foreignStudent);

    await pg.query(`UPDATE teacher_replacements SET status = 'revoked'`);
    const revoked = await getSchoolData(state.user);
    expect(revoked.students.map((student) => student.id)).not.toContain(foreignStudent);
  });

  it("la direction reçoit toujours tout", async () => {
    state.user = { id: ADMIN, role: "admin" };
    const data = await getSchoolData(state.user);
    const ids = data.students.map((student) => student.id);
    expect(ids).toContain(ownStudent);
    expect(ids).toContain(foreignStudent);
    expect(Array.isArray(data.expenses)).toBe(true);
  });
});

describe("API /api/resources : lecture et écriture", () => {
  it("GET students ne renvoie pas l'élève d'un autre enseignant", async () => {
    const response = await resourcesGet(new Request("http://localhost/api/resources/students"), ctx("students"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { rows: { id: number }[] };
    const ids = body.rows.map((row) => row.id);
    expect(ids).toContain(ownStudent);
    expect(ids).not.toContain(foreignStudent);
  });

  it("POST attendance sur l'élève d'un autre enseignant est refusé (403)", async () => {
    const response = await resourcesPost(
      new Request("http://localhost/api/resources/attendance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ studentId: foreignStudent, date: "2026-01-06", status: "present" }),
      }),
      ctx("attendance"),
    );
    expect(response.status).toBe(403);
    const { rows } = await pg.query(`SELECT count(*)::int AS n FROM attendance WHERE date = '2026-01-06'`);
    expect(rows[0].n).toBe(0);
  });

  it("une notification d'un élève étranger ne peut pas être modifiée (403)", async () => {
    const { rows } = await pg.query(
      `INSERT INTO notifications (user_id, student_id, title, body, type) VALUES ($1, $2, 'V51', 'V51', 'info') RETURNING id`,
      [OTHER_TEACHER, foreignStudent],
    );
    const response = await resourcesPatch(
      new Request("http://localhost/api/resources/notifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: rows[0].id, read: true }),
      }),
      ctx("notifications"),
    );
    expect(response.status).toBe(403);
    await pg.query(`DELETE FROM notifications WHERE id = $1`, [rows[0].id]);
  });

  it("un enseignant peut marquer comme lue sa propre notification", async () => {
    const { rows } = await pg.query(
      `INSERT INTO notifications (user_id, title, body, type) VALUES ($1, 'V51 perso', 'V51', 'info') RETURNING id`,
      [TEACHER],
    );
    const response = await resourcesPatch(
      new Request("http://localhost/api/resources/notifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: rows[0].id, read: true }),
      }),
      ctx("notifications"),
    );
    expect(response.status).toBe(200);
    await pg.query(`DELETE FROM notifications WHERE id = $1`, [rows[0].id]);
  });

  it("POST attendance sur son propre élève est accepté", async () => {
    const response = await resourcesPost(
      new Request("http://localhost/api/resources/attendance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ studentId: ownStudent, date: "2026-01-07", status: "present" }),
      }),
      ctx("attendance"),
    );
    expect(response.status).toBe(201);
    await pg.query(`DELETE FROM attendance WHERE date = '2026-01-07'`);
  });
});
