"use client";

import { useEffect, useState } from "react";
import { aqFetch } from "@/lib/ahl-alquran/client";

type Lang = "ar" | "fr" | "en";
type Entry = { id: number; amount: number; status: string; paidAt?: string | null };
type Expense = { id: number; amount: number; date: string; vendor: string; category: string; notes: string };
type Ledger = { tuition: Entry[]; payroll: Entry[]; expenses: Expense[] };
const words = {
  ar: { title: "الملخص المالي", sub: "الإيرادات والرسوم والرواتب", received: "الرسوم المحصلة", pending: "الرسوم المستحقة", payroll: "الرواتب المدفوعة", due: "الرواتب المستحقة", net: "الرصيد بعد الرواتب المدفوعة", loading: "جار تحميل البيانات المالية…", error: "تعذر تحميل البيانات المالية", retry: "إعادة المحاولة", note: "لإضافة المدفوعات أو الرواتب، افتح ملف الطالب أو المعلم" },
  fr: { title: "Synthèse financière", sub: "Scolarité et rémunération", received: "Frais encaissés", pending: "Frais à recevoir", payroll: "Salaires versés", due: "Salaires à verser", net: "Solde après salaires versés", loading: "Chargement des finances…", error: "Impossible de charger les finances", retry: "Réessayer", note: "Pour enregistrer un paiement ou un salaire, ouvrez la fiche de l'élève ou de l'enseignant" },
  en: { title: "Financial overview", sub: "Tuition and payroll", received: "Tuition collected", pending: "Tuition outstanding", payroll: "Payroll paid", due: "Payroll due", net: "Balance after payroll paid", loading: "Loading finances…", error: "Unable to load finances", retry: "Retry", note: "To record tuition or payroll, open the student's or teacher's profile" },
};
export function AqFinanceOverview({ lang }: { lang: Lang }) {
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [vendor, setVendor] = useState("");
  const [category, setCategory] = useState("Facilities");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  async function addExpense(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cents = Math.round(Number(amount) * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0 || !vendor.trim() || !notes.trim()) { setSaveError("Invalid expense"); return; }
    setSaving(true); setSaveError("");
    try {
      const response = await aqFetch("/api/admin/finance?school=ahl-alquran", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "expense", vendor, category, amount: cents, date, notes }) });
      if (!response.ok) throw new Error(String(response.status));
      setVendor(""); setAmount(""); setNotes(""); setReload(n => n + 1);
    } catch { setSaveError(lang === "ar" ? "تعذر حفظ المصروف" : lang === "fr" ? "Impossible d’enregistrer la dépense" : "Could not save expense"); }
    finally { setSaving(false); }
  }
  useEffect(() => {
    let cancelled = false;
    aqFetch("/api/admin/finance?school=ahl-alquran")
      .then(async (response) => { if (!response.ok) throw new Error(String(response.status)); return response.json() as Promise<Ledger>; })
      .then((result) => { if (!cancelled) { setLedger(result); setError(false); } })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [reload]);
  const w = words[lang];
  const sum = (entries: Entry[], paid: boolean) => entries.filter((row) => (row.status === "paid") === paid).reduce((n, row) => n + row.amount, 0);
  const collected = sum(ledger?.tuition ?? [], true);
  const outstanding = sum(ledger?.tuition ?? [], false);
  const payrollPaid = sum(ledger?.payroll ?? [], true);
  const payrollDue = sum(ledger?.payroll ?? [], false);
  const expenses = (ledger?.expenses ?? []).reduce((n, row) => n + row.amount, 0);
  const money = (amount: number) => (amount / 100).toLocaleString(lang === "ar" ? "ar" : lang === "fr" ? "fr-CA" : "en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return <section className="space-y-5" dir={lang === "ar" ? "rtl" : "ltr"}>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-2xl font-semibold text-[#11352a]">{w.title}</h2><p className="mt-1 text-xs text-[#6d7a71]">{w.sub}</p></div><button type="button" onClick={async () => { try { const response = await aqFetch("/api/admin/finance?school=ahl-alquran&export=payroll"); if (!response.ok) throw new Error(); const blob = await response.blob(); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "ahl-alquran-payroll.csv"; link.click(); URL.revokeObjectURL(url); } catch { setSaveError(lang === "ar" ? "تعذر تصدير الرواتب" : lang === "fr" ? "Export des salaires impossible" : "Payroll export failed"); } }} className="rounded-lg border border-[#173e30] px-3 py-2 text-xs text-[#173e30]">{lang === "ar" ? "تصدير الرواتب CSV" : lang === "fr" ? "Exporter les salaires CSV" : "Export payroll CSV"}</button></div>
    {error ? <div role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm">{w.error} <button type="button" className="ms-3 underline" onClick={() => { setError(false); setLedger(null); setReload(n => n + 1); }}>{w.retry}</button></div> : !ledger ? <p className="rounded-xl bg-white p-5 text-sm">{w.loading}</p> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[
      [w.received, collected], [w.pending, outstanding], [w.payroll, payrollPaid], [w.due, payrollDue], [w.net, collected - payrollPaid - expenses], [lang === "ar" ? "المصروفات" : lang === "fr" ? "Dépenses" : "Expenses", expenses],
    ].map(([label, amount]) => <div key={String(label)} className="rounded-2xl border border-[#e1e6de] bg-white p-5"><p className="text-xs text-[#6f7c73]">{label}</p><p className="mt-3 font-display text-2xl font-semibold text-[#11352a]" dir="ltr">{money(Number(amount))}</p></div>)}</div>}
    {ledger && <section className="rounded-2xl border border-[#e1e6de] bg-white p-5 space-y-4">
      <h3 className="font-display text-xl text-[#11352a]">{lang === "ar" ? "مصروفات المدرسة" : lang === "fr" ? "Dépenses de l’école" : "School expenses"}</h3>
      <form onSubmit={addExpense} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs">{lang === "ar" ? "المستفيد" : lang === "fr" ? "Fournisseur" : "Vendor"}<input required maxLength={150} value={vendor} onChange={e=>setVendor(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
        <label className="text-xs">{lang === "ar" ? "الفئة" : lang === "fr" ? "Catégorie" : "Category"}<select value={category} onChange={e=>setCategory(e.target.value)} className="mt-1 w-full rounded-lg border p-2">{["Facilities","Learning materials","Technology","Staff development","Events","Other"].map(x=><option key={x}>{x}</option>)}</select></label>
        <label className="text-xs">{lang === "ar" ? "المبلغ" : lang === "fr" ? "Montant" : "Amount"}<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
        <label className="text-xs">{lang === "ar" ? "التاريخ" : lang === "fr" ? "Date" : "Date"}<input required type="date" value={date} onChange={e=>setDate(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
        <label className="text-xs sm:col-span-2">{lang === "ar" ? "ملاحظات" : lang === "fr" ? "Notes" : "Notes"}<input required maxLength={500} value={notes} onChange={e=>setNotes(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
        <button type="submit" disabled={saving} className="rounded-lg bg-[#173e30] px-4 py-2 text-white disabled:opacity-50">{saving ? "…" : lang === "ar" ? "حفظ المصروف" : lang === "fr" ? "Enregistrer la dépense" : "Save expense"}</button>
      </form>
      {saveError && <p role="alert" className="text-red-700 text-xs">{saveError}</p>}
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="border-b text-start"><th className="p-2">{lang === "ar" ? "التاريخ" : "Date"}</th><th className="p-2">{lang === "ar" ? "المستفيد" : lang === "fr" ? "Fournisseur" : "Vendor"}</th><th className="p-2">{lang === "ar" ? "الفئة" : lang === "fr" ? "Catégorie" : "Category"}</th><th className="p-2">{lang === "ar" ? "المبلغ" : lang === "fr" ? "Montant" : "Amount"}</th></tr></thead><tbody>{(ledger.expenses ?? []).map(row=><tr key={row.id} className="border-b"><td className="p-2">{row.date}</td><td className="p-2">{row.vendor}</td><td className="p-2">{row.category}</td><td className="p-2" dir="ltr">{money(row.amount)}</td></tr>)}</tbody></table></div>
    </section>}
    <p className="rounded-xl border border-[#dfe5dd] bg-[#edf3e9] p-4 text-xs text-[#375c47]">{w.note}</p>
  </section>;
}
