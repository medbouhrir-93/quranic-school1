import { getPlatformIdentity } from "@/lib/platform/session";
import { redirect } from "next/navigation";
import { getLegacyAccess } from "@/lib/platform/access";
import { PlatformLogin } from "@/components/platform-login";
export const dynamic = "force-dynamic";
export default async function LoginPage() {
  const identity = await getPlatformIdentity();
  if (identity) redirect("/portal");
  const access = await getLegacyAccess();
  if (access.hasAccess) redirect("/portal");
  return <PlatformLogin />;
}
