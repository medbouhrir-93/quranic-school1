"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * File de vérification des questions générées pour Otrojah.
 *
 * L'enseignant lit, la direction valide. Une question non vérifiée n'est jamais
 * servie par le moteur de jeu : c'est la même règle que pour les questionnaires
 * adultes, appliquée au même moteur de calcul.
 */

type Question = {
  id: number;
  topicSlug: string;
  difficulty: number;
  ageGroup: string;
  promptFr: string;
  promptAr: string;
  options: { fr: string; ar: string }[];
  correctIndex: number;
  explanationFr: string;
};

export function PendingQuestions({ canVerify }: { canVerify: boolean }) {
  const [rows, setRows] = useState<Question[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/quran-games/questions");
    const json = await response.json();
    if (!response.ok) throw new Error(json.error ?? "Erreur");
    return json.pending as Question[];
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const pending = await load();
        if (alive) setRows(pending);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Erreur");
      }
    })();
    return () => {
      alive = false;
    };
  }, [load]);

  async function verify(action: "verify" | "verify-all", ids?: number[]) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/quran-games/questions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ids }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Erreur");
      setMessage(`${json.verified} question(s) vérifiée(s).`);
      setRows(await load());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <span className="rounded-full bg-[#f0efe6] px-3 py-1 font-semibold text-[#4b5a52]">{rows.length} en attente</span>
        {canVerify && rows.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void verify("verify-all")}
            className="rounded-lg bg-[#11352a] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            Tout vérifier
          </button>
        )}
        {!canVerify && <span className="text-xs text-[#8a7a4f]">Seule la direction peut valider.</span>}
      </div>

      {message && <p className="mb-3 rounded-lg bg-[#e7f2ea] px-4 py-2 text-sm text-[#1c5a3a]">{message}</p>}
      {error && <p className="mb-3 rounded-lg bg-[#fdecec] px-4 py-2 text-sm text-[#8a1f1f]">{error}</p>}

      {rows.length === 0 ? (
        <p className="text-sm text-[#4b5a52]">Aucune question en attente.</p>
      ) : (
        <ul className="divide-y divide-[#eee9dc]">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] uppercase tracking-wide text-[#8a7a4f]">
                  {row.topicSlug} · niveau {row.difficulty} · {row.ageGroup}
                </p>
                <p className="font-semibold">{row.promptFr}</p>
                <p dir="rtl" lang="ar" className="text-lg">
                  {row.promptAr}
                </p>
                <p className="text-xs text-[#4b5a52]">
                  Réponse : <b>{row.options[row.correctIndex]?.fr ?? "—"}</b> — {row.explanationFr}
                </p>
              </div>
              {canVerify && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void verify("verify", [row.id])}
                  className="rounded-lg border border-[#d9d3c2] px-3 py-1.5 text-xs font-semibold text-[#11352a] disabled:opacity-50"
                >
                  Vérifier
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
