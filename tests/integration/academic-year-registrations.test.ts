import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-6.19 — Nouvelles inscriptions d'une année scolaire, au niveau HTTP.
 *
 * Authentification simulée ; autorisation, transactions, journal d'audit et
 * notifications tournent pour de vrai. Ce que ces tests protègent :
 *  - la direction seule inscrit (un fichier de rentrée contient des noms d'enfants) ;
 *  - un aperçu n'écrit **rien** ;
 *  - une ligne fautive n'annule pas les lignes saines, et elle revient numérotée ;
 *  - réimporter le même fichier ne duplique aucun élève ;
 *  - une année clôturée n'accueille personne.
 */
type Identity = { id: number; role: "admin" | "teacher" | "parent" | "student" } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));

const { GET: intakeGet, POST: intakePost, PUT: intakePut } = await import("@/app/api/academic-years/registrations/route");
const { readXlsx, writeXlsx } = await import("@/lib/xlsx-lite");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;
const ADMIN = 960001;
const TEACHER = 960002;
let classA: number;
let classB: number;
let yearId: number;
let closedYearId: number;
let staffId: number;

const HEADER = "nom,numero_admission,age,niveau,classe,remarque";

function jsonRequest(body: unknown, method = "POST") {
  return new Request("http://test/api/academic-years/registrations", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function seedUser(id: number, role: string) {
  await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
  await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [id, `V519 ${id}`, `v519.${id}@example.test`, role]);
}

async function countStudents() {
  return Number((await pg.query(`SELECT count(*)::int AS n FROM students`)).rows[0].n);
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await seedUser(ADMIN, "admin");
  await seedUser(TEACHER, "teacher");
  staffId = (
    await pg.query(
      `INSERT INTO staff (user_id, name, email, role, hired_at, status) VALUES ($1,'V519 Titulaire','v519.staff@example.test','teacher','2025-09-01','active') RETURNING id`,
      [TEACHER],
    )
  ).rows[0].id;
  classA = (await pg.query(`INSERT INTO classes (name, teacher_id, level, room, schedule) VALUES ('V519 Classe A',$1,'Beginner','S1','lundi') RETURNING id`, [staffId])).rows[0].id;
  classB = (await pg.query(`INSERT INTO classes (name, teacher_id, level, room, schedule) VALUES ('V519 Classe B',$1,'Beginner','S2','mardi') RETURNING id`, [staffId])).rows[0].id;
  yearId = (await pg.query(`INSERT INTO academic_years (school,label,starts_on,ends_on,status) VALUES ('otrojah','2026-2027','2026-09-01','2027-06-30','active') RETURNING id`)).rows[0].id;
  closedYearId = (await pg.query(`INSERT INTO academic_years (school,label,starts_on,ends_on,status) VALUES ('otrojah','2024-2025','2024-09-01','2025-06-30','closed') RETURNING id`)).rows[0].id;
});

afterAll(async () => {
  await pg.query(`DELETE FROM student_enrollments WHERE year_id = ANY($1::int[])`, [[yearId, closedYearId]]);
  await pg.query(`DELETE FROM academic_years WHERE id = ANY($1::int[])`, [[yearId, closedYearId]]);
  await pg.query(`DELETE FROM students WHERE name LIKE 'V519%' OR name LIKE 'V522%' OR name LIKE 'V524%' OR admission_no LIKE 'NQS-2026-%' OR admission_no LIKE 'V519-%'`);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[classA, classB]]);
  await pg.query(`DELETE FROM staff WHERE id = $1`, [staffId]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER]]);
  await pg.end();
});

beforeEach(async () => {
  state.user = { id: ADMIN, role: "admin" };
  await pg.query(`DELETE FROM student_enrollments WHERE year_id = ANY($1::int[])`, [[yearId, closedYearId]]);
  await pg.query(`DELETE FROM students WHERE name LIKE 'V519%' OR name LIKE 'V522%' OR name LIKE 'V524%' OR admission_no LIKE 'NQS-2026-%'`);
});

describe("autorisations et références", () => {
  it("refuse un enseignant, en le disant", async () => {
    state.user = { id: TEACHER, role: "teacher" };
    const created = await intakePost(jsonRequest({ yearId, name: "V519 Élève", age: 9 }));
    expect(created.status).toBe(403);
    expect((await created.json()).error).toContain("direction");

    const imported = await intakePut(jsonRequest({ yearId, csv: `${HEADER}\nV519 Élève,,9,Foundation,,\n` }, "PUT"));
    expect(imported.status).toBe(403);

    const template = await intakeGet(new Request(`http://test/api/academic-years/registrations?yearId=${yearId}&template=1`));
    expect(template.status).toBe(403);
  });

  it("refuse une année clôturée, sans rien écrire", async () => {
    const before = await countStudents();
    const response = await intakePost(jsonRequest({ yearId: closedYearId, name: "V519 Tardif", age: 9 }));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("clôturée");
    expect(await countStudents()).toBe(before);
  });

  it("refuse une classe inconnue et un âge illisible", async () => {
    const badClass = await intakePost(jsonRequest({ yearId, name: "V519 Élève", age: 9, classId: 999999 }));
    expect(badClass.status).toBe(404);
    const badAge = await intakePost(jsonRequest({ yearId, name: "V519 Élève", age: "neuf" }));
    expect(badAge.status).toBe(400);
    expect((await badAge.json()).error).toContain("âge");
  });

  it("sert le modèle CSV de l'année, en-têtes compris", async () => {
    const response = await intakeGet(new Request(`http://test/api/academic-years/registrations?yearId=${yearId}&template=1`));
    expect(response.status).toBe(200);
    const body = await response.text();
    // V5-6.24 : le modèle porte aussi les colonnes d'identité.
    expect(body.split("\r\n")[0]).toBe(
      "nom,numero_admission,age,date_naissance,sexe,niveau,classe,tuteur,telephone_tuteur,remarque",
    );
    // La ligne d'exemple cite une classe réellement existante : le modèle téléchargé
    // se réimporte donc sans erreur de référence (les noms d'élèves, eux, sont fictifs).
    const rows = body.trim().split("\r\n");
    expect(rows.length).toBe(3);
    const exampleClass = (await pg.query(`SELECT name FROM classes ORDER BY id LIMIT 1`)).rows[0].name as string;
    expect(rows[1]).toContain(exampleClass);
    expect(rows[1]).toContain("Exemple Élève");
    expect(response.headers.get("content-disposition")).toContain("modele-inscriptions");
  });
});

describe("ajout d'un élève", () => {
  it("crée l'élève, son plan et son inscription confirmée, et le journalise", async () => {
    const response = await intakePost(
      jsonRequest({ yearId, name: "V519 Aminata Sow", age: 9, level: "Intermediate", classId: classA, note: "Rentrée 2026" }),
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.admissionNo).toMatch(/^NQS-2026-\d{3}$/);
    expect(body.message).toContain("inscrit");

    const student = (await pg.query(`SELECT * FROM students WHERE id = $1`, [body.student.id])).rows[0];
    expect(student.class_id).toBe(classA);
    expect(student.level).toBe("Intermediate");

    const enrolment = (await pg.query(`SELECT * FROM student_enrollments WHERE student_id = $1`, [body.student.id])).rows[0];
    expect(enrolment.status).toBe("confirmed");
    expect(enrolment.year_id).toBe(yearId);
    expect(enrolment.decided_by).toBe(ADMIN);
    expect(enrolment.decided_at).toBeTruthy();

    // Un plan de travail et un objectif du jour naissent avec l'élève.
    const plan = (await pg.query(`SELECT * FROM learning_plans WHERE student_id = $1`, [body.student.id])).rows[0];
    expect(plan.daily_new_ayahs).toBe(5);
    const goals = (await pg.query(`SELECT count(*)::int AS n FROM daily_goals WHERE student_id = $1`, [body.student.id])).rows[0];
    expect(goals.n).toBe(1);

    const audit = (await pg.query(`SELECT action FROM school_audit_log WHERE entity_id = $1 AND entity_type = 'student' ORDER BY id DESC LIMIT 1`, [body.student.id])).rows[0];
    expect(audit.action).toBe("academic_year.registration.create");
  });

  it("laisse l'inscription en attente quand la case est décochée", async () => {
    const response = await intakePost(jsonRequest({ yearId, name: "V519 Bakary Traoré", age: 8, confirm: false }));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.message).toContain("attend votre validation");
    const enrolment = (await pg.query(`SELECT * FROM student_enrollments WHERE student_id = $1`, [body.student.id])).rows[0];
    expect(enrolment.status).toBe("pending");
    expect(enrolment.decided_by).toBeNull();
    expect(enrolment.decided_at).toBeNull();
  });

  it("donne un numéro d'admission libre, sans écraser celui d'un autre", async () => {
    await pg.query(`INSERT INTO students (admission_no,name,age,status,joined_at) VALUES ('NQS-2026-007','V519 Premier',9,'active','2026-09-01')`);
    const response = await intakePost(jsonRequest({ yearId, name: "V519 Second", age: 9 }));
    const body = await response.json();
    expect(body.admissionNo).toBe("NQS-2026-008");
  });

  it("refuse un numéro d'admission déjà pris en nommant l'élève concerné", async () => {
    await pg.query(`INSERT INTO students (admission_no,name,age,status,joined_at) VALUES ('NQS-2026-010','V519 Déjà Là',9,'active','2026-09-01')`);
    const response = await intakePost(jsonRequest({ yearId, name: "V519 Autre", age: 9, admissionNo: "nqs-2026-010" }));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("V519 Déjà Là");
  });
});

describe("import d'une liste", () => {
  const csv = [
    HEADER,
    "V519 Fatima Zahra,,8,Foundation,V519 Classe B,Arrive de Casablanca",
    "V519 Moussa Diop,,neuf,Foundation,V519 Classe B,",
    "V519 Grâce Nkosi,,10,Advanced,V519 Classe A,",
  ].join("\n");

  it("un aperçu n'écrit rien du tout", async () => {
    const before = await countStudents();
    const response = await intakePut(jsonRequest({ yearId, csv, commit: false }, "PUT"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.commit).toBe(false);
    expect(body.preview.counts).toMatchObject({ total: 3, new: 2, rejected: 1 });
    expect(body.preview.entries[1]).toMatchObject({ line: 3, status: "rejected" });
    expect(body.preview.entries[1].reason).toContain("Âge illisible");
    expect(body.summary).toContain("2 nouveaux élèves");
    expect(await countStudents()).toBe(before);
  });

  it("importe les lignes saines et rend les refus numérotés", async () => {
    const response = await intakePut(jsonRequest({ yearId, csv, commit: true }, "PUT"));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.created).toBe(2);
    expect(body.rejected).toHaveLength(1);
    expect(body.rejected[0]).toMatchObject({ line: 3, name: "V519 Moussa Diop" });
    expect(body.rejected[0].reason).toContain("Âge illisible");

    const rows = await pg.query(
      `SELECT s.name, s.class_id, e.status FROM students s JOIN student_enrollments e ON e.student_id = s.id
       WHERE s.name LIKE 'V519%' ORDER BY s.name`,
    );
    expect(rows.rows).toHaveLength(2);
    expect(rows.rows.every((row: { status: string }) => row.status === "confirmed")).toBe(true);
    // La classe du fichier est appliquée dès l'import, puisqu'il est confirmé.
    expect(rows.rows.find((row: { name: string }) => row.name === "V519 Grâce Nkosi").class_id).toBe(classA);
  });

  it("réimporter le même fichier ne duplique personne", async () => {
    await intakePut(jsonRequest({ yearId, csv, commit: true }, "PUT"));
    const second = await intakePut(jsonRequest({ yearId, csv, commit: true }, "PUT"));
    const body = await second.json();
    console.log("DEBUG second", JSON.stringify(body));
    expect(body.created).toBe(0);
    const rows = await pg.query(`SELECT count(*)::int AS n FROM students WHERE name LIKE 'V519%'`);
    expect(rows.rows[0].n).toBe(2);
  });

  it("réinscrit un élève connu quand le fichier porte son numéro d'admission", async () => {
    const created = await (await intakePost(jsonRequest({ yearId, name: "V519 Céline Moreau", age: 11, confirm: false }))).json();
    await pg.query(`DELETE FROM student_enrollments WHERE student_id = $1`, [created.student.id]);
    const csvWithNumber = `${HEADER}\nV519 Céline Moreau,${created.admissionNo},11,Foundation,V519 Classe A,Retour\n`;
    const response = await intakePut(jsonRequest({ yearId, csv: csvWithNumber, commit: true }, "PUT"));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.enrolled).toBe(1);
    expect(body.created).toBe(0);
    const rows = await pg.query(`SELECT count(*)::int AS n FROM students WHERE admission_no = $1`, [created.admissionNo]);
    expect(rows.rows[0].n).toBe(1);
  });

  it("refuse un fichier sans colonne obligatoire, sans rien écrire", async () => {
    const before = await countStudents();
    const response = await intakePut(jsonRequest({ yearId, csv: "nom,classe\nV519 Sans Âge,V519 Classe A\n", commit: true }, "PUT"));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("age");
    expect(await countStudents()).toBe(before);
  });

  it("refuse d'importer dans une année clôturée", async () => {
    const response = await intakePut(jsonRequest({ yearId: closedYearId, csv, commit: true }, "PUT"));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("clôturée");
  });

  it("laisse les inscriptions en attente quand la case est décochée", async () => {
    const response = await intakePut(jsonRequest({ yearId, csv, commit: true, confirm: false }, "PUT"));
    const body = await response.json();
    expect(body.status).toBe("pending");
    const rows = await pg.query(
      `SELECT e.status FROM student_enrollments e JOIN students s ON s.id = e.student_id WHERE s.name LIKE 'V519%'`,
    );
    expect(rows.rows.every((row: { status: string }) => row.status === "pending")).toBe(true);
  });
});

/**
 * V5-6.22 — l'école envoie son classeur Excel tel quel.
 *
 * Ce que ces tests protègent : le classeur est téléchargeable, relisible par
 * Excel, et il produit **exactement** le même aperçu et le même import qu'un CSV
 * de même contenu. Un fichier qui n'est pas un classeur est refusé avant toute
 * écriture, avec une phrase que la direction peut comprendre.
 */
describe("import d'un classeur Excel", () => {
  const sheet = [
    ["nom", "numero_admission", "age", "niveau", "classe", "remarque"],
    ["V522 Salif Traoré", "", "9", "Foundation", "V519 Classe A", "Arrive de Bamako"],
    ["V522 Nana Aïcha", "", "onze", "Foundation", "V519 Classe A", ""],
    ["V522 Kwame Mensah", "", "10", "Advanced", "V519 Classe B", ""],
  ];
  const book = () => Buffer.from(writeXlsx(sheet)).toString("base64");

  it("sert le modèle Excel de l'année, en-têtes et exemples compris", async () => {
    const response = await intakeGet(
      new Request(`http://test/api/academic-years/registrations?yearId=${yearId}&template=1&format=xlsx`),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("spreadsheetml.sheet");
    expect(response.headers.get("content-disposition")).toContain("modele-inscriptions");
    expect(response.headers.get("content-disposition")).toContain(".xlsx");

    const read = readXlsx(new Uint8Array(await response.arrayBuffer()));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.rows[0]).toEqual(
      expect.arrayContaining(["nom", "numero_admission", "age", "date_naissance", "sexe", "niveau", "classe", "tuteur", "telephone_tuteur", "remarque"]),
    );
    expect(read.rows).toHaveLength(3);
    const exampleClass = (await pg.query(`SELECT name FROM classes ORDER BY id LIMIT 1`)).rows[0].name as string;
    expect(read.rows[1]).toContain(exampleClass);
  });

  it("un aperçu de classeur n'écrit rien et compte comme le CSV", async () => {
    const before = await countStudents();
    const fromXlsx = await intakePut(jsonRequest({ yearId, xlsx: book(), commit: false }, "PUT"));
    expect(fromXlsx.status).toBe(200);
    const preview = await fromXlsx.json();
    expect(preview.commit).toBe(false);
    expect(preview.preview.counts).toMatchObject({ total: 3, new: 2, rejected: 1 });
    // Refus nommé avec le numéro de ligne du tableur (« onze » est ligne 3).
    expect(preview.preview.entries[1]).toMatchObject({ line: 3, status: "rejected" });
    expect(preview.preview.entries[1].reason).toContain("Âge illisible");
    expect(await countStudents()).toBe(before);

    // Le même contenu en CSV donne le même aperçu, au détail près.
    const csv = sheet.map((row) => row.join(",")).join("\n");
    const fromCsv = await intakePut(jsonRequest({ yearId, csv, commit: false }, "PUT"));
    expect((await fromCsv.json()).preview).toEqual(preview.preview);
  });

  it("importe les lignes saines du classeur, en gardant les refus numérotés", async () => {
    const response = await intakePut(jsonRequest({ yearId, xlsx: book(), commit: true }, "PUT"));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.created).toBe(2);
    expect(body.rejected).toHaveLength(1);
    expect(body.rejected[0]).toMatchObject({ line: 3, name: "V522 Nana Aïcha" });

    const rows = await pg.query(
      `SELECT s.name, s.class_id, s.age, e.status FROM students s JOIN student_enrollments e ON e.student_id = s.id
       WHERE s.name LIKE 'V522%' ORDER BY s.name`,
    );
    expect(rows.rows).toHaveLength(2);
    expect(rows.rows.every((row: { status: string }) => row.status === "confirmed")).toBe(true);
    expect(rows.rows.find((row: { name: string }) => row.name === "V522 Kwame Mensah").class_id).toBe(classB);
  });

  it("réimporter le classeur ne duplique personne", async () => {
    // Deux imports dans le même cas : la base est nettoyée avant chaque test.
    const first = await intakePut(jsonRequest({ yearId, xlsx: book(), commit: true }, "PUT"));
    expect((await first.json()).created).toBe(2);
    const second = await intakePut(jsonRequest({ yearId, xlsx: book(), commit: true }, "PUT"));
    const body = await second.json();
    expect(body.created).toBe(0);
    const rows = await pg.query(`SELECT count(*)::int AS n FROM students WHERE name LIKE 'V522%'`);
    expect(rows.rows[0].n).toBe(2);
  });

  it("refuse un fichier qui n'est pas un classeur, sans rien écrire", async () => {
    const before = await countStudents();
    const response = await intakePut(
      jsonRequest({ yearId, xlsx: Buffer.from("nom,age\nV522 Faux,9\n").toString("base64"), commit: true }, "PUT"),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("classeur");
    expect(await countStudents()).toBe(before);
  });

  it("refuse un envoi sans fichier, en le disant", async () => {
    const response = await intakePut(jsonRequest({ yearId, commit: true }, "PUT"));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("Aucun fichier");
  });

  it("refuse un classeur trop lourd avant de le lire", async () => {
    const response = await intakePut(jsonRequest({ yearId, xlsx: "A".repeat(4_000_001), commit: true }, "PUT"));
    expect(response.status).toBe(413);
    expect((await response.json()).error).toContain("trop volumineux");
  });

  it("n'ouvre pas l'import de classeur aux enseignants", async () => {
    state.user = { id: TEACHER, role: "teacher" };
    const response = await intakePut(jsonRequest({ yearId, xlsx: book(), commit: true }, "PUT"));
    expect(response.status).toBe(403);
    state.user = { id: ADMIN, role: "admin" };
  });
});

/**
 * V5-6.24 — l'identité de l'élève entre en base à l'import, et **seulement à la
 * création**. Une réinscription ne réécrit pas la fiche d'un élève déjà connu :
 * l'import reste insert-only, comme pour tout le reste.
 */
describe("identité de l'élève à l'import", () => {
  const HEADER_ID = "nom,age,date_naissance,sexe,tuteur,telephone_tuteur";
  const csv = [
    HEADER_ID,
    "V524 Aminata Sow,9,04/03/2016,F,Mariam Sow,+1 514 555 0123",
    "V524 Sekou Touré,,12/06/2018,M,,514-555-0456",
  ].join("\n");

  it("écrit la date de naissance, le sexe et le tuteur du fichier", async () => {
    const response = await intakePut(jsonRequest({ yearId, csv, commit: true }, "PUT"));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.created).toBe(2);

    const rows = await pg.query(
      `SELECT name, age, gender, birth_date::text AS birth, guardian_name, guardian_phone
         FROM students WHERE name LIKE 'V524%' ORDER BY name`,
    );
    expect(rows.rows).toHaveLength(2);
    const amina = rows.rows.find((row: { name: string }) => row.name === "V524 Aminata Sow");
    // La date est stockée en base comme une vraie date (pas une chaîne libre).
    expect(amina).toMatchObject({ age: 9, gender: "female", birth: "2016-03-04", guardian_name: "Mariam Sow", guardian_phone: "+1 514 555 0123" });
    // Sans âge dans le fichier, il est déduit de la date de naissance.
    const sekou = rows.rows.find((row: { name: string }) => row.name === "V524 Sekou Touré");
    expect(sekou).toMatchObject({ gender: "male", birth: "2018-06-12" });
    expect(sekou.age).toBeGreaterThanOrEqual(7);
  });

  it("montre l'identité dans l'aperçu, avant toute écriture", async () => {
    const before = await countStudents();
    const response = await intakePut(jsonRequest({ yearId, csv, commit: false }, "PUT"));
    expect(response.status).toBe(200);
    const preview = await response.json();
    expect(preview.preview.entries[0]).toMatchObject({
      line: 2,
      birthDate: "2016-03-04",
      gender: "female",
      guardianName: "Mariam Sow",
    });
    expect(await countStudents()).toBe(before);
  });

  it("ne réécrit jamais l'identité d'un élève réinscrit", async () => {
    await intakePut(jsonRequest({ yearId, csv, commit: true }, "PUT"));
    const known = (await pg.query(`SELECT id, admission_no FROM students WHERE name = 'V524 Aminata Sow'`)).rows[0];
    await pg.query(`DELETE FROM student_enrollments WHERE student_id = $1`, [known.id]);

    const again = `nom,numero_admission,age,date_naissance,sexe,tuteur\nV524 Aminata Sow,${known.admission_no},9,01/01/2010,M,Autre Tuteur\n`;
    const response = await intakePut(jsonRequest({ yearId, csv: again, commit: true }, "PUT"));
    expect(response.status).toBe(201);
    expect((await response.json()).enrolled).toBe(1);

    const after = (await pg.query(`SELECT birth_date::text AS birth, gender, guardian_name FROM students WHERE id = $1`, [known.id])).rows[0];
    expect(after).toMatchObject({ birth: "2016-03-04", gender: "female", guardian_name: "Mariam Sow" });
  });

  it("refuse la ligne fautive et importe les autres, comme avant", async () => {
    const mixed = [
      HEADER_ID,
      "V524 Fatou Ba,9,31/02/2016,F,,",          // date impossible
      "V524 Ibrahim Cissé,9,,autre,,",           // sexe inconnu
      "V524 Nadia Kane,9,04/03/2016,F,,+1 514 555 0789",
    ].join("\n");
    const response = await intakePut(jsonRequest({ yearId, csv: mixed, commit: true }, "PUT"));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.created).toBe(1);
    expect(body.rejected).toHaveLength(2);
    expect(body.rejected.map((row: { line: number }) => row.line)).toEqual([2, 3]);
    expect(body.rejected[0].reason).toContain("Date de naissance");
    expect(body.rejected[1].reason).toContain("Sexe inconnu");
  });

  it("sert un modèle Excel qui contient les colonnes d'identité", async () => {
    const response = await intakeGet(
      new Request(`http://test/api/academic-years/registrations?yearId=${yearId}&template=1&format=xlsx`),
    );
    const read = readXlsx(new Uint8Array(await response.arrayBuffer()));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.rows[0]).toEqual(
      expect.arrayContaining(["nom", "age", "date_naissance", "sexe", "tuteur", "telephone_tuteur"]),
    );
  });
});
