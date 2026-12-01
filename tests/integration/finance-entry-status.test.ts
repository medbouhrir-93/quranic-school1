import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { NextRequest } from "next/server";

/**
 * V5-6.34 — Confirmer, rouvrir et corriger une écriture financière.
 *
 * Le client ne pouvait pas dire « j'ai reçu les frais » ni « j'ai payé
 * l'enseignant », et ne pouvait rien corriger : la seule issue était de créer une
 * seconde ligne — donc de compter deux fois. Ces tests protègent les trois gestes
 * qui remplacent ce contournement, pour les quatre natures d'écriture.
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

const { POST: create, PATCH: change, GET: read } = await import("@/app/api/admin/finance/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 980201;
const TEACHER = 980202;
const STUDENT = 980203;

let pg: Client;

/** La route lit `req.nextUrl` : il faut un vrai NextRequest. */
function request(method: "GET" | "POST" | "PATCH", body?: unknown) {
  return new NextRequest("http://test/api/admin/finance?school=ahl-alquran", {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
function post(body: unknown) {
  return create(request("POST", body));
}
function patch(body: unknown) {
  return change(request("PATCH", body));
}
function get() {
  return read(request("GET"));
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, STUDENT]]);
  await pg.query(
    `INSERT INTO aq_users (id, name, email, password_hash, role, status) VALUES
      ($1,'Fin Admin','fin.admin@example.test','x','admin','active'),
      ($2,'Fin Prof','fin.teacher@example.test','x','teacher','active'),
      ($3,'Fin Élève','fin.student@example.test','x','student','active')`,
    [ADMIN, TEACHER, STUDENT],
  );
});

afterAll(async () => {
  await pg.query(`DELETE FROM aq_tuition_payments WHERE student_id = $1`, [STUDENT]);
  await pg.query(`DELETE FROM aq_school_expenses WHERE vendor LIKE 'FIN %'`);
  await pg.query(`DELETE FROM school_other_income WHERE source LIKE 'FIN %'`);
  await pg.query(`DELETE FROM teacher_payroll WHERE aq_teacher_id = $1`, [TEACHER]);
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, STUDENT]]);
  await pg.end();
});

beforeEach(async () => {
  state.user = { id: ADMIN, role: "admin", name: "Fin Admin" };
  await pg.query(`DELETE FROM aq_tuition_payments WHERE student_id = $1`, [STUDENT]);
  await pg.query(`DELETE FROM aq_school_expenses WHERE vendor LIKE 'FIN %'`);
  await pg.query(`DELETE FROM school_other_income WHERE source LIKE 'FIN %'`);
  await pg.query(`DELETE FROM teacher_payroll WHERE aq_teacher_id = $1`, [TEACHER]);
});

/** Crée une écriture et renvoie sa ligne. */
async function makeTuition(overrides: Record<string, unknown> = {}) {
  const response = await post({
    kind: "tuition",
    studentId: STUDENT,
    amount: 12000,
    dueDate: "2026-11-10",
    receiptNo: `FIN-${Math.floor(Math.random() * 1e9)}`,
    status: "pending",
    ...overrides,
  });
  expect(response.status).toBe(201);
  return response.json();
}

describe("frais de scolarité : confirmer, rouvrir, corriger", () => {
  it("crée un frais en attente, puis l'encaisse", async () => {
    const row = await makeTuition();
    expect(row.status).toBe("pending");
    expect(row.paidAt).toBeNull();

    const settled = await patch({ kind: "tuition", id: row.id, paidAt: "2026-11-20", method: "Interac" });
    expect(settled.status).toBe(200);
    const body = await settled.json();
    expect(body.status).toBe("paid");
    expect(body.paidAt).toBe("2026-11-20");
    expect(body.method).toBe("Interac");
  });

  it("refuse de régler deux fois la même écriture", async () => {
    const row = await makeTuition();
    expect((await patch({ kind: "tuition", id: row.id, paidAt: "2026-11-20" })).status).toBe(200);
    // Le second clic ne doit pas réécrire la date du premier règlement.
    expect((await patch({ kind: "tuition", id: row.id, paidAt: "2026-12-01" })).status).toBe(409);
  });

  it("rouvre une écriture réglée par erreur", async () => {
    const row = await makeTuition({ status: "paid", paidAt: "2026-11-05" });
    const reopened = await patch({ kind: "tuition", id: row.id, op: "reopen" });
    expect(reopened.status).toBe(200);
    const body = await reopened.json();
    expect(body.status).toBe("pending");
    expect(body.paidAt).toBeNull();
  });

  it("corrige un montant sans créer de seconde ligne", async () => {
    const row = await makeTuition();
    const before = (await (await get()).json()).tuition.length;
    const edited = await patch({
      kind: "tuition",
      op: "edit",
      id: row.id,
      studentId: STUDENT,
      amount: 15000,
      dueDate: "2026-12-01",
      receiptNo: row.receiptNo,
      status: "pending",
      notes: "Montant corrigé",
    });
    expect(edited.status).toBe(200);
    const body = await edited.json();
    expect(body.amount).toBe(15000);
    expect(body.dueDate).toBe("2026-12-01");
    // Une correction ne crée jamais une ligne de plus.
    expect((await (await get()).json()).tuition.length).toBe(before);
  });

  it("exige une date pour encaisser et un montant positif pour corriger", async () => {
    const row = await makeTuition();
    expect((await patch({ kind: "tuition", id: row.id })).status).toBe(400);
    expect(
      (
        await patch({
          kind: "tuition",
          op: "edit",
          id: row.id,
          studentId: STUDENT,
          amount: 0,
          dueDate: "2026-12-01",
          receiptNo: row.receiptNo,
          status: "pending",
        })
      ).status,
    ).toBe(400);
  });
});

describe("rémunérations : confirmer et corriger", () => {
  async function makePayroll() {
    const response = await post({ kind: "payroll", teacherId: TEACHER, amount: 80000, period: "2026-11", status: "due" });
    expect(response.status).toBe(201);
    return response.json();
  }

  it("verse une rémunération due", async () => {
    const row = await makePayroll();
    const settled = await patch({ kind: "payroll", id: row.id, paidAt: "2026-11-24" });
    const body = await settled.json();
    expect(body.status).toBe("paid");
    expect(body.paidAt).toBe("2026-11-24");
  });

  it("accepte l'opération explicite, et la forme d'origine", async () => {
    const row = await makePayroll();
    // `op: "settle"` et l'appel historique sans `op` désignent la même chose.
    const explicit = await patch({ kind: "payroll", id: row.id, op: "settle", paidAt: "2026-11-24" });
    expect(explicit.status).toBe(200);
    expect((await patch({ kind: "payroll", id: row.id, op: "reopen" })).status).toBe(200);
    expect((await patch({ kind: "payroll", id: row.id, paidAt: "2026-11-25" })).status).toBe(200);
  });

  it("corrige le montant d'une rémunération", async () => {
    const row = await makePayroll();
    const edited = await patch({
      kind: "payroll",
      op: "edit",
      id: row.id,
      teacherId: TEACHER,
      amount: 85000,
      period: "2026-11",
      status: "due",
      notes: "Prime incluse",
    });
    const body = await edited.json();
    expect(body.amount).toBe(85000);
    expect(body.notes).toBe("Prime incluse");
  });
});

describe("dépenses et autres recettes : un statut qui existe enfin", () => {
  it("enregistre une dépense à payer, puis la paie", async () => {
    const created = await post({
      kind: "expense",
      category: "Fournitures",
      vendor: "FIN Papeterie",
      date: "2026-11-02",
      amount: 4500,
      notes: "Cartables",
      status: "due",
    });
    expect(created.status).toBe(201);
    const row = await created.json();
    expect(row.status).toBe("due");
    expect(row.settledAt).toBeNull();

    const settled = await patch({ kind: "expense", id: row.id, op: "settle", settledAt: "2026-11-20" });
    const body = await settled.json();
    expect(body.status).toBe("paid");
    expect(body.settledAt).toBe("2026-11-20");
  });

  it("garde une dépense déjà payée par défaut, comme avant ce lot", async () => {
    const created = await post({
      kind: "expense",
      category: "Loyer",
      vendor: "FIN Propriétaire",
      date: "2026-11-01",
      amount: 90000,
      notes: "Loyer de novembre",
    });
    const row = await created.json();
    expect(row.status).toBe("paid");
    expect(row.settledAt).toBe("2026-11-01");
  });

  it("encaisse une recette annoncée, puis la rouvre", async () => {
    const created = await post({
      kind: "income",
      category: "Donation",
      source: "FIN Donateur",
      date: "2026-11-05",
      amount: 50000,
      status: "pending",
    });
    expect(created.status).toBe(201);
    const row = await created.json();
    expect(row.status).toBe("pending");

    const settled = await patch({ kind: "income", id: row.id, op: "settle", paidAt: "2026-11-22" });
    expect((await settled.json()).status).toBe("received");

    const reopened = await patch({ kind: "income", id: row.id, op: "reopen" });
    const body = await reopened.json();
    expect(body.status).toBe("pending");
    expect(body.settledAt).toBeNull();
  });

  it("corrige une recette", async () => {
    const created = await post({
      kind: "income",
      category: "Event",
      source: "FIN Kermesse",
      date: "2026-11-12",
      amount: 30000,
      status: "received",
    });
    const row = await created.json();
    const edited = await patch({
      kind: "income",
      op: "edit",
      id: row.id,
      category: "Event",
      source: "FIN Kermesse",
      date: "2026-11-12",
      amount: 32000,
      status: "received",
      reference: "REC-2026-11",
    });
    const body = await edited.json();
    expect(body.amount).toBe(32000);
    expect(body.reference).toBe("REC-2026-11");
  });

  it("refuse un statut qui n'appartient pas à la nature", async () => {
    const response = await post({
      kind: "income",
      category: "Donation",
      source: "FIN Inconnu",
      date: "2026-11-05",
      amount: 1000,
      status: "paid",
    });
    expect(response.status).toBe(400);
  });
});

describe("qui a le droit de le faire", () => {
  it("ferme la porte à un enseignant, même pour confirmer un paiement", async () => {
    const row = await makeTuition();
    state.user = { id: TEACHER, role: "teacher", name: "Fin Prof" };
    expect((await patch({ kind: "tuition", id: row.id, paidAt: "2026-11-20" })).status).toBe(403);
    expect(
      (
        await patch({
          kind: "tuition",
          op: "edit",
          id: row.id,
          studentId: STUDENT,
          amount: 1,
          dueDate: "2026-12-01",
          receiptNo: row.receiptNo,
          status: "pending",
        })
      ).status,
    ).toBe(403);
  });

  it("refuse une opération inconnue", async () => {
    const row = await makeTuition();
    expect((await patch({ kind: "tuition", id: row.id, op: "delete" })).status).toBe(400);
  });
});

describe("l'administrateur corrige même ce qui est déjà validé", () => {
  it("modifie un frais déjà payé, et sa date de règlement", async () => {
    const row = await makeTuition({ status: "paid", paidAt: "2026-11-05" });
    const edited = await patch({
      kind: "tuition",
      op: "edit",
      id: row.id,
      studentId: STUDENT,
      amount: 13500,
      dueDate: "2026-11-10",
      receiptNo: row.receiptNo,
      status: "paid",
      paidAt: "2026-11-07",
      method: "Comptant",
      notes: "Erreur de saisie corrigée",
    });
    expect(edited.status).toBe(200);
    const body = await edited.json();
    // Une écriture validée reste modifiable : montant, date de règlement, notes.
    expect(body.amount).toBe(13500);
    expect(body.paidAt).toBe("2026-11-07");
    expect(body.status).toBe("paid");
    expect(body.notes).toBe("Erreur de saisie corrigée");
  });

  it("annule une validation depuis la fenêtre de modification", async () => {
    const row = await makeTuition({ status: "paid", paidAt: "2026-11-05" });
    const edited = await patch({
      kind: "tuition",
      op: "edit",
      id: row.id,
      studentId: STUDENT,
      amount: row.amount,
      dueDate: "2026-11-10",
      receiptNo: row.receiptNo,
      status: "pending",
    });
    const body = await edited.json();
    expect(body.status).toBe("pending");
    expect(body.paidAt).toBeNull();
    // Et l'écriture peut être re-validée : se tromper ne condamne pas la ligne.
    expect((await patch({ kind: "tuition", id: row.id, paidAt: "2026-11-08" })).status).toBe(200);
  });

  it("modifie une rémunération déjà versée", async () => {
    const created = await post({ kind: "payroll", teacherId: TEACHER, amount: 80000, period: "2026-11", status: "paid", paidAt: "2026-11-24" });
    const row = await created.json();
    const edited = await patch({
      kind: "payroll",
      op: "edit",
      id: row.id,
      teacherId: TEACHER,
      amount: 82000,
      period: "2026-11",
      status: "paid",
      paidAt: "2026-11-25",
    });
    const body = await edited.json();
    expect(body.amount).toBe(82000);
    expect(body.paidAt).toBe("2026-11-25");
  });

  it("modifie une dépense déjà payée", async () => {
    const created = await post({
      kind: "expense",
      category: "Loyer",
      vendor: "FIN Propriétaire",
      date: "2026-11-01",
      amount: 90000,
      notes: "Loyer",
      status: "paid",
    });
    const row = await created.json();
    const edited = await patch({
      kind: "expense",
      op: "edit",
      id: row.id,
      category: "Loyer",
      vendor: "FIN Propriétaire",
      date: "2026-11-01",
      amount: 95000,
      notes: "Loyer + charges",
      status: "paid",
      settledAt: "2026-11-03",
    });
    const body = await edited.json();
    expect(body.amount).toBe(95000);
    expect(body.settledAt).toBe("2026-11-03");
  });

  it("modifie une recette déjà reçue", async () => {
    const created = await post({
      kind: "income",
      category: "Donation",
      source: "FIN Donateur",
      date: "2026-11-05",
      amount: 50000,
      status: "received",
    });
    const row = await created.json();
    const edited = await patch({
      kind: "income",
      op: "edit",
      id: row.id,
      category: "Donation",
      source: "FIN Donateur",
      date: "2026-11-05",
      amount: 55000,
      status: "received",
      settledAt: "2026-11-06",
    });
    const body = await edited.json();
    expect(body.amount).toBe(55000);
    expect(body.settledAt).toBe("2026-11-06");
  });

  it("journalise la correction, avec l'avant et l'après", async () => {
    const row = await makeTuition({ status: "paid", paidAt: "2026-11-05" });
    await patch({
      kind: "tuition",
      op: "edit",
      id: row.id,
      studentId: STUDENT,
      amount: 19900,
      dueDate: "2026-11-10",
      receiptNo: row.receiptNo,
      status: "paid",
      paidAt: "2026-11-05",
    });
    const log = await pg.query(
      `SELECT action, before, after, actor_user_id FROM school_audit_log
        WHERE entity_type = 'payment' AND entity_id = $1 AND action = 'payment.edit'
        ORDER BY id DESC LIMIT 1`,
      [row.id],
    );
    expect(log.rowCount).toBe(1);
    expect(log.rows[0].actor_user_id).toBe(ADMIN);
    expect(Number(log.rows[0].before.amount)).toBe(12000);
    expect(Number(log.rows[0].after.amount)).toBe(19900);
  });
});

describe("l'autre école (Otrojah) : mêmes garanties", () => {
  it("crée, règle et corrige des frais côté Otrojah", async () => {
    const admission = `FIN-OT-${Date.now()}`;
    const inserted = await pg.query(
      `INSERT INTO students (admission_no, name, age, joined_at) VALUES ($1, 'FIN Élève Otrojah', 12, '2026-09-01') RETURNING id`,
      [admission],
    );
    const studentId = inserted.rows[0].id;
    try {
      const ot = (method: "GET" | "POST" | "PATCH", body?: unknown) =>
        new NextRequest("http://test/api/admin/finance?school=otrojah", {
          method,
          headers: { "content-type": "application/json" },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });

      const created = await create(
        ot("POST", { kind: "tuition", studentId, amount: 9000, dueDate: "2026-11-10", receiptNo: `FINOT-${Date.now()}`, status: "pending" }),
      );
      expect(created.status).toBe(201);
      const row = await created.json();

      expect((await change(ot("PATCH", { kind: "tuition", id: row.id, paidAt: "2026-11-18" }))).status).toBe(200);

      const edited = await change(
        ot("PATCH", {
          kind: "tuition",
          op: "edit",
          id: row.id,
          studentId,
          amount: 9500,
          dueDate: "2026-11-10",
          receiptNo: row.receiptNo,
          status: "paid",
          paidAt: "2026-11-18",
        }),
      );
      expect(edited.status).toBe(200);
      // Corrigé après validation, comme dans l'autre école.
      expect((await edited.json()).amount).toBe(9500);
    } finally {
      await pg.query(`DELETE FROM payments WHERE student_id = $1`, [studentId]);
      await pg.query(`DELETE FROM students WHERE id = $1`, [studentId]);
    }
  });
});
