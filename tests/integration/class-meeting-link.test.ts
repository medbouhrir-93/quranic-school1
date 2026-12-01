import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { NextRequest } from "next/server";

/**
 * V5-6.42 — Le lien de la réunion d'une classe (Otrojah) et d'une halaqa
 * (Ahl Al-Quran), jusqu'à la base.
 *
 * L'authentification est simulée ; l'autorisation, la validation et les
 * écritures sont réelles. Ce que ces tests protègent :
 *  1. **l'enseignant de la classe** ajoute, corrige et efface le lien ;
 *  2. il ne peut **rien** changer d'autre (ni le nom, ni le niveau) ;
 *  3. il ne touche pas la classe d'un collègue ;
 *  4. **l'élève voit** le lien de sa classe, et pas celui d'une autre ;
 *  5. un lien invalide est refusé (400) — c'est un lien que des enfants ouvrent ;
 *  6. côté Ahl Al-Quran, l'enseignant de la halaqa écrit le lien, un autre non.
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, getCurrentUser: async () => state.user };
});
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { GET: getClasses, PATCH: patchResource, DELETE: deleteResource } = await import(
  "@/app/api/resources/[resource]/route"
);
const { PATCH: patchHalaqa } = await import("@/app/api/ahl-alquran/halaqas/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 981801;
const TEACHER_A = 981802;
const TEACHER_B = 981803;
const STUDENT_USER = 981804;
const AQ_TEACHER = 981805;
const AQ_OTHER = 981806;

let pg: Client;
let staffA: number;
let staffB: number;
let classA: number;
let classB: number;
let halaqaId: number;

const params = (resource: string) => ({ params: Promise.resolve({ resource }) });

function patchClass(body: unknown) {
  return patchResource(
    new NextRequest("http://test/api/resources/classes", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    params("classes"),
  );
}

function readResource(resource: string) {
  return getClasses(new NextRequest(`http://test/api/resources/${resource}`), params(resource));
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  for (const [id, role] of [
    [ADMIN, "admin"],
    [TEACHER_A, "teacher"],
    [TEACHER_B, "teacher"],
    [STUDENT_USER, "student"],
  ] as const) {
    await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
    await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
      id,
      `V542 ${id}`,
      `v542.${id}@example.test`,
      role,
    ]);
  }
  await pg.query(`DELETE FROM staff WHERE email IN ($1,$2)`, [
    `v542.staff.a@example.test`,
    `v542.staff.b@example.test`,
  ]);
  staffA = (
    await pg.query(
      `INSERT INTO staff (user_id, name, email, role, job_title, status, hired_at) VALUES ($1,'V542 Prof A','v542.staff.a@example.test','teacher','Enseignant','active','2025-09-01') RETURNING id`,
      [TEACHER_A],
    )
  ).rows[0].id as number;
  staffB = (
    await pg.query(
      `INSERT INTO staff (user_id, name, email, role, job_title, status, hired_at) VALUES ($1,'V542 Prof B','v542.staff.b@example.test','teacher','Enseignant','active','2025-09-01') RETURNING id`,
      [TEACHER_B],
    )
  ).rows[0].id as number;
  classA = (
    await pg.query(
      `INSERT INTO classes (name, level, teacher_id, room, schedule, delivery_mode) VALUES ('V542 Classe A','Foundation',$1,'Salle 1','Samedi 10h','onsite') RETURNING id`,
      [staffA],
    )
  ).rows[0].id as number;
  classB = (
    await pg.query(
      `INSERT INTO classes (name, level, teacher_id, room, schedule, delivery_mode) VALUES ('V542 Classe B','Foundation',$1,'Salle 2','Samedi 11h','onsite') RETURNING id`,
      [staffB],
    )
  ).rows[0].id as number;
  // L'élève suit la classe A.
  await pg.query(`DELETE FROM students WHERE admission_no = 'V542-1'`);
  await pg.query(
    `INSERT INTO students (user_id, class_id, teacher_id, admission_no, name, age, level, joined_at) VALUES ($1,$2,$3,'V542-1','V542 Élève',11,'Foundation','2026-09-01')`,
    [STUDENT_USER, classA, staffA],
  );
  // Ahl Al-Quran : une halaqa tenue par AQ_TEACHER.
  await pg.query(`DELETE FROM aq_halaqas WHERE name = 'V542 Halaqa'`);
  halaqaId = (
    await pg.query(
      `INSERT INTO aq_halaqas (name, schedule, status) VALUES ('V542 Halaqa','Dimanche 9h','active') RETURNING id`,
    )
  ).rows[0].id as number;
  // Les enseignants d'Ahl Al-Quran vivent dans `aq_users`, pas dans `users`.
  for (const [id, name] of [
    [AQ_TEACHER, "V542 Prof AQ"],
    [AQ_OTHER, "V542 Autre AQ"],
  ] as const) {
    await pg.query(`DELETE FROM aq_users WHERE id = $1`, [id]);
    await pg.query(
      `INSERT INTO aq_users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x','teacher')`,
      [id, name, `v542.aq.${id}@example.test`],
    );
  }
  await pg.query(`DELETE FROM aq_halaqa_teachers WHERE halaqa_id = $1`, [halaqaId]);
  await pg.query(`INSERT INTO aq_halaqa_teachers (halaqa_id, teacher_id) VALUES ($1,$2)`, [halaqaId, AQ_TEACHER]);
});

afterAll(async () => {
  await pg.query(`DELETE FROM aq_halaqa_teachers WHERE halaqa_id = $1`, [halaqaId]);
  await pg.query(`DELETE FROM aq_halaqas WHERE id = $1`, [halaqaId]);
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[AQ_TEACHER, AQ_OTHER]]);
  await pg.query(`DELETE FROM students WHERE admission_no = 'V542-1'`);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[classA, classB]]);
  await pg.query(`DELETE FROM school_audit_log WHERE entity_type IN ('class_group') AND entity_id = ANY($1::int[])`, [
    [classA, classB],
  ]);
  await pg.query(`DELETE FROM staff WHERE id = ANY($1::int[])`, [[staffA, staffB]]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [
    [ADMIN, TEACHER_A, TEACHER_B, STUDENT_USER],
  ]);
  await pg.end();
});

async function classRow(id: number) {
  const { rows } = await pg.query(`SELECT * FROM classes WHERE id = $1`, [id]);
  return rows[0] as Record<string, unknown>;
}

describe("Otrojah — le lien de la réunion d'une classe", () => {
  it("l'enseignant de la classe ajoute le lien", async () => {
    state.user = { id: TEACHER_A, role: "teacher", name: "Prof A" };
    const response = await patchClass({ id: classA, meetingUrl: "https://meet.google.com/abc-defg-hij", deliveryMode: "online" });
    expect(response.status).toBe(200);
    const row = await classRow(classA);
    expect(row.meeting_url).toBe("https://meet.google.com/abc-defg-hij");
    expect(row.delivery_mode).toBe("online");
  });

  it("il corrige le lien, puis l'efface", async () => {
    state.user = { id: TEACHER_A, role: "teacher", name: "Prof A" };
    expect((await patchClass({ id: classA, meetingUrl: "https://us02web.zoom.us/j/81234567" })).status).toBe(200);
    expect((await classRow(classA)).meeting_url).toBe("https://us02web.zoom.us/j/81234567");
    // Vider le champ est un geste normal : cela supprime le lien, sans erreur.
    expect((await patchClass({ id: classA, meetingUrl: "" })).status).toBe(200);
    expect((await classRow(classA)).meeting_url).toBeNull();
  });

  it("refuse un lien qui n'en est pas un", async () => {
    state.user = { id: TEACHER_A, role: "teacher", name: "Prof A" };
    const response = await patchClass({ id: classA, meetingUrl: "javascript:alert(1)" });
    expect(response.status).toBe(400);
    expect((await classRow(classA)).meeting_url).toBeNull();
  });

  it("ne lui laisse pas renommer la classe", async () => {
    state.user = { id: TEACHER_A, role: "teacher", name: "Prof A" };
    const response = await patchClass({ id: classA, name: "Classe détournée" });
    expect(response.status).toBe(403);
    expect((await classRow(classA)).name).toBe("V542 Classe A");
  });

  it("ne lui laisse pas la classe d'un collègue", async () => {
    state.user = { id: TEACHER_A, role: "teacher", name: "Prof A" };
    const response = await patchClass({ id: classB, meetingUrl: "https://meet.google.com/zzz-zzzz-zzz" });
    expect(response.status).toBe(403);
    expect((await classRow(classB)).meeting_url).toBeNull();
  });

  it("ne lui laisse pas supprimer la classe", async () => {
    state.user = { id: TEACHER_A, role: "teacher", name: "Prof A" };
    const response = await deleteResource(
      new NextRequest(`http://test/api/resources/classes?id=${classA}`, { method: "DELETE" }),
      params("classes"),
    );
    expect(response.status).toBe(403);
  });

  it("l'élève lit le lien de sa classe, et pas celui d'une autre", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Direction" };
    await patchClass({ id: classA, meetingUrl: "https://meet.google.com/abc-defg-hij" });
    await patchClass({ id: classB, meetingUrl: "https://meet.google.com/yyy-yyyy-yyy" });

    state.user = { id: STUDENT_USER, role: "student", name: "Élève" };
    const response = await readResource("classes");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { rows: { id: number; meetingUrl: string | null }[] };
    expect(body.rows.map((row) => row.id)).toEqual([classA]);
    expect(body.rows[0].meetingUrl).toBe("https://meet.google.com/abc-defg-hij");
  });

  it("l'élève ne peut pas écrire le lien", async () => {
    state.user = { id: STUDENT_USER, role: "student", name: "Élève" };
    const response = await patchClass({ id: classA, meetingUrl: "https://evil.example/x" });
    expect(response.status).toBe(403);
  });
});

describe("Ahl Al-Quran — le lien de la réunion d'une halaqa", () => {
  function patchHalaqaRequest(body: unknown) {
    return patchHalaqa(
      new NextRequest("http://test/api/ahl-alquran/halaqas", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  }

  it("l'enseignant de la halaqa écrit le lien", async () => {
    state.user = { id: AQ_TEACHER, role: "teacher", name: "Prof AQ" };
    const response = await patchHalaqaRequest({
      action: "update",
      halaqaId,
      meetingUrl: "https://meet.google.com/halaqa-2026",
      deliveryMode: "online",
    });
    expect(response.status).toBe(200);
    const { rows } = await pg.query(`SELECT meeting_url, delivery_mode FROM aq_halaqas WHERE id = $1`, [halaqaId]);
    expect(rows[0].meeting_url).toBe("https://meet.google.com/halaqa-2026");
    expect(rows[0].delivery_mode).toBe("online");
  });

  it("l'enseignant d'une autre halaqa n'y touche pas", async () => {
    state.user = { id: AQ_OTHER, role: "teacher", name: "Autre" };
    const response = await patchHalaqaRequest({ action: "update", halaqaId, meetingUrl: "https://evil.example/x" });
    expect(response.status).toBe(403);
    const { rows } = await pg.query(`SELECT meeting_url FROM aq_halaqas WHERE id = $1`, [halaqaId]);
    expect(rows[0].meeting_url).toBe("https://meet.google.com/halaqa-2026");
  });

  it("l'enseignant ne renomme pas la halaqa par la même porte", async () => {
    state.user = { id: AQ_TEACHER, role: "teacher", name: "Prof AQ" };
    const response = await patchHalaqaRequest({ action: "update", halaqaId, name: "Halaqa détournée" });
    expect(response.status).toBe(403);
    const { rows } = await pg.query(`SELECT name FROM aq_halaqas WHERE id = $1`, [halaqaId]);
    expect(rows[0].name).toBe("V542 Halaqa");
  });

  it("accepte un lien invalide ? Non : la route le refuse", async () => {
    state.user = { id: AQ_TEACHER, role: "teacher", name: "Prof AQ" };
    const response = await patchHalaqaRequest({ action: "update", halaqaId, meetingUrl: "pas un lien" });
    expect(response.status).toBe(400);
  });
});
