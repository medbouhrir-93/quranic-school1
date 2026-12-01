import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-2 — overlap guard for temporary teacher replacements.
 *
 * Authentication is mocked (cookie sessions are covered elsewhere); validation,
 * authorization, the transaction, the advisory lock, the audit trail and the DB
 * constraints all run for real against the scratch database.
 */
type Identity = { id: number; role: "admin" | "teacher" | "parent" | "student" } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { POST: replacementPost, GET: replacementGet } = await import("@/app/api/replacements/route");
const { windowsOverlap, classifyConflict, findReplacementConflicts } = await import("@/lib/replacement-conflicts");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;

const ADMIN = 930001;
const HOLDER_A = 930002;
const SUB_B = 930003;
const SUB_C = 930004;
const HOLDER_D = 930005;

let classA: number;
let classB: number;
let classC: number;

/** Window in UTC, `startIso`/`endIso` given as full ISO strings. */
function window(daysFromNow: number, lengthDays: number) {
  const start = new Date(Date.now() + daysFromNow * 86400000);
  const end = new Date(start.getTime() + lengthDays * 86400000);
  return { startsAt: start.toISOString(), endsAt: end.toISOString() };
}

function jsonRequest(url: string, body: unknown, method = "POST") {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function seedUser(id: number, role = "teacher") {
  await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
  await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
    id,
    `Conflict ${id}`,
    `conflict.${id}@example.test`,
    role,
  ]);
}

async function seedStaff(userId: number) {
  // staff.user_id is a real FK to users.id.
  await seedUser(userId);
  const { rows } = await pg.query(
    `INSERT INTO staff (user_id, name, email, role, hired_at, status) VALUES ($1,$2,$3,'teacher','2025-09-01','active') RETURNING id`,
    [userId, `Conflict ${userId}`, `conflict.${userId}@example.test`],
  );
  return rows[0].id as number;
}

async function seedClass(name: string, staffId: number) {
  const { rows } = await pg.query(
    `INSERT INTO classes (name, level, teacher_id, room, schedule, capacity, status)
     VALUES ($1,'Intermediate',$2,'R1','Mon 16:00',12,'active') RETURNING id`,
    [name, staffId],
  );
  return rows[0].id as number;
}

async function create(body: Record<string, unknown>) {
  const response = await replacementPost(jsonRequest("http://localhost/api/replacements", { school: "otrojah", ...body }));
  const data = await response.json().catch(() => null);
  return { response, data };
}

async function auditActions(): Promise<string[]> {
  const { rows } = await pg.query<{ action: string }>(
    `SELECT action FROM school_audit_log WHERE school = 'otrojah' AND entity_type = 'teacher_replacement' ORDER BY id`,
  );
  return rows.map((row) => row.action);
}

async function replacementRows() {
  const { rows } = await pg.query(
    `SELECT id, group_id, substitute_user_id, holder_user_id, starts_at, ends_at, status,
            overlap_override, overlap_override_reason, overlap_override_by
       FROM teacher_replacements ORDER BY id`,
  );
  return rows;
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await seedUser(ADMIN, "admin");
  await seedStaff(HOLDER_A);
  await seedStaff(SUB_B);
  await seedStaff(SUB_C);
  await seedStaff(HOLDER_D);
  classA = await seedClass("Conflict Class A", await staffIdOf(HOLDER_A));
  classB = await seedClass("Conflict Class B", await staffIdOf(HOLDER_D));
  classC = await seedClass("Conflict Class C", await staffIdOf(HOLDER_D));
});

async function staffIdOf(userId: number): Promise<number> {
  const { rows } = await pg.query(`SELECT id FROM staff WHERE user_id = $1`, [userId]);
  return rows[0].id as number;
}

beforeEach(async () => {
  state.user = { id: ADMIN, role: "admin" };
  await pg.query(`DELETE FROM teacher_replacements`);
  await pg.query(`DELETE FROM school_audit_log WHERE entity_type = 'teacher_replacement'`);
});

afterAll(async () => {
  await pg.query(`DELETE FROM teacher_replacements`);
  await pg.end();
});

describe("window arithmetic", () => {
  it("treats windows as half-open, so back-to-back shifts never conflict", () => {
    const first = { start: "2026-03-01T08:00:00Z", end: "2026-03-01T12:00:00Z" };
    const second = { start: "2026-03-01T12:00:00Z", end: "2026-03-01T16:00:00Z" };
    expect(windowsOverlap(first.start, first.end, second.start, second.end)).toBe(false);
    expect(windowsOverlap("2026-03-01T08:00:00Z", "2026-03-01T12:00:01Z", second.start, second.end)).toBe(true);
  });

  it("rejects degenerate or unparseable windows", () => {
    expect(windowsOverlap("2026-03-01T12:00:00Z", "2026-03-01T12:00:00Z", "2026-03-01T11:00:00Z", "2026-03-01T13:00:00Z")).toBe(false);
    expect(windowsOverlap("nope", "2026-03-01T12:00:00Z", "2026-03-01T11:00:00Z", "2026-03-01T13:00:00Z")).toBe(false);
  });

  it("classifies the three conflict kinds and ignores unrelated rows", () => {
    const candidate = {
      groupId: 1,
      holderUserId: 10,
      substituteUserId: 20,
      startsAt: new Date("2026-03-02T08:00:00Z"),
      endsAt: new Date("2026-03-02T12:00:00Z"),
    };
    const base = { id: 5, groupId: 2, holderUserId: 30, substituteUserId: 20, startsAt: "2026-03-02T09:00:00Z", endsAt: "2026-03-02T11:00:00Z" };
    expect(classifyConflict(candidate, base)?.kind).toBe("substitute_busy");
    expect(classifyConflict(candidate, { ...base, groupId: 1, substituteUserId: 99 })?.kind).toBe("group_already_covered");
    expect(classifyConflict(candidate, { ...base, substituteUserId: 10 })?.kind).toBe("holder_busy");
    expect(classifyConflict(candidate, { ...base, groupId: 2, substituteUserId: 99, holderUserId: 30 })).toBeNull();
  });
});

describe("POST /api/replacements — overlap guard", () => {
  it("accepts a replacement that covers a free period", async () => {
    const period = window(1, 3);
    const { response, data } = await create({
      action: "create",
      groupId: classA,
      holderUserId: HOLDER_A,
      substituteUserId: SUB_B,
      ...period,
      reason: "Sick leave",
    });
    expect(response.status).toBe(201);
    expect(data.replacement.groupId).toBe(classA);
    expect(data.conflicts).toEqual([]);
    expect(await auditActions()).toContain("replacement.create");
  });

  it("refuses a substitute who already covers another group at the same time", async () => {
    const period = window(5, 2);
    const first = await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...period });
    expect(first.response.status).toBe(201);

    const second = await create({ action: "create", groupId: classB, holderUserId: HOLDER_D, substituteUserId: SUB_B, ...period });
    expect(second.response.status).toBe(409);
    expect(second.data.error).toMatch(/conflict/i);
    expect(second.data.conflicts).toHaveLength(1);
    expect(second.data.conflicts[0].kind).toBe("substitute_busy");
    expect(await replacementRows()).toHaveLength(1);
  });

  it("refuses a group that is already covered, even by a different substitute (never overridable)", async () => {
    const period = window(9, 2);
    await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...period });
    const overlapping = await create({
      action: "create",
      groupId: classA,
      holderUserId: HOLDER_A,
      substituteUserId: SUB_C,
      ...window(10, 1),
      override: true,
      overrideReason: "We really want it anyway",
    });
    expect(overlapping.response.status).toBe(409);
    expect(overlapping.data.conflicts[0].kind).toBe("group_already_covered");
    expect(await replacementRows()).toHaveLength(1);
  });

  it("refuses a holder who is themselves substituting elsewhere", async () => {
    await create({ action: "create", groupId: classB, holderUserId: HOLDER_D, substituteUserId: HOLDER_A, ...window(14, 2) });
    const clashing = await create({
      action: "create",
      groupId: classA,
      holderUserId: HOLDER_A,
      substituteUserId: SUB_C,
      ...window(15, 1),
    });
    expect(clashing.response.status).toBe(409);
    expect(clashing.data.conflicts[0].kind).toBe("holder_busy");
  });

  it("allows a second, non-overlapping window for the same group and substitute", async () => {
    const first = await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...window(20, 1) });
    const second = await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...window(25, 1) });
    expect(first.response.status).toBe(201);
    // The body is included on purpose: a 409 here means the database still carries
    // an inherited uniqueness rule, and the message names the offending object so
    // the incident can be diagnosed from the installer log alone.
    expect(second.response.status, JSON.stringify(second.data)).toBe(201);
    expect(await replacementRows()).toHaveLength(2);
  });

  it("lets an administrator override a substitute conflict only with a written reason", async () => {
    const period = window(30, 2);
    await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...period });

    const withoutReason = await create({
      action: "create",
      groupId: classB,
      holderUserId: HOLDER_D,
      substituteUserId: SUB_B,
      ...period,
      override: true,
    });
    expect(withoutReason.response.status).toBe(400);

    const withReason = await create({
      action: "create",
      groupId: classB,
      holderUserId: HOLDER_D,
      substituteUserId: SUB_B,
      ...period,
      override: true,
      overrideReason: "Team teaching in the same room for the Ramadan intensive",
    });
    expect(withReason.response.status).toBe(201);

    const rows = await replacementRows();
    expect(rows).toHaveLength(2);
    const forced = rows.find((row) => row.group_id === classB);
    expect(forced.overlap_override).toBe(true);
    expect(forced.overlap_override_reason).toMatch(/Ramadan/);
    expect(forced.overlap_override_by).toBe(ADMIN);
    expect(await auditActions()).toContain("replacement.create_override");

    const { rows: auditRows } = await pg.query(
      `SELECT metadata FROM school_audit_log WHERE action = 'replacement.create_override' ORDER BY id DESC LIMIT 1`,
    );
    expect(auditRows[0].metadata.overriddenConflicts[0].kind).toBe("substitute_busy");
  });

  it("exposes a dry-run check that never writes", async () => {
    const period = window(40, 1);
    await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...period });

    const { response, data } = await create({
      action: "check",
      groupId: classB,
      holderUserId: HOLDER_D,
      substituteUserId: SUB_B,
      ...period,
    });
    expect(response.status).toBe(200);
    expect(data.conflicts).toHaveLength(1);
    expect(data.blocking).toBe(false);
    expect(data.overridable).toBe(true);
    expect(await replacementRows()).toHaveLength(1);
  });

  it("refuses an extension that would collide with a later replacement", async () => {
    const first = await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...window(50, 1) });
    await create({ action: "create", groupId: classB, holderUserId: HOLDER_D, substituteUserId: SUB_B, ...window(55, 1) });

    const id = (first.data.replacement as { id: number }).id;
    const extended = await create({
      action: "extend",
      id,
      startsAt: first.data.replacement.startsAt,
      endsAt: window(56, 1).endsAt,
    });
    expect(extended.response.status).toBe(409);
    expect(extended.data.conflicts[0].kind).toBe("substitute_busy");

    const rows = await replacementRows();
    const kept = rows.find((row) => row.id === id);
    expect(new Date(kept.ends_at).getTime()).toBe(new Date(first.data.replacement.endsAt).getTime());
  });

  it("does not count revoked replacements as conflicts", async () => {
    const period = window(60, 2);
    const first = await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...period });
    const revoke = await create({ action: "revoke", id: (first.data.replacement as { id: number }).id, revokedReason: "Holder returned" });
    expect(revoke.response.status).toBe(200);

    const again = await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...period });
    expect(again.response.status).toBe(201);
  });
});

describe("GET /api/replacements — calendar window", () => {
  it("filters by the visible month and keeps the admin view complete", async () => {
    const period = window(70, 3);
    await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...period });

    const from = new Date(Date.now() + 65 * 86400000).toISOString();
    const to = new Date(Date.now() + 80 * 86400000).toISOString();
    const inside = await replacementGet(new Request(`http://localhost/api/replacements?school=otrojah&from=${from}&to=${to}`));
    const insideData = await inside.json();
    expect(insideData.replacements).toHaveLength(1);

    const farFrom = new Date(Date.now() + 200 * 86400000).toISOString();
    const farTo = new Date(Date.now() + 260 * 86400000).toISOString();
    const outside = await replacementGet(new Request(`http://localhost/api/replacements?school=otrojah&from=${farFrom}&to=${farTo}`));
    const outsideData = await outside.json();
    expect(outsideData.replacements).toHaveLength(0);
  });

  it("stays visible to a teacher involved in the replacement only", async () => {
    await create({ action: "create", groupId: classA, holderUserId: HOLDER_A, substituteUserId: SUB_B, ...window(85, 1) });
    state.user = { id: SUB_C, role: "teacher" };
    const response = await replacementGet(new Request("http://localhost/api/replacements?school=otrojah"));
    const data = await response.json();
    expect(data.replacements).toHaveLength(0);

    state.user = { id: SUB_B, role: "teacher" };
    const own = await replacementGet(new Request("http://localhost/api/replacements?school=otrojah"));
    const ownData = await own.json();
    expect(ownData.replacements).toHaveLength(1);
  });
});

describe("findReplacementConflicts", () => {
  it("returns nothing when the candidate window is free", async () => {
    const conflicts = await findReplacementConflicts({
      school: "otrojah",
      groupId: classC,
      holderUserId: HOLDER_D,
      substituteUserId: SUB_C,
      startsAt: new Date(Date.now() + 120 * 86400000),
      endsAt: new Date(Date.now() + 121 * 86400000),
    });
    expect(conflicts).toEqual([]);
  });
});
