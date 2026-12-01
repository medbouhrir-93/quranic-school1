/** Shared account input validation, independent of either school database. */
export function validateSchoolAccount(name: unknown, email: unknown) {
  const normalizedName = typeof name === "string" ? name.trim() : "";
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!normalizedName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) return null;
  return { name: normalizedName, email: normalizedEmail };
}
export function validateNewPassword(value: unknown) {
  return typeof value === "string" && value.length >= 12 && value.length <= 256;
}
