import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-6.38 — Justification d'absence à Ahl Al-Quran, au niveau HTTP et SQL.
 *
 * L'authentification est simulée ; tout le reste — validation, autorisation par
 * halaqa, transaction, registre, audit — tourne pour de vrai sur la base jetable.
 * Ce que ces tests protègent :
 *  1. déposer une demande **ne change pas** le registre ;
 *  2. seule l'école décide, et une décision ne se rejoue pas ;
 *  3. une demande d'un élève d'une autre halaqa reste inaccessible ;
 *  4. accepter écrit `excused`, refuser ne touche à rien ;
 *  5. la pièce jointe ne sort que par la route dédiée, et chaque lecture est
 *     journalisée.
 */
type Identity = { id: number; role: "admin" | "teacher" | "student"; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { GET: listGet, POST: submitPost } = await import("@/app/api/ahl-alquran/attendance/justifications/route");
const { PATCH: decidePatch } = await import("@/app/api/ahl-alquran/attendance/justifications/[id]/route");
const { GET: fileGet } = await import("@/app/api/ahl-alquran/attendance/justifications/[id]/file/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;
const ADMIN = 983001;
const TEACHER = 983002;
const OTHER_TEACHER = 983003;
const STUDENT = 983004;
const FOREIGN = 983005;
let halaqaId: number;
let foreignHalaqaId: number;

const idCtx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
const PDF_BASE64 = Buffer.from("%PDF-1.4 ordonnance medicale de test").toString("base64");

function jsonRequest(url: string, body: unknown, method = "POST") {
  return new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

async function seedUser(id: number, role: string) {
  await pg.query(`DELETE FROM aq_users WHERE id = $1`, [id]);
  await pg.query(
    `INSERT INTO aq_users (id, name, email, password_hash, role, status) VALUES ($1,$2,$3,'x',$4,'active')`,
    [id, `V538 ${id}`, `v538.${id}@example.test`, role],
  );
}

async function register(studentId: number, halaqa: number, date: string, status: string) {
  await pg.query(`DELETE FROM aq_attendance WHERE student_id = $1 AND date = $2`, [studentId, date]);
  const { rows } = await pg.query(
    `INSERT INTO aq_attendance (halaqa_id, halaqa_name, student_id, date, status) VALUES ($1,'Halaqa V538',$2,$3,$4) RETURNING id`,
    [halaqa, studentId, date, status],
  );
  return rows[0].id as number;
}

async function attendanceStatus(id: number) {
  const { rows } = await pg.query(`SELECT status FROM aq_attendance WHERE id = $1`, [id]);
  return rows[0]?.status as string | undefined;
}

async function auditCount(action: string, entityId: number) {
  const { rows } = await pg.query(
    `SELECT count(*)::int AS n FROM school_audit_log WHERE school = 'ahl-alquran' AND action = $1 AND entity_id = $2`,
    [action, entityId],
  );
  return rows[0].n as number;
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await seedUser(ADMIN, "admin");
  await seedUser(TEACHER, "teacher");
  await seedUser(OTHER_TEACHER, "teacher");
  await seedUser(STUDENT, "student");
  await seedUser(FOREIGN, "student");

  halaqaId = (await pg.query(`INSERT INTO aq_halaqas (name, schedule) VALUES ('Halaqa V538', 'lundi') RETURNING id`)).rows[0].id;
  foreignHalaqaId = (await pg.query(`INSERT INTO aq_halaqas (name, schedule) VALUES ('Halaqa V538 autre', 'mardi') RETURNING id`)).rows[0].id;

  await pg.query(`INSERT INTO aq_halaqa_teachers (halaqa_id, teacher_id) VALUES ($1,$2), ($3,$4)`, [
    halaqaId,
    TEACHER,
    foreignHalaqaId,
    OTHER_TEACHER,
  ]);
  await pg.query(
    `INSERT INTO aq_enrollments (halaqa_id, halaqa_name, student_id, status) VALUES ($1,'Halaqa V538',$2,'active'), ($3,'Halaqa V538 autre',$4,'active')`,
    [halaqaId, STUDENT, foreignHalaqaId, FOREIGN],
  );
});

afterAll(async () => {
  await pg.query(`DELETE FROM aq_attendance_justifications WHERE student_id = ANY($1::int[])`, [[STUDENT, FOREIGN]]);
  await pg.query(`DELETE FROM school_audit_log WHERE action LIKE 'aq.attendance.justification%'`);
  await pg.query(`DELETE FROM aq_attendance WHERE student_id = ANY($1::int[])`, [[STUDENT, FOREIGN]]);
  await pg.query(`DELETE FROM aq_enrollments WHERE student_id = ANY($1::int[])`, [[STUDENT, FOREIGN]]);
  await pg.query(`DELETE FROM aq_halaqa_teachers WHERE halaqa_id = ANY($1::int[])`, [[halaqaId, foreignHalaqaId]]);
  await pg.query(`DELETE FROM aq_halaqas WHERE id = ANY($1::int[])`, [[halaqaId, foreignHalaqaId]]);
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, OTHER_TEACHER, STUDENT, FOREIGN]]);
  await pg.end();
});

beforeEach(async () => {
  await pg.query(`DELETE FROM aq_attendance_justifications WHERE student_id = ANY($1::int[])`, [[STUDENT, FOREIGN]]);
  await pg.query(`DELETE FROM aq_attendance WHERE student_id = ANY($1::int[])`, [[STUDENT, FOREIGN]]);
  state.user = { id: STUDENT, role: "student", name: "Élève V538" };
});

describe("dépôt d'une demande", () => {
  it("refuse un visiteur non authentifié", async () => {
    state.user = null;
    const response = await submitPost(jsonRequest("http://test/x", { attendanceId: 1, reason: "motif assez long" }));
    expect(response.status).toBe(401);
  });

  it("enregistre la demande sans changer le registre", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-02", "absent");
    const response = await submitPost(
      jsonRequest("http://test/x", { attendanceId, reason: "Fièvre, ordonnance jointe.", file: { name: "ordonnance.pdf", type: "application/pdf", base64: PDF_BASE64 } }),
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.row.status).toBe("pending");
    expect(body.row.fileName).toBe("ordonnance.pdf");
    // Le registre n'a pas bougé : c'est l'école qui décide, pas la demande.
    expect(await attendanceStatus(attendanceId)).toBe("absent");
    expect(await auditCount("aq.attendance.justification.submit", body.row.id)).toBe(1);
  });

  it("refuse un doublon en attente sur la même absence", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-03", "absent");
    const first = await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Raison familiale documentée." }));
    expect(first.status).toBe(201);
    const second = await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Encore la même raison." }));
    expect(second.status).toBe(409);
    expect((await second.json()).code).toBe("already_pending");
  });

  it("refuse de justifier un retard", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-04", "late");
    const response = await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Retard de transport." }));
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("is_late");
    expect(await attendanceStatus(attendanceId)).toBe("late");
  });

  it("refuse de justifier un jour sans ligne de registre", async () => {
    const response = await submitPost(jsonRequest("http://test/x", { attendanceId: 99999999, reason: "Jour non saisi." }));
    expect(response.status).toBe(404);
  });

  it("refuse un motif trop court", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-05", "absent");
    const response = await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "malade" }));
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("reason_too_short");
  });

  it("refuse l'absence d'un élève d'une autre halaqa", async () => {
    const attendanceId = await register(FOREIGN, foreignHalaqaId, "2026-11-06", "absent");
    const response = await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Je ne suis pas cet élève." }));
    expect(response.status).toBe(403);
  });

  it("l'enseignant de la halaqa peut déposer pour son élève", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "Prof V538" };
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-07", "absent");
    const response = await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Motif transmis par téléphone." }));
    expect(response.status).toBe(201);
  });
});

describe("lecture des demandes", () => {
  it("chacun ne lit que son périmètre", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-09", "absent");
    await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Raison familiale documentée." }));

    state.user = { id: FOREIGN, role: "student", name: "Autre élève" };
    expect((await listGet(new Request(`http://test/x?studentId=${STUDENT}`))).status).toBe(403);

    state.user = { id: OTHER_TEACHER, role: "teacher", name: "Autre prof" };
    expect((await listGet(new Request(`http://test/x?studentId=${STUDENT}`))).status).toBe(403);

    state.user = { id: TEACHER, role: "teacher", name: "Prof V538" };
    const allowed = await listGet(new Request(`http://test/x?studentId=${STUDENT}`));
    expect(allowed.status).toBe(200);
    expect((await allowed.json()).rows).toHaveLength(1);

    state.user = { id: STUDENT, role: "student", name: "Élève V538" };
    const own = await listGet(new Request(`http://test/x?studentId=${STUDENT}`));
    expect(own.status).toBe(200);
    const row = (await own.json()).rows[0];
    // La liste ne transporte jamais les octets de la pièce.
    expect(row.fileData).toBeUndefined();
    expect(row.date).toBe("2026-11-09");
  });

  it("la file « à traiter » est bornée au périmètre de l'enseignant", async () => {
    const mine = await register(STUDENT, halaqaId, "2026-11-10", "absent");
    await submitPost(jsonRequest("http://test/x", { attendanceId: mine, reason: "Raison familiale documentée." }));

    state.user = { id: FOREIGN, role: "student", name: "Autre élève" };
    const theirs = await register(FOREIGN, foreignHalaqaId, "2026-11-10", "absent");
    await submitPost(jsonRequest("http://test/x", { attendanceId: theirs, reason: "Raison familiale documentée." }));

    state.user = { id: TEACHER, role: "teacher", name: "Prof V538" };
    const queue = await listGet(new Request("http://test/x?pending=1"));
    expect(queue.status).toBe(200);
    const rows = (await queue.json()).rows as { studentId: number }[];
    expect(rows.every((row) => row.studentId === STUDENT)).toBe(true);
    expect(rows).toHaveLength(1);

    state.user = { id: STUDENT, role: "student", name: "Élève V538" };
    expect((await listGet(new Request("http://test/x?pending=1"))).status).toBe(403);

    state.user = { id: ADMIN, role: "admin", name: "Direction V538" };
    const all = await listGet(new Request("http://test/x?pending=1"));
    expect(((await all.json()).rows as unknown[]).length).toBe(2);
  });
});

describe("la décision de l'école", () => {
  it("un élève ne décide pas de sa propre demande", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-12", "absent");
    const created = await (await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Raison familiale documentée." }))).json();
    const response = await decidePatch(
      jsonRequest(`http://test/x/${created.row.id}`, { decision: "accepted" }, "PATCH"),
      idCtx(created.row.id),
    );
    expect(response.status).toBe(403);
    expect(await attendanceStatus(attendanceId)).toBe("absent");
  });

  it("accepter reconnaît l'absence et la date comme un acte", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-13", "absent");
    const created = await (await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Raison familiale documentée." }))).json();

    state.user = { id: TEACHER, role: "teacher", name: "Prof V538" };
    const response = await decidePatch(
      jsonRequest(`http://test/x/${created.row.id}`, { decision: "accepted", note: "Ordonnance vérifiée." }, "PATCH"),
      idCtx(created.row.id),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.changed).toBe(true);
    expect(body.attendanceStatus).toBe("excused");
    expect(await attendanceStatus(attendanceId)).toBe("excused");
    expect(await auditCount("aq.attendance.justification.accepted", created.row.id)).toBe(1);

    const { rows } = await pg.query(`SELECT decided_by, decided_at FROM aq_attendance_justifications WHERE id = $1`, [created.row.id]);
    expect(rows[0].decided_by).toBe(TEACHER);
    expect(rows[0].decided_at).not.toBeNull();
  });

  it("une décision ne se rejoue pas", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-14", "absent");
    const created = await (await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Raison familiale documentée." }))).json();
    state.user = { id: ADMIN, role: "admin", name: "Direction V538" };
    const first = await decidePatch(jsonRequest("http://test/x", { decision: "accepted" }, "PATCH"), idCtx(created.row.id));
    expect(first.status).toBe(200);
    const second = await decidePatch(jsonRequest("http://test/x", { decision: "rejected" }, "PATCH"), idCtx(created.row.id));
    expect(second.status).toBe(409);
    expect(await attendanceStatus(attendanceId)).toBe("excused");
  });

  it("refuser laisse l'absence non justifiée", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-15", "absent");
    const created = await (await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Raison familiale documentée." }))).json();
    state.user = { id: ADMIN, role: "admin", name: "Direction V538" };
    const response = await decidePatch(jsonRequest("http://test/x", { decision: "rejected", note: "Aucun document." }, "PATCH"), idCtx(created.row.id));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.changed).toBe(false);
    expect(await attendanceStatus(attendanceId)).toBe("absent");
    expect(await auditCount("aq.attendance.justification.rejected", created.row.id)).toBe(1);
  });

  it("un enseignant hors périmètre ne décide pas", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-16", "absent");
    const created = await (await submitPost(jsonRequest("http://test/x", { attendanceId, reason: "Raison familiale documentée." }))).json();
    state.user = { id: OTHER_TEACHER, role: "teacher", name: "Autre prof" };
    const response = await decidePatch(jsonRequest("http://test/x", { decision: "accepted" }, "PATCH"), idCtx(created.row.id));
    expect(response.status).toBe(403);
    expect(await attendanceStatus(attendanceId)).toBe("absent");
  });
});

describe("la pièce jointe", () => {
  it("se télécharge par sa route, avec les bons en-têtes et une lecture journalisée", async () => {
    const attendanceId = await register(STUDENT, halaqaId, "2026-11-17", "absent");
    const created = await (
      await submitPost(
        jsonRequest("http://test/x", { attendanceId, reason: "Raison familiale documentée.", file: { name: "ordonnance.pdf", type: "application/pdf", base64: PDF_BASE64 } }),
      )
    ).json();

    state.user = { id: STUDENT, role: "student", name: "Élève V538" };
    const response = await fileGet(new Request(`http://test/x/${created.row.id}/file`), idCtx(created.row.id));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.toString("utf8")).toContain("%PDF-1.4");

    expect(await auditCount("aq.attendance.justification.file.read", created.row.id)).toBe(1);

    state.user = { id: FOREIGN, role: "student", name: "Autre élève" };
    expect((await fileGet(new Request(`http://test/x/${created.row.id}/file`), idCtx(created.row.id))).status).toBe(403);
  });
});
