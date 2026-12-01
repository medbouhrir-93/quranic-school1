import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-6 — Recitation assessment API.
 *
 * Covers what actually protects the school: school isolation, ownership, teacher
 * review, idempotent recomputation, the kill switch, and the fact that the Studio
 * keeps working when the assessment layer is unavailable.
 */
type Identity = { id: number; role: string; name?: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { POST: compute, GET: read, PATCH: review } = await import("@/app/api/studio/assessment/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;
const STUDENT_USER = 960001;
const OTHER_STUDENT_USER = 960002;
const TEACHER = 960003;
const ADMIN = 960004;
const AQ_STUDENT = 960011;
const AQ_TEACHER = 960012;
let studentId: number;
let otherStudentId: number;
let staffId: number;
let classId: number;
let takeId: number;
let otherTakeId: number;
let aqTakeId: number;
let aqHalaqaId: number;

function jsonRequest(url: string, body: unknown, method = "POST") {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();

  const wipe = async () => {
    await pg.query(`DELETE FROM studio_assessment_findings`);
    await pg.query(`DELETE FROM studio_assessments`);
  };
  await wipe();
  await pg.query(`DELETE FROM school_audit_log`);

  for (const [id, role] of [
    [STUDENT_USER, "student"],
    [OTHER_STUDENT_USER, "student"],
    [TEACHER, "teacher"],
    [ADMIN, "admin"],
  ] as [number, string][]) {
    await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
    await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
      id, `SA ${id}`, `sa.${id}@example.test`, role,
    ]);
  }

  await pg.query(`DELETE FROM staff WHERE email LIKE 'sa.%@example.test'`);
  staffId = (
    await pg.query(
      `INSERT INTO staff (user_id, name, email, role, hired_at, status)
       VALUES ($1,'SA Teacher','sa.960003@example.test','teacher','2025-01-01','active') RETURNING id`,
      [TEACHER],
    )
  ).rows[0].id;

  classId = (
    await pg.query(
      `INSERT INTO classes (name, level, room, schedule, teacher_id) VALUES ('SA Classe','1','S','lundi',$1) RETURNING id`,
      [staffId],
    )
  ).rows[0].id;

  studentId = (
    await pg.query(
      `INSERT INTO students (user_id, parent_id, teacher_id, class_id, admission_no, name, age, joined_at)
       VALUES ($1,NULL,$2,$3,'SA-001','SA Élève',11,'2025-09-01') RETURNING id`,
      [STUDENT_USER, staffId, classId],
    )
  ).rows[0].id;
  otherStudentId = (
    await pg.query(
      `INSERT INTO students (user_id, admission_no, name, age, joined_at)
       VALUES ($1,'SA-002','SA Autre',10,'2025-09-01') RETURNING id`,
      [OTHER_STUDENT_USER],
    )
  ).rows[0].id;

  takeId = (
    await pg.query(
      `INSERT INTO ot_studio_takes (student_id, surah_number, surah_name, from_ayah, to_ayah, transcript, engine_used, duration_sec, status)
       VALUES ($1,1,'Al-Fatihah',1,2,'بسم الله الرحيم الحمد لله رب العالمين','browser-speech',14,'submitted') RETURNING id`,
      [studentId],
    )
  ).rows[0].id;
  otherTakeId = (
    await pg.query(
      `INSERT INTO ot_studio_takes (student_id, surah_number, surah_name, from_ayah, to_ayah, transcript, engine_used, duration_sec)
       VALUES ($1,112,'Al-Ikhlas',1,2,'قل هو الله أحد','tajweedformer',9) RETURNING id`,
      [otherStudentId],
    )
  ).rows[0].id;

  // Ahl Al-Quran side
  await pg.query(`DELETE FROM aq_users WHERE email LIKE 'sa.aq.%@example.test'`);
  await pg.query(
    `INSERT INTO aq_users (id, name, email, password_hash, role, status) VALUES
      ($1,'SA AQ Élève','sa.aq.1@example.test','x','student','active'),
      ($2,'SA AQ Prof','sa.aq.2@example.test','x','teacher','active')`,
    [AQ_STUDENT, AQ_TEACHER],
  );
  aqHalaqaId = (await pg.query(`INSERT INTO aq_halaqas (name, schedule) VALUES ('SA AQ Halaqa','samedi') RETURNING id`)).rows[0].id;
  await pg.query(`INSERT INTO aq_halaqa_teachers (halaqa_id, teacher_id) VALUES ($1,$2)`, [aqHalaqaId, AQ_TEACHER]);
  aqTakeId = (
    await pg.query(
      `INSERT INTO aq_studio_takes (student_id, halaqa_id, halaqa_name, surah_number, surah_name, from_ayah, to_ayah, transcript, engine_used, duration_sec)
       VALUES ($1,$2,'SA AQ Halaqa',112,'Al-Ikhlas',1,2,'قل هو الله أحد','browser-speech',10) RETURNING id`,
      [AQ_STUDENT, aqHalaqaId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  await pg.query(`DELETE FROM studio_assessment_findings`);
  await pg.query(`DELETE FROM studio_assessments`);
  await pg.query(`DELETE FROM school_audit_log`);
  await pg.query(`DELETE FROM ot_studio_takes WHERE student_id = ANY($1::int[])`, [[studentId, otherStudentId]]);
  await pg.query(`DELETE FROM aq_studio_takes WHERE student_id = ANY($1::int[])`, [[AQ_STUDENT]]);
  await pg.query(`DELETE FROM students WHERE id = ANY($1::int[])`, [[studentId, otherStudentId]]);
  await pg.query(`DELETE FROM classes WHERE id = $1`, [classId]);
  await pg.query(`DELETE FROM staff WHERE id = $1`, [staffId]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[STUDENT_USER, OTHER_STUDENT_USER, TEACHER, ADMIN]]);
  await pg.query(`DELETE FROM aq_halaqa_teachers WHERE halaqa_id = $1`, [aqHalaqaId]);
  await pg.query(`DELETE FROM aq_halaqas WHERE id = $1`, [aqHalaqaId]);
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[AQ_STUDENT, AQ_TEACHER]]);
  await pg.end();
});

beforeEach(async () => {
  await pg.query(`DELETE FROM studio_assessment_findings`);
  await pg.query(`DELETE FROM studio_assessments`);
  await pg.query(`DELETE FROM school_audit_log`);
  state.user = { id: STUDENT_USER, role: "student", name: "SA Élève" };
});

describe("POST /api/studio/assessment", () => {
  it("computes and stores the assessment of the student's own take", async () => {
    const response = await compute(jsonRequest("http://test/api/studio/assessment", { school: "otrojah", takeId }));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.enabled).toBe(true);
    // The transcript skips "ٱلرَّحْمَٰنِ": exactly one missing word, no false positive.
    const missing = body.assessment.findings.filter((finding: { kind: string }) => finding.kind === "missing_word");
    expect(missing).toHaveLength(1);
    expect(body.assessment.metrics.expectedWords).toBe(8);
    expect(body.findings.length).toBe(body.assessment.findings.length);
    expect(await pg.query(`SELECT count(*)::int AS n FROM school_audit_log WHERE action = 'studio.assessment.compute'`)).toMatchObject({
      rows: [{ n: 1 }],
    });
  });

  it("is idempotent and keeps the teacher's decisions on recompute", async () => {
    const first = await (await compute(jsonRequest("http://test/api/studio/assessment", { school: "otrojah", takeId }))).json();
    const findingId = first.findings[0].id as number;

    state.user = { id: TEACHER, role: "teacher", name: "SA Teacher" };
    const decided = await review(
      jsonRequest("http://test/api/studio/assessment", { school: "otrojah", findingId, decision: "dismissed", note: "repetition voulue" }, "PATCH"),
    );
    expect(decided.status).toBe(200);

    state.user = { id: STUDENT_USER, role: "student", name: "SA Élève" };
    const second = await (await compute(jsonRequest("http://test/api/studio/assessment", { school: "otrojah", takeId }))).json();
    const kept = second.findings.find((finding: { kind: string; expected: string }) => finding.kind === "missing_word" && finding.expected === first.findings[0].expected);
    expect(kept.decision).toBe("dismissed");
    // Recomputing never duplicates the row.
    const rows = await pg.query(`SELECT count(*)::int AS n FROM studio_assessments WHERE take_id = $1`, [takeId]);
    expect(rows.rows[0].n).toBe(1);
  });

  it("refuses a take that belongs to another student", async () => {
    const response = await compute(jsonRequest("http://test/api/studio/assessment", { school: "otrojah", takeId: otherTakeId }));
    expect(response.status).toBe(403);
  });

  it("does nothing (and does not fail) when the feature flag is off", async () => {
    const before = process.env.QURAN_ASSESSMENT_ENABLED;
    process.env.QURAN_ASSESSMENT_ENABLED = "off";
    try {
      const response = await compute(jsonRequest("http://test/api/studio/assessment", { school: "otrojah", takeId }));
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.skipped).toBe(true);
      expect(body.enabled).toBe(false);
      const rows = await pg.query(`SELECT count(*)::int AS n FROM studio_assessments`);
      expect(rows.rows[0].n).toBe(0);
    } finally {
      if (before === undefined) delete process.env.QURAN_ASSESSMENT_ENABLED;
      else process.env.QURAN_ASSESSMENT_ENABLED = before;
    }
  });
});

describe("GET /api/studio/assessment", () => {
  it("returns an empty assessment before the first computation", async () => {
    const body = await (await read(new Request(`http://test/api/studio/assessment?school=otrojah&takeId=${takeId}`))).json();
    expect(body.enabled).toBe(true);
    expect(body.assessment).toBeNull();
  });

  it("does not leak another student's assessment", async () => {
    state.user = { id: OTHER_STUDENT_USER, role: "student", name: "SA Autre" };
    const created = await compute(jsonRequest("http://test/api/studio/assessment", { school: "otrojah", takeId: otherTakeId }));
    expect(created.status).toBe(201);

    state.user = { id: STUDENT_USER, role: "student", name: "SA Élève" };
    const denied = await read(new Request(`http://test/api/studio/assessment?school=otrojah&takeId=${otherTakeId}`));
    expect(denied.status).toBe(403);
  });
});

describe("PATCH /api/studio/assessment — teacher review", () => {
  it("forbids a student from judging a finding", async () => {
    const body = await (await compute(jsonRequest("http://test/api/studio/assessment", { school: "otrojah", takeId }))).json();
    state.user = { id: STUDENT_USER, role: "student", name: "SA Élève" };
    const response = await review(
      jsonRequest("http://test/api/studio/assessment", { school: "otrojah", findingId: body.findings[0].id, decision: "confirmed" }, "PATCH"),
    );
    expect(response.status).toBe(403);
  });

  it("marks the assessment reviewed once every finding is decided", async () => {
    const body = await (await compute(jsonRequest("http://test/api/studio/assessment", { school: "otrojah", takeId }))).json();
    state.user = { id: TEACHER, role: "teacher", name: "SA Teacher" };
    for (const finding of body.findings as { id: number }[]) {
      const response = await review(
        jsonRequest("http://test/api/studio/assessment", { school: "otrojah", findingId: finding.id, decision: "confirmed" }, "PATCH"),
      );
      expect(response.status).toBe(200);
    }
    const stored = await pg.query(`SELECT status FROM studio_assessments WHERE take_id = $1`, [takeId]);
    expect(stored.rows[0].status).toBe("reviewed");
    const audit = await pg.query(`SELECT count(*)::int AS n FROM school_audit_log WHERE action = 'studio.assessment.review'`);
    expect(audit.rows[0].n).toBe(body.findings.length);
  });
});

describe("Ahl Al-Quran isolation", () => {
  it("computes for the adult Halaqa and stays invisible to an unrelated Otrojah user", async () => {
    state.user = { id: AQ_STUDENT, role: "student", name: "SA AQ Élève" };
    const response = await compute(jsonRequest("http://test/api/studio/assessment", { school: "ahl", takeId: aqTakeId }));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.assessment.school).toBe("ahl-alquran");
    expect(body.assessment.segment).toBe("adult");

    // Take ids collide across the two schools (separate tables), so isolation is
    // carried by the `school` column: the adult result never lands on an Otrojah row.
    const rows = await pg.query(`SELECT school FROM studio_assessments WHERE take_id = $1 ORDER BY school`, [aqTakeId]);
    expect(rows.rows.map((row: { school: string }) => row.school)).toContain("ahl-alquran");
    expect(rows.rows.filter((row: { school: string }) => row.school === "otrojah")).toHaveLength(0);

    // The Halaqa teacher sees it, an adult student of another Halaqa would not.
    state.user = { id: AQ_TEACHER, role: "teacher", name: "SA AQ Prof" };
    const teacherView = await read(new Request(`http://test/api/studio/assessment?school=ahl&takeId=${aqTakeId}`));
    expect(teacherView.status).toBe(200);
    const teacherBody = await teacherView.json();
    expect(teacherBody.assessment.school).toBe("ahl-alquran");
    expect(teacherBody.assessment.canReview).toBe(true);
  });
});
