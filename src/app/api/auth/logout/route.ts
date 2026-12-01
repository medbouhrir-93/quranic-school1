import { destroySession } from "@/lib/auth";
import { destroyAqSession } from "@/lib/ahl-alquran/auth";
import { destroyPlatformSession } from "@/lib/platform/session";
export async function POST() {
  await destroyPlatformSession();
  await destroySession();
  await destroyAqSession();
  return Response.json({ ok: true, cleared: true });
}
