import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { classes, students, otrojahWhiteboards } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canTeachGroup } from "@/lib/school-access";

export const dynamic = "force-dynamic";
const error = (message: string, status: number) => Response.json({ error: message }, { status });
async function authorized(id: number) {
  const user = await getCurrentUser();
  if (!user) return { status: 401 as const };
  const [schoolClass] = await db.select({ id: classes.id, teacherId: classes.teacherId }).from(classes).where(eq(classes.id, id)).limit(1);
  if (!schoolClass) return { status: 404 as const };
  if (user.role === "admin") return { status: 200 as const, canEdit: true };
  if (user.role === "teacher") {
    // V5: permanent assignment OR active temporary replacement for this class.
    return (await canTeachGroup("otrojah", user, id)) ? { status: 200 as const, canEdit: true } : { status: 403 as const };
  }
  if (user.role === "student") {
    const [enrolled] = await db.select({ id: students.id }).from(students).where(and(
      eq(students.classId, id), eq(students.userId, user.id), eq(students.status, "active")
    )).limit(1);
    return enrolled ? { status: 200 as const, canEdit: false } : { status: 403 as const };
  }
  return { status: 403 as const };
}
const parseId = (url: string) => Number(new URL(url).searchParams.get("classId"));
export async function GET(request: Request) {
  const id = parseId(request.url);
  if (!Number.isSafeInteger(id) || id <= 0) return error("Invalid class", 400);
  const access = await authorized(id);
  if (access.status !== 200) return error("Access denied", access.status);
  const [board] = await db.select().from(otrojahWhiteboards).where(eq(otrojahWhiteboards.classId, id)).limit(1);
  return Response.json({ revision: board?.revision ?? 0, strokes: board?.strokes ?? [], canEdit: access.canEdit }, { headers: { "Cache-Control": "no-store" } });
}
export async function PUT(request: Request) {
  const id = parseId(request.url);
  if (!Number.isSafeInteger(id) || id <= 0) return error("Invalid class", 400);
  const access = await authorized(id);
  if (access.status !== 200) return error("Access denied", access.status);
  if (!access.canEdit) return error("Read only", 403);
  const body = await request.json().catch(() => null);
  if (!body || !Number.isSafeInteger(body.revision) || body.revision < 0 || !Array.isArray(body.strokes) || body.strokes.length > 2000) return error("Invalid payload", 400);
  const valid = body.strokes.every((s: unknown) => {
    if (!s || typeof s !== "object") return false;
    const stroke = s as Record<string, unknown>;
    return typeof stroke.color === "string" && /^#[0-9a-fA-F]{6}$/.test(stroke.color) && typeof stroke.width === "number" && stroke.width >= 1 && stroke.width <= 50 && typeof stroke.erase === "boolean" && Array.isArray(stroke.points) && stroke.points.length > 0 && stroke.points.length <= 5000 && stroke.points.every((p: unknown) => !!p && typeof p === "object" && Number.isFinite((p as {x?:number}).x) && Number.isFinite((p as {y?:number}).y));
  });
  if (!valid || JSON.stringify(body.strokes).length > 750000) return error("Invalid strokes", 400);
  const [updated] = await db.update(otrojahWhiteboards).set({ strokes: body.strokes, revision: body.revision + 1, updatedAt: new Date() })
    .where(and(eq(otrojahWhiteboards.classId, id), eq(otrojahWhiteboards.revision, body.revision))).returning({ revision: otrojahWhiteboards.revision });
  if (updated) return Response.json({ revision: updated.revision });
  if (body.revision === 0) {
    const [created] = await db.insert(otrojahWhiteboards).values({ classId: id, strokes: body.strokes, revision: 1 })
      .onConflictDoNothing().returning({ revision: otrojahWhiteboards.revision });
    if (created) return Response.json({ revision: created.revision });
  }
  return error("Board changed, refresh required", 409);
}
