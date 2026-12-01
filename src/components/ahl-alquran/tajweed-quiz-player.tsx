"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Clock, Headphones, Link2, ShieldQuestion } from "lucide-react";

/**
 * Passation d'un questionnaire de Tajwid — présentation en DIAPOSITIVES.
 *
 * Une question par écran, comme une présentation : texte arabe large, quatre
 * réponses en cartes, navigation au clavier. Reprend le langage visuel des jeux
 * d'Otrojah (mêmes couleurs, mêmes polices) **sans** la mécanique de jeu : pas de
 * chronomètre, pas de points d'XP, pas de classement. Le public est adulte.
 *
 * Les bonnes réponses ne sont jamais envoyées au navigateur : le serveur les
 * retire (`view=quiz`). L'élève ne peut donc pas lire la correction dans la page.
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
  quranicWord: string | null;
  surah: number | null;
  ayah: number | null;
  audioUrl?: string | null;
  /** V5-6.18 — association : extraits à relier. La bonne correspondance n'est jamais envoyée. */
  pairs?: { left: Localised; right: Localised | null }[] | null;
};
type Quiz = { id: number; title: string };
type Exam = { timeLimitSeconds: number; deadlineAt: string | null; remainingSeconds: number | null };
type Result = { score: number; maxScore: number; openPending: number; notice?: string | null };

const FORMAT_LABEL: Record<string, string> = {
  identify_variant: "Identifier la variante",
  measure: "Mesurer la tenue",
  listen_name: "Écouter et nommer",
  find_error: "Trouver l'erreur",
  justify: "Justifier",
  true_false: "Vrai ou faux",
  matching: "Association",
};

export function TajweedQuizPlayer({ quizId }: { quizId: number }) {
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [choices, setChoices] = useState<Record<number, number>>({});
  const [texts, setTexts] = useState<Record<number, string>>({});
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  // V5-6.18 — association : pour chaque item, un choix par paire de gauche.
  const [matches, setMatches] = useState<Record<number, (number | null)[]>>({});
  // V5-6.18 — chronomètre : le délai vient du SERVEUR, pas du navigateur.
  const [exam, setExam] = useState<Exam | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const response = await fetch(`/api/ahl-alquran/quizzes?view=quiz&quizId=${quizId}`);
        const json = await response.json();
        if (!response.ok) throw new Error(json.error ?? "Questionnaire indisponible");
        if (!alive) return;
        setQuiz(json.quiz as Quiz);
        setItems(json.items as Item[]);
        if (json.exam) {
          setExam(json.exam as Exam);
          setSecondsLeft((json.exam as Exam).remainingSeconds);
        }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Erreur");
      }
    })();
    return () => {
      alive = false;
    };
  }, [quizId]);

  const current = items[index];
  const answered = useMemo(
    () =>
      items.filter((item) => {
        if (item.pairs?.length) return (matches[item.id] ?? []).filter((value) => value !== null && value !== undefined).length === item.pairs.length;
        return item.options.length ? choices[item.id] !== undefined : (texts[item.id] ?? "").trim().length > 0;
      }).length,
    [items, choices, texts, matches],
  );

  const submit = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const answers = items.map((item) => ({
        itemId: item.id,
        choice: choices[item.id] ?? null,
        text: texts[item.id] ?? undefined,
        pairs: item.pairs?.length ? (matches[item.id] ?? item.pairs.map(() => null)) : undefined,
      }));
      const response = await fetch("/api/ahl-alquran/quizzes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "submit-attempt", quizId, answers }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Envoi impossible");
      setResult({
        score: json.attempt.score,
        maxScore: json.attempt.maxScore,
        openPending: json.attempt.openPending,
        notice: json.notice ?? null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }, [items, choices, texts, matches, quizId]);

  const go = useCallback(
    (delta: number) => setIndex((value) => Math.max(0, Math.min(items.length - 1, value + delta))),
    [items.length],
  );

  // Navigation clavier : flèches, et 1-4 pour choisir une réponse.
  useEffect(() => {
    if (result) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowRight") go(1);
      else if (event.key === "ArrowLeft") go(-1);
      else if (current && current.options.length && /^[1-4]$/.test(event.key)) {
        const choice = Number(event.key) - 1;
        if (choice < current.options.length) setChoices((prev) => ({ ...prev, [current.id]: choice }));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, go, result]);

  /**
   * V5-6.18 — Compte à rebours.
   *
   * Le délai est calculé à partir de l'échéance fournie par le serveur : le
   * navigateur ne fait qu'afficher. Recharger la page ne remet pas le temps à
   * zéro (le serveur renvoie le temps restant).
   *
   * À zéro, la copie part automatiquement : le travail déjà saisi n'est jamais
   * perdu, et l'élève n'a pas à cliquer dans l'urgence.
   */
  useEffect(() => {
    if (!exam?.deadlineAt || result) return;
    const deadline = new Date(exam.deadlineAt).getTime();
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) void submit();
    };
    tick();
    const handle = window.setInterval(tick, 1000);
    return () => window.clearInterval(handle);
    // `submit` est stable tant que les réponses ne changent pas d'identité.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam?.deadlineAt, result]);

  const clock = useMemo(() => {
    if (secondsLeft === null) return null;
    const safe = Math.max(0, secondsLeft);
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
  }, [secondsLeft]);

  if (error) {
    return (
      <main className="min-h-screen bg-[#f6f5ef] px-4 py-16">
        <div className="mx-auto max-w-xl rounded-3xl bg-white p-8 shadow-sm ring-1 ring-[#e1e6de]">
          <p className="rounded-xl bg-[#fef2f2] px-4 py-3 text-sm text-[#991b1b]">{error}</p>
          <Link href="/ahl-alquran/tajweed" className="mt-5 inline-block text-sm font-semibold text-[#11352a] underline">
            ← Retour aux questionnaires
          </Link>
        </div>
      </main>
    );
  }

  if (result) {
    return (
      <main className="min-h-screen bg-[#f6f5ef] px-4 py-16">
        <div className="mx-auto max-w-xl rounded-3xl bg-white p-10 text-center shadow-xl ring-1 ring-[#e1e6de]">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8c6423]">Questionnaire terminé</p>
          <p className="mt-4 font-display text-6xl text-[#11352a]">
            {result.score}
            <span className="text-2xl text-[#637268]">/{result.maxScore}</span>
          </p>
          {result.notice && (
            <p className="mt-5 rounded-2xl bg-[#fffbeb] px-4 py-3 text-sm text-[#92400e]">{result.notice}</p>
          )}
          {result.openPending > 0 && (
            <p className="mt-5 rounded-2xl bg-[#fffbeb] px-4 py-3 text-sm text-[#92400e]">
              {result.openPending} réponse{result.openPending > 1 ? "s" : ""} libre
              {result.openPending > 1 ? "s" : ""} attend{result.openPending > 1 ? "ent" : ""} la correction de votre
              enseignant. Elles ne sont pas notées automatiquement.
            </p>
          )}
          <Link
            href="/ahl-alquran/tajweed"
            className="mt-8 inline-block rounded-2xl bg-[#11352a] px-6 py-3 text-sm font-bold text-white hover:bg-[#194a3b]"
          >
            Retour aux questionnaires
          </Link>
        </div>
      </main>
    );
  }

  const progress = items.length ? Math.round(((index + 1) / items.length) * 100) : 0;

  return (
    <main className="min-h-screen bg-[#f6f5ef] text-[#11352a]">
      {/* Barre de présentation : titre, avancement, sortie */}
      <header className="border-b border-black/10 bg-[#11352a] px-4 py-3 text-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <Link
            href="/ahl-alquran/tajweed"
            aria-label="Quitter"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 hover:bg-white/25"
          >
            <ArrowLeft size={18} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl leading-tight">{quiz?.title ?? "Questionnaire"}</h1>
            <p className="text-sm leading-snug text-white/80">
              {items.length ? `Question ${index + 1} sur ${items.length}` : "chargement…"} · {answered} répondue
              {answered > 1 ? "s" : ""}
            </p>
          </div>
          {clock !== null && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold tabular-nums ${
                (secondsLeft ?? 0) <= 60 ? "bg-[#f8d7ce] text-[#7f2d20]" : "bg-white/15 text-white"
              }`}
              aria-live="polite"
            >
              <Clock size={15} />
              {clock}
            </span>
          )}
          <div className="hidden h-2 w-40 overflow-hidden rounded-full bg-white/20 sm:block">
            <div className="h-full bg-[#e7d3a0] transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl px-4 py-8">
        {current ? (
          <section key={current.id} className="rounded-3xl bg-white p-7 shadow-xl ring-1 ring-[#e1e6de] sm:p-10">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#8c6423]">
              <span className="rounded-full bg-[#f4f1ea] px-3 py-1">{FORMAT_LABEL[current.format] ?? current.format}</span>
              <span>{current.rule}{current.variant ? ` · ${current.variant}` : ""}</span>
              {current.difficulty >= 2 && <span className="rounded-full bg-[#eef2ec] px-3 py-1 text-[#637268]">niveau {current.difficulty}</span>}
            </div>

            <p className="mt-5 font-display text-2xl leading-snug text-[#11352a]">{current.prompt.fr}</p>
            <p dir="rtl" lang="ar" className="arabic mt-6 text-center text-[2.6rem] leading-[1.9] text-[#11352a]">
              {current.prompt.ar}
            </p>

            {current.audioUrl && (
              <div className="mt-4 flex items-center justify-center">
                <audio controls src={current.audioUrl} className="w-full max-w-md">
                  <track kind="captions" />
                </audio>
              </div>
            )}

            {current.pairs?.length ? (
              <div className="mt-7 space-y-3">
                <p className="flex items-center gap-2 text-xs font-semibold text-[#8c6423]">
                  <Link2 size={15} /> Reliez chaque extrait à sa règle
                </p>
                {current.pairs.map((pair, pairIndex) => {
                  const chosen = matches[current.id]?.[pairIndex] ?? null;
                  return (
                    <div key={`${current.id}-pair-${pairIndex}`} className="flex flex-col gap-2 rounded-2xl border-2 border-[#e1e6de] p-4 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <p className="text-[0.95rem] font-semibold leading-snug text-[#11352a]">{pair.left.fr}</p>
                        <p dir="rtl" lang="ar" className="arabic mt-1 text-lg text-[#637268]">{pair.left.ar}</p>
                      </div>
                      <select
                        aria-label={`Règle pour l'extrait ${pairIndex + 1}`}
                        value={chosen === null ? "" : String(chosen)}
                        onChange={(event) => {
                          const value = event.target.value === "" ? null : Number(event.target.value);
                          setMatches((prev) => {
                            const row = [...(prev[current.id] ?? current.pairs!.map(() => null))];
                            row[pairIndex] = value;
                            return { ...prev, [current.id]: row };
                          });
                        }}
                        className="rounded-xl border-2 border-[#e1e6de] px-3 py-2 text-sm font-semibold text-[#11352a] focus:border-[#11352a] focus:outline-none"
                      >
                        <option value="">— choisir —</option>
                        {current.options.map((option, optionIndex) => (
                          <option key={`${current.id}-opt-${optionIndex}`} value={optionIndex}>{option.fr}</option>
                        ))}
                      </select>
                    </div>
                  );
                })}
                <p className="text-xs text-[#8a948c]">Un point n&apos;est accordé que si les quatre correspondances sont justes.</p>
              </div>
            ) : current.options.length > 0 ? (
              <div className="mt-7 grid gap-3 sm:grid-cols-2">
                {current.options.map((option, optionIndex) => {
                  const chosen = choices[current.id] === optionIndex;
                  return (
                    <button
                      key={`${current.id}-${optionIndex}`}
                      type="button"
                      onClick={() => setChoices((prev) => ({ ...prev, [current.id]: optionIndex }))}
                      className={`rounded-2xl border-2 px-5 py-4 text-start transition ${
                        chosen
                          ? "border-[#11352a] bg-[#eef2ec] text-[#11352a]"
                          : "border-[#e1e6de] bg-white hover:border-[#e7d3a0] hover:bg-[#fcfaf5]"
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <span
                          className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                            chosen ? "bg-[#11352a] text-white" : "bg-[#f4f1ea] text-[#8c6423]"
                          }`}
                        >
                          {optionIndex + 1}
                        </span>
                        <span className="text-[0.95rem] font-semibold leading-snug">{option.fr}</span>
                      </span>
                      <span dir="rtl" lang="ar" className="arabic mt-2 block text-xl text-[#637268]">
                        {option.ar}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mt-7">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#8c6423]">
                  <ShieldQuestion size={15} /> Réponse libre — corrigée par votre enseignant
                </div>
                <textarea
                  value={texts[current.id] ?? ""}
                  onChange={(event) => setTexts((prev) => ({ ...prev, [current.id]: event.target.value }))}
                  rows={5}
                  placeholder="Écrivez votre justification…"
                  className="w-full rounded-2xl border-2 border-[#e1e6de] px-4 py-3 text-sm leading-6 focus:border-[#11352a] focus:outline-none"
                />
              </div>
            )}

            {current.format === "listen_name" && (
              <p className="mt-4 flex items-center gap-2 text-xs text-[#637268]">
                <Headphones size={14} /> Récitation d&apos;Al-Husary. Écoutez le verset avant de répondre.
              </p>
            )}
          </section>
        ) : (
          <section className="rounded-3xl bg-white p-10 text-center shadow ring-1 ring-[#e1e6de]">
            <p className="text-sm text-[#637268]">Chargement du questionnaire…</p>
          </section>
        )}

        {error && <p className="mt-4 rounded-2xl bg-[#fef2f2] px-4 py-3 text-sm text-[#991b1b]">{error}</p>}

        {/* Navigation : une question par écran */}
        <div className="mt-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={index === 0}
            className="inline-flex items-center gap-2 rounded-2xl border border-[#dfe5dd] bg-white px-5 py-3 text-sm font-semibold text-[#11352a] disabled:opacity-40"
          >
            <ArrowLeft size={16} /> Précédent
          </button>

          <div className="hidden items-center gap-1.5 sm:flex">
            {items.map((item, dotIndex) => (
              <button
                key={item.id}
                type="button"
                aria-label={`Question ${dotIndex + 1}`}
                onClick={() => setIndex(dotIndex)}
                className={`h-2.5 rounded-full transition-all ${
                  dotIndex === index ? "w-7 bg-[#11352a]" : choices[item.id] !== undefined || texts[item.id] ? "w-2.5 bg-[#0D9488]" : "w-2.5 bg-[#dfe5dd]"
                }`}
              />
            ))}
          </div>

          {index < items.length - 1 ? (
            <button
              type="button"
              onClick={() => go(1)}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#11352a] px-6 py-3 text-sm font-bold text-white hover:bg-[#194a3b]"
            >
              Suivant <ArrowRight size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || items.length === 0}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#e7d3a0] px-6 py-3 text-sm font-bold text-[#11352a] hover:brightness-105 disabled:opacity-50"
            >
              {busy ? "Envoi…" : "Terminer et envoyer"}
            </button>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-[#8a948c]">
          Flèches ← → pour naviguer · touches 1 à 4 pour répondre. Vous pouvez envoyer sans avoir tout rempli.
        </p>
      </div>
    </main>
  );
}
