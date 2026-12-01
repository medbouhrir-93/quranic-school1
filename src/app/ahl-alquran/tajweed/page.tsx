import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { aqEnrollments, aqHalaqas, aqHalaqaTeachers, aqQuizAttempts, aqUsers, tajweedQuizAssignments, tajweedQuizzes } from "@/db/schema";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { progressFor } from "@/lib/ahl-alquran/curriculum-progress";
import { RULE_LABELS } from "@/lib/tajweed-curriculum";
import { TajweedTeacherConsole } from "@/components/ahl-alquran/tajweed-teacher-console";

/**
 * Point d'entrée « Questionnaires de Tajwid » de la plateforme Ahl Al-Quran.
 *
 * Deux publics, deux écrans, un seul jeu de données en base :
 *  - enseignant / direction → console de relecture et de publication ;
 *  - élève → la liste des questionnaires IMPOSÉS à sa Halaqa, avec échéance.
 *
 * Aucun item n'est créé ici : la banque est semée par l'API (`action: "seed"`)
 * et reste en brouillon tant qu'un enseignant n'a pas relu.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Questionnaires de Tajwid · Ahl Al-Quran",
  description: "Banque de questions de Tajwid, validation à deux temps et questionnaires imposés par l'enseignant.",
};

export default async function TajweedPage() {
  const user = await getAqUser();
  if (!user) redirect("/ahl-alquran/login");

  if (user.role === "admin" || user.role === "teacher") {
    const all = await db.select({ id: aqHalaqas.id, name: aqHalaqas.name }).from(aqHalaqas);
    const links =
      user.role === "teacher"
        ? await db.select({ halaqaId: aqHalaqaTeachers.halaqaId }).from(aqHalaqaTeachers).where(eq(aqHalaqaTeachers.teacherId, user.id))
        : [];
    const halaqas = user.role === "admin" ? all : all.filter((halaqa) => links.some((link) => link.halaqaId === halaqa.id));
    // V5-6.14 — les élèves des Halaqas de cet utilisateur, pour imposer un
    // questionnaire à plusieurs d'un seul geste (rattrapage ciblé).
    const halaqaIds = halaqas.map((halaqa) => halaqa.id);
    const enrolments = halaqaIds.length
      ? await db
          .select({ studentId: aqEnrollments.studentId, halaqaId: aqEnrollments.halaqaId })
          .from(aqEnrollments)
          .where(and(eq(aqEnrollments.status, "active"), inArray(aqEnrollments.halaqaId, halaqaIds)))
      : [];
    const studentIds = [...new Set(enrolments.map((row) => Number(row.studentId)))];
    const profiles = studentIds.length
      ? await db.select({ id: aqUsers.id, name: aqUsers.name }).from(aqUsers).where(inArray(aqUsers.id, studentIds))
      : [];
    const students = profiles
      .map((profile) => ({
        id: profile.id,
        name: profile.name,
        halaqaId: Number(enrolments.find((row) => Number(row.studentId) === profile.id)?.halaqaId ?? 0),
      }))
      .filter((student) => student.halaqaId > 0);

    return <TajweedTeacherConsole role={user.role} halaqas={halaqas} students={students} />;
  }

  // Élève : uniquement ce qui lui a été imposé, et uniquement ce qui est publié.
  //
  // Trois impositions possibles, et il en manquait une : par Halaqa, à l'élève
  // nommément, et à toute l'école (`halaqa_id` et `student_id` vides). Sans la
  // troisième, la direction pouvait publier et imposer sans que personne ne voie
  // rien. La liste n'exige plus non plus que l'élève appartienne à une Halaqa.
  const enrollments = await db.select().from(aqEnrollments).where(and(eq(aqEnrollments.studentId, user.id), eq(aqEnrollments.status, "active")));
  const halaqaIds = enrollments.map((row) => row.halaqaId).filter((id): id is number => id !== null).map(Number);
  const allAssignments = await db.select().from(tajweedQuizAssignments);
  const assignments = allAssignments.filter((row) => {
    if (row.school !== "ahl-alquran") return false;
    if (row.studentId === user.id) return true;
    if (row.studentId !== null) return false;
    if (row.halaqaId !== null) return halaqaIds.includes(Number(row.halaqaId));
    return true; // toute l'école
  });
  const quizIds = [...new Set(assignments.map((row) => row.quizId))];
  const quizzes = quizIds.length
    ? (await db.select().from(tajweedQuizzes)).filter((quiz) => quizIds.includes(quiz.id) && quiz.status === "published")
    : [];
  const attempts = await db.select().from(aqQuizAttempts).where(eq(aqQuizAttempts.studentId, user.id));
  // V5-6.33 — le programme de Tajwid, calculé depuis ces mêmes passations.
  const curriculum = await progressFor(user.id);
  const masteredRules = curriculum.levels.flatMap((level) => level.rules).filter((rule) => rule.status === "mastered").length;
  const totalRules = curriculum.levels.flatMap((level) => level.rules).length;

  return (
    <main className="min-h-screen bg-[#f6f5ef] text-[#11352a]">
      <header className="border-b border-black/10 bg-[#11352a] px-4 py-3 text-white shadow-sm">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <Link
            href="/ahl-alquran"
            aria-label="Retour au tableau de bord"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 hover:bg-white/25"
          >
            ←
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl leading-tight">Questionnaires imposés</h1>
            <p className="text-sm leading-snug text-white/80">
              {quizzes.length} questionnaire{quizzes.length > 1 ? "s" : ""} · connaissance du Tajwid
            </p>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl px-4 py-8">
        <p className="mb-6 rounded-2xl bg-white px-5 py-4 text-sm leading-6 text-[#637268] ring-1 ring-[#e1e6de]">
          Ces questionnaires portent sur la <b className="text-[#11352a]">connaissance</b> du Tajwid. Votre{" "}
          <b className="text-[#11352a]">récitation</b> est évaluée séparément dans le Studio : les deux ne sont jamais
          mélangés.
        </p>

        <section className="mb-6 rounded-3xl bg-white px-5 py-4 shadow-sm ring-1 ring-[#e1e6de]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg">Ma progression</h2>
            <p className="text-xs font-semibold text-[#637268]">
              {curriculum.masteredLevels}/4 niveaux · {masteredRules}/{totalRules} règles acquises
            </p>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#eef1ee]">
            <div className="h-full rounded-full bg-[#1c5c3a]" style={{ width: `${Math.round((masteredRules / totalRules) * 100)}%` }} />
          </div>
          <ol className="mt-3 grid gap-1.5 text-sm">
            {curriculum.levels.map((level) => (
              <li key={level.key} className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-[#8a948c]">{level.level}</span>
                <span className={level.status === "locked" ? "text-[#8a948c]" : "font-semibold text-[#11352a]"}>
                  {level.title.fr}
                </span>
                <span className="rounded-full bg-[#eef1ee] px-2 py-0.5 text-[10px] font-bold text-[#637268]">
                  {level.status === "mastered"
                    ? "acquis"
                    : level.status === "locked"
                      ? "verrouillé"
                      : level.status === "in_progress"
                        ? "en cours"
                        : "non commencé"}
                </span>
                <span className="text-xs text-[#8a948c]">
                  {level.masteredRules}/{level.totalRules} règles
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs leading-relaxed text-[#637268]">
            {curriculum.next
              ? `Prochaine étape : ${RULE_LABELS[curriculum.next.rule].fr} (niveau ${curriculum.next.level}). Une règle est acquise après 5 questions différentes réussies à 80 % ou plus.`
              : "Les quatre niveaux sont acquis. Continuez à réviser pour ne pas perdre la main."}
          </p>
        </section>

        {quizzes.length === 0 ? (
          <p className="rounded-3xl bg-white p-8 text-center text-sm text-[#637268] shadow-sm ring-1 ring-[#e1e6de]">
            Aucun questionnaire ne vous a encore été imposé. Votre enseignant décide du contenu et de l&apos;échéance.
          </p>
        ) : (
          <ul className="grid gap-3">
            {quizzes.map((quiz) => {
              const assignment = assignments.find((row) => row.quizId === quiz.id);
              const attempt = attempts.find((row) => row.quizId === quiz.id);
              return (
                <li
                  key={quiz.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-[#e1e6de]"
                >
                  <div className="min-w-0">
                    <p className="font-display text-xl">{quiz.title}</p>
                    <p className="mt-1 text-sm text-[#637268]">
                      {assignment && assignment.halaqaId === null && assignment.studentId === null
                        ? "imposé par la direction à toute l’école"
                        : assignment?.studentId
                          ? "imposé par votre enseignant, pour vous"
                          : assignment?.halaqaName
                            ? `imposé à votre Halaqa · ${assignment.halaqaName}`
                            : "imposé par votre enseignant"}
                      {" · "}
                      {assignment?.dueDate ? `échéance ${assignment.dueDate}` : "sans échéance"}
                      {attempt ? ` · déjà passé : ${attempt.score}/${attempt.maxScore}` : " · pas encore passé"}
                    </p>
                  </div>
                  <Link
                    href={`/ahl-alquran/tajweed/${quiz.id}`}
                    className="rounded-2xl bg-[#11352a] px-6 py-3 text-sm font-bold text-white hover:bg-[#194a3b]"
                  >
                    {attempt ? "Repasser" : "Commencer"}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
