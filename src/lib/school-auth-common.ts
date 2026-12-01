import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

/** Shared password primitives; schools retain independent user and session tables. */
export function hashSchoolPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifySchoolPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(":");
  if (!salt || !key) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(key, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

/** Compatibility helper: session tokens are no longer appended to paths. */
export function appendSessionToPath(path: string, _token?: string | null): string {
  // Authentication is cookie-based. Never embed bearer credentials in URLs.
  return path;
}
