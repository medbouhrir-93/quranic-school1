import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";

/** Transition adapter: recognizes the two legacy cookie sessions without exposing tokens. */
export async function getLegacyAccess() {
  const [otrojah, ahlAlQuran] = await Promise.all([getCurrentUser(), getAqUser()]);
  return { otrojah, ahlAlQuran, hasAccess: Boolean(otrojah || ahlAlQuran) };
}
export function allowedLegacySchool(slug: string, access: Awaited<ReturnType<typeof getLegacyAccess>>) {
  return (slug === "otrojah" && !!access.otrojah) || (slug === "ahl-alquran" && !!access.ahlAlQuran);
}
