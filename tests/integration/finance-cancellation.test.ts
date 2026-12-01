import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { NextRequest } from "next/server";

/**
 * V5-6.39 — Annuler une écriture financière, au niveau HTTP et SQL.
 *
 * L'authentification est simulée ; tout le reste — autorisation, transaction,
 * contraintes de la base, audit — tourne pour de vrai. Ce que ces tests
 * protègent :
 *  1. **rien n'est supprimé** : la ligne existe encore, avec sa trace complète ;
 *  2. l'annulation marche sur les quatre natures d'écriture, y compris déjà
 *     payées ou reçues ;
 *  3. une annulation sans motif, ou deux fois de suite, est refusée ;
 *  4. **rétablir rend l'état d'avant** (« payée » reste « payée ») ;
 *  5. une écriture annulée ne se règle plus, et changer d'école ne donne pas
 *     accès à l'écriture de l'autre ;
 *  6. la base elle-même refuse une annulation anonyme (pas seulement le code).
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

const { PATCH: change } = await import("@/app/api/admin/finance/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 981501;
const TEACHER = 981502;
const STUDENT = 981503;
const AQ_STUDENT = 981504;

let pg: Client;
let staffId: number;
let studentId: number;

function patch(body: unknown, school = "otrojah") {
  return change(
    new NextRequest(`http://test/api/admin/finance?school=${school}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

type Row = Record<string, unknown>;

async function seedExpense(status = "paid", school = "otrojah"): Promise<number> {
  const settledAt = status === "paid" ? "2026-11-01" : null;
  if (school === "ahl-alquran") {
    const { rows } = await pg.query(
      `INSERT INTO aq_school_expenses (category, vendor, amount, date, notes, status, settled_at) VALUES ('Loyer','V539 AQ',45000,'2026-11-01','Loyer de novembre',$1,$2) RETURNING id`,
      [status, settledAt],
    );
    return rows[0].id as number;
  }
  const { rows } = await pg.query(
    `INSERT INTO expenses (category, vendor, amount, date, notes, status, settled_at) VALUES ('Loyer','V539 Otrojah',45000,'2026-11-01','Loyer de novembre',$1,$2) RETURNING id`,
    [status, settledAt],
  );
  return rows[0].id as number;
}

async function seedIncome(status = "received", school = "otrojah"): Promise<number> {
  const { rows } = await pg.query(
    `INSERT INTO school_other_income (school, category, source, amount, date, status, settled_at) VALUES ($1,'Donation','Donateur V539',30000,'2026-11-05',$2,$3) RETURNING id`,
    [school, status, status === "received" ? "2026-11-05" : null],
  );
  return rows[0].id as number;
}

/**
 * V5-6.43 — une paie « versée » porte **sa date de versement**.
 *
 * La base du client impose `teacher_payroll_paid_date` (une paie payée a une
 * date). Semer « payé » sans date faisait donc échouer ce test chez lui alors
 * qu'il passait ici, où la contrainte n'existait pas. Le semeur est désormais
 * portable : il fournit la date quand l'écriture est réglée, et se tait sinon.
 */
async function seedPayroll(status = "paid", school = "otrojah"): Promise<number> {
  const { rows } = await pg.query(
    `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status, paid_at)
     VALUES ($1,$2,'2026-11',$3,$4,$5) RETURNING id`,
    [school, school === "otrojah" ? staffId : null, 120000, status, status === "paid" ? "2026-11-30" : null],
  );
  return rows[0].id as number;
}

async function seedTuition(status = "pending", school = "otrojah"): Promise<number> {
  const receipt = `V539-${school === "otrojah" ? "O" : "A"}-${Math.floor(Math.random() * 1e6)}`;
  // Même règle qu'une paie : des frais « payés » portent leur date de règlement.
  const paidAt = status === "paid" ? "2026-11-12" : null;
  if (school === "ahl-alquran") {
    const { rows } = await pg.query(
      `INSERT INTO aq_tuition_payments (student_id, amount, due_date, status, receipt_no, paid_at) VALUES ($1,25000,'2026-11-10',$2,$3,$4) RETURNING id`,
      [AQ_STUDENT, status, receipt, paidAt],
    );
    return rows[0].id as number;
  }
  const { rows } = await pg.query(
    `INSERT INTO payments (student_id, amount, kind, status, due_date, receipt_no, paid_at) VALUES ($1,25000,'Tuition',$2,'2026-11-10',$3,$4) RETURNING id`,
    [studentId, status, receipt, paidAt],
  );
  return rows[0].id as number;
}

async function rowOf(table: string, id: number): Promise<Row> {
  const { rows } = await pg.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
  return rows[0] as Row;
}

async function auditActions(entityId: number): Promise<string[]> {
  const { rows } = await pg.query(
    `SELECT action FROM school_audit_log WHERE entity_id = $1 AND (action LIKE '%.cancel' OR action LIKE '%.restore') ORDER BY id`,
    [entityId],
  );
  return rows.map((row: { action: string }) => row.action);
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  for (const [id, role] of [
    [ADMIN, "admin"],
    [TEACHER, "teacher"],
    [STUDENT, "student"],
  ] as const) {
    await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
    await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
      id,
      `V539 ${id}`,
      `v539.${id}@example.test`,
      role,
    ]);
  }
  await pg.query(`DELETE FROM staff WHERE user_id = $1`, [ADMIN]);
  await pg.query(`DELETE FROM students WHERE admission_no = 'V539'`);
  studentId = (await pg.query(
    `INSERT INTO students (admission_no, name, age, status, gender, joined_at) VALUES ('V539','Élève V539',10,'active','male','2026-09-01') RETURNING id`,
  )).rows[0].id as number;
  staffId = (await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status) VALUES ($1,'Direction V539','v539.staff@example.test','teacher','2025-09-01','active') RETURNING id`,
    [ADMIN],
  )).rows[0].id as number;
  await pg.query(`DELETE FROM aq_users WHERE id = $1`, [AQ_STUDENT]);
  await pg.query(`INSERT INTO aq_users (id, name, email, password_hash, role, status) VALUES ($1,'Élève V539','v539.aq@example.test','x','student','active')`, [AQ_STUDENT]);
});

afterAll(async () => {
  await pg.query(`DELETE FROM payments WHERE receipt_no LIKE 'V539-%'`);
  await pg.query(`DELETE FROM aq_tuition_payments WHERE receipt_no LIKE 'V539-%'`);
  await pg.query(`DELETE FROM expenses WHERE vendor LIKE 'V539 %'`);
  await pg.query(`DELETE FROM aq_school_expenses WHERE vendor LIKE 'V539 %'`);
  await pg.query(`DELETE FROM school_other_income WHERE source LIKE 'Donateur V539%'`);
  await pg.query(`DELETE FROM teacher_payroll WHERE amount = 120000 AND period = '2026-11'`);
  await pg.query(`DELETE FROM school_audit_log WHERE action IN ('expense.cancel','expense.restore','other_income.cancel','payroll.cancel','payment.cancel')`);
  await pg.query(`DELETE FROM students WHERE admission_no = 'V539'`);
  await pg.query(`DELETE FROM staff WHERE user_id = $1`, [ADMIN]);
  await pg.query(`DELETE FROM aq_users WHERE id = $1`, [AQ_STUDENT]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, STUDENT]]);
  await pg.end();
});

beforeEach(() => {
  state.user = { id: ADMIN, role: "admin", name: "Direction V539" };
});

describe("annuler", () => {
  it("garde la ligne et écrit la trace complète", async () => {
    const id = await seedExpense("paid");
    const response = await patch({ kind: "expense", op: "cancel", id, reason: "Facture du mauvais fournisseur." });
    expect(response.status).toBe(200);
    const row = await rowOf("expenses", id);
    expect(row.status).toBe("cancelled");
    expect(row.status_before_cancel).toBe("paid");
    expect(row.cancel_reason).toBe("Facture du mauvais fournisseur.");
    expect(row.cancelled_by).toBe(ADMIN);
    expect(row.cancelled_at).not.toBeNull();
    // Le montant et la description n'ont pas bougé : on n'a rien réécrit.
    expect(row.amount).toBe(45000);
    expect(row.vendor).toBe("V539 Otrojah");
    expect(await auditActions(id)).toContain("expense.cancel");
  });

  it("fonctionne sur les quatre natures d'écriture", async () => {
    const expense = await seedExpense("due");
    const income = await seedIncome("received");
    const payroll = await seedPayroll("paid");
    const tuition = await seedTuition("pending");
    const cases: [string, number, string][] = [
      ["expense", expense, "expenses"],
      ["income", income, "school_other_income"],
      ["payroll", payroll, "teacher_payroll"],
      ["tuition", tuition, "payments"],
    ];
    for (const [kind, id] of cases) {
      const response = await patch({ kind, op: "cancel", id, reason: `Erreur de saisie sur ${kind}.` });
      expect(response.status).toBe(200);
    }
    for (const [, id, table] of cases) {
      expect((await rowOf(table, id)).status).toBe("cancelled");
    }
  });

  it("refuse deux fois la même annulation", async () => {
    const id = await seedExpense("due");
    expect((await patch({ kind: "expense", op: "cancel", id, reason: "Doublon de la facture 114." })).status).toBe(200);
    const second = await patch({ kind: "expense", op: "cancel", id, reason: "Doublon de la facture 114." });
    expect(second.status).toBe(409);
    expect((await second.json()).code).toBe("already_cancelled");
  });

  it("refuse un motif trop court", async () => {
    const id = await seedExpense("due");
    const response = await patch({ kind: "expense", op: "cancel", id, reason: "erreur" });
    expect(response.status).toBe(400);
    expect((await rowOf("expenses", id)).status).toBe("due");
  });

  it("refuse un enseignant", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "Prof V539" };
    const id = await seedExpense("due");
    const response = await patch({ kind: "expense", op: "cancel", id, reason: "Je ne devrais pas pouvoir." });
    expect(response.status).toBe(403);
  });

  it("ne laisse pas une école annuler l'écriture de l'autre", async () => {
    const payrollOtrojah = await seedPayroll("paid", "otrojah");
    const incomeOtrojah = await seedIncome("received", "otrojah");
    // Direction Ahl Al-Quran, écriture d'Otrojah.
    state.user = { id: ADMIN, role: "admin", name: "Direction AQ V539" };
    const payroll = await patch({ kind: "payroll", op: "cancel", id: payrollOtrojah, reason: "Tentative hors école." }, "ahl-alquran");
    expect(payroll.status).toBe(404);
    const income = await patch({ kind: "income", op: "cancel", id: incomeOtrojah, reason: "Tentative hors école." }, "ahl-alquran");
    expect(income.status).toBe(404);
    expect((await rowOf("teacher_payroll", payrollOtrojah)).status).toBe("paid");
  });

  it("la base refuse elle-même une annulation sans motif (garde-fou 0018)", async () => {
    const id = await seedExpense("due");
    await expect(
      pg.query(`UPDATE expenses SET status = 'cancelled' WHERE id = $1`, [id]),
    ).rejects.toThrow(/cancellation_check/);
  });
});

describe("rétablir", () => {
  it("rend exactement l'état d'avant", async () => {
    const id = await seedExpense("paid");
    await patch({ kind: "expense", op: "cancel", id, reason: "Erreur de fournisseur." });
    const response = await patch({ kind: "expense", op: "restore", id });
    expect(response.status).toBe(200);
    const row = await rowOf("expenses", id);
    expect(row.status).toBe("paid");
    expect(row.cancel_reason).toBeNull();
    expect(row.cancelled_at).toBeNull();
    expect(row.cancelled_by).toBeNull();
    expect(row.status_before_cancel).toBeNull();
    expect(await auditActions(id)).toContain("expense.restore");
  });

  it("refuse de rétablir une écriture qui n'est pas annulée", async () => {
    const id = await seedExpense("due");
    const response = await patch({ kind: "expense", op: "restore", id });
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("not_cancelled");
  });

  it("une écriture annulée ne se règle plus", async () => {
    const id = await seedExpense("due");
    await patch({ kind: "expense", op: "cancel", id, reason: "Facture annulée par le fournisseur." });
    const response = await patch({ kind: "expense", op: "settle", id, paidAt: "2026-11-30" });
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("cancelled");
    expect((await rowOf("expenses", id)).status).toBe("cancelled");
  });

  it("une écriture annulée ne se corrige plus tant qu'elle n'est pas rétablie", async () => {
    const id = await seedExpense("due");
    await patch({ kind: "expense", op: "cancel", id, reason: "Doublon de la facture 114." });
    const response = await patch({
      kind: "expense",
      op: "edit",
      id,
      amount: 1000,
      date: "2026-11-01",
      vendor: "V539 Otrojah",
      category: "Loyer",
      notes: "Correction",
      status: "due",
    });
    expect(response.status).toBe(409);
    expect((await rowOf("expenses", id)).amount).toBe(45000);
  });
});
