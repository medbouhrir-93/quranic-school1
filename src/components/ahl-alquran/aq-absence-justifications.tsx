"use client";

import { useEffect, useRef, useState } from "react";
import { Check, FileText, Paperclip, X } from "lucide-react";
import { MAX_ATTACHMENT_BYTES, summarizeAqJustifications } from "@/lib/aq-absence-justification";

/**
 * V5-6.38 — Justification d'absence à Ahl Al-Quran.
 *
 * Deux usages, un seul fichier :
 *  - **élève** : il voit ses jours marqués absents au registre, explique celui
 *    qu'il veut, joint une pièce s'il en a une, et suit l'état de sa demande.
 *    Ce qu'il dépose **ne change rien** au registre tant que l'école n'a pas
 *    décidé — l'écran le dit, pour éviter la fausse impression de correction.
 *  - **école** (direction, enseignant de la halaqa) : la file des demandes à
 *    traiter, avec les deux seules issues possibles, accepter ou refuser.
 *
 * Le composant ne décide jamais rien lui-même : toutes les règles vivent côté
 * serveur (`lib/aq-absence-justification` + les routes). Ici, seulement l'état
 * d'affichage et le libellé — en français, arabe ou anglais selon la langue de
 * l'école.
 */

type Lang = "fr" | "ar" | "en";

export type AqAbsenceRow = {
  id: number;
  date: string;
  halaqaName: string;
  status: string;
};

type JustificationRow = {
  id: number;
  attendanceId: number;
  studentId: number;
  studentName?: string;
  reason: string;
  status: string;
  fileName: string | null;
  fileType: string | null;
  fileSize: number | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  date?: string;
  attendanceStatus?: string;
  halaqaName?: string | null;
};

const LABELS = {
  fr: {
    title: "Absences à justifier",
    subtitle: "Expliquez un jour marqué absent. L'école décide ; rien ne change au registre avant sa décision.",
    none: "Aucune absence non justifiée.",
    justify: "Justifier",
    reason: "Motif (10 caractères au moins)",
    send: "Envoyer la demande",
    cancel: "Annuler",
    sending: "Envoi…",
    mine: "Mes demandes",
    empty: "Aucune demande déposée.",
    pending: "En attente de décision de l'école",
    accepted: "Absence reconnue",
    rejected: "Justification non retenue",
    proof: "Pièce",
    noProof: "Sans pièce",
    tooBig: "Pièce trop lourde : 2 Mio au maximum.",
    failed: "La demande n'a pas pu être envoyée.",
    saved: "Demande envoyée. Elle attend la décision de l'école.",
    queueTitle: "Justifications à traiter",
    queueEmpty: "Aucune demande en attente.",
    accept: "Accepter",
    reject: "Refuser",
    processing: "Traitement…",
    acceptedFlash: "Absence reconnue et passée à « excusée ».",
    rejectedFlash: "Demande refusée : l'absence reste non justifiée.",
    loadFailed: "Les demandes n'ont pas pu être chargées.",
    note: "Note de décision (facultative)",
  },
  ar: {
    title: "غيابات بحاجة إلى تبرير",
    subtitle: "اشرح يومًا مسجلًا كغياب. القرار للمدرسة، ولا يتغير السجل قبل قرارها.",
    none: "لا توجد غيابات غير مبررة.",
    justify: "تبرير",
    reason: "السبب (١٠ أحرف على الأقل)",
    send: "إرسال الطلب",
    cancel: "إلغاء",
    sending: "جارٍ الإرسال…",
    mine: "طلباتي",
    empty: "لا يوجد طلب مقدم.",
    pending: "بانتظار قرار المدرسة",
    accepted: "تم الاعتراف بالغياب",
    rejected: "لم يُقبل التبرير",
    proof: "مرفق",
    noProof: "بدون مرفق",
    tooBig: "المرفق كبير جدًا: ٢ ميغابايت كحد أقصى.",
    failed: "تعذر إرسال الطلب.",
    saved: "أُرسل الطلب، وهو بانتظار قرار المدرسة.",
    queueTitle: "تبريرات بانتظار المعالجة",
    queueEmpty: "لا يوجد طلب قيد الانتظار.",
    accept: "قبول",
    reject: "رفض",
    processing: "جارٍ المعالجة…",
    acceptedFlash: "تم الاعتراف بالغياب وتحويله إلى «معذور».",
    rejectedFlash: "رُفض الطلب: يبقى الغياب غير مبرر.",
    loadFailed: "تعذر تحميل الطلبات.",
    note: "ملاحظة القرار (اختيارية)",
  },
  en: {
    title: "Absences to justify",
    subtitle: "Explain a day recorded as absent. The school decides; nothing changes before that decision.",
    none: "No unjustified absence.",
    justify: "Justify",
    reason: "Reason (10 characters minimum)",
    send: "Send request",
    cancel: "Cancel",
    sending: "Sending…",
    mine: "My requests",
    empty: "No request submitted.",
    pending: "Waiting for the school's decision",
    accepted: "Absence recognised",
    rejected: "Justification declined",
    proof: "Attachment",
    noProof: "No attachment",
    tooBig: "Attachment too large: 2 MiB maximum.",
    failed: "The request could not be sent.",
    saved: "Request sent. It is waiting for the school's decision.",
    queueTitle: "Justifications to review",
    queueEmpty: "No pending request.",
    accept: "Accept",
    reject: "Reject",
    processing: "Working…",
    acceptedFlash: "Absence recognised and marked as excused.",
    rejectedFlash: "Request declined: the absence stays unjustified.",
    loadFailed: "The requests could not be loaded.",
    note: "Decision note (optional)",
  },
} as const;

const chipClass = (status: string) =>
  status === "accepted"
    ? "bg-[#e5f2e8] text-[#236341]"
    : status === "rejected"
      ? "bg-[#fbe9e5] text-[#a6483a]"
      : "bg-[#f8efd9] text-[#946822]";

function formatBytes(size: number | null): string {
  if (!size) return "";
  return size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} Mo` : `${Math.max(1, Math.round(size / 1024))} Ko`;
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.includes(",") ? result.slice(result.indexOf(",") + 1) : result);
    };
    reader.onerror = () => reject(new Error("read_failed"));
    reader.readAsDataURL(file);
  });
}

/** L'élève : ses absences à justifier, puis le suivi de ses demandes. */
export function AqAbsenceJustifications({
  lang,
  studentId,
  absences,
}: {
  lang: Lang;
  studentId: number;
  absences: AqAbsenceRow[];
}) {
  const labels = LABELS[lang] ?? LABELS.fr;
  const [rows, setRows] = useState<JustificationRow[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");
  const input = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const response = await fetch(`/api/ahl-alquran/attendance/justifications?studentId=${studentId}`, { cache: "no-store" });
        const json = await response.json().catch(() => ({}));
        if (!alive) return;
        if (response.ok && Array.isArray(json.rows)) setRows(json.rows as JustificationRow[]);
        else {
          setRows([]);
          setError(json.error ?? labels.loadFailed);
        }
      } catch {
        if (alive) {
          setRows([]);
          setError(labels.loadFailed);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [studentId, labels.loadFailed]);

  function reset() {
    setOpenId(null);
    setReason("");
    setFile(null);
    if (input.current) input.current.value = "";
  }

  async function submit(attendanceId: number) {
    setBusy(true);
    setError("");
    setFlash("");
    try {
      let payload: { name: string; type: string; base64: string } | null = null;
      if (file) {
        if (file.size > MAX_ATTACHMENT_BYTES) throw new Error(labels.tooBig);
        payload = { name: file.name, type: file.type, base64: await readAsBase64(file) };
      }
      const response = await fetch("/api/ahl-alquran/attendance/justifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ attendanceId, reason, file: payload }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error ?? labels.failed);
      setRows((current) => [json.row as JustificationRow, ...(current ?? [])]);
      setFlash(labels.saved);
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : labels.failed);
    } finally {
      setBusy(false);
    }
  }

  const summary = summarizeAqJustifications(rows ?? []);
  const covered = new Map<number, string>();
  for (const row of rows ?? []) {
    // Une absence déjà reconnue (ou en cours d'examen) n'est plus proposée.
    if (row.status === "pending" || row.status === "accepted") covered.set(row.attendanceId, row.status);
  }
  const candidates = absences.filter((row) => row.status === "absent" && !covered.has(row.id));

  return (
    <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl font-semibold text-[#11352a]">{labels.title}</h2>
        {summary.total > 0 && (
          <span className="rounded-full bg-[#eaf2ea] px-2.5 py-0.5 text-[10px] font-bold text-[#236341]">
            {summary.pending} · {summary.accepted}
          </span>
        )}
      </div>
      <p className="mt-1 text-[11px] leading-5 text-[#7c887f]">{labels.subtitle}</p>

      {flash && <p className="mt-3 rounded-lg bg-[#eaf2ea] px-3 py-2 text-[11px] text-[#236341]">{flash}</p>}
      {error && <p className="mt-3 rounded-lg bg-[#fbe9e5] px-3 py-2 text-[11px] text-[#a6483a]">{error}</p>}

      <div className="mt-4 space-y-2">
        {candidates.length === 0 ? (
          <p className="py-4 text-center text-xs text-[#77847b]">{labels.none}</p>
        ) : (
          candidates.map((row) => (
            <div key={row.id} className="rounded-xl border border-[#eaeee8] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="font-semibold text-[#11352a]">{row.halaqaName}</span>
                  <span className="ms-2 text-[11px] text-[#7c887f]">{row.date}</span>
                </div>
                <button
                  type="button"
                  className="rounded-lg border border-[#dfe5dd] px-2.5 py-1 text-[11px] font-semibold text-[#236341] hover:bg-[#eaf2ea]"
                  onClick={() => {
                    setOpenId(openId === row.id ? null : row.id);
                    setReason("");
                    setFile(null);
                  }}
                >
                  {openId === row.id ? labels.cancel : labels.justify}
                </button>
              </div>
              {openId === row.id && (
                <div className="mt-3 space-y-2 border-t border-[#eef1ec] pt-3">
                  <textarea
                    className="min-h-[70px] w-full rounded-lg border border-[#dfe5dd] p-2 text-xs"
                    placeholder={labels.reason}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#5c6a61]">
                      <Paperclip size={13} />
                      {file ? `${file.name} · ${formatBytes(file.size)}` : labels.proof}
                      <input
                        ref={input}
                        type="file"
                        accept="application/pdf,image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(event) => {
                          const chosen = event.target.files?.[0] ?? null;
                          setError(chosen && chosen.size > MAX_ATTACHMENT_BYTES ? labels.tooBig : "");
                          setFile(chosen && chosen.size <= MAX_ATTACHMENT_BYTES ? chosen : null);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy || reason.trim().length < 10}
                      onClick={() => void submit(row.id)}
                      className="rounded-lg bg-[#236341] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
                    >
                      <Check size={12} className="me-1 inline" />
                      {busy ? labels.sending : labels.send}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <h3 className="mt-6 text-sm font-semibold text-[#11352a]">{labels.mine}</h3>
      <div className="mt-2 space-y-2">
        {(rows ?? []).length === 0 ? (
          <p className="py-3 text-center text-xs text-[#77847b]">{labels.empty}</p>
        ) : (
          (rows ?? []).map((row) => (
            <article key={row.id} className="rounded-xl border border-[#e4e9e2] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#7c887f]">
                  {row.date ?? ""} {row.halaqaName ? `· ${row.halaqaName}` : ""}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${chipClass(row.status)}`}>
                  {row.status === "accepted" ? labels.accepted : row.status === "rejected" ? labels.rejected : labels.pending}
                </span>
              </div>
              <p className="mt-2 text-xs leading-6 text-[#55655b]">{row.reason}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                {row.fileName ? (
                  <a
                    href={`/api/ahl-alquran/attendance/justifications/${row.id}/file`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#236341] underline"
                  >
                    <FileText size={12} />
                    {row.fileName} {formatBytes(row.fileSize)}
                  </a>
                ) : (
                  <span className="text-[#9aa59c]">{labels.noProof}</span>
                )}
                {row.decisionNote && <span className="text-[#7c887f]">· {row.decisionNote}</span>}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}

/** L'école : la file des demandes à traiter. */
export function AqJustificationQueue({ lang }: { lang: Lang }) {
  const labels = LABELS[lang] ?? LABELS.fr;
  const [rows, setRows] = useState<JustificationRow[] | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const response = await fetch("/api/ahl-alquran/attendance/justifications?pending=1", { cache: "no-store" });
        const json = await response.json().catch(() => ({}));
        if (!alive) return;
        if (response.ok && Array.isArray(json.rows)) setRows(json.rows as JustificationRow[]);
        else {
          setRows([]);
          setError(json.error ?? labels.loadFailed);
        }
      } catch {
        if (alive) {
          setRows([]);
          setError(labels.loadFailed);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [labels.loadFailed]);

  async function decide(id: number, decision: "accepted" | "rejected") {
    setBusyId(id);
    setError("");
    setFlash("");
    try {
      const response = await fetch(`/api/ahl-alquran/attendance/justifications/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision, note: note.trim() || undefined }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error ?? labels.failed);
      setRows((current) => (current ?? []).filter((row) => row.id !== id));
      setFlash(decision === "accepted" ? labels.acceptedFlash : labels.rejectedFlash);
      setNote("");
    } catch (e) {
      setError(e instanceof Error ? e.message : labels.failed);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
      <h2 className="font-display text-xl font-semibold text-[#11352a]">{labels.queueTitle}</h2>
      {flash && <p className="mt-3 rounded-lg bg-[#eaf2ea] px-3 py-2 text-[11px] text-[#236341]">{flash}</p>}
      {error && <p className="mt-3 rounded-lg bg-[#fbe9e5] px-3 py-2 text-[11px] text-[#a6483a]">{error}</p>}
      <div className="mt-4 space-y-3">
        {(rows ?? []).length === 0 ? (
          <p className="py-6 text-center text-xs text-[#77847b]">{rows === null ? labels.processing : labels.queueEmpty}</p>
        ) : (
          (rows ?? []).map((row) => (
            <article key={row.id} className="rounded-xl border border-[#e4e9e2] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#11352a]">{row.studentName ?? `#${row.studentId}`}</span>
                <span className="text-[11px] text-[#7c887f]">
                  {row.date ?? ""} {row.halaqaName ? `· ${row.halaqaName}` : ""}
                </span>
              </div>
              <p className="mt-2 text-xs leading-6 text-[#55655b]">{row.reason}</p>
              <div className="mt-2 text-[11px]">
                {row.fileName ? (
                  <a
                    href={`/api/ahl-alquran/attendance/justifications/${row.id}/file`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#236341] underline"
                  >
                    <FileText size={12} />
                    {row.fileName} {formatBytes(row.fileSize)}
                  </a>
                ) : (
                  <span className="text-[#9aa59c]">{labels.noProof}</span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  className="min-w-[160px] flex-1 rounded-lg border border-[#dfe5dd] px-2 py-1.5 text-[11px]"
                  placeholder={labels.note}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void decide(row.id, "accepted")}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#236341] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
                >
                  <Check size={12} />
                  {busyId === row.id ? labels.processing : labels.accept}
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void decide(row.id, "rejected")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#e6cfc9] px-3 py-1.5 text-[11px] font-semibold text-[#a6483a] disabled:opacity-50"
                >
                  <X size={12} />
                  {labels.reject}
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
