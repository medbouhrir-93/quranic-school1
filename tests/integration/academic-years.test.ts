import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * V5-6.17 — Années scolaires et réinscriptions, au niveau HTTP.
 *
 * L'authentification est simulée ; validation, autorisation, transactions,
 * notifications et journal d'audit tournent pour de vrai. Ce que ces tests
 * protègent : deux années ne peuvent pas être ouvertes en même temps, un élève
 * ne peut pas être réinscrit deux fois, et une réinscription en attente ne
 * déplace personne.
 */
type Identity = { id: number; role: "admin" | "teacher" | "parent" | "student" } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));

const { GET: yearsGet, POST: yearsPost, PATCH: yearsPatch } = await import("@/app/api/academic-years/route");
const {
  GET: rosterGet,
  POST: enrolPost,
  PATCH: enrolPatch,
} = await import("@/app/api/academic-years/enrollments/route");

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
const TEACHER = 950002;
const PARENT = 950003;
let staffId: number;
let classA: number;
let classB: number;
let studentActive: number;
let studentArchived: number;

function jsonRequest(url: string, body: unknown, method = "POST") {
  return new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

async function seedUser(id: number, role: string) {
  await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
  await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [id, `V517 ${id}`, `v517.${id}@example.test`, role]);
}

async function clearYears() {
  await pg.query(`DELETE FROM student_enrollments`);
  await pg.query(`DELETE FROM academic_years`);
  await pg.query(`DELETE FROM notifications WHERE type = 'enrollment'`);
}

async function makeYear(label: string, startsOn: string, endsOn: string, status = "draft") {
  return (await pg.query(`INSERT INTO academic_years (school, label, starts_on, ends_on, status) VALUES ('otrojah',$1,$2,$3,$4) RETURNING id`, [label, startsOn, endsOn, status])).rows[0].id as number;
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await seedUser(ADMIN, "admin");
  await seedUser(PARENT, "parent");
  await seedUser(TEACHER, "teacher");
  staffId = (await pg.query(`INSERT INTO staff (user_id, name, email, role, hired_at, status) VALUES ($1,'V517 Titulaire','v517.staff@example.test','teacher','2025-09-01','active') RETURNING id`, [TEACHER])).rows[0].id;
  classA = (await pg.query(`INSERT INTO classes (name, teacher_id, level, room, schedule) VALUES ('V517 Classe A', $1, 'Beginner', 'S1', 'lundi') RETURNING id`, [staffId])).rows[0].id;
  classB = (await pg.query(`INSERT INTO classes (name, teacher_id, level, room, schedule) VALUES ('V517 Classe B', $1, 'Beginner', 'S2', 'mardi') RETURNING id`, [staffId])).rows[0].id;
  studentActive = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, class_id, teacher_id, parent_id, status, gender, joined_at)
       VALUES ('V517-1', 'Élève Actif', 10, $1, $2, $3, 'active', 'male', '2024-09-01') RETURNING id`,
      [classA, staffId, PARENT],
    )
  ).rows[0].id;
  studentArchived = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, class_id, teacher_id, status, gender, joined_at)
       VALUES ('V517-2', 'Élève Revenu', 11, NULL, $1, 'archived', 'male', '2023-09-01') RETURNING id`,
      [staffId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  await clearYears();
  await pg.query(`DELETE FROM notifications WHERE student_id = ANY($1::int[])`, [[studentActive, studentArchived]]);
  await pg.query(`DELETE FROM students WHERE id = ANY($1::int[])`, [[studentActive, studentArchived]]);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[classA, classB]]);
  await pg.query(`DELETE FROM staff WHERE id = $1`, [staffId]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, PARENT]]);
  await pg.end();
});

beforeEach(async () => {
  await clearYears();
  await pg.query(`UPDATE students SET class_id = $1, status = 'active' WHERE id = $2`, [classA, studentActive]);
  await pg.query(`UPDATE students SET class_id = NULL, status = 'archived' WHERE id = $1`, [studentArchived]);
  state.user = { id: ADMIN, role: "admin" };
});

describe("années scolaires", () => {
  it("crée une année préparée, jamais ouverte d'office", async () => {
    const response = await yearsPost(jsonRequest("http://localhost/api/academic-years", { label: "2026-2027", startsOn: "2026-09-01", endsOn: "2027-06-30" }));
    expect(response.status).toBe(201);
    const body = (await response.json()) as { row: { id: number; status: string } };
    expect(body.row.status).toBe("draft");
  });

  it("refuse un libellé déjà pris", async () => {
    await makeYear("2026-2027", "2026-09-01", "2027-06-30");
    const response = await yearsPost(jsonRequest("http://localhost/api/academic-years", { label: "2026-2027", startsOn: "2027-09-01", endsOn: "2028-06-30" }));
    expect(response.status).toBe(409);
    expect(((await response.json()) as { code: string }).code).toBe("label_taken");
  });

  it("refuse deux années qui se chevauchent, en nommant l'autre", async () => {
    await makeYear("2026-2027", "2026-09-01", "2027-06-30");
    const response = await yearsPost(jsonRequest("http://localhost/api/academic-years", { label: "2027-2028", startsOn: "2027-01-01", endsOn: "2027-12-31" }));
    expect(response.status).toBe(409);
    const body = (await response.json()) as { code: string; error: string };
    expect(body.code).toBe("overlap");
    expect(body.error).toContain("2026-2027");
  });

  it("n'ouvre qu'une année à la fois, et le dit", async () => {
    const first = await makeYear("2026-2027", "2026-09-01", "2027-06-30", "active");
    const second = await makeYear("2027-2028", "2027-09-01", "2028-06-30", "draft");

    const response = await yearsPatch(jsonRequest("http://localhost/api/academic-years", { id: second, status: "active" }, "PATCH"));
    expect(response.status).toBe(409);
    const body = (await response.json()) as { code: string; activeYearId: number; error: string };
    expect(body.code).toBe("another_year_active");
    expect(body.activeYearId).toBe(first);
    expect(body.error).toContain("Clôturez-la d'abord");
  });

  it("ouvre une année une fois la précédente clôturée", async () => {
    const first = await makeYear("2026-2027", "2026-09-01", "2027-06-30", "active");
    const second = await makeYear("2027-2028", "2027-09-01", "2028-06-30", "draft");

    const closed = await yearsPatch(jsonRequest("http://localhost/api/academic-years", { id: first, status: "closed" }, "PATCH"));
    expect(closed.status).toBe(200);

    const opened = await yearsPatch(jsonRequest("http://localhost/api/academic-years", { id: second, status: "active" }, "PATCH"));
    expect(opened.status).toBe(200);
    const body = (await opened.json()) as { row: { status: string } };
    expect(body.row.status).toBe("active");
  });

  it("réserve l'écriture à la direction", async () => {
    state.user = { id: TEACHER, role: "teacher" };
    const response = await yearsPost(jsonRequest("http://localhost/api/academic-years", { label: "2026-2027", startsOn: "2026-09-01", endsOn: "2027-06-30" }));
    expect(response.status).toBe(403);
  });

  it("laisse le personnel lire la liste", async () => {
    await makeYear("2026-2027", "2026-09-01", "2027-06-30", "active");
    state.user = { id: TEACHER, role: "teacher" };
    const response = await yearsGet();
    expect(response.status).toBe(200);
    const body = (await response.json()) as { years: unknown[]; nextLabel: string };
    expect(body.years).toHaveLength(1);
    expect(body.nextLabel).toBe("2027-2028");
  });
});

describe("réinscriptions", () => {
  let yearId: number;

  beforeEach(async () => {
    yearId = await makeYear("2026-2027", "2026-09-01", "2027-06-30", "active");
  });

  it("réinscrit plusieurs élèves d'un coup, en attente de validation", async () => {
    const response = await enrolPost(
      jsonRequest("http://localhost/api/academic-years/enrollments", { yearId, studentIds: [studentActive, studentArchived], classId: classB }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { created: number; skipped: unknown[] };
    expect(body.created).toBe(2);
    expect(body.skipped).toHaveLength(0);

    // Une demande en attente ne déplace personne : la classe n'a pas changé.
    const { rows } = await pg.query(`SELECT class_id, status FROM students WHERE id = $1`, [studentActive]);
    expect(rows[0].class_id).toBe(classA);
    expect(rows[0].status).toBe("active");
  });

  it("écarte un élève déjà réinscrit en nommant la raison", async () => {
    await pg.query(`INSERT INTO student_enrollments (student_id, year_id, class_id, status) VALUES ($1,$2,$3,'confirmed')`, [studentActive, yearId, classA]);
    const response = await enrolPost(jsonRequest("http://localhost/api/academic-years/enrollments", { yearId, studentIds: [studentActive, studentArchived] }));
    const body = (await response.json()) as { created: number; skipped: { studentId: number; reason: string }[] };
    // Un seul est créé (l'élève revenu), l'autre est écarté avec sa raison.
    expect(body.created).toBe(1);
    expect(body.skipped).toHaveLength(1);
    expect(body.skipped[0].studentId).toBe(studentActive);
    expect(body.skipped[0].reason).toContain("déjà réinscrit");
    // Et l'autre élève est bien passé, même si le lot contenait un doublon.
    const { rows } = await pg.query(`SELECT student_id FROM student_enrollments WHERE year_id = $1 AND status = 'pending'`, [yearId]);
    expect(rows).toHaveLength(1);
    expect(rows[0].student_id).toBe(studentArchived);
  });

  it("refuse de réinscrire dans une année clôturée", async () => {
    await pg.query(`UPDATE academic_years SET status = 'closed' WHERE id = $1`, [yearId]);
    const response = await enrolPost(jsonRequest("http://localhost/api/academic-years/enrollments", { yearId, studentIds: [studentActive] }));
    const body = (await response.json()) as { created: number; skipped: { reason: string }[] };
    expect(body.created).toBe(0);
    expect(body.skipped[0].reason).toContain("clôturée");
  });

  it("la validation applique la classe et réactive un élève archivé", async () => {
    await enrolPost(jsonRequest("http://localhost/api/academic-years/enrollments", { yearId, studentIds: [studentArchived], classId: classB }));
    const { rows } = await pg.query(`SELECT id FROM student_enrollments WHERE student_id = $1`, [studentArchived]);
    const response = await enrolPatch(jsonRequest("http://localhost/api/academic-years/enrollments", { id: rows[0].id, decision: "confirmed" }, "PATCH"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { studentStatus: string; message: string };
    expect(body.studentStatus).toBe("active");
    expect(body.message).toContain("classe mise à jour");

    const after = await pg.query(`SELECT class_id, status FROM students WHERE id = $1`, [studentArchived]);
    expect(after.rows[0].class_id).toBe(classB);
    expect(after.rows[0].status).toBe("active");
  });

  it("un refus ne change rien à l'élève", async () => {
    await enrolPost(jsonRequest("http://localhost/api/academic-years/enrollments", { yearId, studentIds: [studentArchived], classId: classB }));
    const { rows } = await pg.query(`SELECT id FROM student_enrollments WHERE student_id = $1`, [studentArchived]);
    const response = await enrolPatch(jsonRequest("http://localhost/api/academic-years/enrollments", { id: rows[0].id, decision: "refused" }, "PATCH"));
    expect(response.status).toBe(200);
    const after = await pg.query(`SELECT class_id, status FROM students WHERE id = $1`, [studentArchived]);
    expect(after.rows[0].class_id).toBeNull();
    expect(after.rows[0].status).toBe("archived");
  });

  it("une décision ne se rejoue pas", async () => {
    await enrolPost(jsonRequest("http://localhost/api/academic-years/enrollments", { yearId, studentIds: [studentActive] }));
    const { rows } = await pg.query(`SELECT id FROM student_enrollments WHERE student_id = $1`, [studentActive]);
    await enrolPatch(jsonRequest("http://localhost/api/academic-years/enrollments", { id: rows[0].id, decision: "confirmed" }, "PATCH"));
    const again = await enrolPatch(jsonRequest("http://localhost/api/academic-years/enrollments", { id: rows[0].id, decision: "refused" }, "PATCH"));
    expect(again.status).toBe(409);
  });

  it("prévient la famille quand la réinscription est validée", async () => {
    await enrolPost(jsonRequest("http://localhost/api/academic-years/enrollments", { yearId, studentIds: [studentActive], classId: classB }));
    const { rows } = await pg.query(`SELECT id FROM student_enrollments WHERE student_id = $1`, [studentActive]);
    await enrolPatch(jsonRequest("http://localhost/api/academic-years/enrollments", { id: rows[0].id, decision: "confirmed" }, "PATCH"));
    const notices = await pg.query(`SELECT title, body FROM notifications WHERE student_id = $1 AND type = 'enrollment'`, [studentActive]);
    expect(notices.rows).toHaveLength(1);
    expect(notices.rows[0].title).toContain("confirmée");
    expect(notices.rows[0].body).toContain("2026-2027");
  });

  it("la direction seule voit le tableau de réinscription", async () => {
    state.user = { id: TEACHER, role: "teacher" };
    const forbidden = await rosterGet(new Request(`http://localhost/api/academic-years/enrollments?yearId=${yearId}`));
    expect(forbidden.status).toBe(403);

    state.user = { id: ADMIN, role: "admin" };
    const allowed = await rosterGet(new Request(`http://localhost/api/academic-years/enrollments?yearId=${yearId}`));
    expect(allowed.status).toBe(200);
    const body = (await allowed.json()) as { roster: { counts: { total: number; notEnrolled: number } } };
    expect(body.roster.counts.total).toBeGreaterThanOrEqual(2);
    expect(body.roster.counts.notEnrolled).toBeGreaterThanOrEqual(2);
  });

  it("exporte le tableau en CSV", async () => {
    const response = await rosterGet(new Request(`http://localhost/api/academic-years/enrollments?yearId=${yearId}&format=csv`));
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain("Réinscriptions,2026-2027");
    expect(text).toContain("Élève Actif");
    expect(text).toContain("non réinscrit");
  });
});

describe("script d'annulation de la migration", () => {
  it("ne retire que les objets de l'année scolaire", async () => {
    const scratch = new Client(conn);
    await scratch.connect();
    try {
      await scratch.query("BEGIN");
      await scratch.query(readFileSync(resolve(process.cwd(), "drizzle/0010_v5_academic_years.down.sql"), "utf8"));
      const tables = await scratch.query(`SELECT to_regclass('public.academic_years') AS y, to_regclass('public.student_enrollments') AS e`);
      expect(tables.rows[0].y).toBeNull();
      expect(tables.rows[0].e).toBeNull();
      const kept = await scratch.query(`SELECT count(*)::int AS n FROM students WHERE id = ANY($1::int[])`, [[studentActive, studentArchived]]);
      expect(kept.rows[0].n).toBe(2);
    } finally {
      await scratch.query("ROLLBACK");
      await scratch.end();
    }
  });
});
