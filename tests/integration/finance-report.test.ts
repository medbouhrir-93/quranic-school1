import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { NextRequest } from "next/server";

/**
 * V5-6.41 — Le rapport financier mensuel, exporté en CSV par la route.
 *
 * L'authentification est simulée ; le calcul, la lecture en base et le format du
 * document sont réels. Ce que ces tests protègent :
 *  1. le CSV contient les six lignes de synthèse et le solde ;
 *  2. une écriture annulée apparaît à part et ne gonfle aucun total ;
 *  3. un mois invalide est refusé (400), un mois sans écriture produit un
 *     document vide mais valide ;
 *  4. un non-administrateur n'obtient rien.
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

const { GET } = await import("@/app/api/admin/finance/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 982001;
const TEACHER = 982002;
let pg: Client;

function report(month: string, school = "otrojah") {
  return GET(new NextRequest(`http://test/api/admin/finance?school=${school}&export=monthly-report&month=${month}`, { method: "GET" }));
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  for (const [id, role] of [
    [ADMIN, "admin"],
    [TEACHER, "teacher"],
  ] as const) {
    await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
    await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [id, `V541 ${id}`, `v541.${id}@example.test`, role]);
  }
  await pg.query(`DELETE FROM expenses WHERE vendor LIKE 'V541 %'`);
  await pg.query(`DELETE FROM school_other_income WHERE source LIKE 'V541 %'`);
  // Novembre : une dépense payée, une dépense à payer, une annulée.
  await pg.query(`INSERT INTO expenses (category, vendor, amount, date, notes, status, settled_at) VALUES ('Loyer','V541 Payee',45000,'2026-11-03','loyer','paid','2026-11-03')`);
  await pg.query(`INSERT INTO expenses (category, vendor, amount, date, notes, status) VALUES ('Électricité','V541 Due',12000,'2026-11-20','facture','due')`);
  const { rows } = await pg.query(`INSERT INTO expenses (category, vendor, amount, date, notes, status) VALUES ('Autre','V541 Annulee',9900,'2026-11-10','erreur','due') RETURNING id`);
  await pg.query(
    `UPDATE expenses SET status='cancelled', cancelled_at='2026-11-11', cancelled_by=$2, cancel_reason='Doublon de la facture 114.' WHERE id=$1`,
    [rows[0].id, ADMIN],
  );
  // Décembre : une recette reçue (ne doit pas apparaître en novembre).
  await pg.query(`INSERT INTO school_other_income (school, category, source, amount, date, status) VALUES ('otrojah','Donation','V541 Don',30000,'2026-12-02','received')`);
});

afterAll(async () => {
  await pg.query(`DELETE FROM expenses WHERE vendor LIKE 'V541 %'`);
  await pg.query(`DELETE FROM school_other_income WHERE source LIKE 'V541 %'`);
  await pg.query(`DELETE FROM school_audit_log WHERE metadata->>'source' = 'finance'`);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER]]);
  await pg.end();
});

describe("export du rapport mensuel", () => {
  it("refuse un mois invalide", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Direction" };
    const response = await report("2026-13");
    expect(response.status).toBe(400);
  });

  it("refuse un non-administrateur", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "Prof" };
    const response = await report("2026-11");
    expect(response.status).toBe(403);
  });

  it("produit un CSV lisible avec les totaux du mois", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Direction" };
    const response = await report("2026-11");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toContain("2026-11");
    const csv = await response.text();
    expect(csv).toContain('"Section","Ligne","Montant ($)","Écritures"');
    expect(csv).toContain("Dépenses réglées");
    // 450,00 $ réglés : la dépense due et l'annulée ne comptent pas.
    expect(csv).toContain('"Réglé","450,00"');
    expect(csv).toContain('"À payer","120,00"');
    expect(csv).toContain('"Annulé","99,00"');
    expect(csv).toContain("Solde du mois");
    // Rien n'est encaissé en novembre : le solde est l'opposé des 450,00 $ réglés.
    expect(csv).toContain('"Solde du mois","-450,00"');
  });

  it("ne mélange pas les mois", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Direction" };
    const november = await (await report("2026-11")).text();
    expect(november).not.toContain("V541 Don");
    const december = await (await report("2026-12")).text();
    expect(december).toContain('"Encaissé","300,00"');
  });

  it("produit un document valide pour un mois sans écriture", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Direction" };
    const response = await report("2025-01");
    expect(response.status).toBe(200);
    const csv = await response.text();
    expect(csv).toContain("Solde du mois");
    expect(csv).toContain('"0,00"');
  });
});
