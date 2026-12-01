"use client";

import { useEffect, useRef, useState } from "react";
import { Paperclip, Trash2, Upload, X } from "lucide-react";
import { DOCUMENT_ACCEPT, MAX_DOCUMENTS_PER_ENTRY, MAX_DOCUMENT_BYTES } from "@/lib/finance-documents";
import type { FinanceKind } from "@/lib/finance-entry";

/**
 * V5-6.37 — Joindre la preuve d'une écriture (facture, reçu, capture de virement).
 *
 * Le bouton porte le nombre de pièces déjà jointes : on voit d'un coup d'œil quelles
 * écritures ont une preuve et lesquelles n'en ont pas. C'est souvent la seule
 * question qu'on se pose devant un tableau de dépenses.
 */

type DocumentRow = {
  id: number;
  filename: string;
  mime: string;
  size: number;
  createdAt: string;
};

type Labels = {
  attach: string;
  title: string;
  empty: string;
  add: string;
  uploading: string;
  remove: string;
  close: string;
  limit: string;
  tooBig: string;
  failed: string;
};

const bytes = (size: number) => (size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} Mo` : `${Math.max(1, Math.round(size / 1024))} Ko`);

export function FinanceDocuments({
  school,
  kind,
  entryId,
  labels,
}: {
  school: "otrojah" | "ahl-alquran";
  kind: FinanceKind;
  entryId: number;
  labels: Labels;
}) {
  const [open, setOpen] = useState(false);
  const [documents, setDocuments] = useState<DocumentRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement | null>(null);

  const endpoint = `/api/admin/finance/documents?school=${school}&kind=${kind}&entryId=${entryId}`;

  useEffect(() => {
    if (!open || documents !== null) return;
    let alive = true;
    void (async () => {
      try {
        const response = await fetch(endpoint, { cache: "no-store" });
        const json = await response.json().catch(() => ({}));
        if (!alive) return;
        if (response.ok && Array.isArray(json.documents)) setDocuments(json.documents as DocumentRow[]);
        else setError(json.error ?? labels.failed);
      } catch {
        if (alive) setError(labels.failed);
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, documents, endpoint, labels.failed]);

  async function upload(file: File) {
    if (file.size > MAX_DOCUMENT_BYTES) {
      setError(labels.tooBig);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set("kind", kind);
      body.set("entryId", String(entryId));
      body.set("file", file);
      const response = await fetch(`/api/admin/finance/documents?school=${school}`, { method: "POST", body });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error ?? labels.failed);
      setDocuments((current) => [json as DocumentRow, ...(current ?? [])]);
    } catch (e) {
      setError(e instanceof Error ? e.message : labels.failed);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove(id: number) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/finance/documents?school=${school}&id=${id}`, { method: "DELETE" });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error ?? labels.failed);
      setDocuments((current) => (current ?? []).filter((document) => document.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : labels.failed);
    } finally {
      setBusy(false);
    }
  }

  const count = documents?.length ?? 0;
  const full = count >= MAX_DOCUMENTS_PER_ENTRY;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
          count > 0 ? "border-[#1c5c3a] bg-[#eef7ef] text-[#1c5c3a]" : "border-[#e0e6dd] text-[#5d6d63]"
        }`}
        title={labels.attach}
      >
        <Paperclip size={12} />
        {count > 0 ? count : labels.attach}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={labels.title}
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:items-center"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#e4e8e0] bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#173729]">{labels.title}</h2>
                <p className="text-xs text-[#7b887e]">{labels.limit}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label={labels.close} className="rounded-lg border border-[#e0e6dd] p-2 text-[#5d6d63]">
                <X size={16} />
              </button>
            </div>

            {error && <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

            {documents === null ? (
              <p className="py-4 text-sm text-[#7b887e]">{labels.uploading}</p>
            ) : documents.length === 0 ? (
              <p className="py-4 text-sm text-[#7b887e]">{labels.empty}</p>
            ) : (
              <ul className="mb-4 divide-y divide-[#edf0e9] rounded-xl border border-[#e4e8e0]">
                {documents.map((document) => (
                  <li key={document.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <a
                      href={`/api/admin/finance/documents?school=${school}&id=${document.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-0 flex-1 truncate text-sm font-medium text-[#1c5c3a] underline"
                      title={document.filename}
                    >
                      {document.filename}
                    </a>
                    <span className="shrink-0 text-[11px] text-[#8a958c]">{bytes(document.size)}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void remove(document.id)}
                      aria-label={labels.remove}
                      className="shrink-0 rounded-lg border border-[#e0e6dd] p-1.5 text-[#9c4d38] disabled:opacity-50"
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <input
                ref={input}
                type="file"
                accept={DOCUMENT_ACCEPT}
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void upload(file);
                }}
              />
              <button
                type="button"
                disabled={busy || full}
                onClick={() => input.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#173f2d] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Upload size={14} />
                {busy ? labels.uploading : labels.add}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
