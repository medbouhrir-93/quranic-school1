import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { pool } from "@/db";

const COOKIE = "platform_session";
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export type PlatformIdentity = { id: string; email: string; name: string };

export async function getPlatformIdentity(): Promise<PlatformIdentity | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const result = await pool.query<PlatformIdentity>(
    `SELECT p.id::text AS id, p.email, p.name FROM platform_sessions s
     JOIN platform_users p ON p.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND p.status = 'active' LIMIT 1`,
    [hashToken(token)],
  );
  return result.rows[0] ?? null;
}

export async function getSchoolLegacyId(school: "otrojah" | "ahl-alquran"): Promise<number | null> {
  const identity = await getPlatformIdentity();
  if (!identity) return null;
  const result = await pool.query<{ source_user_id: string }>(
    `SELECT m.source_user_id::text FROM migration_identity_map m
     JOIN school_memberships sm ON sm.user_id = m.platform_user_id
     JOIN schools s ON s.id = sm.school_id
     WHERE m.platform_user_id = $1 AND m.source_system = $2 AND s.slug = $2
       AND sm.status = 'active' LIMIT 1`,
    [identity.id, school],
  );
  return result.rows[0] ? Number(result.rows[0].source_user_id) : null;
}

export async function createPlatformSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 86400000);
  await pool.query(
    "INSERT INTO platform_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,$3)",
    [hashToken(token), userId, expiresAt],
  );
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", expires: expiresAt,
  });
}

export async function destroyPlatformSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await pool.query("DELETE FROM platform_sessions WHERE token_hash=$1", [hashToken(token)]);
  jar.delete(COOKIE);
}
