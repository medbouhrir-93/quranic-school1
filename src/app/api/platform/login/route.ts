import { pool } from "@/db";
import { verifySchoolPassword } from "@/lib/school-auth-common";
import { createPlatformSession } from "@/lib/platform/session";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { email?: string; password?: string };
    const email = body.email?.trim().toLowerCase();
    if (!email || !body.password) return Response.json({ error: "Email et mot de passe requis." }, { status: 400 });
    const found = await pool.query<{ id: string; password_hash: string }>(
      "SELECT id::text, password_hash FROM platform_users WHERE lower(email)=$1 AND status='active' LIMIT 1", [email]);
    const user = found.rows[0];
    if (!user || !verifySchoolPassword(body.password, user.password_hash))
      return Response.json({ error: "Identifiants invalides." }, { status: 401 });
    await createPlatformSession(user.id);
    return Response.json({ ok: true, redirect: "/portal" });
  } catch (error) {
    console.error("Platform login failed", error);
    return Response.json({ error: "Connexion indisponible." }, { status: 500 });
  }
}
