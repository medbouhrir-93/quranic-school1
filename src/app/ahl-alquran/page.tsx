import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AqDashboard } from "@/components/ahl-alquran/aq-dashboard";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { getAqData } from "@/lib/ahl-alquran/data";
import { ensureAqSeeded } from "@/lib/ahl-alquran/seed";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "أهل القرآن · Ahl Al-Quran",
  description: "نظام مبسّط لإدارة الحلقات القرآنية للكبار — Simple Adult Halaqa Management System.",
};

export default async function AhlAlQuranPage() {
  await ensureAqSeeded();
  // V5-6.25 : l'ancien `?session=` n'était plus lu pour s'authentifier (les
  // cookies font foi). Le paramètre est donc retiré, pas seulement ignoré.
  const user = await getAqUser();
  if (!user) redirect("/ahl-alquran/login");
  const data = await getAqData(user);
  return <AqDashboard user={user} initialData={data} sessionToken={null} />;
}
