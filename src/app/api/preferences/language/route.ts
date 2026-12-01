import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isLocale } from "@/i18n/locales";

export const dynamic = "force-dynamic";

/** Saves the signed-in user's own interface language. Other users are not affected. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { language?: string };
  if (!isLocale(body.language)) return Response.json({ error: "Unsupported language." }, { status: 400 });
  await db.update(users).set({ language: body.language }).where(eq(users.id, user.id));
  return Response.json({ language: body.language });
}
