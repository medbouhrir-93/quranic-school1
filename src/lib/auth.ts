import { randomBytes } from "crypto";
import { getPlatformIdentity, getSchoolLegacyId } from "@/lib/platform/session";
import { appendSessionToPath, hashSchoolPassword, verifySchoolPassword } from "@/lib/school-auth-common";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import type { Role, User } from "@/lib/types";
import { isLocale } from "@/i18n/locales";

const COOKIE_NAME = "noor_session";

/**
 * Embedded previews can block cookies and localStorage entirely, so the session
 * token travels in the URL. Every internal redirect must preserve it, otherwise
 * the user is bounced back to /login even though they are signed in.
 */
export function sessionPath(path: string, token?: string | null) {
  return appendSessionToPath(path, token);
}

export function hashPassword(password: string) {
  return hashSchoolPassword(password);
}

export function verifyPassword(password: string, stored: string) {
  return verifySchoolPassword(password, stored);
}

export async function getCurrentUser(_tokenOverride?: string | null): Promise<User | null> {
  const identity = await getPlatformIdentity();
  if (identity) {
    const legacyId = await getSchoolLegacyId("otrojah");
    if (legacyId === null) return null;
    const [row] = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, phone: users.phone, language: users.language }).from(users).where(eq(users.id, legacyId)).limit(1);
    return row ? { ...row, role: row.role as Role, language: isLocale(row.language) ? row.language : "en" } : null;
  }
  return null;
}

export async function createSession(userId: number) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 86400000);
  await db.insert(sessions).values({ token, userId, expiresAt });
  const cookieStore = await cookies();
  // The preview environment can be served over plain HTTP inside an iframe, so a
  // Secure cookie is dropped and users bounce back to /login. Keep it non-secure
  // and pair it with a header-based token fallback in the client.
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });
  return token;
}

export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.token, token));
  cookieStore.delete(COOKIE_NAME);
}

