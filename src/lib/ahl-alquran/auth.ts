import { randomBytes } from "crypto";
import { getPlatformIdentity, getSchoolLegacyId } from "@/lib/platform/session";
import { appendSessionToPath, hashSchoolPassword, verifySchoolPassword } from "@/lib/school-auth-common";
import { cookies } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { aqEnrollments, aqHalaqaTeachers, aqSessions, aqUsers } from "@/db/schema";
import type { AqLang, AqRole, AqUser } from "./types";
import { isAqLang } from "./i18n";

const AQ_COOKIE = "aq_session";

export function aqSessionPath(path: string, token?: string | null) {
  return appendSessionToPath(path, token);
}

export function hashAqPassword(password: string) {
  return hashSchoolPassword(password);
}

export function verifyAqPassword(password: string, stored: string) {
  return verifySchoolPassword(password, stored);
}

export function sanitizeAqUser(row: typeof aqUsers.$inferSelect): AqUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: (["admin", "teacher", "student"].includes(row.role) ? row.role : "student") as AqRole,
    phone: row.phone,
    notes: row.notes,
    canManageHalaqas: row.canManageHalaqas,
    status: row.status,
    language: (isAqLang(row.language) ? row.language : "ar") as AqLang,
    createdAt: row.createdAt.toISOString(),
  };
}

async function lookupAqSession(token?: string | null): Promise<AqUser | null> {
  if (!token) return null;
  try {
    const rows = await db
      .select({ user: aqUsers })
      .from(aqSessions)
      .innerJoin(aqUsers, eq(aqUsers.id, aqSessions.userId))
      .where(and(eq(aqSessions.token, token), gt(aqSessions.expiresAt, new Date())))
      .limit(1);
    if (!rows[0] || rows[0].user.status === "inactive") return null;
    return sanitizeAqUser(rows[0].user);
  } catch (err) {
    console.error("Ahl Al-Quran session lookup failed:", err);
    return null;
  }
}

export async function getAqUser(tokenOverride?: string | null): Promise<AqUser | null> {
  // 1. Platform identity (V3 unified login) takes precedence when mapped.
  const identity = await getPlatformIdentity();
  if (identity) {
    const legacyId = await getSchoolLegacyId("ahl-alquran");
    if (legacyId !== null) {
      const [row] = await db.select().from(aqUsers).where(eq(aqUsers.id, legacyId)).limit(1);
      if (row && row.status !== "inactive") return sanitizeAqUser(row);
    }
    // Mapped identity without a legacy Ahl account: do NOT silently fall through
    // to a stale cookie from a different account.
    return null;
  }
  // 2. Legacy Ahl Al-Quran session cookie (aq_session) / explicit token.
  let token = tokenOverride ?? null;
  if (!token) {
    try {
      const jar = await cookies();
      token = jar.get(AQ_COOKIE)?.value ?? null;
    } catch {
      token = null;
    }
  }
  return lookupAqSession(token);
}

export async function createAqSession(userId: number) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 86400000);
  await db.insert(aqSessions).values({ token, userId, expiresAt });
  const jar = await cookies();
  jar.set(AQ_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });
  return token;
}

export async function destroyAqSession() {
  const jar = await cookies();
  const cookieToken = jar.get(AQ_COOKIE)?.value;
  if (cookieToken) await db.delete(aqSessions).where(eq(aqSessions.token, cookieToken));

  jar.delete(AQ_COOKIE);
}

/** True if the user is an Administrator or a Teacher explicitly granted Halaqa management permission. */
export function userCanManageHalaqas(user: AqUser): boolean {
  return user.role === "admin" || (user.role === "teacher" && user.canManageHalaqas);
}

/** True if the user is allowed to teach/record inside a specific Halaqa.
 * V5: permanent assignment OR an ACTIVE temporary replacement covering the
 * Halaqa (expiry computed server-side per request). */
export async function userCanTeachHalaqa(user: AqUser, halaqaId: number): Promise<boolean> {
  if (user.role === "admin") return true;
  if (user.role !== "teacher") return false;
  const rows = await db
    .select({ id: aqHalaqaTeachers.id })
    .from(aqHalaqaTeachers)
    .where(and(eq(aqHalaqaTeachers.halaqaId, halaqaId), eq(aqHalaqaTeachers.teacherId, user.id)))
    .limit(1);
  if (rows.length > 0) return true;
  const { hasActiveReplacement } = await import("@/lib/school-access");
  return hasActiveReplacement("ahl-alquran", halaqaId, user.id);
}

/** True if the student currently has an active enrollment in a Halaqa. */
export async function studentInHalaqa(studentId: number, halaqaId: number): Promise<boolean> {
  const rows = await db
    .select({ id: aqEnrollments.id })
    .from(aqEnrollments)
    .where(and(eq(aqEnrollments.halaqaId, halaqaId), eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active")))
    .limit(1);
  return rows.length > 0;
}

