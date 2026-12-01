import Link from "next/link";
import { redirect } from "next/navigation";
import { getPlatformIdentity } from "@/lib/platform/session";
import { getLegacyAccess } from "@/lib/platform/access";
import { INITIAL_SCHOOLS } from "@/lib/platform/schools";

export const dynamic = "force-dynamic";
export default async function PortalPage() {
  const access = await getLegacyAccess();
  const identity = await getPlatformIdentity();
  if (!access.hasAccess && !identity) redirect("/login");
  const available = INITIAL_SCHOOLS.filter(s => s.slug === "otrojah" ? !!access.otrojah : !!access.ahlAlQuran);

  return <main className="min-h-screen bg-[#f7f5ef] px-5 py-16 text-[#173c2e]">
    <div className="mx-auto max-w-4xl"><p className="text-sm font-semibold tracking-widest uppercase">Quranic School Management</p>
    <h1 className="mt-3 text-4xl font-bold">Choisissez votre école</h1>
    <p className="mt-3 text-[#52655b]">Les espaces pédagogiques restent indépendants.</p>
    <div className="mt-10 grid gap-5 md:grid-cols-2">{available.map(s => <Link key={s.slug} href={`/schools/${s.slug}/dashboard`} className="rounded-2xl border border-[#d7dcd4] bg-white p-8 shadow-sm hover:border-[#2e7051] focus:outline-2 focus:outline-offset-4 focus:outline-[#2e7051]">
      <div className="text-3xl" lang="ar" dir="rtl">{s.arabicName}</div><h2 className="mt-4 text-2xl font-bold">{s.name}</h2><p className="mt-2 text-sm text-[#52655b]">{s.audience}</p><span className="mt-6 inline-block text-sm font-semibold">Ouvrir l&apos;espace →</span>
    </Link>)}</div></div></main>;
}
