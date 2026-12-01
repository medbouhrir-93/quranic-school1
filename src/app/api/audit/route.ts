import { and, desc, eq, gte, inArray, like, lte } from "drizzle-orm";
import { db } from "@/db";
import { schoolAuditLog } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { isSchool, toCsv, type School } from "@/lib/school-access";

export const dynamic = "force-dynamic";

const bad = (error: string, status = 400) => Response.json({ error }, { status });

async function identity(school: School) {
  const user = school === "otrojah" ? await getCurrentUser() : await getAqUser();
  if (!user || user.role !== "admin") return null;
  return { id: user.id, role: user.role };
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const schoolParam = url.searchParams.get("school");
    if (!isSchool(schoolParam)) return bad("Invalid school");
    const school = schoolParam;
    const user = await identity(school);
    if (!user) return bad("Forbidden", 403);

    // V5-2 filters: several entity types at once ("payment,payroll"), an exact
    // action ("payment.settle") and the acting user. Each value is whitelisted
    // and length-capped so a crafted query can never widen the filter.
    const entityType = url.searchParams.get("entityType");
    const entityId = url.searchParams.get("entityId");
    const action = url.searchParams.get("action");
    const actorUserId = url.searchParams.get("actorUserId");
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") || 100)));
    const offset = Math.min(200000, Math.max(0, Number(url.searchParams.get("offset") || 0)));

    const conditions = [eq(schoolAuditLog.school, school)];
    if (entityType) {
      const types = entityType
        .split(",")
        .map((value) => value.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 12);
      if (types.length === 1) conditions.push(eq(schoolAuditLog.entityType, types[0]));
      else if (types.length > 1) conditions.push(inArray(schoolAuditLog.entityType, types));
    }
    if (entityId && Number.isSafeInteger(Number(entityId))) conditions.push(eq(schoolAuditLog.entityId, Number(entityId)));
    if (action && /^[a-z0-9_.:-]{3,80}$/i.test(action)) {
      // "payment.settle" is exact; a bare verb such as "create" matches the end
      // of every action ("student.create", "payment.create", ...).
      conditions.push(
        action.includes(".") ? eq(schoolAuditLog.action, action) : like(schoolAuditLog.action, `%.${action}`),
      );
    }
    if (actorUserId && Number.isSafeInteger(Number(actorUserId))) {
      conditions.push(eq(schoolAuditLog.actorUserId, Number(actorUserId)));
    }
    if (from && !Number.isNaN(Date.parse(from))) conditions.push(gte(schoolAuditLog.createdAt, new Date(from)));
    if (to && !Number.isNaN(Date.parse(to))) conditions.push(lte(schoolAuditLog.createdAt, new Date(to)));

    // One extra row tells us whether a "Load more" button is needed, without a
    // second COUNT(*) query on a potentially large table.
    const fetched = await db
      .select()
      .from(schoolAuditLog)
      .where(and(...conditions))
      .orderBy(desc(schoolAuditLog.createdAt), desc(schoolAuditLog.id))
      .limit(limit + 1)
      .offset(offset);
    const hasMore = fetched.length > limit;
    const rows = hasMore ? fetched.slice(0, limit) : fetched;
    const wantsCsv = url.searchParams.get("format") === "csv";

    if (wantsCsv) {
      const columns = [
        "id", "school", "actorUserId", "actorRole", "action", "entityType", "entityId",
        "groupId", "reason", "before", "after", "metadata", "createdAt",
      ];
      const csv = toCsv(
        columns,
        rows.map((r) => ({
          ...r,
          before: r.before ? JSON.stringify(r.before) : "",
          after: r.after ? JSON.stringify(r.after) : "",
          metadata: r.metadata ? JSON.stringify(r.metadata) : "",
          createdAt: new Date(r.createdAt).toISOString(),
        })),
      );
      return new Response(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="audit-${school}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return Response.json(
      { audit: rows, hasMore, nextOffset: offset + rows.length },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Audit", error);
    return bad("Unable to load audit history", 500);
  }
}
