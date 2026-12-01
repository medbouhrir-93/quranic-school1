import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-6.33 — API du programme de Tajwid (`/api/ahl-alquran/curriculum`).
 *
 * Ce que ces tests protègent : la progression d'un élève n'appartient qu'à lui,
 * un enseignant ne lit que ses Halaqas, et un acquis se gagne avec des questions
 * **différentes** — pas en répétant la même.
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { GET: curriculum } = await import("@/app/api/ahl-alquran/curriculum/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 980101;
const TEACHER = 980102;
const TEACHER_OUTSIDE = 980103;
const STUDENT = 980104;
const STUDENT_OTHER = 980105;

let pg: Client;
let quizId: number;
let halaqaId: number;
let otherHalaqaId: number;
const items = { tabeei: [] as number[], mushaddadah: [] as number[], ikhfa: [] as number[] };

function read(query = "") {
  return curriculum(new Request(`http://test/api/ahl-alquran/curriculum${query}`));
}

async function insertItems(variant: string, count: number) {
  const ids: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const row = await pg.query(
      `INSERT INTO tajweed_quiz_items (rule, variant, format, signature, prompt, options, correct_index, status)
       VALUES ($1,$2,'identify_variant',$3,'{"fr":"q","en":"q","ar":"q"}','[{"fr":"a","en":"a","ar":"a"},{"fr":"b","en":"b","ar":"b"}]',0,'approved')
       RETURNING id`,
      [variant === "tabeei" ? "madd" : "ghunnah", variant, `prog-${variant}-${index}`],
    );
    ids.push(row.rows[0].id);
  }
  return ids;
}

async function passAttempt(itemIds: number[], choice: number) {
  await pg.query(
    `INSERT INTO aq_quiz_attempts (quiz_id, student_id, answers, answers_count, score, max_score, status)
     VALUES ($1,$2,$3::jsonb,$4,$5,$4,'submitted')`,
    [
      quizId,
      STUDENT,
      JSON.stringify(itemIds.map((itemId) => ({ itemId, choice }))),
      itemIds.length,
      choice === 0 ? itemIds.length : 0,
    ],
  );
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();

  await pg.query(`DELETE FROM aq_quiz_attempts WHERE student_id = ANY($1::int[])`, [[STUDENT, STUDENT_OTHER]]);
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [
    [ADMIN, TEACHER, TEACHER_OUTSIDE, STUDENT, STUDENT_OTHER],
  ]);
  await pg.query(
    `INSERT INTO aq_users (id, name, email, password_hash, role, status) VALUES
      ($1,'Prog Admin','prog.admin@example.test','x','admin','active'),
      ($2,'Prog Prof','prog.teacher@example.test','x','teacher','active'),
      ($3,'Prog Prof Extérieur','prog.teacher2@example.test','x','teacher','active'),
      ($4,'Prog Élève','prog.student@example.test','x','student','active'),
      ($5,'Prog Élève Autre','prog.student2@example.test','x','student','active')`,
    [ADMIN, TEACHER, TEACHER_OUTSIDE, STUDENT, STUDENT_OTHER],
  );

  halaqaId = (await pg.query(`INSERT INTO aq_halaqas (name, schedule) VALUES ('PROG Halaqa','samedi') RETURNING id`)).rows[0].id;
  otherHalaqaId = (await pg.query(`INSERT INTO aq_halaqas (name, schedule) VALUES ('PROG Halaqa 2','mardi') RETURNING id`)).rows[0].id;
  await pg.query(`INSERT INTO aq_halaqa_teachers (halaqa_id, teacher_id) VALUES ($1,$2), ($3,$4)`, [
    halaqaId,
    TEACHER,
    otherHalaqaId,
    TEACHER_OUTSIDE,
  ]);
  await pg.query(
    `INSERT INTO aq_enrollments (halaqa_id, halaqa_name, student_id, status) VALUES
      ($1,'PROG Halaqa',$2,'active'), ($3,'PROG Halaqa 2',$4,'active')`,
    [halaqaId, STUDENT, otherHalaqaId, STUDENT_OTHER],
  );

  quizId = (
    await pg.query(`INSERT INTO tajweed_quizzes (title, status) VALUES ('PROG Questionnaire','published') RETURNING id`)
  ).rows[0].id;

  items.tabeei = await insertItems("tabeei", 5);
  items.mushaddadah = await insertItems("mushaddadah", 5);
  items.ikhfa = await insertItems("ikhfa", 5);
});

afterAll(async () => {
  await pg.query(`DELETE FROM aq_quiz_attempts WHERE student_id = ANY($1::int[])`, [[STUDENT, STUDENT_OTHER]]);
  await pg.query(`DELETE FROM tajweed_quiz_items WHERE id = ANY($1::int[])`, [
    [...items.tabeei, ...items.mushaddadah, ...items.ikhfa],
  ]);
  await pg.query(`DELETE FROM tajweed_quizzes WHERE id = $1`, [quizId]);
  await pg.query(`DELETE FROM aq_enrollments WHERE student_id = ANY($1::int[])`, [[STUDENT, STUDENT_OTHER]]);
  await pg.query(`DELETE FROM aq_halaqa_teachers WHERE teacher_id = ANY($1::int[])`, [[TEACHER, TEACHER_OUTSIDE]]);
  await pg.query(`DELETE FROM aq_halaqas WHERE id = ANY($1::int[])`, [[halaqaId, otherHalaqaId]]);
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [
    [ADMIN, TEACHER, TEACHER_OUTSIDE, STUDENT, STUDENT_OTHER],
  ]);
  await pg.end();
});

beforeEach(async () => {
  state.user = { id: STUDENT, role: "student", name: "Prog Élève" };
  await pg.query(`DELETE FROM aq_quiz_attempts WHERE student_id = ANY($1::int[])`, [[STUDENT, STUDENT_OTHER]]);
});

describe("progression de Tajwid", () => {
  it("part de zéro : niveau 1 ouvert, la suite verrouillée", async () => {
    const response = await read();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.student.id).toBe(STUDENT);
    expect(body.progress.levels).toHaveLength(4);
    expect(body.progress.levels[0].status).toBe("untested");
    expect(body.progress.levels[1].status).toBe("locked");
    expect(body.progress.levels[3].status).toBe("locked");
    expect(body.progress.next).toEqual({ level: 1, rule: "tabeei" });
    expect(body.progress.masteredLevels).toBe(0);
  });

  it("n'accorde aucune règle sur la même question répétée", async () => {
    await passAttempt([items.tabeei[0]], 0);
    await passAttempt([items.tabeei[0], items.tabeei[0], items.tabeei[0], items.tabeei[0], items.tabeei[0]], 0);
    const body = await (await read()).json();
    const tabeei = body.progress.levels[0].rules.find((rule: { rule: string }) => rule.rule === "tabeei");
    expect(tabeei.answered).toBe(6);
    expect(tabeei.distinct).toBe(1);
    expect(tabeei.status).toBe("learning");
    expect(body.progress.levels[1].status).toBe("locked");
  });

  it("ouvre le niveau 2 quand le niveau 1 est acquis sur cinq questions différentes", async () => {
    await passAttempt([...items.tabeei, ...items.mushaddadah], 0);
    const body = await (await read()).json();
    expect(body.progress.levels[0].status).toBe("mastered");
    expect(body.progress.levels[1].status).toBe("untested");
    expect(body.progress.masteredLevels).toBe(1);
    expect(body.progress.next).toEqual({ level: 2, rule: "ikhfa" });
  });

  it("ne crédite jamais une réponse fausse, même répétée", async () => {
    await passAttempt([...items.tabeei, ...items.mushaddadah], 1);
    const body = await (await read()).json();
    const tabeei = body.progress.levels[0].rules.find((rule: { rule: string }) => rule.rule === "tabeei");
    expect(tabeei.correct).toBe(0);
    expect(tabeei.rate).toBe(0);
    expect(tabeei.status).toBe("learning");
    expect(body.progress.levels[1].status).toBe("locked");
  });

  it("refuse à un élève la progression d'un autre", async () => {
    const response = await read(`?studentId=${STUDENT_OTHER}`);
    expect(response.status).toBe(403);
  });

  it("refuse un identifiant qui n'en est pas un", async () => {
    expect((await read("?studentId=abc")).status).toBe(400);
    expect((await read("?studentId=-3")).status).toBe(400);
  });

  it("sert à un visiteur non connecté une porte fermée", async () => {
    state.user = null;
    expect((await read()).status).toBe(403);
  });

  it("donne à l'enseignant ses élèves, et à lui seul", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "Prog Prof" };
    const roster = await (await read()).json();
    expect(roster.students.map((student: { id: number }) => student.id)).toEqual([STUDENT]);

    const mine = await read(`?studentId=${STUDENT}`);
    expect(mine.status).toBe(200);
    expect((await mine.json()).progress.levels).toHaveLength(4);

    const outside = await read(`?studentId=${STUDENT_OTHER}`);
    expect(outside.status).toBe(403);
  });

  it("donne à la direction tous les élèves", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Prog Admin" };
    const roster = await (await read()).json();
    const ids = roster.students.map((student: { id: number }) => student.id);
    expect(ids).toContain(STUDENT);
    expect(ids).toContain(STUDENT_OTHER);
    expect((await read(`?studentId=${STUDENT_OTHER}`)).status).toBe(200);
  });
});
