import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { NextRequest } from "next/server";

/**
 * V5-2 — extended audit coverage (students, class groups, payments, payroll,
 * Ahl Al-Quran accounts) and the audit query API used by the admin panel.
 *
 * Authentication is mocked; every write goes through the real route handlers,
 * so the assertions describe the behaviour an administrator actually gets.
 */
type Identity = { id: number; role: "admin" | "teacher" | "parent" | "student" } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const resources = await import("@/app/api/resources/[resource]/route");
const { GET: auditGet } = await import("@/app/api/audit/route");
const { POST: financePost, PATCH: financePatch } = await import("@/app/api/admin/finance/route");
const { POST: aqPost, PATCH: aqPatch } = await import("@/app/api/ahl-alquran/users/route");
const { diffRows, summarizeRow } = await import("@/lib/audit-diff");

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
const AQ_ADMIN = 940002;

function jsonRequest(url: string, body: unknown, method = "POST") {
  return new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

/** The finance route reads `req.nextUrl`, so it needs a real NextRequest. */
function nextJsonRequest(url: string, body: unknown, method = "POST") {
  return new NextRequest(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

function withParams(resource: string) {
  return { params: Promise.resolve({ resource }) };
}

async function auditRows(where = "1=1", params: unknown[] = []) {
  const { rows } = await pg.query(
    `SELECT id, school, actor_user_id, action, entity_type, entity_id, group_id, before, after, metadata, reason
       FROM school_audit_log WHERE ${where} ORDER BY id`,
    params,
  );
  return rows;
}

let studentId: number;
let classId: number;

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, AQ_ADMIN]]);
  await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,'Audit Admin','audit.admin@example.test','x','admin')`, [ADMIN]);
  await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,'AQ Admin','audit.aq@example.test','x','admin')`, [AQ_ADMIN]);
});

beforeEach(async () => {
  state.user = { id: ADMIN, role: "admin" };
  await pg.query(`DELETE FROM school_audit_log`);
});

afterAll(async () => {
  await pg.query(`DELETE FROM payments WHERE receipt_no LIKE 'AUDIT-%'`);
  await pg.query(`DELETE FROM students WHERE admission_no LIKE 'AUDIT-%'`);
  await pg.query(`DELETE FROM classes WHERE name LIKE 'AUDIT %'`);
  await pg.query(`DELETE FROM aq_users WHERE email LIKE 'audit.aq.user%'`);
  await pg.end();
});

describe("diff helpers", () => {
  it("keeps only changed fields", () => {
    const diff = diffRows({ id: 1, name: "A", age: 9 }, { id: 1, name: "B", age: 9 });
    expect(diff?.changed).toEqual(["name"]);
    expect(diff?.before).toEqual({ name: "A" });
    expect(diff?.after).toEqual({ name: "B" });
  });

  it("returns null for a no-op save and never leaks secrets", () => {
    expect(diffRows({ id: 1, name: "A" }, { id: 1, name: "A" })).toBeNull();
    const safe = summarizeRow({ id: 1, name: "A", passwordHash: "hash", audioData: "AAAA" });
    expect(safe).toEqual({ id: 1, name: "A" });
  });
});

describe("students", () => {
  it("records creation, a field-level update and deletion", async () => {
    const created = await resources.POST(
      jsonRequest("http://localhost/api/resources/students", {
        name: "AUDIT Student",
        age: 11,
        gender: "male",
        level: "Intermediate",
        status: "active",
        admissionNo: "AUDIT-001",
        joinedAt: "2026-01-05",
      }),
      withParams("students"),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    studentId = createdBody.row.id as number;

    const [createAudit] = await auditRows(`action = 'student.create'`);
    expect(createAudit).toBeTruthy();
    expect(createAudit.entity_type).toBe("student");
    expect(createAudit.entity_id).toBe(studentId);
    expect(createAudit.actor_user_id).toBe(ADMIN);
    expect(createAudit.after.name).toBe("AUDIT Student");

    const updated = await resources.PATCH(
      jsonRequest("http://localhost/api/resources/students", { id: studentId, name: "AUDIT Student Renamed" }, "PATCH"),
      withParams("students"),
    );
    expect(updated.status).toBe(200);

    const [updateAudit] = await auditRows(`action = 'student.update'`);
    expect(updateAudit.before).toEqual({ name: "AUDIT Student" });
    expect(updateAudit.after).toEqual({ name: "AUDIT Student Renamed" });
    expect(updateAudit.metadata.changed).toEqual(["name"]);

    // A save that changes nothing must not pollute the history.
    await resources.PATCH(
      jsonRequest("http://localhost/api/resources/students", { id: studentId, name: "AUDIT Student Renamed" }, "PATCH"),
      withParams("students"),
    );
    expect(await auditRows(`action = 'student.update'`)).toHaveLength(1);

    const deleted = await resources.DELETE(
      new Request(`http://localhost/api/resources/students?id=${studentId}`, { method: "DELETE" }),
      withParams("students"),
    );
    expect(deleted.status).toBe(200);
    const [deleteAudit] = await auditRows(`action = 'student.delete'`);
    expect(deleteAudit.entity_id).toBe(studentId);
    expect(deleteAudit.before.name).toBe("AUDIT Student Renamed");
    expect(deleteAudit.after).toBeNull();
  });
});

describe("class groups", () => {
  it("audits creation with the class as its own group", async () => {
    const created = await resources.POST(
      jsonRequest("http://localhost/api/resources/classes", {
        name: "AUDIT Class",
        level: "Intermediate",
        room: "R2",
        schedule: "Tue 17:00",
        capacity: 10,
        status: "active",
      }),
      withParams("classes"),
    );
    expect(created.status).toBe(201);
    classId = (await created.json()).row.id as number;

    const [row] = await auditRows(`action = 'class_group.create'`);
    expect(row.entity_type).toBe("class_group");
    expect(row.entity_id).toBe(classId);
    expect(row.group_id).toBe(classId);
  });
});

describe("payments", () => {
  it("audits financial creates and settlements through the finance API", async () => {
    const created = await financePost(
      nextJsonRequest("http://localhost/api/admin/finance?school=otrojah", {
        kind: "tuition",
        studentId: (await pg.query(`INSERT INTO students (name, age, admission_no, joined_at) VALUES ('AUDIT Pay','10','AUDIT-002','2026-01-05') RETURNING id`)).rows[0].id,
        amount: 12000,
        dueDate: "2026-02-01",
        receiptNo: "AUDIT-R-001",
        status: "pending",
      }),
    );
    expect(created.status).toBe(201);
    const payment = await created.json();

    const [createAudit] = await auditRows(`action = 'payment.create'`);
    expect(createAudit.entity_type).toBe("payment");
    expect(createAudit.entity_id).toBe(payment.id);
    expect(createAudit.metadata.source).toBe("finance");

    const settled = await financePatch(
      nextJsonRequest("http://localhost/api/admin/finance?school=otrojah", {
        kind: "tuition",
        id: payment.id,
        paidAt: "2026-02-03",
        method: "Cash",
      }, "PATCH"),
    );
    expect(settled.status).toBe(200);

    const [settleAudit] = await auditRows(`action = 'payment.settle'`);
    expect(settleAudit.before).toEqual({ status: "pending" });
    expect(settleAudit.after.status).toBe("paid");
    expect(settleAudit.after.paidAt).toBe("2026-02-03");
  });
});

describe("Ahl Al-Quran accounts", () => {
  it("audits account creation and updates without ever storing the password", async () => {
    state.user = { id: AQ_ADMIN, role: "admin" };
    const created = await aqPost(
      jsonRequest("http://localhost/api/ahl-alquran/users", {
        name: "Audit AQ Student",
        email: "audit.aq.user1@example.test",
        password: "a-very-long-password",
        role: "student",
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    const aqUserId = createdBody.created.id as number;

    const [createAudit] = await auditRows(`action = 'aq_student.create'`);
    expect(createAudit.entity_type).toBe("aq_student");
    expect(createAudit.entity_id).toBe(aqUserId);
    expect(JSON.stringify(createAudit.after)).not.toMatch(/a-very-long-password/);
    expect(createAudit.after.passwordHash).toBeUndefined();

    const updated = await aqPatch(
      jsonRequest("http://localhost/api/ahl-alquran/users", {
        id: aqUserId,
        name: "Audit AQ Student 2",
        password: "another-long-password",
      }, "PATCH"),
    );
    expect(updated.status).toBe(200);

    const [updateAudit] = await auditRows(`action = 'aq_student.update'`);
    expect(updateAudit.after).toEqual({ name: "Audit AQ Student 2" });
    expect(updateAudit.metadata.passwordChanged).toBe(true);
    expect(JSON.stringify(updateAudit)).not.toMatch(/another-long-password/);
  });
});

describe("GET /api/audit", () => {
  it("filters by entity type list, action suffix, actor and paginates", async () => {
    // Two extra student updates so pagination has something to page through.
    for (let index = 0; index < 3; index += 1) {
      await resources.POST(
        jsonRequest("http://localhost/api/resources/students", {
          name: `AUDIT Paging ${index}`,
          age: 10,
          level: "Foundation",
          admissionNo: `AUDIT-P-${index}`,
          joinedAt: "2026-01-06",
        }),
        withParams("students"),
      );
    }

    const filtered = await auditGet(
      new Request("http://localhost/api/audit?school=otrojah&entityType=student,class_group&action=create&limit=2"),
    );
    const data = await filtered.json();
    expect(filtered.status).toBe(200);
    expect(data.audit.length).toBeLessThanOrEqual(2);
    expect(data.hasMore).toBe(true);
    for (const row of data.audit) {
      expect(["student", "class_group"]).toContain(row.entityType);
      expect(row.action.endsWith(".create")).toBe(true);
    }

    const page2 = await auditGet(
      new Request(`http://localhost/api/audit?school=otrojah&entityType=student,class_group&action=create&limit=2&offset=2`),
    );
    const data2 = await page2.json();
    expect(data2.audit[0]?.id).not.toBe(data.audit[0]?.id);

    const byActor = await auditGet(new Request(`http://localhost/api/audit?school=otrojah&actorUserId=${ADMIN}`));
    const actorData = await byActor.json();
    expect(actorData.audit.length).toBeGreaterThan(0);
    expect(actorData.audit.every((row: { actorUserId: number | null }) => row.actorUserId === ADMIN)).toBe(true);

    const unknownActor = await auditGet(new Request("http://localhost/api/audit?school=otrojah&actorUserId=999999"));
    expect((await unknownActor.json()).audit).toHaveLength(0);

    const csv = await auditGet(new Request("http://localhost/api/audit?school=otrojah&action=create&format=csv"));
    expect(csv.headers.get("content-type")).toMatch(/text\/csv/);
    const text = await csv.text();
    expect(text.split("\r\n")[0]).toContain("metadata");
  });

  it("refuses non-managers and invalid schools", async () => {
    state.user = { id: ADMIN, role: "teacher" };
    const forbidden = await auditGet(new Request("http://localhost/api/audit?school=otrojah"));
    expect(forbidden.status).toBe(403);

    state.user = { id: ADMIN, role: "admin" };
    const invalid = await auditGet(new Request("http://localhost/api/audit?school=nowhere"));
    expect(invalid.status).toBe(400);
  });
});
