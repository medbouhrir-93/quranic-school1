import { and, desc, eq, gt, lt } from "drizzle-orm";
import { db } from "@/db";
import { teacherReplacements } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import {
  groupExists,
  groupName,
  isReplacementActive,
  isSchool,
  listActiveTeachers,
  parseReplacementWindow,
  toCsv,
  writeAudit,
  type School,
} from "@/lib/school-access";
import {
  findReplacementConflicts,
  hasBlockingConflict,
  lockReplacementWindow,
  type ReplacementConflict,
} from "@/lib/replacement-conflicts";

export const dynamic = "force-dynamic";

const bad = (error: string, status = 400) => Response.json({ error }, { status });

async function identity(school: School) {
  const user = school === "otrojah" ? await getCurrentUser() : await getAqUser();
  if (!user || !["admin", "teacher"].includes(user.role)) return null;
  return { id: user.id, role: user.role as "admin" | "teacher" };
}

async function teacherNameMap(school: School) {
  const teachers = await listActiveTeachers(school);
  return new Map(teachers.map((t) => [t.id, t.name]));
}

async function enrich(school: School, rows: (typeof teacherReplacements.$inferSelect)[]) {
  const names = await teacherNameMap(school);
  const now = new Date();
  return Promise.all(
    rows.map(async (r) => ({
      ...r,
      holderName: names.get(r.holderUserId) ?? `#${r.holderUserId}`,
      substituteName: names.get(r.substituteUserId) ?? `#${r.substituteUserId}`,
      groupName: (await groupName(school, r.groupId)) ?? `#${r.groupId}`,
      effectiveActive: isReplacementActive(r, now),
    })),
  );
}

async function get(request: Request) {
  const url = new URL(request.url);
  const schoolParam = url.searchParams.get("school");
  if (!isSchool(schoolParam)) return bad("Invalid school");
  const school = schoolParam;
  const user = await identity(school);
  if (!user) return bad("Forbidden", 403);

  // V5-2 calendar: `from`/`to` (ISO) restrict the query to windows that
  // intersect the visible month, so the panel never downloads full history.
  const conditions = [eq(teacherReplacements.school, school)];
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (from && !Number.isNaN(Date.parse(from))) {
    conditions.push(gt(teacherReplacements.endsAt, new Date(from)));
  }
  if (to && !Number.isNaN(Date.parse(to))) {
    conditions.push(lt(teacherReplacements.startsAt, new Date(to)));
  }
  const statusFilter = url.searchParams.get("status");
  if (statusFilter && ["active", "revoked", "expired", "cancelled"].includes(statusFilter)) {
    conditions.push(eq(teacherReplacements.status, statusFilter));
  }

  // Visibility: admins see all; teachers see only replacements where they are
  // holder or substitute. `reason` is stripped for anyone else (never students).
  const rows = await db
    .select()
    .from(teacherReplacements)
    .where(and(...conditions))
    .orderBy(desc(teacherReplacements.startsAt))
    .limit(2000);
  const visible =
    user.role === "admin"
      ? rows
      : rows.filter((r) => r.holderUserId === user.id || r.substituteUserId === user.id);
  const enriched = await enrich(school, visible);

  if (url.searchParams.get("format") === "csv") {
    const columns = [
      "id", "school", "groupId", "groupName", "holderUserId", "holderName",
      "substituteUserId", "substituteName", "startsAt", "endsAt", "status",
      "effectiveActive", "reason", "createdBy", "createdAt", "revokedAt", "revokedReason",
    ];
    const csv = toCsv(
      columns,
      enriched.map((r) => ({
        ...r,
        startsAt: new Date(r.startsAt).toISOString(),
        endsAt: new Date(r.endsAt).toISOString(),
        createdAt: new Date(r.createdAt).toISOString(),
        revokedAt: r.revokedAt ? new Date(r.revokedAt).toISOString() : "",
        // Reason is private: only admins and involved teachers keep it in CSV.
        reason: user.role === "admin" || r.holderUserId === user.id || r.substituteUserId === user.id ? (r.reason ?? "") : "",
      })),
    );
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="replacements-${school}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return Response.json({ replacements: enriched }, { headers: { "Cache-Control": "no-store" } });
}

type Body = {
  school?: string;
  action?: string;
  id?: number;
  groupId?: number;
  holderUserId?: number;
  substituteUserId?: number;
  startsAt?: string;
  endsAt?: string;
  reason?: string;
  revokedReason?: string;
  /** V5-2: explicit, audited exception to a "substitute busy" conflict. */
  override?: boolean;
  overrideReason?: string;
};

/**
 * Extract a 23505 (unique violation) and the offending object name, whatever the
 * depth at which the driver hid it. Drizzle wraps driver errors, and depending on
 * the build the `code`/`constraint` fields sit on the error, on `error.cause`, or
 * only inside the message — so we walk the chain and fall back to the message.
 */
function uniqueViolation(error: unknown): { constraint: string | null } | null {
  let current: unknown = error;
  for (let depth = 0; current && depth < 6; depth += 1) {
    const node = current as { code?: unknown; constraint?: unknown; message?: unknown; cause?: unknown };
    const code = typeof node.code === "string" ? node.code : null;
    const constraint = typeof node.constraint === "string" ? node.constraint : null;
    const message = typeof node.message === "string" ? node.message : "";
    if (code === "23505" || /duplicate key value violates unique constraint/i.test(message)) {
      const named = constraint ?? message.match(/unique constraint "([^"]+)"/)?.[1] ?? null;
      return { constraint: named };
    }
    current = node.cause;
  }
  return null;
}

async function post(request: Request) {
  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body || !isSchool(body.school)) return bad("Invalid school");
  const school = body.school;
  const user = await identity(school);
  if (!user) return bad("Forbidden", 403);
  if (user.role !== "admin") return bad("Only management can manage replacements", 403);

  if (body.action === "create") {
    const groupId = Number(body.groupId);
    const holderUserId = Number(body.holderUserId);
    const substituteUserId = Number(body.substituteUserId);
    const reason = String(body.reason ?? "").trim().slice(0, 1000) || null;
    if (!Number.isSafeInteger(groupId) || groupId <= 0) return bad("Invalid group");
    if (!Number.isSafeInteger(holderUserId) || holderUserId <= 0) return bad("Invalid holder teacher");
    if (!Number.isSafeInteger(substituteUserId) || substituteUserId <= 0) return bad("Invalid substitute teacher");
    if (holderUserId === substituteUserId) return bad("Holder and substitute must differ");
    const window = parseReplacementWindow(body.startsAt, body.endsAt);
    if (!window) return bad("Invalid replacement period (endsAt must be after startsAt, max 366 days)");
    if (!(await groupExists(school, groupId))) return bad("Group not found", 404);
    const teachers = await listActiveTeachers(school);
    if (!teachers.some((t) => t.id === holderUserId)) return bad("Holder is not an active teacher of this school", 403);
    if (!teachers.some((t) => t.id === substituteUserId)) return bad("Substitute is not an active teacher of this school", 403);

    // V5-2: window-based overlap guard. The check and the insert run inside one
    // transaction holding a per-school advisory lock, so two concurrent requests
    // can never both pass the check (the old unique index only caught exact
    // duplicates and forbade legitimate back-to-back windows).
    const overrideRequested = body.override === true;
    const overrideReason = String(body.overrideReason ?? "").trim().slice(0, 1000);
    if (overrideRequested && overrideReason.length < 10) {
      return bad("An override requires an explicit reason (at least 10 characters)", 400);
    }

    try {
      const outcome = await db.transaction(async (tx) => {
        await lockReplacementWindow(tx, school);
        const conflicts = await findReplacementConflicts(
          {
            school,
            groupId,
            holderUserId,
            substituteUserId,
            startsAt: window.startsAt,
            endsAt: window.endsAt,
          },
          tx,
        );

        if (hasBlockingConflict(conflicts)) {
          return { status: 409 as const, conflicts, rows: [] };
        }
        if (conflicts.length && !overrideRequested) {
          return { status: 409 as const, conflicts, rows: [] };
        }

        const rows: (typeof teacherReplacements.$inferSelect)[] = await tx
          .insert(teacherReplacements)
          .values({
            school,
            groupId,
            holderUserId,
            substituteUserId,
            startsAt: window.startsAt,
            endsAt: window.endsAt,
            reason,
            status: "active",
            createdBy: user.id,
            overlapOverride: conflicts.length > 0,
            overlapOverrideReason: conflicts.length > 0 ? overrideReason : null,
            overlapOverrideBy: conflicts.length > 0 ? user.id : null,
            overlapOverrideAt: conflicts.length > 0 ? new Date() : null,
          })
          .returning();

        await writeAudit(
          {
            school,
            actorUserId: user.id,
            actorRole: user.role,
            action: conflicts.length > 0 ? "replacement.create_override" : "replacement.create",
            entityType: "teacher_replacement",
            entityId: rows[0].id,
            groupId,
            after: { holderUserId, substituteUserId, startsAt: window.startsAt.toISOString(), endsAt: window.endsAt.toISOString() },
            reason: conflicts.length > 0 ? overrideReason : reason,
            metadata: conflicts.length > 0 ? { overriddenConflicts: conflicts } : {},
          },
          tx,
        );
        return { status: 201 as const, conflicts, rows };
      });

      if (outcome.status === 409) {
        return Response.json(
          {
            error: "Replacement refused: conflicting coverage for this period",
            conflicts: outcome.conflicts,
          },
          { status: 409 },
        );
      }
      const created = outcome.rows[0];
      if (!created) return bad("Unable to create replacement", 500);
      const [enrichedRow] = await enrich(school, [created]);
      return Response.json({ replacement: enrichedRow, conflicts: outcome.conflicts }, { status: 201 });
    } catch (error) {
      const violation = uniqueViolation(error);
      if (violation) {
        // A unique violation here means the database still enforces an older
        // "one active row per group/substitute" rule, which the window-based
        // check above deliberately replaced. Naming the offending object turns a
        // mysterious 409 into a diagnosis the school can act on (migrations 0006
        // and 0008 remove every variant of that rule, whatever its name, columns
        // or schema).
        const constraint = violation.constraint;
        return Response.json(
          {
            error: "The database still enforces an inherited uniqueness rule on this group and substitute",
            constraint,
            hint:
              "This rule is not part of the window-based model: migration 0008 " +
              "(drizzle/0008_v5_replacement_active_rule.sql) removes every variant of it. " +
              "If it is still present, a migration outside the lot is recreating it — check " +
              "for a *.sql file in drizzle/ that the installer did not ship.",
          },
          { status: 409 },
        );
      }
      throw error;
    }
  }

  if (body.action === "check") {
    // Dry run used by the admin panel: returns the conflicts without writing.
    const groupId = Number(body.groupId);
    const holderUserId = Number(body.holderUserId);
    const substituteUserId = Number(body.substituteUserId);
    if (!Number.isSafeInteger(groupId) || groupId <= 0) return bad("Invalid group");
    if (!Number.isSafeInteger(holderUserId) || holderUserId <= 0) return bad("Invalid holder teacher");
    if (!Number.isSafeInteger(substituteUserId) || substituteUserId <= 0) return bad("Invalid substitute teacher");
    if (holderUserId === substituteUserId) return bad("Holder and substitute must differ");
    const window = parseReplacementWindow(body.startsAt, body.endsAt);
    if (!window) return bad("Invalid replacement period");
    const excludeId = Number(body.id);
    const conflicts = await findReplacementConflicts({
      school,
      groupId,
      holderUserId,
      substituteUserId,
      startsAt: window.startsAt,
      endsAt: window.endsAt,
      excludeId: Number.isSafeInteger(excludeId) && excludeId > 0 ? excludeId : null,
    });
    return Response.json(
      {
        conflicts,
        blocking: hasBlockingConflict(conflicts),
        overridable: conflicts.length > 0 && !hasBlockingConflict(conflicts),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (body.action === "revoke") {
    const id = Number(body.id);
    if (!Number.isSafeInteger(id) || id <= 0) return bad("Invalid replacement");
    const revokedReason = String(body.revokedReason ?? body.reason ?? "").trim().slice(0, 1000) || null;
    const [existing] = await db
      .select()
      .from(teacherReplacements)
      .where(and(eq(teacherReplacements.id, id), eq(teacherReplacements.school, school)))
      .limit(1);
    if (!existing) return bad("Replacement not found", 404);
    if (existing.status !== "active") return bad("Replacement is not active", 409);
    const updated = await db.transaction(async (tx) => {
      const rows: (typeof teacherReplacements.$inferSelect)[] = await tx
        .update(teacherReplacements)
        .set({ status: "revoked", revokedAt: new Date(), revokedBy: user.id, revokedReason })
        .where(and(eq(teacherReplacements.id, id), eq(teacherReplacements.status, "active")))
        .returning();
      if (rows[0]) {
        await writeAudit(
          {
            school,
            actorUserId: user.id,
            actorRole: user.role,
            action: "replacement.revoke",
            entityType: "teacher_replacement",
            entityId: id,
            groupId: existing.groupId,
            before: { status: "active" },
            after: { status: "revoked" },
            reason: revokedReason,
          },
          tx,
        );
      }
      return rows[0] ?? null;
    });
    if (!updated) return bad("Replacement is not active", 409);
    const [enrichedRow] = await enrich(school, [updated]);
    return Response.json({ replacement: enrichedRow });
  }

  if (body.action === "extend") {
    const id = Number(body.id);
    if (!Number.isSafeInteger(id) || id <= 0) return bad("Invalid replacement");
    const window = parseReplacementWindow(body.startsAt, body.endsAt);
    if (!window) return bad("Invalid replacement period");
    const [existing] = await db
      .select()
      .from(teacherReplacements)
      .where(and(eq(teacherReplacements.id, id), eq(teacherReplacements.school, school)))
      .limit(1);
    if (!existing) return bad("Replacement not found", 404);
    if (existing.status !== "active") return bad("Only active replacements can be extended", 409);
    if (window.startsAt.getTime() !== new Date(existing.startsAt).getTime()) {
      return bad("Extension cannot change the start date; revoke and recreate instead", 400);
    }
    const outcome = await db.transaction(async (tx) => {
      await lockReplacementWindow(tx, school);
      // Extending may collide with a replacement that was created meanwhile for
      // the same substitute or the same group: refuse instead of silently
      // creating overlapping coverage (this is the whole point of V5-2).
      const conflicts = await findReplacementConflicts(
        {
          school,
          groupId: existing.groupId,
          holderUserId: existing.holderUserId,
          substituteUserId: existing.substituteUserId,
          startsAt: window.startsAt,
          endsAt: window.endsAt,
          excludeId: id,
        },
        tx,
      );
      if (conflicts.length) return { status: 409 as const, conflicts, row: null };

      const rows: (typeof teacherReplacements.$inferSelect)[] = await tx
        .update(teacherReplacements)
        .set({ endsAt: window.endsAt })
        .where(and(eq(teacherReplacements.id, id), eq(teacherReplacements.status, "active")))
        .returning();
      if (rows[0]) {
        await writeAudit(
          {
            school,
            actorUserId: user.id,
            actorRole: user.role,
            action: "replacement.extend",
            entityType: "teacher_replacement",
            entityId: id,
            groupId: existing.groupId,
            before: { endsAt: new Date(existing.endsAt).toISOString() },
            after: { endsAt: window.endsAt.toISOString() },
            reason: String(body.reason ?? "").trim().slice(0, 1000) || null,
          },
          tx,
        );
      }
      return { status: 200 as const, conflicts: [] as ReplacementConflict[], row: rows[0] ?? null };
    });
    if (outcome.status === 409) {
      return Response.json(
        {
          error: "Extension refused: conflicting coverage for this period",
          conflicts: outcome.conflicts,
        },
        { status: 409 },
      );
    }
    if (!outcome.row) return bad("Replacement is not active", 409);
    const [enrichedRow] = await enrich(school, [outcome.row]);
    return Response.json({ replacement: enrichedRow });
  }

  return bad("Invalid action");
}

function failure(error: unknown) {
  console.error("Replacements", error);
  return bad("Unable to process replacements", 500);
}

export async function GET(request: Request) {
  try {
    return await get(request);
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    return await post(request);
  } catch (error) {
    return failure(error);
  }
}
