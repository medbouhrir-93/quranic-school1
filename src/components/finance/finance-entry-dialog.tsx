"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { FINANCE_STATUS, statusOptions, type FinanceKind } from "@/lib/finance-entry";

/**
 * V5-6.34 — Corriger une écriture financière existante.
 *
 * Le formulaire de création ne savait que créer. Celui-ci reprend exactement les
 * mêmes champs, pré-remplis avec la ligne telle qu'elle est en base : on modifie au
 * lieu de recréer une seconde ligne (qui compterait deux fois dans les totaux).
 */

export type TuitionRow = {
  id: number;
  studentId: number;
  amount: number;
  dueDate: string;
  status: string;
  paidAt: string | null;
  method: string | null;
  receiptNo: string;
  notes: string | null;
};
export type PayrollRow = {
  id: number;
  school: string;
  otrojahStaffId: number | null;
  aqTeacherId: number | null;
  period: string;
  amount: number;
  status: string;
  paidAt: string | null;
  method: string | null;
  notes: string | null;
};
export type ExpenseRow = {
  id: number;
  amount: number;
  category: string;
  vendor: string;
  date: string;
  notes?: string | null;
  status?: string;
  settledAt?: string | null;
};
export type IncomeRow = {
  id: number;
  category: string;
  source: string;
  date: string;
  amount: number;
  method: string | null;
  reference: string | null;
  notes: string | null;
  status?: string;
  settledAt?: string | null;
};

export type EditableEntry =
  | { kind: "tuition"; row: TuitionRow }
  | { kind: "payroll"; row: PayrollRow }
  | { kind: "expense"; row: ExpenseRow }
  | { kind: "income"; row: IncomeRow };

type Labels = {
  title: string;
  kind: string;
  amount: string;
  date: string;
  due: string;
  period: string;
  receipt: string;
  status: string;
  method: string;
  notes: string;
  person: string;
  category: string;
  vendor: string;
  source: string;
  reference: string;
  save: string;
  saving: string;
  cancel: string;
  statusOpen: string;
  statusSettled: string;
  settlementDate: string;
  editFailed: string;
  /** V5-6.35 — ce que l'administrateur a le droit de faire sur une ligne déjà réglée. */
  settledNotice: string;
};

const field: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  border: "1px solid #e0e6dc",
  borderRadius: 11,
  background: "#fff",
  color: "#193a2b",
  marginTop: 6,
  outlineColor: "#326b4e",
};

const today = () => new Date().toLocaleDateString("en-CA");

const EXPENSE_CATEGORIES = [
  "Loyer",
  "Électricité",
  "Matériel pédagogique",
  "Fournitures",
  "Entretien",
  "Logiciels",
  "Transport",
  "Assurance",
  "Autre",
];
const INCOME_CATEGORIES = ["Donation", "Grant", "Event", "Contribution", "Other"];

/** Les centimes sont la seule unité acceptée par l'API. */
const toCents = (value: string) => Math.round(Number(value) * 100);
const toUnits = (cents: number) => (cents / 100).toFixed(2);

export function FinanceEntryDialog({
  entry,
  school,
  people,
  labels,
  onClose,
  onSaved,
}: {
  entry: EditableEntry;
  school: "otrojah" | "ahl-alquran";
  people: { id: number; name: string }[];
  labels: Labels;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const kind: FinanceKind = entry.kind;
  const row = entry.row;
  const settledValue = FINANCE_STATUS[kind].settled;
  /** La ligne était-elle déjà réglée avant d'ouvrir la fenêtre ? */
  const alreadySettled = (row.status ?? settledValue) === settledValue;

  const [amount, setAmount] = useState(toUnits(row.amount));
  const [status, setStatus] = useState<string>(row.status ?? settledValue);
  const [method, setMethod] = useState("method" in row ? (row.method ?? "") : "");
  const [notes, setNotes] = useState(row.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Champs propres à chaque nature.
  const [personId, setPersonId] = useState(
    entry.kind === "tuition" ? String(entry.row.studentId) : entry.kind === "payroll" ? String(entry.row.otrojahStaffId ?? entry.row.aqTeacherId ?? "") : "",
  );
  const [dueDate, setDueDate] = useState(entry.kind === "tuition" ? entry.row.dueDate : "");
  const [receiptNo, setReceiptNo] = useState(entry.kind === "tuition" ? entry.row.receiptNo : "");
  const [paidAt, setPaidAt] = useState(
    entry.kind === "tuition" ? (entry.row.paidAt ?? today()) : entry.kind === "payroll" ? (entry.row.paidAt ?? today()) : "",
  );
  const [period, setPeriod] = useState(entry.kind === "payroll" ? entry.row.period : "");
  const [date, setDate] = useState(
    entry.kind === "expense" ? entry.row.date : entry.kind === "income" ? entry.row.date : "",
  );
  const [settledAt, setSettledAt] = useState(
    entry.kind === "expense" ? (entry.row.settledAt ?? entry.row.date) : entry.kind === "income" ? (entry.row.settledAt ?? entry.row.date) : "",
  );
  const [category, setCategory] = useState(
    entry.kind === "expense" ? entry.row.category : entry.kind === "income" ? entry.row.category : "",
  );
  const [vendor, setVendor] = useState(entry.kind === "expense" ? entry.row.vendor : "");
  const [source, setSource] = useState(entry.kind === "income" ? entry.row.source : "");
  const [reference, setReference] = useState(entry.kind === "income" ? (entry.row.reference ?? "") : "");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cents = toCents(amount);
    if (!Number.isSafeInteger(cents) || cents <= 0) {
      setError(labels.editFailed);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const settled = status === settledValue;
      const body: Record<string, unknown> =
        kind === "tuition"
          ? { kind, op: "edit", id: row.id, studentId: Number(personId), amount: cents, dueDate, receiptNo, status, paidAt: settled ? paidAt : null, method, notes }
          : kind === "payroll"
            ? { kind, op: "edit", id: row.id, teacherId: Number(personId), amount: cents, period, status, paidAt: settled ? paidAt : null, method, notes }
            : kind === "expense"
              ? { kind, op: "edit", id: row.id, category, vendor, date, amount: cents, notes, status, settledAt: settled ? settledAt : null }
              : { kind, op: "edit", id: row.id, category, source, date, amount: cents, method, reference, notes, status, settledAt: settled ? settledAt : null };

      const response = await fetch(`/api/admin/finance?school=${school}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || labels.editFailed);
      await onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : labels.editFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={labels.title}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:items-center"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={submit}
        className="w-full max-w-2xl rounded-2xl border border-[#e4e8e0] bg-white p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#173729]">{labels.title}</h2>
            <p className="text-xs text-[#7b887e]">{labels.kind} : {kind === "tuition" ? labels.person : kind === "payroll" ? labels.person : kind === "expense" ? labels.vendor : labels.source}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={labels.cancel} className="rounded-lg border border-[#e0e6dd] p-2 text-[#5d6d63]">
            <X size={16} />
          </button>
        </div>

        {alreadySettled && (
          <p className="mb-3 rounded-xl border border-[#e4d9bd] bg-[#fdf8ec] px-3 py-2.5 text-xs leading-relaxed text-[#6b5420]">
            {labels.settledNotice}
          </p>
        )}

        {error && <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <div className="grid gap-3 sm:grid-cols-2">
          {(kind === "tuition" || kind === "payroll") && (
            <label className="text-xs font-medium text-[#5d6d63]">
              {labels.person}
              <select required value={personId} onChange={(e) => setPersonId(e.target.value)} style={field}>
                <option value="">—</option>
                {people.map((person) => (
                  <option key={person.id} value={person.id}>{person.name}</option>
                ))}
              </select>
            </label>
          )}

          <label className="text-xs font-medium text-[#5d6d63]">
            {labels.amount}
            <input required type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} style={field} />
          </label>

          <label className="text-xs font-medium text-[#5d6d63]">
            {labels.status}
            <select value={status} onChange={(e) => setStatus(e.target.value)} style={field}>
              {statusOptions(kind).map((value) => (
                <option key={value} value={value}>{value === settledValue ? labels.statusSettled : labels.statusOpen}</option>
              ))}
            </select>
          </label>

          {kind === "tuition" && (
            <>
              <label className="text-xs font-medium text-[#5d6d63]">
                {labels.due}
                <input required type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} style={field} />
              </label>
              <label className="text-xs font-medium text-[#5d6d63]">
                {labels.receipt}
                <input required maxLength={60} value={receiptNo} onChange={(e) => setReceiptNo(e.target.value)} style={field} />
              </label>
              {status === settledValue && (
                <label className="text-xs font-medium text-[#5d6d63]">
                  {labels.settlementDate}
                  <input required type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} style={field} />
                </label>
              )}
            </>
          )}

          {kind === "payroll" && (
            <>
              <label className="text-xs font-medium text-[#5d6d63]">
                {labels.period}
                <input required type="month" value={period} onChange={(e) => setPeriod(e.target.value)} style={field} />
              </label>
              {status === settledValue && (
                <label className="text-xs font-medium text-[#5d6d63]">
                  {labels.settlementDate}
                  <input required type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} style={field} />
                </label>
              )}
            </>
          )}

          {kind === "expense" && (
            <>
              <label className="text-xs font-medium text-[#5d6d63]">
                {labels.category}
                <select required value={category} onChange={(e) => setCategory(e.target.value)} style={field}>
                  <option value="">—</option>
                  {[...new Set([category, ...EXPENSE_CATEGORIES])].filter(Boolean).map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-[#5d6d63]">
                {labels.vendor}
                <input required maxLength={150} value={vendor} onChange={(e) => setVendor(e.target.value)} style={field} />
              </label>
              <label className="text-xs font-medium text-[#5d6d63]">
                {labels.date}
                <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} style={field} />
              </label>
              {status === settledValue && (
                <label className="text-xs font-medium text-[#5d6d63]">
                  {labels.settlementDate}
                  <input required type="date" value={settledAt} onChange={(e) => setSettledAt(e.target.value)} style={field} />
                </label>
              )}
            </>
          )}

          {kind === "income" && (
            <>
              <label className="text-xs font-medium text-[#5d6d63]">
                {labels.category}
                <select required value={category} onChange={(e) => setCategory(e.target.value)} style={field}>
                  {INCOME_CATEGORIES.map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-[#5d6d63]">
                {labels.source}
                <input required maxLength={150} value={source} onChange={(e) => setSource(e.target.value)} style={field} />
              </label>
              <label className="text-xs font-medium text-[#5d6d63]">
                {labels.date}
                <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} style={field} />
              </label>
              <label className="text-xs font-medium text-[#5d6d63]">
                {labels.reference}
                <input maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} style={field} />
              </label>
              {status === settledValue && (
                <label className="text-xs font-medium text-[#5d6d63]">
                  {labels.settlementDate}
                  <input required type="date" value={settledAt} onChange={(e) => setSettledAt(e.target.value)} style={field} />
                </label>
              )}
            </>
          )}

          {kind !== "expense" && (
            <label className="text-xs font-medium text-[#5d6d63]">
              {labels.method}
              <input maxLength={80} value={method} onChange={(e) => setMethod(e.target.value)} style={field} />
            </label>
          )}

          <label className="text-xs font-medium text-[#5d6d63] sm:col-span-2">
            {labels.notes}
            <input maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} style={field} />
          </label>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#dce4da] px-4 py-2.5 text-sm font-semibold text-[#2d6148]">
            {labels.cancel}
          </button>
          <button type="submit" disabled={busy} className="rounded-xl bg-[#173f2d] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? labels.saving : labels.save}
          </button>
        </div>
      </form>
    </div>
  );
}
