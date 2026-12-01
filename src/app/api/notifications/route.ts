import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await request.json() as { id?: number };
  const notification = (await db.select().from(notifications).where(eq(notifications.id, Number(id))).limit(1))[0];
  if (!notification) return Response.json({ error: "Notification not found." }, { status: 404 });
  let allowed = user.role === "admin" || notification.userId === user.id;
  if (!allowed && notification.studentId) {
    const student = (await db.select().from(students).where(eq(students.id, notification.studentId)).limit(1))[0];
    allowed = student?.userId === user.id || student?.parentId === user.id;
  }
  if (!allowed) return Response.json({ error: "You cannot update this notification." }, { status: 403 });
  const rows = await db.update(notifications).set({ read: true }).where(and(eq(notifications.id, notification.id))).returning();
  return Response.json({ row: rows[0] });
}
