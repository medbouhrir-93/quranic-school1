"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { BookOpen, CreditCard, GraduationCap, LayoutDashboard, Plus, Printer, Wallet, Users, Coins } from "lucide-react";

type School = "otrojah" | "ahl-alquran";
type Person = { id: number; name: string };
type Tuition = { id: number; studentId: number; amount: number; dueDate: string; status: string; paidAt: string | null; method: string | null; receiptNo: string; notes: string | null };
type Payroll = { id: number; school: School; otrojahStaffId: number | null; aqTeacherId: number | null; period: string; amount: number; status: string; paidAt: string | null; method: string | null; notes: string | null };
type Expense = { id:number; amount:number; category:string; vendor:string; date:string };
type Data = { school: School; tuition: Tuition[]; payroll: Payroll[]; teachers: Person[]; students: Person[]; expenses: Expense[] };
const money = (n: number) => (n / 100).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString("en-CA");
const field: React.CSSProperties = { width: "100%", padding: "11px 13px", border: "1px solid #e0e6dc", borderRadius: 11, background: "#fff", color: "#193a2b", marginTop: 7, outlineColor: "#326b4e" };
const panel: React.CSSProperties = { border: "1px solid #e4e8e0", padding: 24, borderRadius: 20, background: "#fff", boxShadow: "0 8px 30px rgba(26,55,39,.035)" };
const words = {
  fr: { title:"Gestion financière", subtitle:"Paiements, rémunérations et suivi financier", school:"École", month:"Filtrer par mois", all:"Tout afficher", received:"Frais reçus", pending:"Frais en attente", paidSalary:"Salaires versés", dueSalary:"Salaires dus", new:"Nouvel enregistrement", type:"Type", payroll:"Rémunération enseignant", tuition:"Frais de scolarité", teacher:"Enseignant", student:"Élève", choose:"Choisir", amount:"Montant", due:"Échéance", receipt:"Référence du reçu", period:"Période", status:"Statut", pendingStatus:"En attente", paid:"Payé", dueStatus:"À verser", paidOut:"Versé", method:"Mode de paiement", notes:"Notes", save:"Enregistrer", saving:"Enregistrement…", tuitionHistory:"Historique des frais de scolarité", payrollHistory:"Historique des rémunérations", document:"Document", print:"Imprimer", paymentDate:"Date de versement", empty:"Aucun enregistrement", loading:"Chargement…", hint:"Un enregistrement est créé avec son statut actuel. La modification ultérieure du statut n'est pas encore disponible.", admin:"Administration", overview:"Vue d'ensemble", finance:"Finances", dashboard:"Tableau de bord", access:"Accès administrateur", validation:"Choisissez une personne et un montant positif.", receiptValidation:"Référence de reçu : 4 à 60 caractères (lettres, chiffres, _ ou -).", popup:"Autorisez les fenêtres contextuelles pour imprimer le reçu.", unpaid:"Non payé", missing:"Non renseigné" },
  en: { title:"Financial management", subtitle:"Payments, payroll and financial tracking", school:"School", month:"Filter by month", all:"Show all", received:"Tuition received", pending:"Tuition pending", paidSalary:"Payroll paid", dueSalary:"Payroll due", new:"New entry", type:"Type", payroll:"Teacher payroll", tuition:"Tuition fees", teacher:"Teacher", student:"Student", choose:"Select", amount:"Amount", due:"Due date", receipt:"Receipt reference", period:"Period", status:"Status", pendingStatus:"Pending", paid:"Paid", dueStatus:"Due", paidOut:"Paid", method:"Payment method", notes:"Notes", save:"Save entry", saving:"Saving…", tuitionHistory:"Tuition history", payrollHistory:"Payroll history", document:"Document", print:"Print", paymentDate:"Payment date", empty:"No entries yet", loading:"Loading…", hint:"Entries are saved with their current status. Editing the status later is not yet available.", admin:"Administration", overview:"Overview", finance:"Finance", dashboard:"Dashboard", access:"Administrator access", validation:"Select a person and a positive amount.", receiptValidation:"Receipt reference: 4–60 letters, numbers, _ or -.", popup:"Allow pop-up windows to print the receipt.", unpaid:"Unpaid", missing:"Not specified" },
  ar: { title:"الشؤون المالية", subtitle:"المدفوعات ورواتب المعلمين والمتابعة المالية", school:"المدرسة", month:"تصفية حسب الشهر", all:"عرض الكل", received:"الرسوم المحصلة", pending:"الرسوم المعلقة", paidSalary:"الرواتب المدفوعة", dueSalary:"الرواتب المستحقة", new:"إضافة سجل جديد", type:"النوع", payroll:"راتب معلم", tuition:"الرسوم الدراسية", teacher:"المعلم", student:"الطالب", choose:"اختر", amount:"المبلغ", due:"تاريخ الاستحقاق", receipt:"رقم الإيصال", period:"الفترة", status:"الحالة", pendingStatus:"قيد الانتظار", paid:"مدفوع", dueStatus:"مستحق", paidOut:"تم الدفع", method:"طريقة الدفع", notes:"ملاحظات", save:"حفظ السجل", saving:"جارٍ الحفظ…", tuitionHistory:"سجل الرسوم الدراسية", payrollHistory:"سجل رواتب المعلمين", document:"المستند", print:"طباعة", paymentDate:"تاريخ الدفع", empty:"لا توجد سجلات", loading:"جارٍ التحميل…", hint:"يُحفظ السجل بحالته الحالية. تعديل الحالة لاحقًا غير متاح بعد.", admin:"الإدارة", overview:"نظرة عامة", finance:"الشؤون المالية", dashboard:"لوحة التحكم", access:"للمسؤولين فقط", validation:"اختر شخصًا ومبلغًا موجبًا.", receiptValidation:"رقم الإيصال: من 4 إلى 60 حرفًا أو رقمًا أو _ أو -.", popup:"اسمح بالنوافذ المنبثقة لطباعة الإيصال.", unpaid:"غير مدفوع", missing:"غير محدد" }
} as const;

export default function FinanceAdminPage() {
  const { locale, setLocale, dir } = useI18n();
  const w = words[locale];
  const [school, setSchool] = useState<School>("otrojah");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<"tuition" | "payroll">("payroll");
  const [personId, setPersonId] = useState("");
  const [amount, setAmount] = useState("");
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [dueDate, setDueDate] = useState(today());
  const [status, setStatus] = useState("due");
  const [method, setMethod] = useState("");
  const [notes, setNotes] = useState("");
  const [receiptNo, setReceiptNo] = useState("");
  const [periodFilter, setPeriodFilter] = useState("");
  const [reminderCount, setReminderCount] = useState(0);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/admin/finance?school=${school}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Accès impossible");
      setData(result as Data); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Erreur de chargement"); }
  }, [school]);
  useEffect(() => {
    const controller = new AbortController();
    // Opening the admin finance page synchronizes due reminders (deduplicated on the server).
    fetch(`/api/admin/payroll-reminders?school=${school}`, { method: "POST", signal: controller.signal })
      .then(async r => { if (r.ok) { const result = await r.json(); if (!controller.signal.aborted) setReminderCount(result.active ?? 0); } })
      .catch(() => {});
    return () => controller.abort();
  }, [school]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/finance?school=${school}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Accès impossible");
        if (!controller.signal.aborted) { setData(result as Data); setError(""); }
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Erreur de chargement");
      });
    return () => controller.abort();
  }, [school]);

  const people = kind === "tuition" ? data?.students ?? [] : data?.teachers ?? [];
  const filteredPayroll = useMemo(() => (data?.payroll ?? []).filter(r => !periodFilter || r.period === periodFilter), [data, periodFilter]);
  const filteredTuition = useMemo(() => (data?.tuition ?? []).filter(r => !periodFilter || r.dueDate.startsWith(periodFilter)), [data, periodFilter]);
  const paid = filteredTuition.filter(r => r.status === "paid").reduce((sum, r) => sum + r.amount, 0);
  const pending = filteredTuition.filter(r => r.status !== "paid").reduce((sum, r) => sum + r.amount, 0);
  const salariesPaid = filteredPayroll.filter(r => r.status === "paid").reduce((sum, r) => sum + r.amount, 0);
  const salariesDue = filteredPayroll.filter(r => r.status !== "paid").reduce((sum, r) => sum + r.amount, 0);
  const ordinaryExpenses = (data?.expenses ?? []).filter(r => !periodFilter || r.date.startsWith(periodFilter)).reduce((sum,r) => sum + r.amount, 0);
  const expensesPaid = ordinaryExpenses + salariesPaid;
  const overdue = filteredPayroll.filter(r => r.status !== "paid" && r.period < today().slice(0,7));
  const personName = (id: number, type: "student" | "teacher") => (type === "student" ? data?.students : data?.teachers)?.find(p => p.id === id)?.name ?? `#${id}`;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cents = Math.round(Number(amount) * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0 || !personId) { setError(w.validation); return; }
    if (kind === "tuition" && !/^[a-zA-Z0-9_-]{4,60}$/.test(receiptNo)) { setError(w.receiptValidation); return; }
    setBusy(true); setError("");
    try {
      const body = kind === "tuition"
        ? { kind, studentId: Number(personId), amount: cents, dueDate, receiptNo, status, paidAt: status === "paid" ? today() : null, method, notes }
        : { kind, teacherId: Number(personId), amount: cents, period, status, paidAt: status === "paid" ? today() : null, method, notes };
      const response = await fetch(`/api/admin/finance?school=${school}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Enregistrement refusé");
      setAmount(""); setNotes(""); setReceiptNo(""); setPersonId("");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Erreur de sauvegarde"); }
    finally { setBusy(false); }
  }

  function printReceipt(r: Tuition) {
    const content = `${w.tuition}\n${w.school}: Ahl Al-Quran\n${w.receipt}: ${r.receiptNo}\n${w.student}: ${personName(r.studentId, "student")}\n${w.amount}: ${money(r.amount)}\n${w.due}: ${r.dueDate}\n${w.status}: ${r.status === "paid" ? w.paid : w.pendingStatus}\n${w.paymentDate}: ${r.paidAt ?? w.unpaid}\n${w.method}: ${r.method ?? w.missing}`;
    const popup = window.open("", "_blank", "noopener,noreferrer,width=650,height=750");
    if (!popup) { setError(w.popup); return; }
    const pre = popup.document.createElement("pre"); pre.textContent = content;
    pre.style.cssText = "font:16px/1.8 system-ui;white-space:pre-wrap;margin:40px";
    popup.document.title = `${w.receipt} ${r.receiptNo}`;
    popup.document.documentElement.dir = dir;
    popup.document.body.appendChild(pre);
    popup.focus(); popup.print();
  }

  const statusLabel = (value: string) => value === "paid" ? w.paid : value === "due" ? w.dueStatus : value === "pending" ? w.pendingStatus : value;
  const navigation = [
    { href: "/admin/overview", label: w.overview, icon: LayoutDashboard },
    { href: "/admin/finance", label: w.finance, icon: Wallet },
    { href: "/dashboard", label: w.dashboard, icon: BookOpen },
  ];
  const extra = locale === "ar" ? { spent:"مصروفات المدرسة (تشمل الرواتب)", net:"الرصيد الصافي", overdue:"تنبيهات الرواتب المتأخرة", warning:"راتب غير مدفوع", settle:"تسجيل الدفع" } : locale === "fr" ? { spent:"Dépenses de l’école (salaires inclus)", net:"Solde net", overdue:"Alertes de salaires en retard", warning:"Salaire impayé", settle:"Marquer payé" } : { spent:"School expenses (including payroll)", net:"Net balance", overdue:"Overdue payroll alerts", warning:"Unpaid salary", settle:"Mark paid" };
  async function settlePayroll(id: number) {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/admin/finance?school=${school}`, { method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({kind:"payroll",id,paidAt:today()}) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Payment failed");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Payment failed"); }
    finally { setBusy(false); }
  }
  const summary = [
    ...(school === "ahl-alquran" ? [
      { label: w.received, value: paid, icon: CreditCard, tone: "#e8f1e8", color: "#386e50" },
      { label: w.pending, value: pending, icon: Coins, tone: "#f6edda", color: "#b38a43" },
    ] : []),
    { label: w.paidSalary, value: salariesPaid, icon: GraduationCap, tone: "#e8f1e8", color: "#386e50" },
    { label: w.dueSalary, value: salariesDue, icon: Users, tone: "#f5e8e5", color: "#a46d57" },
    { label: extra.spent, value: expensesPaid, icon: Wallet, tone:"#f5e8e5", color:"#a46d57" },
    { label: extra.net, value: paid - expensesPaid, icon: Coins, tone:"#e8f1e8", color:"#386e50" },
  ];
  return <div dir={dir} className="min-h-screen bg-[#faf9f5] text-[#173729] lg:flex">
    <aside className="bg-[#142e23] text-[#f5f1de] lg:sticky lg:top-0 lg:h-screen lg:w-[238px] lg:shrink-0">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[#e9dba9] text-xl text-[#163528]">✦</span><div><p className="font-semibold">{school === "otrojah" ? "أترجة" : "أهل القرآن"}</p><p className="text-[11px] text-[#b8c7b9]">{w.admin}</p></div></div>
      <nav className="flex gap-2 overflow-x-auto p-3 lg:mt-5 lg:flex-col" aria-label={w.admin}>{navigation.map(({href,label,icon: Icon}) => <a key={href} href={href} aria-current={href === "/admin/finance" ? "page" : undefined} className={`flex shrink-0 items-center gap-3 rounded-xl px-4 py-3 text-sm transition-colors ${href === "/admin/finance" ? "bg-white/15 font-semibold text-[#f4e5b5]" : "text-[#b9cbbf] hover:bg-white/10"}`}><Icon size={17}/>{label}</a>)}</nav>
    </aside>
    <div className="min-w-0 flex-1">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e5e9e0] bg-white px-5 py-4 sm:px-9">
        <div><p className="text-xl font-semibold">{w.title}</p><p className="mt-1 text-xs text-[#89958b]">{w.subtitle}</p></div>
        <div className="flex items-center gap-3"><div className="inline-flex rounded-xl border border-[#e2e7dd] p-1" aria-label="Language">{(["ar","fr","en"] as const).map(lang => <button key={lang} type="button" onClick={() => setLocale(lang)} aria-pressed={locale === lang} className={`rounded-lg px-3 py-2 text-xs font-semibold ${locale === lang ? "bg-[#173729] text-white" : "text-[#7a887d]"}`}>{lang === "ar" ? "العربية" : lang.toUpperCase()}</button>)}</div><span className="hidden rounded-full bg-[#edf2ea] px-3 py-2 text-xs text-[#37604b] sm:inline">{w.access}</span></div>
      </header>
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-7 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[11px] font-semibold text-[#b3955d]">{w.admin}</p><h1 className="mt-1 text-2xl font-semibold">{w.title}</h1></div><label className="text-xs font-medium text-[#6e8073]">{w.school}<select style={{...field,minWidth:210}} value={school} onChange={e => {setSchool(e.target.value as School);setData(null);setError("");setPersonId("");setKind("payroll");setStatus("due");}}><option value="otrojah">Otrojah · أترجة</option><option value="ahl-alquran">Ahl Al-Quran · أهل القرآن</option></select></label></div>
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {!data && !error && <p className="p-5 text-sm text-[#7b887e]">{w.loading}</p>}
        {data && <>
          <div className="flex flex-wrap items-end justify-between gap-3"><div className="flex flex-wrap gap-3">{summary.map(item => <div key={item.label} className="min-w-[190px] flex-1 rounded-[19px] border border-[#e4e8e0] bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-3"><span className="text-xs text-[#859188]">{item.label}</span><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{background:item.tone,color:item.color}}><item.icon size={18}/></span></div><p className="mt-4 text-2xl font-semibold" dir="ltr">{money(item.value)}</p></div>)}</div><div className="flex items-end gap-2"><label className="text-xs text-[#718076]">{w.month}<input type="month" style={{...field,width:175}} value={periodFilter} onChange={e=>setPeriodFilter(e.target.value)}/></label><button type="button" className="rounded-xl border border-[#dce4da] bg-white px-4 py-3 text-xs font-semibold text-[#2d6148]" onClick={()=>setPeriodFilter("")}>{w.all}</button></div></div>
          {overdue.length > 0 && <section style={panel} role="alert" aria-live="polite"><h2 className="mb-3 text-lg font-semibold text-[#9c4d38]">{extra.overdue} ({overdue.length}) · {reminderCount} rappels actifs</h2><div className="space-y-2">{overdue.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#edd5c9] bg-[#fff9f4] p-3 text-sm"><span>{personName((r.school === "otrojah" ? r.otrojahStaffId : r.aqTeacherId) ?? 0,"teacher")} — {r.period} — {money(r.amount)} — {extra.warning}</span><button type="button" disabled={busy} onClick={() => settlePayroll(r.id)} className="rounded-lg bg-[#173f2d] px-3 py-2 text-xs text-white disabled:opacity-50">{extra.settle}</button></div>)}</div></section>}
          <section style={panel}><div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8f1e8] text-[#386e50]"><Plus size={19}/></span><h2 className="text-lg font-semibold">{w.new}</h2></div>
            <form onSubmit={save} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <label className="text-xs font-medium">{w.type}<select style={field} value={kind} onChange={e=>{const next=e.target.value as "tuition"|"payroll";setKind(next);setPersonId("");setStatus(next==="tuition"?"pending":"due");}}><option value="payroll">{w.payroll}</option>{school==="ahl-alquran"&&<option value="tuition">{w.tuition}</option>}</select></label>
              <label className="text-xs font-medium">{kind==="tuition"?w.student:w.teacher}<select required style={field} value={personId} onChange={e=>setPersonId(e.target.value)}><option value="">{w.choose}</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <label className="text-xs font-medium">{w.amount}<input required type="number" min="0.01" step="0.01" style={field} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
              {kind==="tuition"?<><label className="text-xs font-medium">{w.due}<input required type="date" style={field} value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label><label className="text-xs font-medium">{w.receipt}<input required maxLength={60} style={field} value={receiptNo} onChange={e=>setReceiptNo(e.target.value)}/></label></>:<label className="text-xs font-medium">{w.period}<input required type="month" style={field} value={period} onChange={e=>setPeriod(e.target.value)}/></label>}
              <label className="text-xs font-medium">{w.status}<select style={field} value={status} onChange={e=>setStatus(e.target.value)}>{kind==="tuition"?<><option value="pending">{w.pendingStatus}</option><option value="paid">{w.paid}</option></>:<><option value="due">{w.dueStatus}</option><option value="paid">{w.paidOut}</option></>}</select></label>
              <label className="text-xs font-medium">{w.method}<input maxLength={80} style={field} value={method} onChange={e=>setMethod(e.target.value)}/></label>
              <label className="text-xs font-medium">{w.notes}<input maxLength={500} style={field} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
              <div className="flex items-end"><button disabled={busy||!people.length} type="submit" className="w-full rounded-xl bg-[#173f2d] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?w.saving:w.save}</button></div>
            </form><p className="mt-5 text-xs text-[#8a958c]">{w.hint}</p>
          </section>
          {school==="ahl-alquran"&&<section style={panel}><h2 className="mb-5 text-lg font-semibold">{w.tuitionHistory}</h2><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-start text-sm"><thead className="border-b border-[#e4e8e0] text-xs text-[#829087]"><tr>{[w.receipt,w.student,w.due,w.amount,w.status,w.document].map(h=><th key={h} className="px-3 py-3 text-start font-medium">{h}</th>)}</tr></thead><tbody>{filteredTuition.map(r=><tr key={r.id} className="border-b border-[#edf0e9] last:border-0"><td className="px-3 py-4 font-medium">{r.receiptNo}</td><td className="px-3 py-4">{personName(r.studentId,"student")}</td><td className="px-3 py-4" dir="ltr">{r.dueDate}</td><td className="px-3 py-4 font-semibold" dir="ltr">{money(r.amount)}</td><td className="px-3 py-4"><span className={`rounded-full px-3 py-1 text-xs ${r.status==="paid"?"bg-[#e6f1e8] text-[#356a4c]":"bg-[#f8efda] text-[#9a793c]"}`}>{statusLabel(r.status)}</span></td><td className="px-3 py-4"><button type="button" className="inline-flex items-center gap-2 rounded-lg border border-[#e0e6dd] px-3 py-2 text-xs text-[#356a4c]" onClick={()=>printReceipt(r)}><Printer size={14}/>{w.print}</button></td></tr>)}</tbody></table>{!filteredTuition.length&&<p className="p-5 text-center text-sm text-[#8a958c]">{w.empty}</p>}</div></section>}
          <section style={panel}><h2 className="mb-5 text-lg font-semibold">{w.payrollHistory}</h2><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-start text-sm"><thead className="border-b border-[#e4e8e0] text-xs text-[#829087]"><tr>{[w.teacher,w.period,w.amount,w.status,w.paymentDate].map(h=><th key={h} className="px-3 py-3 text-start font-medium">{h}</th>)}</tr></thead><tbody>{filteredPayroll.map(r=><tr key={r.id} className="border-b border-[#edf0e9] last:border-0"><td className="px-3 py-4 font-medium">{personName((r.school==="otrojah"?r.otrojahStaffId:r.aqTeacherId)??0,"teacher")}</td><td className="px-3 py-4" dir="ltr">{r.period}</td><td className="px-3 py-4 font-semibold" dir="ltr">{money(r.amount)}</td><td className="px-3 py-4"><span className={`rounded-full px-3 py-1 text-xs ${r.status==="paid"?"bg-[#e6f1e8] text-[#356a4c]":"bg-[#f8efda] text-[#9a793c]"}`}>{statusLabel(r.status)}</span></td><td className="px-3 py-4" dir="ltr">{r.paidAt??"—"}</td></tr>)}</tbody></table>{!filteredPayroll.length&&<p className="p-5 text-center text-sm text-[#8a958c]">{w.empty}</p>}</div></section>
        </>}
      </main>
    </div>
  </div>;
}
