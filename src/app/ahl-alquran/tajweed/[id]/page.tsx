import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tajweedQuizzes } from "@/db/schema";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { TajweedQuizPlayer } from "@/components/ahl-alquran/tajweed-quiz-player";

/**
 * Passation d'un questionnaire.
 *
 * La page serveur ne transmet AUCUNE question : elle vérifie seulement que le
 * questionnaire existe et qu'il est publié, puis laisse le composant client
 * charger les items par l'API — qui retire les bonnes réponses pour un élève.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Questionnaire · Ahl Al-Quran" };

export default async function TajweedQuizPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getAqUser();
  if (!user) redirect("/ahl-alquran/login");
  const { id } = await params;
  const quizId = Number(id);
  if (!Number.isSafeInteger(quizId)) redirect("/ahl-alquran/tajweed");

  const [quiz] = await db.select().from(tajweedQuizzes).where(eq(tajweedQuizzes.id, quizId)).limit(1);
  if (!quiz) redirect("/ahl-alquran/tajweed");

  return <TajweedQuizPlayer quizId={quizId} />;
}
