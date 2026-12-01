"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, FileStack, GraduationCap, ListChecks, SkipForward, X } from "lucide-react";
import { TajweedCurriculumPanel } from "./tajweed-curriculum-panel";

/**
 * Console enseignants / direction — questionnaires de Tajwid.
 *
 * Reprise du langage visuel des jeux d'Otrojah (mêmes couleurs, mêmes polices),
 * mais en **une carte à la fois** : relire 140 questions dans une liste verticale
 * n'a aucun sens. On avance dans un jeu d'items, on décide, on passe.
 *
 * Sans mécanique de jeu : pas de chronomètre, pas de score, pas de classement.
 */

type Localised = { fr: string; en: string; ar: string };
type Item = {
  id: number;
  format: string;
  rule: string;
  variant: string | null;
  difficulty: number;
  prompt: Localised;
  options: Localised[];
  correctIndex: number | null;
  answerText: Localised | null;
  explanation: Localised | null;
  surah: number | null;
  ayah: number | null;
  quranicWord: string | null;
  status: string;
  segment: string;
};
type Quiz = {
  id: number;
  title: string;
  status: string;
  itemCount: number;
  creatorName: string | null;
  imposedByDirection: boolean;
  assignments: { halaqaName: string | null; dueDate: string | null; target?: string }[];
};
type Attempt = {
  id: number;
  quizId: number;
  studentId: number;
  score: number;
  maxScore: number;
  openPending: number;
  status: string;
  teacherNote: string | null;
  submittedAt: string;
};

const FORMAT_LABEL: Record<string, string> = {
  identify_variant: "Identifier la variante",
  measure: "Mesurer la tenue",
  listen_name: "Écouter et nommer",
  find_error: "Trouver l'erreur",
  justify: "Justifier",
};
const STATUS_LABEL: Record<string, string> = {
  draft: "brouillon",
  proposed: "proposé",
  approved: "publié",
  archived: "archivé",
};

async function call(method: "GET" | "POST", query: string, body?: unknown) {
  const response = await fetch(`/api/ahl-alquran/quizzes?${query}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json.error ?? "Erreur");
  return json;
}

export function TajweedTeacherConsole({
  role,
  halaqas,
  students = [],
}: {
  role: string;
  halaqas: { id: number; name: string }[];
  /** Élèves des Halaqas visibles : permet d'en choisir plusieurs d'un coup. */
  students?: { id: number; name: string; halaqaId: number }[];
}) {
  const isAdmin = role === "admin";
  const [tab, setTab] = useState<"bank" | "quizzes" | "attempts" | "programme">("bank");
  const [items, setItems] = useState<Item[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<string>("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [bank, quizList, attemptList] = await Promise.all([
      call("GET", "view=bank"),
      call("GET", "view=quizzes"),
      call("GET", "view=attempts"),
    ]);
    return {
      items: bank.items as Item[],
      quizzes: quizList.quizzes as Quiz[],
      attempts: attemptList.attempts as Attempt[],
    };
  }, []);

  const reload = useCallback(async () => {
    try {
      const data = await load();
      setItems(data.items);
      setQuizzes(data.quizzes);
      setAttempts(data.attempts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    }
  }, [load]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const data = await load();
        if (!alive) return;
        setItems(data.items);
        setQuizzes(data.quizzes);
        setAttempts(data.attempts);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Erreur");
      }
    })();
    return () => {
      alive = false;
    };
  }, [load]);

  const counts = useMemo(() => {
    const base: Record<string, number> = { draft: 0, proposed: 0, approved: 0, archived: 0 };
    for (const item of items) base[item.status] = (base[item.status] ?? 0) + 1;
    return base;
  }, [items]);

  const deck = useMemo(() => items.filter((item) => filter === "all" || item.status === filter), [items, filter]);
  const current = deck[Math.min(index, Math.max(deck.length - 1, 0))];

  const go = useCallback(
    (delta: number) => setIndex((value) => Math.max(0, Math.min(deck.length - 1, value + delta))),
    [deck.length],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (tab !== "bank") return;
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, tab]);

  async function act(action: string, payload: Record<string, unknown>, label: string) {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      await call("POST", "", { action, ...payload });
      setMessage(label);
      await reload();
      // Après une décision, on avance : relire 140 items ne doit pas demander deux gestes.
      go(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function createQuiz(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await act(
      "create-quiz",
      {
        title: String(form.get("title") ?? ""),
        count: Number(form.get("count") ?? 10),
        rules: String(form.get("rules") ?? "").split(",").map((rule) => rule.trim()).filter(Boolean),
        // V5-6.18 — durée en minutes : 0 ou vide = questionnaire libre.
        timeLimitSeconds: Math.round(Number(form.get("minutes") ?? 0) * 60),
      },
      "Questionnaire créé.",
    );
  }

  async function assign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const selected = form.getAll("studentIds").map((value) => Number(value)).filter((id) => Number.isSafeInteger(id) && id > 0);
    const payload: Record<string, unknown> = {
      quizId: Number(form.get("quizId")),
      dueDate: String(form.get("dueDate") ?? ""),
    };
    if (selected.length) {
      // Élèves nommés : une ligne d'imposition par élève (suivi individuel).
      payload.studentIds = selected;
    } else if (target === "school") {
      payload.scope = "school";
    } else {
      payload.halaqaId = Number(target);
    }
    await act(
      "assign",
      payload,
      selected.length
        ? `Questionnaire imposé à ${selected.length} élève${selected.length > 1 ? "s" : ""}.`
        : target === "school"
          ? "Questionnaire imposé à toute l'école."
          : "Questionnaire imposé à la Halaqa.",
    );
  }

  return (
    <main className="min-h-screen bg-[#f6f5ef] text-[#11352a]">
      <header className="border-b border-black/10 bg-[#11352a] px-4 py-3 text-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <Link
            href="/ahl-alquran"
            aria-label="Retour au tableau de bord"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 hover:bg-white/25"
          >
            <ArrowLeft size={18} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl leading-tight">Questionnaires de Tajwid</h1>
            <p className="text-sm leading-snug text-white/80">
              {counts.approved ?? 0} publiée{(counts.approved ?? 0) > 1 ? "s" : ""} · {counts.proposed ?? 0} proposée
              {(counts.proposed ?? 0) > 1 ? "s" : ""} · {counts.draft ?? 0} en brouillon
            </p>
          </div>
          <div className="flex gap-1 rounded-full bg-white/10 p-1">
            {(
              [
                ["bank", "Banque", FileStack],
                ["quizzes", "Questionnaires", ListChecks],
                ["attempts", "Passations", Check],
                ["programme", "Programme", GraduationCap],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  tab === key ? "bg-[#e7d3a0] text-[#11352a]" : "text-white/80 hover:bg-white/10"
                }`}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-5xl px-4 py-7">
        {message && <p className="mb-4 rounded-2xl bg-[#eef2ec] px-4 py-2.5 text-sm font-semibold text-[#11352a]">{message}</p>}
        {error && <p className="mb-4 rounded-2xl bg-[#fef2f2] px-4 py-2.5 text-sm text-[#991b1b]">{error}</p>}

        {tab === "bank" && (
          <>
            {/* Filtres : une seule rangée, jamais une liste de 140 lignes */}
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {(["all", "draft", "proposed", "approved", "archived"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setFilter(key);
                    setIndex(0);
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    filter === key ? "bg-[#11352a] text-white" : "bg-white text-[#637268] ring-1 ring-[#e1e6de] hover:bg-[#f2f5f0]"
                  }`}
                >
                  {key === "all" ? `Tout (${items.length})` : `${STATUS_LABEL[key]} (${counts[key] ?? 0})`}
                </button>
              ))}
              <button
                type="button"
                disabled={busy || (counts.draft ?? 0) + (isAdmin ? counts.proposed ?? 0 : 0) === 0}
                onClick={() =>
                  void act(
                    "bulk-propose",
                    {},
                    isAdmin
                      ? "Toutes les questions en attente ont été publiées."
                      : "Toutes les questions en brouillon ont été proposées à la direction.",
                  )
                }
                className="rounded-full border border-[#11352a] bg-white px-3.5 py-1.5 text-xs font-bold text-[#11352a] hover:bg-[#f2f5f0] disabled:opacity-40"
              >
                {isAdmin ? "Tout publier" : "Tout proposer"}
              </button>
              <span className="ms-auto text-xs font-semibold text-[#637268]">
                {deck.length ? `${Math.min(index + 1, deck.length)} sur ${deck.length}` : "aucun item"}
              </span>
            </div>

            {current ? (
              <section key={current.id} className="rounded-3xl bg-white p-7 shadow-xl ring-1 ring-[#e1e6de] sm:p-10">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#8c6423]">
                  <span className="rounded-full bg-[#f4f1ea] px-3 py-1">{FORMAT_LABEL[current.format] ?? current.format}</span>
                  <span>{current.rule}{current.variant ? ` · ${current.variant}` : ""}</span>
                  <span className="rounded-full bg-[#eef2ec] px-3 py-1 text-[#637268]">niveau {current.difficulty}</span>
                  <span
                    className={`rounded-full px-3 py-1 ${
                      current.status === "approved"
                        ? "bg-[#eef2ec] text-[#11352a]"
                        : current.status === "proposed"
                          ? "bg-[#fffbeb] text-[#92400e]"
                          : "bg-[#f2f5f0] text-[#637268]"
                    }`}
                  >
                    {STATUS_LABEL[current.status] ?? current.status}
                  </span>
                  {current.surah && (
                    <span className="text-[#8a948c]">
                      sourate {current.surah}:{current.ayah}
                    </span>
                  )}
                </div>

                <p className="mt-5 font-display text-2xl leading-snug">{current.prompt.fr}</p>
                <p dir="rtl" lang="ar" className="arabic mt-6 text-center text-[2.6rem] leading-[1.9] text-[#11352a]">
                  {current.prompt.ar}
                </p>

                {current.options.length > 0 && (
                  <div className="mt-7 grid gap-3 sm:grid-cols-2">
                    {current.options.map((option, optionIndex) => {
                      const good = optionIndex === current.correctIndex;
                      return (
                        <div
                          key={`${current.id}-${optionIndex}`}
                          className={`rounded-2xl border-2 px-5 py-4 ${
                            good ? "border-[#16a34a] bg-[#ecfdf3]" : "border-[#e1e6de] bg-white"
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <span
                              className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                                good ? "bg-[#16a34a] text-white" : "bg-[#f4f1ea] text-[#8c6423]"
                              }`}
                            >
                              {good ? <Check size={14} /> : optionIndex + 1}
                            </span>
                            <span className="text-sm font-semibold">{option.fr}</span>
                          </span>
                          <span dir="rtl" lang="ar" className="arabic mt-2 block text-xl text-[#637268]">
                            {option.ar}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {current.explanation && (
                  <p className="mt-5 rounded-2xl bg-[#f8faf7] px-4 py-3 text-xs leading-6 text-[#55655c]">
                    {current.explanation.fr}
                  </p>
                )}
              </section>
            ) : (
              <section className="rounded-3xl bg-white p-10 text-center text-sm text-[#637268] shadow ring-1 ring-[#e1e6de]">
                Aucun item dans ce filtre.
              </section>
            )}

            {current && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => go(-1)}
                    disabled={index === 0}
                    className="inline-flex items-center gap-2 rounded-2xl border border-[#dfe5dd] bg-white px-4 py-3 text-sm font-semibold disabled:opacity-40"
                  >
                    <ArrowLeft size={16} /> Précédent
                  </button>
                  <button
                    type="button"
                    onClick={() => go(1)}
                    disabled={index >= deck.length - 1}
                    className="inline-flex items-center gap-2 rounded-2xl border border-[#dfe5dd] bg-white px-4 py-3 text-sm font-semibold disabled:opacity-40"
                  >
                    <SkipForward size={16} /> Passer
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {current.status === "draft" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void act(
                          "propose",
                          { itemId: current.id },
                          // Un administrateur ne « propose » pas : il publie. Le message
                          // disait « proposé à la direction » à la direction elle-même.
                          isAdmin ? "Item publié." : "Item proposé à la direction.",
                        )
                      }
                      className="rounded-2xl bg-[#11352a] px-6 py-3 text-sm font-bold text-white hover:bg-[#194a3b] disabled:opacity-50"
                    >
                      {isAdmin ? "Publier" : "Proposer"}
                    </button>
                  )}
                  {isAdmin && current.status === "proposed" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act("approve", { itemId: current.id }, "Item publié.")}
                      className="rounded-2xl bg-[#e7d3a0] px-6 py-3 text-sm font-bold text-[#11352a] hover:brightness-105 disabled:opacity-50"
                    >
                      Publier
                    </button>
                  )}
                  {isAdmin && current.status !== "archived" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act("archive", { itemId: current.id }, "Item archivé.")}
                      className="inline-flex items-center gap-2 rounded-2xl border border-[#e5cfc9] bg-white px-4 py-3 text-sm font-semibold text-[#991b1b] disabled:opacity-50"
                    >
                      <X size={15} /> Écarter
                    </button>
                  )}
                </div>
              </div>
            )}

            <p className="mt-4 text-xs text-[#8a948c]">
              Flèches ← → pour parcourir. Une décision fait avancer automatiquement à l&apos;item suivant.
            </p>
          </>
        )}

        {tab === "quizzes" && (
          <div className="grid gap-5 lg:grid-cols-2">
            <form onSubmit={createQuiz} className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-[#e1e6de]">
              <h2 className="font-display text-xl">Composer un questionnaire</h2>
              <p className="mt-1 text-xs text-[#637268]">Seuls les items publiés sont utilisés.</p>
              <label className="mt-4 block text-[11px] font-bold uppercase tracking-wide text-[#8c6423]">
                Titre
                <input
                  name="title"
                  required
                  placeholder="Semaine 3 — les madd"
                  className="mt-1 w-full rounded-xl border-2 border-[#e1e6de] px-4 py-2.5 text-sm font-normal normal-case tracking-normal focus:border-[#11352a] focus:outline-none"
                />
              </label>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#8c6423]">
                  Questions
                  <input
                    name="count"
                    type="number"
                    min={5}
                    max={25}
                    defaultValue={10}
                    className="mt-1 w-full rounded-xl border-2 border-[#e1e6de] px-4 py-2.5 text-sm font-normal tracking-normal focus:border-[#11352a] focus:outline-none"
                  />
                </label>
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#8c6423]">
                  Règles (facultatif)
                  <input
                    name="rules"
                    placeholder="madd, ghunnah"
                    className="mt-1 w-full rounded-xl border-2 border-[#e1e6de] px-4 py-2.5 text-sm font-normal normal-case tracking-normal focus:border-[#11352a] focus:outline-none"
                  />
                </label>
              </div>
              <label className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-[#8c6423]">
                Durée de l&apos;examen en minutes (facultatif)
                <input
                  name="minutes"
                  type="number"
                  min={0}
                  max={120}
                  step={1}
                  defaultValue={0}
                  className="mt-1 w-full rounded-xl border-2 border-[#e1e6de] px-4 py-2.5 text-sm font-normal tracking-normal focus:border-[#11352a] focus:outline-none"
                />
                <span className="mt-1 block text-[11px] font-normal normal-case tracking-normal text-[#8a948c]">
                  0 = questionnaire libre, sans chronomètre. Avec une durée, le départ est enregistré côté serveur :
                  recharger la page ne remet pas le temps à zéro, et une copie envoyée en retard est conservée puis
                  signalée à l&apos;enseignant.
                </span>
              </label>
              <button type="submit" disabled={busy} className="mt-4 w-full rounded-2xl bg-[#11352a] py-3 text-sm font-bold text-white disabled:opacity-50">
                Créer
              </button>
            </form>

            <form onSubmit={assign} className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-[#e1e6de]">
              <h2 className="font-display text-xl">Imposer un questionnaire</h2>
              <p className="mt-1 text-sm text-[#637268]">
                À une Halaqa, ou à toute l&apos;école pour la direction. Sans imposition, personne ne voit rien.
              </p>
              <label className="mt-4 block text-[11px] font-bold uppercase tracking-wide text-[#8c6423]">
                Questionnaire
                <select name="quizId" required className="mt-1 w-full rounded-xl border-2 border-[#e1e6de] px-4 py-2.5 text-sm font-normal normal-case tracking-normal">
                  <option value="">—</option>
                  {quizzes.map((quiz) => (
                    <option key={quiz.id} value={quiz.id}>
                      {quiz.title} · {quiz.itemCount} questions
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-[#8c6423]">
                Destinataire
                <select
                  name="target"
                  required
                  onChange={(event) => setTarget(event.target.value)}
                  className="mt-1 w-full rounded-xl border-2 border-[#e1e6de] px-4 py-2.5 text-sm font-normal normal-case tracking-normal"
                >
                  <option value="">—</option>
                  {isAdmin && <option value="school">Toute l&apos;école (tous les élèves)</option>}
                  {halaqas.map((halaqa) => (
                    <option key={halaqa.id} value={halaqa.id}>
                      Halaqa · {halaqa.name}
                    </option>
                  ))}
                </select>
              </label>
              {target && target !== "school" && (
                <label className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-[#8c6423]">
                  Élèves concernés (facultatif)
                  <select
                    name="studentIds"
                    multiple
                    size={Math.min(6, Math.max(2, students.filter((student) => String(student.halaqaId) === target).length))}
                    className="mt-1 w-full rounded-xl border-2 border-[#e1e6de] px-2 py-2 text-sm font-normal normal-case tracking-normal"
                  >
                    {students
                      .filter((student) => String(student.halaqaId) === target)
                      .map((student) => (
                        <option key={student.id} value={student.id}>
                          {student.name}
                        </option>
                      ))}
                  </select>
                  <span className="mt-1 block text-[11px] font-normal normal-case tracking-normal text-[#8a948c]">
                    Ne rien sélectionner = toute la Halaqa. Sélectionnez plusieurs élèves pour un rattrapage ciblé
                    (Ctrl ou Cmd + clic).
                  </span>
                </label>
              )}
              {halaqas.length === 0 && !isAdmin && (
                <p className="mt-2 rounded-xl bg-[#fffbeb] px-3 py-2 text-xs text-[#92400e]">
                  Vous n&apos;êtes rattaché à aucune Halaqa : demandez à la direction de vous en attribuer une.
                </p>
              )}
              <label className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-[#8c6423]">
                Échéance
                <input name="dueDate" type="date" className="mt-1 w-full rounded-xl border-2 border-[#e1e6de] px-4 py-2.5 text-sm font-normal tracking-normal" />
              </label>
              <button type="submit" disabled={busy} className="mt-4 w-full rounded-2xl bg-[#e7d3a0] py-3 text-sm font-bold text-[#11352a] disabled:opacity-50">
                Imposer
              </button>
              {isAdmin && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      "create-quiz",
                      { title: `Semaine du ${new Date().toLocaleDateString("fr-CA")}`, count: 10, imposeTo: "school" },
                      "Questionnaire créé à partir des questions publiées et imposé à toute l'école.",
                    )
                  }
                  className="mt-3 w-full rounded-2xl bg-[#11352a] py-3 text-sm font-bold text-white disabled:opacity-50"
                >
                  Créer et imposer à toute l&apos;école
                </button>
              )}
              <p className="mt-2 text-xs leading-5 text-[#8a948c]">
                Publier des questions ne les montre à personne : il faut un questionnaire, et une imposition.
                Ce bouton fait les deux.
              </p>
            </form>

            <div className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-[#e1e6de] lg:col-span-2">
              <h2 className="font-display text-xl">Questionnaires existants</h2>
              {quizzes.length === 0 ? (
                <p className="mt-2 text-sm text-[#637268]">Aucun questionnaire. Publiez d&apos;abord des items.</p>
              ) : (
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {quizzes.map((quiz) => (
                    <li key={quiz.id} className="rounded-2xl border border-[#e4e9e2] bg-[#fcfaf5] px-4 py-3">
                      <p className="flex flex-wrap items-center gap-2 font-display text-base">
                        {quiz.title}
                        {quiz.imposedByDirection && (
                          <span className="rounded-full bg-[#eef2ec] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#11352a]">
                            direction
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-sm text-[#637268]">
                        {quiz.itemCount} questions · {quiz.status}
                      </p>
                      <p className="mt-1 text-sm text-[#637268]">
                        {quiz.assignments.length === 0
                          ? "non imposé — personne ne le voit"
                          : quiz.assignments
                              .map((row) => {
                                const where = row.target ?? row.halaqaName ?? "?";
                                return `${where}${row.dueDate ? ` (${row.dueDate})` : ""}`;
                              })
                              .join(", ")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {tab === "attempts" && (
          <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-[#e1e6de]">
            <h2 className="font-display text-xl">Passations</h2>
            <p className="mt-1 text-xs text-[#637268]">
              Les réponses « justifier » ne sont jamais notées par la machine : elles attendent une correction humaine.
            </p>
            {attempts.length === 0 ? (
              <p className="mt-4 text-sm text-[#637268]">Aucune passation pour l&apos;instant.</p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {attempts.map((attempt) => (
                  <li key={attempt.id} className="rounded-2xl border border-[#e4e9e2] bg-[#fcfaf5] px-4 py-3">
                    <p className="font-semibold">
                      Élève #{attempt.studentId} · questionnaire #{attempt.quizId}
                    </p>
                    <p className="mt-0.5 text-xs text-[#637268]">
                      {attempt.score}/{attempt.maxScore} points · {attempt.openPending} libre(s) en attente ·{" "}
                      {attempt.status === "reviewed" ? "corrigé" : "à corriger"}
                    </p>
                    {attempt.teacherNote && <p className="mt-1 text-xs italic text-[#8a948c]">« {attempt.teacherNote} »</p>}
                    {attempt.status !== "reviewed" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void act("review-attempt", { attemptId: attempt.id, score: 1, note: "Corrigé en classe" }, "Passation corrigée.")
                        }
                        className="mt-3 w-full rounded-xl bg-[#11352a] py-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        Marquer corrigé
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {tab === "programme" && <TajweedCurriculumPanel students={students} />}
      </div>

      <footer className="mx-auto w-full max-w-5xl px-4 pb-10">
        <Link href="/ahl-alquran" className="inline-flex items-center gap-2 text-sm font-semibold text-[#11352a] underline">
          <ArrowRight size={15} className="rotate-180" /> Tableau de bord
        </Link>
      </footer>
    </main>
  );
}
