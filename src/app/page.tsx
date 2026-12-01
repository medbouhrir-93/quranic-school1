import { redirect } from "next/navigation";
import { getLegacyAccess } from "@/lib/platform/access";
export const dynamic = "force-dynamic";
export default async function HomePage() {
  const access = await getLegacyAccess();
  redirect(access.hasAccess ? "/portal" : "/login");
}
