import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { ensureQgSeeded } from "@/lib/qg-seed";
import { PendingQuestions } from "@/components/quran-games/pending-questions";

/**
 * Otrojah — vérification des questions de Tajwid générées.
 *
 * Le mécanisme est identique à celui des questionnaires adultes : le moteur
 * calcule, l'enseignant relit, la direction valide. Tant qu'une question n'est
 * pas vérifiée, le moteur de jeu ne la sert pas.
 */
export const dynamic = "force-dynamic";

export const metadata = { title: "Questions de Tajwid à vérifier · Otrojah" };

export default async function Page() {
  const user = await getCurrentUser();
  if (!user || (user.role !== "admin" && user.role !== "teacher")) {
    return (
      <main style={{ padding: 32 }}>
        <h1>Accès réservé</h1>
        <p>Connectez-vous avec un compte enseignant ou administrateur.</p>
      </main>
    );
  }

  // Sème la banque si l'école ne l'a pas encore : c'est ce qui fait apparaître
  // les questions générées dans cette file, jamais directement dans les jeux.
  await ensureQgSeeded();

  return (
    <main className="min-h-screen bg-[#f6f5ef] px-4 py-8 text-[#11352a] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#8a7a4f]">Otrojah</p>
          <h1 className="font-display text-3xl font-semibold">Questions de Tajwid à vérifier</h1>
          <p className="mt-2 max-w-3xl text-sm text-[#4b5a52]">
            Ces questions sont calculées sur le mushaf, pas inventées. Elles restent invisibles des enfants tant
            qu&apos;elles ne sont pas vérifiées : le moteur de jeu ignore les questions non validées.
          </p>
        </header>
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <PendingQuestions canVerify={user.role === "admin"} />
        </section>
        <p className="mt-6 text-sm">
          <Link href="/admin/overview" className="font-semibold text-[#11352a] underline">
            ← Vue d&apos;ensemble de l&apos;école
          </Link>
        </p>
      </div>
    </main>
  );
}
