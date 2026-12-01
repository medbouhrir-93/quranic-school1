import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { NextRequest } from "next/server";

/**
 * V5-6.37 — Les justificatifs d'une écriture financière.
 *
 * Ce que ces tests protègent : la preuve existe, elle est lisible par
 * l'administration seule, on ne peut pas l'accrocher à l'écriture d'une autre
 * école, et un fichier qui n'est pas un document (exécutable, SVG) est refusé
 * même si son nom prétend le contraire.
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

const { GET: listOrDownload, POST: upload, DELETE: remove } = await import("@/app/api/admin/finance/documents/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 980501;
const TEACHER = 980502;
const EXPENSE = 980503; // identifiant d'écriture, pas d'utilisateur

let pg: Client;

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0xe2, 0xe3]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]);

function form(kind: string, entryId: number, bytes: Uint8Array, name: string, type: string) {
  const body = new FormData();
  body.set("kind", kind);
  body.set("entryId", String(entryId));
  // `slice()` détache les octets du `Uint8Array<ArrayBufferLike>` : Node exige un
  // `ArrayBuffer` franc pour construire un `File`.
  body.set("file", new File([bytes.slice().buffer as ArrayBuffer], name, { type }));
  return new NextRequest("http://test/api/admin/finance/documents?school=ahl-alquran", { method: "POST", body });
}

function get(query: string) {
  return listOrDownload(new NextRequest(`http://test/api/admin/finance/documents?school=ahl-alquran&${query}`, { method: "GET" }));
}

function del(id: number) {
  return remove(new NextRequest(`http://test/api/admin/finance/documents?school=ahl-alquran&id=${id}`, { method: "DELETE" }));
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(
    `INSERT INTO aq_users (id, name, email, password_hash, role, status) VALUES
      ($1,'Doc Admin','doc.admin@example.test','x','admin','active'),
      ($2,'Doc Prof','doc.teacher@example.test','x','teacher','active')
     ON CONFLICT (id) DO NOTHING`,
    [ADMIN, TEACHER],
  );
});

afterAll(async () => {
  await pg.query(`DELETE FROM school_finance_documents WHERE school = 'ahl-alquran'`);
  await pg.query(`DELETE FROM aq_school_expenses WHERE vendor LIKE 'DOC %'`);
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER]]);
  await pg.end();
});

beforeEach(async () => {
  state.user = { id: ADMIN, role: "admin", name: "Doc Admin" };
  await pg.query(`DELETE FROM school_finance_documents`);
  await pg.query(`DELETE FROM aq_school_expenses WHERE vendor LIKE 'DOC %'`);
  await pg.query(
    `INSERT INTO aq_school_expenses (id, category, vendor, amount, date, notes) VALUES
      ($1,'Fournitures','DOC Papeterie',4500,'2026-11-02','Cartables')
     ON CONFLICT (id) DO NOTHING`,
    [EXPENSE],
  );
});

describe("joindre une preuve", () => {
  it("accepte un PDF et le rend lisible", async () => {
    const created = await upload(form("expense", EXPENSE, PDF, "facture-novembre.pdf", "application/pdf"));
    expect(created.status).toBe(201);
    const row = await created.json();
    expect(row.filename).toBe("facture-novembre.pdf");
    expect(row.mime).toBe("application/pdf");

    const listing = await (await get(`kind=expense&entryId=${EXPENSE}`)).json();
    expect(listing.documents).toHaveLength(1);
    expect(listing.documents[0].id).toBe(row.id);
    // La liste ne transporte jamais les octets.
    expect(listing.documents[0].content).toBeUndefined();

    const download = await get(`id=${row.id}`);
    expect(download.status).toBe(200);
    expect(download.headers.get("content-type")).toBe("application/pdf");
    expect(download.headers.get("x-content-type-options")).toBe("nosniff");
    const bytes = new Uint8Array(await download.arrayBuffer());
    expect(bytes.length).toBe(PDF.length);
    expect(bytes[0]).toBe(0x25);
  });

  it("refuse un exécutable déguisé en PDF", async () => {
    const response = await upload(form("expense", EXPENSE, EXE, "facture.pdf", "application/pdf"));
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("type");
    expect((await pg.query(`SELECT count(*)::int AS n FROM school_finance_documents`)).rows[0].n).toBe(0);
  });

  it("refuse une écriture qui n'existe pas", async () => {
    const response = await upload(form("expense", 999999, PDF, "facture.pdf", "application/pdf"));
    expect(response.status).toBe(404);
  });

  it("refuse plus de huit justificatifs sur une même écriture", async () => {
    for (let index = 0; index < 8; index += 1) {
      const response = await upload(form("expense", EXPENSE, PDF, `preuve-${index}.pdf`, "application/pdf"));
      expect(response.status).toBe(201);
    }
    const ninth = await upload(form("expense", EXPENSE, PDF, "preuve-8.pdf", "application/pdf"));
    expect(ninth.status).toBe(409);
  });

  it("journalise l'ajout, sans conserver le fichier dans le journal", async () => {
    const created = await upload(form("expense", EXPENSE, PDF, "recu.pdf", "application/pdf"));
    const row = await created.json();
    const log = await pg.query(
      `SELECT action, after FROM school_audit_log WHERE action = 'finance_document.upload' AND entity_id = $1`,
      [row.id],
    );
    expect(log.rowCount).toBe(1);
    expect(log.rows[0].after.filename).toBe("recu.pdf");
    expect(JSON.stringify(log.rows[0].after)).not.toContain("bytea");
  });
});

describe("retirer une preuve", () => {
  it("supprime le fichier et le journalise", async () => {
    const created = await upload(form("expense", EXPENSE, PDF, "erreur.pdf", "application/pdf"));
    const row = await created.json();
    const response = await del(row.id);
    expect(response.status).toBe(200);
    expect((await get(`kind=expense&entryId=${EXPENSE}`)).status).toBe(200);
    expect((await (await get(`kind=expense&entryId=${EXPENSE}`)).json()).documents).toHaveLength(0);
    const log = await pg.query(`SELECT count(*)::int AS n FROM school_audit_log WHERE action = 'finance_document.delete' AND entity_id = $1`, [row.id]);
    expect(log.rows[0].n).toBe(1);
  });

  it("ne peut pas retirer la preuve d'une autre école", async () => {
    const created = await upload(form("expense", EXPENSE, PDF, "autre-ecole.pdf", "application/pdf"));
    const row = await created.json();
    const other = await remove(
      new NextRequest(`http://test/api/admin/finance/documents?school=otrojah&id=${row.id}`, { method: "DELETE" }),
    );
    expect(other.status).toBe(404);
  });
});

describe("qui peut voir les preuves", () => {
  it("refuse un enseignant, à l'envoi comme à la lecture", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "Doc Prof" };
    expect((await get(`kind=expense&entryId=${EXPENSE}`)).status).toBe(403);
    expect((await upload(form("expense", EXPENSE, PDF, "x.pdf", "application/pdf"))).status).toBe(403);
  });

  it("refuse un visiteur non connecté", async () => {
    state.user = null;
    expect((await get(`kind=expense&entryId=${EXPENSE}`)).status).toBe(403);
  });
});
