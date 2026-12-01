import { redirect } from "next/navigation";
import { DashboardApp } from "@/components/dashboard-app";
import { getCurrentUser } from "@/lib/auth";
import { getSchoolData } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const { session } = await searchParams; // Legacy query is ignored for authentication.
  const user = await getCurrentUser();
  // Tell the sign-in page why the visitor arrived, instead of silently looping.
  if (!user) redirect(session ? "/login?expired=1" : "/login");
  // Plain JSON: dates reach the browser as ISO text, which is what the shared types declare.
  // V5.1 — le filtrage est fait AVANT la sérialisation, par `getSchoolData(user)` :
  // un enseignant ne reçoit que ses élèves, un parent les siens, et les données
  // financières ne quittent jamais le serveur pour un enseignant ou un élève.
  const data = JSON.parse(JSON.stringify(await getSchoolData(user))) as Awaited<ReturnType<typeof getSchoolData>>;
  return <DashboardApp user={user} initialData={data} sessionToken={null} />;
}
