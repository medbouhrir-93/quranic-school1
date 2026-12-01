import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * V5-6.16 — Justification d'absence et historique individuel, au niveau HTTP.
 *
 * L'authentification est simulée ; tout le reste — validation, autorisation,
 * transaction, registre, notifications, audit — tourne pour de vrai sur la base
 * jetable. Un test d'écran ne prouverait pas qu'une absence d'un autre élève
 * reste inaccessible : ici, la requête est faite à la main.
 */
type Identity = { id: number; role: "admin" | "teacher" | "parent" | "student" } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));

const { GET: listGet, POST: submitPost } = await import("@/app/api/attendance/justifications/route");
const { PATCH: decidePatch } = await import("@/app/api/attendance/justifications/[id]/route");
const { GET: fileGet } = await import("@/app/api/attendance/justifications/[id]/file/route");
const { GET: historyGet } = await import("@/app/api/attendance/history/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;
const ADMIN = 940001;
const TEACHER = 940002;
const OTHER_TEACHER = 940003;
const PARENT = 940004;
let staffId: number;
let otherStaffId: number;
let classId: number;
let otherClassId: number;
let student: number;
let foreignStudent: number;

const idCtx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
const PDF_BASE64 = Buffer.from("%PDF-1.4 certificat médical de test").toString("base64");

function jsonRequest(url: string, body: unknown, method = "POST") {
  return new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

async function seedUser(id: number, role: string) {
  await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
  await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
    id,
    `V516 ${id}`,
    `v516.${id}@example.test`,
    role,
  ]);
}

async function seedStaff(id: number, name: string) {
  await seedUser(id, "teacher");
  const { rows } = await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status) VALUES ($1,$2,$3,'teacher','2025-09-01','active') RETURNING id`,
    [id, name, `v516.${id}@example.test`],
  );
  return rows[0].id as number;
}

async function register(studentId: number, date: string, status: string) {
  await pg.query(`DELETE FROM attendance WHERE student_id = $1 AND date = $2`, [studentId, date]);
  return (await pg.query(`INSERT INTO attendance (student_id, class_id, date, status) VALUES ($1,$2,$3,$4) RETURNING id`, [studentId, classId, date, status])).rows[0].id as number;
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await seedUser(ADMIN, "admin");
  await seedUser(PARENT, "parent");
  staffId = await seedStaff(TEACHER, "Titulaire V516");
  otherStaffId = await seedStaff(OTHER_TEACHER, "Autre titulaire V516");

  classId = (await pg.query(`INSERT INTO classes (name, teacher_id, level, room, schedule) VALUES ('V516 Classe A', $1, 'Beginner', 'S1', 'lundi') RETURNING id`, [staffId])).rows[0].id;
  otherClassId = (await pg.query(`INSERT INTO classes (name, teacher_id, level, room, schedule) VALUES ('V516 Classe B', $1, 'Beginner', 'S2', 'mardi') RETURNING id`, [otherStaffId])).rows[0].id;

  student = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, class_id, teacher_id, parent_id, status, gender, joined_at)
       VALUES ('V516-A', 'Élève justifié', 10, $1, $2, $3, 'active', 'male', '2025-09-01') RETURNING id`,
      [classId, staffId, PARENT],
    )
  ).rows[0].id;
  foreignStudent = (
    await pg.query(
      `INSERT INTO students (admission_no, name, age, class_id, teacher_id, status, gender, joined_at)
       VALUES ('V516-B', 'Élève d''une autre classe', 11, $1, $2, 'active', 'male', '2025-09-01') RETURNING id`,
      [otherClassId, otherStaffId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  const ids = [student, foreignStudent];
  await pg.query(`DELETE FROM notifications WHERE student_id = ANY($1::int[])`, [ids]);
  await pg.query(`DELETE FROM attendance_justifications WHERE student_id = ANY($1::int[])`, [ids]);
  await pg.query(`DELETE FROM attendance WHERE student_id = ANY($1::int[])`, [ids]);
  await pg.query(`DELETE FROM students WHERE id = ANY($1::int[])`, [ids]);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[classId, otherClassId]]);
  await pg.query(`DELETE FROM staff WHERE user_id = ANY($1::int[])`, [[TEACHER, OTHER_TEACHER]]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, OTHER_TEACHER, PARENT]]);
  await pg.end();
});

beforeEach(async () => {
  await pg.query(`DELETE FROM notifications WHERE student_id = ANY($1::int[])`, [[student, foreignStudent]]);
  await pg.query(`DELETE FROM attendance_justifications`);
  await pg.query(`DELETE FROM attendance WHERE student_id = ANY($1::int[])`, [[student, foreignStudent]]);
  state.user = { id: TEACHER, role: "teacher" };
});

describe("dépôt d'une justification", () => {
  it("accepte une absence réellement inscrite, sans toucher au registre", async () => {
    const attendanceId = await register(student, "2026-11-02", "absent");
    const response = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", {
        studentId: student,
        date: "2026-11-02",
        reason: "Certificat médical pour une angine",
        file: { name: "certificat.pdf", type: "application/pdf", base64: PDF_BASE64 },
      }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { row: { id: number; status: string } };
    expect(body.row.status).toBe("pending");

    // Validation à deux temps : le registre est inchangé tant que l'école n'a pas décidé.
    const { rows } = await pg.query(`SELECT status FROM attendance WHERE id = $1`, [attendanceId]);
    expect(rows[0].status).toBe("absent");
  });

  it("refuse un jour sans registre : un oubli de saisie n'est pas une absence", async () => {
    const response = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", {
        studentId: student,
        date: "2026-11-03",
        reason: "Motif familial suffisamment long",
      }),
    );
    expect(response.status).toBe(409);
    const body = (await response.json()) as { code: string; error: string };
    expect(body.code).toBe("no_record");
    expect(body.error).toContain("n'est pas une absence");
  });

  it("refuse de justifier un retard", async () => {
    await register(student, "2026-11-04", "late");
    const response = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", {
        studentId: student,
        date: "2026-11-04",
        reason: "Bus en retard de vingt minutes",
      }),
    );
    expect(response.status).toBe(409);
    expect(((await response.json()) as { code: string }).code).toBe("is_late");
  });

  it("ne crée qu'une demande en attente par absence", async () => {
    await register(student, "2026-11-05", "absent");
    const first = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", { studentId: student, date: "2026-11-05", reason: "Rendez-vous médical" }),
    );
    expect(first.status).toBe(201);
    const second = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", { studentId: student, date: "2026-11-05", reason: "Rendez-vous médical" }),
    );
    expect(second.status).toBe(409);
    expect(((await second.json()) as { code: string }).code).toBe("already_pending");
  });

  it("refuse une demande sur l'élève d'un autre enseignant", async () => {
    await register(foreignStudent, "2026-11-06", "absent");
    const response = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", {
        studentId: foreignStudent,
        date: "2026-11-06",
        reason: "Tentative hors périmètre",
      }),
    );
    expect(response.status).toBe(403);
    const { rows } = await pg.query(`SELECT count(*)::int AS n FROM attendance_justifications`);
    expect(rows[0].n).toBe(0);
  });

  it("autorise un parent à justifier son propre enfant", async () => {
    state.user = { id: PARENT, role: "parent" };
    await register(student, "2026-11-07", "absent");
    const response = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", {
        studentId: student,
        date: "2026-11-07",
        reason: "Maladie attestée par le médecin de famille",
      }),
    );
    expect(response.status).toBe(201);
  });

  it("refuse à un parent l'enfant d'un autre", async () => {
    state.user = { id: PARENT, role: "parent" };
    await register(foreignStudent, "2026-11-08", "absent");
    const response = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", {
        studentId: foreignStudent,
        date: "2026-11-08",
        reason: "Tentative sur l'enfant d'un autre",
      }),
    );
    expect(response.status).toBe(403);
  });
});

describe("décision de l'école", () => {
  async function pending() {
    const attendanceId = await register(student, "2026-11-10", "absent");
    const created = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", {
        studentId: student,
        date: "2026-11-10",
        reason: "Hospitalisation de deux jours",
        file: { name: "hopital.pdf", type: "application/pdf", base64: PDF_BASE64 },
      }),
    );
    const body = (await created.json()) as { row: { id: number } };
    return { justificationId: body.row.id, attendanceId };
  }

  it("accepter reconnaît l'absence et prévient la famille", async () => {
    const { justificationId, attendanceId } = await pending();
    const response = await decidePatch(
      jsonRequest("http://localhost/api/attendance/justifications/" + justificationId, { decision: "accepted" }, "PATCH"),
      idCtx(justificationId),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { attendanceStatus: string; changed: boolean };
    expect(body.attendanceStatus).toBe("excused");
    expect(body.changed).toBe(true);

    const { rows } = await pg.query(`SELECT status FROM attendance WHERE id = $1`, [attendanceId]);
    expect(rows[0].status).toBe("excused");

    const notices = await pg.query(`SELECT title, body FROM notifications WHERE student_id = $1`, [student]);
    expect(notices.rows).toHaveLength(1);
    expect(notices.rows[0].title).toContain("reconnue");
    expect(notices.rows[0].body).toContain("aucune démarche");
  });

  it("refuser laisse l'absence non justifiée et ne la transforme jamais en retard", async () => {
    const { justificationId, attendanceId } = await pending();
    const response = await decidePatch(
      jsonRequest("http://localhost/api/attendance/justifications/" + justificationId, { decision: "rejected", note: "Document illisible" }, "PATCH"),
      idCtx(justificationId),
    );
    expect(response.status).toBe(200);
    const { rows } = await pg.query(`SELECT status FROM attendance WHERE id = $1`, [attendanceId]);
    expect(rows[0].status).toBe("absent");
  });

  it("une décision ne se rejoue pas", async () => {
    const { justificationId } = await pending();
    await decidePatch(
      jsonRequest("http://localhost/api/attendance/justifications/" + justificationId, { decision: "accepted" }, "PATCH"),
      idCtx(justificationId),
    );
    const again = await decidePatch(
      jsonRequest("http://localhost/api/attendance/justifications/" + justificationId, { decision: "rejected" }, "PATCH"),
      idCtx(justificationId),
    );
    expect(again.status).toBe(409);
    expect(((await again.json()) as { error: string }).error).toContain("déjà traitée");
  });

  it("un enseignant hors périmètre ne décide pas", async () => {
    await register(foreignStudent, "2026-11-11", "absent");
    state.user = { id: OTHER_TEACHER, role: "teacher" };
    const created = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", {
        studentId: foreignStudent,
        date: "2026-11-11",
        reason: "Motif déposé par l'école de l'élève",
      }),
    );
    const body = (await created.json()) as { row: { id: number } };

    state.user = { id: TEACHER, role: "teacher" };
    const response = await decidePatch(
      jsonRequest("http://localhost/api/attendance/justifications/" + body.row.id, { decision: "accepted" }, "PATCH"),
      idCtx(body.row.id),
    );
    expect(response.status).toBe(403);
  });
});

describe("script d'annulation de la migration", () => {
  it("ne retire que la table des justifications, jamais le registre", async () => {
    await register(student, "2026-11-20", "absent");
    const scratch = new Client(conn);
    await scratch.connect();
    try {
      // PostgreSQL applique le DDL en transaction : on annule ensuite, la base
      // de test reste intacte pour les autres cas.
      await scratch.query("BEGIN");
      await scratch.query(readFileSync(resolve(process.cwd(), "drizzle/0009_v5_attendance_justification.down.sql"), "utf8"));
      const table = await scratch.query(`SELECT to_regclass('public.attendance_justifications') AS t`);
      expect(table.rows[0].t).toBeNull();
      const kept = await scratch.query(`SELECT count(*)::int AS n FROM attendance WHERE student_id = $1`, [student]);
      expect(kept.rows[0].n).toBeGreaterThan(0);
    } finally {
      await scratch.query("ROLLBACK");
      await scratch.end();
    }
  });
});

describe("pièce jointe et historique", () => {
  it("la liste ne contient jamais le contenu du fichier", async () => {
    await register(student, "2026-11-12", "absent");
    await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", {
        studentId: student,
        date: "2026-11-12",
        reason: "Consultation spécialisée",
        file: { name: "consultation.pdf", type: "application/pdf", base64: PDF_BASE64 },
      }),
    );
    const response = await listGet(new Request(`http://localhost/api/attendance/justifications?studentId=${student}`));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { rows: Record<string, unknown>[] };
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0]).not.toHaveProperty("fileData");
    expect(body.rows[0].fileName).toBe("consultation.pdf");
  });

  it("télécharge la pièce jointe à l'identique, et la refuse hors périmètre", async () => {
    await register(student, "2026-11-13", "absent");
    const created = await submitPost(
      jsonRequest("http://localhost/api/attendance/justifications", {
        studentId: student,
        date: "2026-11-13",
        reason: "Document administratif signé",
        file: { name: "preuve.pdf", type: "application/pdf", base64: PDF_BASE64 },
      }),
    );
    const { row } = (await created.json()) as { row: { id: number } };

    const own = await fileGet(new Request("http://localhost"), idCtx(row.id));
    expect(own.status).toBe(200);
    expect(own.headers.get("content-type")).toBe("application/pdf");
    const bytes = Buffer.from(await own.arrayBuffer());
    expect(bytes.equals(Buffer.from(PDF_BASE64, "base64"))).toBe(true);

    state.user = { id: OTHER_TEACHER, role: "teacher" };
    const foreign = await fileGet(new Request("http://localhost"), idCtx(row.id));
    expect(foreign.status).toBe(403);
  });

  it("sert l'historique individuel, avec un CSV ouvrable", async () => {
    await register(student, "2026-11-16", "present");
    await register(student, "2026-11-17", "late");
    await register(student, "2026-11-18", "absent");
    await register(student, "2026-11-19", "excused");

    const response = await historyGet(new Request(`http://localhost/api/attendance/history?studentId=${student}`));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { history: { recorded: number; present: number; late: number; absent: number; excused: number; rate: number | null } };
    expect(body.history.recorded).toBe(4);
    expect(body.history.late).toBe(1);
    expect(body.history.absent).toBe(1);
    expect(body.history.excused).toBe(1);
    // (1 présence + 1 retard) / 4 jours = 50 %
    expect(body.history.rate).toBe(50);

    const csv = await historyGet(new Request(`http://localhost/api/attendance/history?studentId=${student}&format=csv`));
    expect(csv.status).toBe(200);
    const text = await csv.text();
    expect(text).toContain("Absences justifiées,1");
    expect(text).toContain("Retards,1");
  });

  it("l'historique d'un élève d'un autre enseignant est refusé", async () => {
    const response = await historyGet(new Request(`http://localhost/api/attendance/history?studentId=${foreignStudent}`));
    expect(response.status).toBe(403);
  });
});
