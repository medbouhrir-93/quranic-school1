import { destroyPlatformSession } from "@/lib/platform/session";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aqUsers } from "@/db/schema";
import { destroyAqSession, getAqUser } from "@/lib/ahl-alquran/auth";
import { ensureAqSeeded } from "@/lib/ahl-alquran/seed";
import { isAqLang } from "@/lib/ahl-alquran/i18n";

export const dynamic = "force-dynamic";

export async function GET(_request: Request) {
  await ensureAqSeeded();
  const user = await getAqUser();
  if (!user) return Response.json({ user: null }, { status: 401 });
  return Response.json({ user });
}

export async function POST(request: Request) {
  try {
    await ensureAqSeeded();
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      email?: string;
      password?: string;
      language?: string;
    };
    const action = body.action ?? "login";

    if (action === "logout") {
      await destroyPlatformSession();
      await destroyAqSession();
      return Response.json({ ok: true });
    }

    if (action === "language") {
      const user = await getAqUser();
      if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
      if (!isAqLang(body.language)) return Response.json({ error: "Unsupported language." }, { status: 400 });
      await db.update(aqUsers).set({ language: body.language }).where(eq(aqUsers.id, user.id));
      return Response.json({ language: body.language });
    }

    return Response.json({ error: "Utilisez la connexion centrale V3." }, { status: 410 });
  } catch (err) {
    console.error("Ahl Al-Quran auth failed:", err);
    return Response.json({ error: "Authentication error." }, { status: 500 });
  }
}

