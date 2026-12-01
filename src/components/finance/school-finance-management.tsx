"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { Ban, Check, CreditCard, GraduationCap, Pencil, Plus, Printer, RotateCcw, Undo2, Wallet, Users, Coins } from "lucide-react";
import { FINANCE_STATUS, isSettled, type FinanceKind } from "@/lib/finance-entry";
import { CANCELLED_STATUS, isCancelled, MIN_CANCEL_REASON } from "@/lib/finance-cancellation";
import { buildMonthlyFinanceReport, monthLabel } from "@/lib/finance-report";
import { FinanceEntryDialog, type EditableEntry } from "./finance-entry-dialog";
import { FinanceDocuments } from "./finance-documents";

type School = "otrojah" | "ahl-alquran";
type Person = { id: number; name: string };
type Cancellation = { cancelledAt?: string | null; cancelledBy?: number | null; cancelReason?: string | null; statusBeforeCancel?: string | null };
type Tuition = { id: number; studentId: number; amount: number; dueDate: string; status: string; paidAt: string | null; method: string | null; receiptNo: string; notes: string | null } & Cancellation;
type Payroll = { id: number; school: School; otrojahStaffId: number | null; aqTeacherId: number | null; period: string; amount: number; status: string; paidAt: string | null; method: string | null; notes: string | null } & Cancellation;
type Expense = { id:number; amount:number; category:string; vendor:string; date:string; notes?:string | null; status?:string; settledAt?:string | null } & Cancellation;
type OtherIncome = { id:number; category:string; source:string; date:string; amount:number; method:string|null; reference:string|null; notes:string|null; status?:string; settledAt?:string|null };
type Data = { school: School; tuition: Tuition[]; payroll: Payroll[]; teachers: Person[]; students: Person[]; expenses: Expense[]; otherIncome: OtherIncome[]; migrationPending?: boolean; migration?: { code: string; message: string } | null };
const money = (n: number) => (n / 100).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString("en-CA");
const field: React.CSSProperties = { width: "100%", padding: "11px 13px", border: "1px solid #e0e6dc", borderRadius: 11, background: "#fff", color: "#193a2b", marginTop: 7, outlineColor: "#326b4e" };
const panel: React.CSSProperties = { border: "1px solid #e4e8e0", padding: 24, borderRadius: 20, background: "#fff", boxShadow: "0 8px 30px rgba(26,55,39,.035)" };
const words = {
  fr: { title:"Gestion financière", subtitle:"Paiements, rémunérations et suivi financier", school:"École", month:"Filtrer par mois", all:"Tout afficher", received:"Frais reçus", pending:"Frais en attente", paidSalary:"Salaires versés", dueSalary:"Salaires dus", new:"Nouvel enregistrement", type:"Type", payroll:"Rémunération enseignant", tuition:"Frais de scolarité", teacher:"Enseignant", student:"Élève", choose:"Choisir", amount:"Montant", due:"Échéance", receipt:"Référence du reçu", period:"Période", status:"Statut", pendingStatus:"En attente", paid:"Payé", dueStatus:"À verser", paidOut:"Versé", method:"Mode de paiement", notes:"Notes", save:"Enregistrer", saving:"Enregistrement…", tuitionHistory:"Historique des frais de scolarité", payrollHistory:"Historique des rémunérations", document:"Document", print:"Imprimer", paymentDate:"Date de versement", empty:"Aucun enregistrement", loading:"Chargement…", hint:"Un enregistrement est créé avec son statut actuel. La modification ultérieure du statut n'est pas encore disponible.", admin:"Administration", overview:"Vue d'ensemble", finance:"Finances", dashboard:"Tableau de bord", access:"Accès administrateur", validation:"Choisissez une personne et un montant positif.", receiptValidation:"Référence de reçu : 4 à 60 caractères (lettres, chiffres, _ ou -).", popup:"Autorisez les fenêtres contextuelles pour imprimer le reçu.", unpaid:"Non payé", missing:"Non renseigné",
      // V5-6.34 — confirmer, rouvrir, corriger
      actions:"Action", edit:"Modifier", markPaid:"Marquer payé", markPaidOut:"Marquer versé", markReceived:"Marquer reçu",
      reopen:"Rouvrir", pendingIncome:"Recettes en attente", dueExpenses:"Dépenses à payer", awaiting:"En attente",
      editTitle:"Modifier l’enregistrement", cancel:"Annuler", settlementDate:"Date du règlement",
      editFailed:"Modification impossible : vérifiez le montant et les dates.",
      receivedLabel:"Reçu", toPay:"À payer",
      docAttach:"Joindre", docTitle:"Justificatifs", docEmpty:"Aucune preuve jointe pour cette écriture.",
      docAdd:"Joindre un fichier", docBusy:"Envoi…", docRemove:"Retirer", docClose:"Fermer",
      docLimit:"PDF, JPEG, PNG, WebP ou HEIC — 5 Mo au maximum, 8 fichiers par écriture.",
      docTooBig:"Fichier trop lourd : 5 Mo au maximum.", docFailed:"Action impossible sur ce justificatif.",
      docColumn:"Preuve",
      migrationTitle:"Migration 0015 non appliquée",
      migrationBody:"Cette base ne connaît pas encore le statut des dépenses et des autres recettes. Les montants restent visibles et les corrections sont bloquées, le temps d'appliquer la migration. Sur le poste du serveur : python install_v5_6_36.py --project \"…\" --verify puis --repair.",
      settledNotice:"Cette écriture est déjà validée. En tant qu’administrateur, vous pouvez tout corriger — montant, dates, personne — et faire revenir le statut à « en attente » si la validation était une erreur. Le changement est journalisé.",
      hint2:"Un enregistrement peut être confirmé (« payé », « reçu ») dès que l’argent arrive, rouvert s’il s’agissait d’une erreur, ou corrigé. En tant qu’administrateur, vous pouvez modifier toute écriture de l’école, même déjà validée — et chaque changement est journalisé." },
  en: { title:"Financial management", subtitle:"Payments, payroll and financial tracking", school:"School", month:"Filter by month", all:"Show all", received:"Tuition received", pending:"Tuition pending", paidSalary:"Payroll paid", dueSalary:"Payroll due", new:"New entry", type:"Type", payroll:"Teacher payroll", tuition:"Tuition fees", teacher:"Teacher", student:"Student", choose:"Select", amount:"Amount", due:"Due date", receipt:"Receipt reference", period:"Period", status:"Status", pendingStatus:"Pending", paid:"Paid", dueStatus:"Due", paidOut:"Paid", method:"Payment method", notes:"Notes", save:"Save entry", saving:"Saving…", tuitionHistory:"Tuition history", payrollHistory:"Payroll history", document:"Document", print:"Print", paymentDate:"Payment date", empty:"No entries yet", loading:"Loading…", hint:"Entries are saved with their current status. Editing the status later is not yet available.", admin:"Administration", overview:"Overview", finance:"Finance", dashboard:"Dashboard", access:"Administrator access", validation:"Select a person and a positive amount.", receiptValidation:"Receipt reference: 4–60 letters, numbers, _ or -.", popup:"Allow pop-up windows to print the receipt.", unpaid:"Unpaid", missing:"Not specified",
      actions:"Action", edit:"Edit", markPaid:"Mark paid", markPaidOut:"Mark paid out", markReceived:"Mark received",
      reopen:"Reopen", pendingIncome:"Income pending", dueExpenses:"Expenses to pay", awaiting:"Pending",
      editTitle:"Edit entry", cancel:"Cancel", settlementDate:"Settlement date",
      receivedLabel:"Received", toPay:"To pay",
      docAttach:"Attach", docTitle:"Proof documents", docEmpty:"No proof attached to this entry yet.",
      docAdd:"Attach a file", docBusy:"Uploading…", docRemove:"Remove", docClose:"Close",
      docLimit:"PDF, JPEG, PNG, WebP or HEIC — 5 MB max, 8 files per entry.",
      docTooBig:"File too large: 5 MB max.", docFailed:"This document action failed.",
      docColumn:"Proof",
      migrationTitle:"Migration 0015 not applied",
      migrationBody:"This database does not know the status of expenses and other income yet. Amounts stay visible and corrections are blocked until the migration is applied. On the server machine: python install_v5_6_36.py --project \"…\" --verify then --repair.",
      settledNotice:"This entry is already settled. As an administrator you may correct anything — amount, dates, person — and set the status back to “pending” if the validation was a mistake. The change is logged.",
      editFailed:"Unable to save: check the amount and the dates.",
      hint2:"An entry can be confirmed (“paid”, “received”) as soon as the money moves, reopened if it was a mistake, or corrected. As an administrator you may edit any entry of the school, even an already settled one — every change is logged." },
  ar: { title:"الشؤون المالية", subtitle:"المدفوعات ورواتب المعلمين والمتابعة المالية", school:"المدرسة", month:"تصفية حسب الشهر", all:"عرض الكل", received:"الرسوم المحصلة", pending:"الرسوم المعلقة", paidSalary:"الرواتب المدفوعة", dueSalary:"الرواتب المستحقة", new:"إضافة سجل جديد", type:"النوع", payroll:"راتب معلم", tuition:"الرسوم الدراسية", teacher:"المعلم", student:"الطالب", choose:"اختر", amount:"المبلغ", due:"تاريخ الاستحقاق", receipt:"رقم الإيصال", period:"الفترة", status:"الحالة", pendingStatus:"قيد الانتظار", paid:"مدفوع", dueStatus:"مستحق", paidOut:"تم الدفع", method:"طريقة الدفع", notes:"ملاحظات", save:"حفظ السجل", saving:"جارٍ الحفظ…", tuitionHistory:"سجل الرسوم الدراسية", payrollHistory:"سجل رواتب المعلمين", document:"المستند", print:"طباعة", paymentDate:"تاريخ الدفع", empty:"لا توجد سجلات", loading:"جارٍ التحميل…", hint:"يُحفظ السجل بحالته الحالية. تعديل الحالة لاحقًا غير متاح بعد.", admin:"الإدارة", overview:"نظرة عامة", finance:"الشؤون المالية", dashboard:"لوحة التحكم", access:"للمسؤولين فقط", validation:"اختر شخصًا ومبلغًا موجبًا.", receiptValidation:"رقم الإيصال: من 4 إلى 60 حرفًا أو رقمًا أو _ أو -.", popup:"اسمح بالنوافذ المنبثقة لطباعة الإيصال.", unpaid:"غير مدفوع", missing:"غير محدد",
      actions:"إجراء", edit:"تعديل", markPaid:"تسجيل الدفع", markPaidOut:"تسجيل الصرف", markReceived:"تسجيل الاستلام",
      reopen:"إعادة الفتح", pendingIncome:"إيرادات معلقة", dueExpenses:"مصروفات غير مدفوعة", awaiting:"قيد الانتظار",
      editTitle:"تعديل السجل", cancel:"إلغاء", settlementDate:"تاريخ التسوية",
      receivedLabel:"مستلم", toPay:"مستحق الدفع",
      docAttach:"إرفاق", docTitle:"المستندات الثبوتية", docEmpty:"لا يوجد مستند مرفق بهذا السجل.",
      docAdd:"إرفاق ملف", docBusy:"جارٍ الإرسال…", docRemove:"حذف", docClose:"إغلاق",
      docLimit:"PDF أو JPEG أو PNG أو WebP أو HEIC — 5 ميغابايت كحد أقصى، 8 ملفات لكل سجل.",
      docTooBig:"الملف كبير جدًا: 5 ميغابايت كحد أقصى.", docFailed:"تعذر تنفيذ الإجراء على المستند.",
      docColumn:"المستند",
      migrationTitle:"الترقية 0015 غير مطبقة",
      migrationBody:"هذه القاعدة لا تعرف بعد حالة المصروفات والإيرادات الأخرى. المبالغ تبقى ظاهرة والتعديلات موقوفة إلى حين تطبيق الترقية. على جهاز الخادم: python install_v5_6_36.py --project \"…\" --verify ثم --repair.",
      settledNotice:"هذا السجل مُسوّى بالفعل. بصفتك مسؤولًا يمكنك تصحيح كل شيء — المبلغ والتواريخ والشخص — وإعادة الحالة إلى «قيد الانتظار» إذا كان التسجيل خطأً. يُسجَّل التغيير.",
      editFailed:"تعذر الحفظ: تحقق من المبلغ والتواريخ.",
      hint2:"يمكن تأكيد السجل («مدفوع»، «مستلم») عند حركة المال، أو إعادة فتحه عند الخطأ، أو تصحيحه. بصفتك مسؤولًا يمكنك تعديل أي سجل في المدرسة، حتى بعد تسويته — وكل تغيير يُسجَّل." }
} as const;

export function SchoolFinanceManagement({ fixedSchool }: { fixedSchool: "otrojah" | "ahl-alquran" }) {
  const { locale, dir } = useI18n();
  const w = words[locale];
  const school: School = fixedSchool;
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<"tuition" | "payroll" | "expense" | "income">("payroll");
  const [incomeCategory, setIncomeCategory] = useState("Donation");
  const [incomeSource, setIncomeSource] = useState("");
  const [incomeDate, setIncomeDate] = useState(today());
  const [incomeReference, setIncomeReference] = useState("");
  const [expenseCategory, setExpenseCategory] = useState("");
  const [expenseVendor, setExpenseVendor] = useState("");
  const [expenseDate, setExpenseDate] = useState(today());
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
  /** V5-6.34 — l'écriture en cours de correction, ou `null`. */
  const [editing, setEditing] = useState<EditableEntry | null>(null);
  const [rowBusy, setRowBusy] = useState<number | null>(null);
  /**
   * V5-6.39 — l'écriture en cours d'annulation, et le motif qu'on est en train
   * d'écrire. L'annulation demande un motif : un bouton qui s'exécute sans
   * explication produirait des lignes annulées sans mémoire.
   */
  const [cancelling, setCancelling] = useState<EditableEntry | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const cancelUi = locale === "fr"
    ? { cancelEntry: "Annuler l’écriture", restoreEntry: "Rétablir", cancelled: "Annulée", cancelTitle: "Annuler cette écriture", cancelHint: "L’écriture n’est pas supprimée : elle reste visible, avec son motif, son auteur et sa date, et cesse de compter dans les totaux. Ses justificatifs restent attachés.", cancelReason: `Motif de l’annulation (${MIN_CANCEL_REASON} caractères au moins)`, cancelConfirm: "Confirmer l’annulation", cancelBusy: "Annulation…", restoreBusy: "Rétablissement…", cancelledBadge: "annulée", cancelFailed: "L’annulation a été refusée." }
    : locale === "ar"
    ? { cancelEntry: "إلغاء القيد", restoreEntry: "استعادة", cancelled: "ملغى", cancelTitle: "إلغاء هذا القيد", cancelHint: "لا يُحذف القيد: يبقى ظاهرًا مع سببه وصاحبه وتاريخه، ويتوقف عن الدخول في المجاميع. وتبقى مستنداته مرتبطة به.", cancelReason: `سبب الإلغاء (${MIN_CANCEL_REASON} أحرف على الأقل)`, cancelConfirm: "تأكيد الإلغاء", cancelBusy: "جارٍ الإلغاء…", restoreBusy: "جارٍ الاستعادة…", cancelledBadge: "ملغى", cancelFailed: "رُفض الإلغاء." }
    : { cancelEntry: "Cancel entry", restoreEntry: "Restore", cancelled: "Cancelled", cancelTitle: "Cancel this entry", cancelHint: "The entry is not deleted: it stays visible with its reason, author and date, and stops counting in totals. Its proofs stay attached.", cancelReason: `Reason for cancelling (${MIN_CANCEL_REASON} characters minimum)`, cancelConfirm: "Confirm cancellation", cancelBusy: "Cancelling…", restoreBusy: "Restoring…", cancelledBadge: "cancelled", cancelFailed: "The cancellation was refused." };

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

  const people = kind === "tuition" ? data?.students ?? [] : kind === "payroll" ? data?.teachers ?? [] : [];
  const filteredOtherIncome = useMemo(() => (data?.otherIncome ?? []).filter(r => !periodFilter || r.date.startsWith(periodFilter)), [data, periodFilter]);
  // V5-6.34 : une recette « en attente » n'est pas de l'argent encaissé, une
  // dépense « à payer » n'est pas de l'argent sorti. Les totaux le disent.
  // V5-6.39 — Une écriture annulée ne compte dans aucun total. Elle reste
  // affichée dans les historiques : on ne retire pas une ligne, on la neutralise.
  const otherIncomeAll = filteredOtherIncome.filter(r => !isCancelled(r.status)).reduce((sum,r) => sum + r.amount, 0);
  const otherIncomeTotal = filteredOtherIncome.filter(r => (r.status ?? "received") === "received").reduce((sum,r) => sum + r.amount, 0);
  const pendingIncome = otherIncomeAll - otherIncomeTotal;
  const filteredExpenses = useMemo(() => (data?.expenses ?? []).filter(r => !periodFilter || r.date.startsWith(periodFilter)), [data, periodFilter]);
  const expenseByCategory = useMemo(() => { const totals = new Map<string, number>(); for (const r of filteredExpenses.filter(r => (r.status ?? "paid") === "paid")) totals.set(r.category || "Autre", (totals.get(r.category || "Autre") ?? 0) + r.amount); for (const r of (data?.payroll ?? []).filter(r => r.status === "paid" && (!periodFilter || (r.paidAt ?? "").startsWith(periodFilter)))) totals.set("Salaires des enseignants", (totals.get("Salaires des enseignants") ?? 0) + r.amount); return [...totals.entries()].sort((a,b) => b[1]-a[1]); }, [filteredExpenses, data, periodFilter]);
  const filteredPayroll = useMemo(() => (data?.payroll ?? []).filter(r => !periodFilter || r.period === periodFilter), [data, periodFilter]);
  const filteredTuition = useMemo(() => (data?.tuition ?? []).filter(r => !periodFilter || r.dueDate.startsWith(periodFilter)), [data, periodFilter]);
  const paid = filteredTuition.filter(r => r.status === "paid").reduce((sum, r) => sum + r.amount, 0);
  const pending = filteredTuition.filter(r => !isCancelled(r.status) && r.status !== "paid").reduce((sum, r) => sum + r.amount, 0);
  const salariesPaid = (data?.payroll ?? []).filter(r => r.status === "paid" && (!periodFilter || (r.paidAt ?? "").startsWith(periodFilter))).reduce((sum, r) => sum + r.amount, 0);
  const salariesDue = filteredPayroll.filter(r => !isCancelled(r.status) && r.status !== "paid").reduce((sum, r) => sum + r.amount, 0);
  const ordinaryExpenses = filteredExpenses.filter(r => (r.status ?? "paid") === "paid").reduce((sum,r) => sum + r.amount, 0);
  const dueExpenses = filteredExpenses.filter(r => !isCancelled(r.status) && (r.status ?? "paid") !== "paid").reduce((sum,r) => sum + r.amount, 0);
  const expensesPaid = ordinaryExpenses + salariesPaid;
  const overdue = filteredPayroll.filter(r => !isCancelled(r.status) && r.status !== "paid" && r.period < today().slice(0,7));
  const personName = (id: number, type: "student" | "teacher") => (type === "student" ? data?.students : data?.teachers)?.find(p => p.id === id)?.name ?? `#${id}`;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cents = Math.round(Number(amount) * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0 || ((kind === "tuition" || kind === "payroll") && !personId)) { setError(w.validation); return; }
    if (kind === "income" && (!incomeSource.trim() || !incomeDate)) { setError("Renseignez la provenance et la date de la recette."); return; }
    if (kind === "expense" && (!expenseCategory.trim() || !expenseVendor.trim() || !expenseDate || !notes.trim())) { setError(locale === "fr" ? "Renseignez la nature, le fournisseur, la date et la description de la dépense." : locale === "ar" ? "أدخل نوع المصروف والمورد والتاريخ والوصف." : "Provide expense category, vendor, date and description."); return; }
    if (kind === "tuition" && !/^[a-zA-Z0-9_-]{4,60}$/.test(receiptNo)) { setError(w.receiptValidation); return; }
    setBusy(true); setError("");
    try {
      const body = kind === "income"
        ? { kind, category: incomeCategory, source: incomeSource.trim(), date: incomeDate, amount: cents, method, reference: incomeReference.trim(), notes, status, settledAt: status === "received" ? incomeDate : null }
        : kind === "expense"
        ? { kind, category: expenseCategory.trim(), vendor: expenseVendor.trim(), date: expenseDate, amount: cents, notes: notes.trim(), status, settledAt: status === "paid" ? expenseDate : null }
        : kind === "tuition"
        ? { kind, studentId: Number(personId), amount: cents, dueDate, receiptNo, status, paidAt: status === "paid" ? today() : null, method, notes }
        : { kind, teacherId: Number(personId), amount: cents, period, status, paidAt: status === "paid" ? today() : null, method, notes };
      const response = await fetch(`/api/admin/finance?school=${school}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Enregistrement refusé");
      setAmount(""); setNotes(""); setReceiptNo(""); setPersonId(""); setExpenseVendor(""); setIncomeSource(""); setIncomeReference("");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Erreur de sauvegarde"); }
    finally { setBusy(false); }
  }

  function printReceipt(r: Tuition) {
    const content = `${w.tuition}\n${w.school}: Ahl Al-Quran\n${w.receipt}: ${r.receiptNo}\n${w.student}: ${personName(r.studentId, "student")}\n${w.amount}: ${money(r.amount)}\n${w.due}: ${r.dueDate}\n${w.status}: ${statusLabel(r.status)}\n${w.paymentDate}: ${r.paidAt ?? w.unpaid}\n${w.method}: ${r.method ?? w.missing}`;
    const popup = window.open("", "_blank", "noopener,noreferrer,width=650,height=750");
    if (!popup) { setError(w.popup); return; }
    const pre = popup.document.createElement("pre"); pre.textContent = content;
    pre.style.cssText = "font:16px/1.8 system-ui;white-space:pre-wrap;margin:40px";
    popup.document.title = `${w.receipt} ${r.receiptNo}`;
    popup.document.documentElement.dir = dir;
    popup.document.body.appendChild(pre);
    popup.focus(); popup.print();
  }

  const statusLabel = (value: string) => isCancelled(value) ? cancelUi.cancelled : value === "paid" ? w.paid : value === "due" ? w.dueStatus : value === "pending" ? w.pendingStatus : value === "received" ? w.receivedLabel : value;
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
  /**
   * V5-6.34 — Confirmer ou rouvrir une écriture, depuis sa ligne.
   *
   * Le serveur vérifie le sens du changement (on ne « règle » qu'une ligne
   * ouverte) : un double clic ne réécrit donc pas deux fois la même écriture.
   */
  /**
   * V5-6.39 — Annuler ou rétablir, depuis la ligne.
   *
   * Le serveur décide : motif trop court, écriture déjà annulée, écriture non
   * annulée à rétablir — il répond 400/409 avec sa phrase, que l'écran affiche
   * telle quelle plutôt que d'inventer la sienne.
   */
  async function cancelOrRestore(entry: EditableEntry, op: "cancel" | "restore") {
    setRowBusy(entry.row.id); setError("");
    try {
      const response = await fetch(`/api/admin/finance?school=${school}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: entry.kind, op, id: entry.row.id, reason: op === "cancel" ? cancelReason : undefined }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || cancelUi.cancelFailed);
      setCancelling(null); setCancelReason("");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : cancelUi.cancelFailed); }
    finally { setRowBusy(null); }
  }

  async function changeStatus(entry: EditableEntry, op: "settle" | "reopen") {
    setRowBusy(entry.row.id); setError("");
    try {
      const response = await fetch(`/api/admin/finance?school=${school}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: entry.kind, op, id: entry.row.id, paidAt: today() }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Action refusée");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Action refusée"); }
    finally { setRowBusy(null); }
  }

  /** Les trois gestes d'une ligne : confirmer, rouvrir, corriger. */
  function actionsFor(entry: EditableEntry) {
    const kind: FinanceKind = entry.kind;
    const status = (entry.row as { status?: string }).status ?? FINANCE_STATUS[kind].settled;
    const settled = isSettled(kind, status);
    const cancelled = isCancelled(status);
    const label = kind === "income" ? w.markReceived : kind === "payroll" ? w.markPaidOut : w.markPaid;
    // V5-6.36 : sans la migration 0015, le serveur refuserait ces gestes — autant
    // ne pas les proposer et laisser le bandeau expliquer pourquoi.
    if (data?.migrationPending && (kind === "expense" || kind === "income")) {
      return <span className="text-[11px] text-[#9a793c]">{w.migrationTitle}</span>;
    }
    // V5-6.39 : une écriture annulée ne se corrige ni ne se règle — elle se
    // rétablit d'abord. Proposer « Modifier » sur une ligne annulée laisserait
    // croire qu'on peut la faire repartir sans le dire.
    if (cancelled) {
      return <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={rowBusy === entry.row.id} onClick={() => void cancelOrRestore(entry, "restore")} className="inline-flex items-center gap-1 rounded-lg border border-[#d8dfd4] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#356a4c] disabled:opacity-50"><Undo2 size={12}/>{rowBusy === entry.row.id ? cancelUi.restoreBusy : cancelUi.restoreEntry}</button>
      </div>;
    }
    return <div className="flex flex-wrap items-center gap-1.5">
      {/* V5-6.35 : la correction vient en premier — elle reste possible sur une
          écriture déjà validée, c'est le cas où l'on en a le plus besoin. */}
      <button type="button" disabled={rowBusy === entry.row.id} onClick={() => setEditing(entry)} className="inline-flex items-center gap-1 rounded-lg border border-[#e0e6dd] px-2.5 py-1.5 text-[11px] font-semibold text-[#356a4c] disabled:opacity-50"><Pencil size={12}/>{w.edit}</button>
      {!settled && <button type="button" disabled={rowBusy === entry.row.id} onClick={() => void changeStatus(entry, "settle")} className="inline-flex items-center gap-1 rounded-lg bg-[#173f2d] px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"><Check size={12}/>{label}</button>}
      {settled && <button type="button" disabled={rowBusy === entry.row.id} onClick={() => void changeStatus(entry, "reopen")} className="inline-flex items-center gap-1 rounded-lg border border-[#e0e6dd] px-2.5 py-1.5 text-[11px] font-semibold text-[#8a5a12] disabled:opacity-50"><RotateCcw size={12}/>{w.reopen}</button>}
      <button type="button" disabled={rowBusy === entry.row.id} onClick={() => { setCancelling(entry); setCancelReason(""); }} className="inline-flex items-center gap-1 rounded-lg border border-[#e7d8d4] px-2.5 py-1.5 text-[11px] font-semibold text-[#9c5b48] disabled:opacity-50"><Ban size={12}/>{cancelUi.cancelEntry}</button>
    </div>;
  }

  /** V5-6.37 — le bouton « preuve » d'une écriture, avec ses libellés. */
  function documentsFor(kind: FinanceKind, entryId: number) {
    return <FinanceDocuments
      school={school}
      kind={kind}
      entryId={entryId}
      labels={{
        attach: w.docAttach, title: w.docTitle, empty: w.docEmpty, add: w.docAdd,
        uploading: w.docBusy, remove: w.docRemove, close: w.docClose, limit: w.docLimit,
        tooBig: w.docTooBig, failed: w.docFailed,
      }}
    />;
  }

  /**
   * V5-6.41 — Le rapport financier du mois, imprimable.
   *
   * Il est calculé par `buildMonthlyFinanceReport` — la même fonction que le CSV
   * et que les tests — à partir des données déjà chargées à l'écran. Aucun
   * second calcul, donc aucune divergence possible entre ce qu'on voit et ce
   * qu'on imprime.
   */
  function printMonthlyReport() {
    if (!data) return;
    const month = periodFilter || today().slice(0, 7);
    const report = buildMonthlyFinanceReport({
      month,
      tuition: data.tuition.map((row) => ({ amount: row.amount, status: row.status, settledAt: row.paidAt, date: row.dueDate })),
      payroll: data.payroll.map((row) => ({ amount: row.amount, status: row.status, settledAt: row.paidAt, period: row.period })),
      expenses: data.expenses.map((row) => ({ amount: row.amount, status: row.status, settledAt: row.settledAt, date: row.date })),
      income: data.otherIncome.map((row) => ({ amount: row.amount, status: row.status, settledAt: row.settledAt, date: row.date })),
    });
    const popup = window.open("", "_blank", "noopener,noreferrer,width=820,height=900");
    if (!popup) { setError(w.popup); return; }
    popup.document.title = `Rapport financier — ${monthLabel(month)}`;
    popup.document.documentElement.dir = dir;
    popup.document.body.style.cssText = "font:14px/1.7 system-ui;margin:36px;color:#173729";

    const heading = popup.document.createElement("h1");
    heading.textContent = `Rapport financier — ${monthLabel(month)}`;
    heading.style.cssText = "font-size:22px;margin:0 0 4px";
    popup.document.body.appendChild(heading);

    const school = popup.document.createElement("p");
    school.textContent = `${fixedSchool === "otrojah" ? "Otrojah" : "Ahl Al-Quran"} · édité le ${today()}`;
    school.style.cssText = "margin:0 0 20px;color:#5c6a61;font-size:12px";
    popup.document.body.appendChild(school);

    const table = popup.document.createElement("table");
    table.style.cssText = "width:100%;border-collapse:collapse;font-size:13px";
    const sections: [string, { label: string; amount: number; count: number }[]][] = [
      ["Entrées", report.received],
      ["À encaisser", report.receivable],
      ["Sorties", report.paid],
      ["À payer", report.payable],
      ["Annulé (ne compte pas)", report.cancelled],
    ];
    for (const [title, rows] of sections) {
      for (const row of rows) {
        if (!row.count) continue;
        const tr = popup.document.createElement("tr");
        const cells = [title, row.label, `${money(row.amount)} $`, String(row.count)];
        for (const [index, value] of cells.entries()) {
          const td = popup.document.createElement(index === 0 ? "th" : "td");
          td.textContent = value;
          td.style.cssText = index === 0
            ? "text-align:start;font-weight:600;color:#5c6a61;padding:6px 8px;width:150px;font-size:11px;text-transform:uppercase;letter-spacing:.08em"
            : `padding:6px 8px;text-align:${index === 1 ? "start" : "end"};${index === 2 ? "font-variant-numeric:tabular-nums" : ""}`;
          tr.appendChild(td);
        }
        table.appendChild(tr);
      }
    }
    popup.document.body.appendChild(table);

    const totals = popup.document.createElement("table");
    totals.style.cssText = "width:100%;border-collapse:collapse;margin-top:18px;font-size:14px";
    for (const [label, value] of [
      ["Encaissé", report.totals.received],
      ["À encaisser", report.totals.receivable],
      ["Réglé", report.totals.paid],
      ["À payer", report.totals.payable],
      ["Annulé", report.totals.cancelled],
      ["Solde du mois", report.totals.net],
    ] as const) {
      const tr = popup.document.createElement("tr");
      const th = popup.document.createElement("th");
      th.textContent = label;
      th.style.cssText = `text-align:start;padding:6px 8px;border-top:1px solid #dfe5dd;font-weight:${label === "Solde du mois" ? 700 : 500}`;
      const td = popup.document.createElement("td");
      td.textContent = `${money(value)} $`;
      td.style.cssText = `text-align:end;padding:6px 8px;border-top:1px solid #dfe5dd;font-variant-numeric:tabular-nums;font-weight:${label === "Solde du mois" ? 700 : 400}`;
      tr.append(th, td);
      totals.appendChild(tr);
    }
    popup.document.body.appendChild(totals);

    for (const notice of report.notices) {
      const p = popup.document.createElement("p");
      p.textContent = notice;
      p.style.cssText = "margin:12px 0 0;color:#6d7b71;font-size:12px";
      popup.document.body.appendChild(p);
    }

    const note = popup.document.createElement("p");
    note.textContent = "Une écriture annulée reste visible au dossier mais ne compte dans aucun total ; le solde est la différence entre ce qui est entré et ce qui est sorti, hors montants encore attendus.";
    note.style.cssText = "margin:18px 0 0;color:#8a958c;font-size:11px";
    popup.document.body.appendChild(note);

    popup.focus();
    popup.print();
  }

  const summary = [
    { label: locale === "fr" ? "Recettes totales encaissées" : locale === "ar" ? "إجمالي الإيرادات المحصلة" : "Total received income", value: paid + otherIncomeTotal, icon: CreditCard, tone: "#e8f1e8", color: "#386e50" },
    { label: locale === "fr" ? "Dons et autres recettes" : locale === "ar" ? "التبرعات والإيرادات الأخرى" : "Donations and other income", value: otherIncomeTotal, icon: Coins, tone: "#e8f1e8", color: "#386e50" },
    ...(school === "ahl-alquran" ? [
      { label: w.received, value: paid, icon: CreditCard, tone: "#e8f1e8", color: "#386e50" },
      { label: w.pending, value: pending, icon: Coins, tone: "#f6edda", color: "#b38a43" },
    ] : []),
    { label: w.paidSalary, value: salariesPaid, icon: GraduationCap, tone: "#e8f1e8", color: "#386e50" },
    { label: w.dueSalary, value: salariesDue, icon: Users, tone: "#f5e8e5", color: "#a46d57" },
    { label: w.pendingIncome, value: pendingIncome, icon: Coins, tone: "#f6edda", color: "#b38a43" },
    { label: w.dueExpenses, value: dueExpenses, icon: Wallet, tone: "#f5e8e5", color: "#a46d57" },
    { label: extra.spent, value: expensesPaid, icon: Wallet, tone:"#f5e8e5", color:"#a46d57" },
    { label: extra.net, value: paid + otherIncomeTotal - expensesPaid, icon: Coins, tone:"#e8f1e8", color:"#386e50" },
  ];
  return <section dir={dir} className="w-full min-w-0 bg-[#faf9f5] text-[#173729]">
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-7 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[11px] font-semibold text-[#b3955d]">{w.admin}</p><h1 className="mt-1 text-2xl font-semibold">{w.title}</h1></div><div className="flex flex-wrap items-center gap-2"><span className="rounded-lg border border-[#dce5d9] bg-white px-3 py-2 text-xs font-semibold">{school === "otrojah" ? "Otrojah · أترجة" : "Ahl Al-Quran · أهل القرآن"}</span>
          {/* V5-6.41 — le rapport du mois : imprimable, et téléchargeable en CSV. */}
          <button type="button" onClick={printMonthlyReport} disabled={!data} className="inline-flex items-center gap-2 rounded-lg bg-[#173f2d] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><Printer size={13}/>{locale === "fr" ? "Rapport du mois" : locale === "ar" ? "تقرير الشهر" : "Monthly report"}</button>
          <a href={`/api/admin/finance?school=${school}&export=monthly-report&month=${periodFilter || today().slice(0, 7)}`} className="inline-flex items-center gap-2 rounded-lg border border-[#dce5d9] bg-white px-3 py-2 text-xs font-semibold text-[#2d6148]">CSV</a>
        </div></div>
        {data?.migrationPending && (
          <div role="alert" className="rounded-xl border border-[#e6cfa1] bg-[#fdf7e9] p-4 text-sm text-[#6b5420]">
            <p className="font-semibold">{w.migrationTitle}</p>
            <p className="mt-1 leading-relaxed">{data.migration?.message ?? w.migrationBody}</p>
          </div>
        )}
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {!data && !error && <p className="p-5 text-sm text-[#7b887e]">{w.loading}</p>}
        {data && <>
          <div className="flex flex-wrap items-end justify-between gap-3"><div className="flex flex-wrap gap-3">{summary.map(item => <div key={item.label} className="min-w-[190px] flex-1 rounded-[19px] border border-[#e4e8e0] bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-3"><span className="text-xs text-[#859188]">{item.label}</span><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{background:item.tone,color:item.color}}><item.icon size={18}/></span></div><p className="mt-4 text-2xl font-semibold" dir="ltr">{money(item.value)}</p></div>)}</div><div className="flex items-end gap-2"><label className="text-xs text-[#718076]">{w.month}<input type="month" style={{...field,width:175}} value={periodFilter} onChange={e=>setPeriodFilter(e.target.value)}/></label><button type="button" className="rounded-xl border border-[#dce4da] bg-white px-4 py-3 text-xs font-semibold text-[#2d6148]" onClick={()=>setPeriodFilter("")}>{w.all}</button></div></div>
          {overdue.length > 0 && <section style={panel} role="alert" aria-live="polite"><h2 className="mb-3 text-lg font-semibold text-[#9c4d38]">{extra.overdue} ({overdue.length}) · {reminderCount} rappels actifs</h2><div className="space-y-2">{overdue.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#edd5c9] bg-[#fff9f4] p-3 text-sm"><span>{personName((r.school === "otrojah" ? r.otrojahStaffId : r.aqTeacherId) ?? 0,"teacher")} — {r.period} — {money(r.amount)} — {extra.warning}</span><button type="button" disabled={busy} onClick={() => settlePayroll(r.id)} className="rounded-lg bg-[#173f2d] px-3 py-2 text-xs text-white disabled:opacity-50">{extra.settle}</button></div>)}</div></section>}
          <section style={panel}><div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8f1e8] text-[#386e50]"><Plus size={19}/></span><h2 className="text-lg font-semibold">{w.new}</h2></div>
            <form onSubmit={save} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <label className="text-xs font-medium">{w.type}<select style={field} value={kind} onChange={e=>{const next=e.target.value as "tuition"|"payroll"|"expense"|"income";setKind(next);setPersonId("");setStatus(next==="tuition"?"pending":next==="payroll"?"due":next==="expense"?"paid":"received");}}><option value="payroll">{w.payroll}</option><option value="tuition">{w.tuition}</option><option value="income">{locale==="fr"?"Don / autre recette":locale==="ar"?"تبرع / إيراد آخر":"Donation / other income"}</option><option value="expense">{locale==="fr"?"Dépense":locale==="ar"?"مصروف":"Expense"}</option></select></label>
              {(kind==="tuition"||kind==="payroll")&&<label className="text-xs font-medium">{kind==="tuition"?w.student:w.teacher}<select required style={field} value={personId} onChange={e=>setPersonId(e.target.value)}><option value="">{w.choose}</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
              <label className="text-xs font-medium">{w.amount}<input required type="number" min="0.01" step="0.01" style={field} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
              {kind==="income"?<>
                <label className="text-xs font-medium">{locale==="fr"?"Nature de la recette":locale==="ar"?"نوع الإيراد":"Income category"}<select style={field} value={incomeCategory} onChange={e=>setIncomeCategory(e.target.value)}>{[["Donation","Don"],["Grant","Subvention"],["Event","Événement"],["Contribution","Contribution"],["Other","Autre"]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
                <label className="text-xs font-medium">{locale==="fr"?"Provenance / donateur":locale==="ar"?"المصدر / المتبرع":"Source / donor"}<input required maxLength={150} style={field} value={incomeSource} onChange={e=>setIncomeSource(e.target.value)}/></label>
                <label className="text-xs font-medium">{locale==="fr"?"Date d’encaissement":locale==="ar"?"تاريخ الاستلام":"Received date"}<input required type="date" style={field} value={incomeDate} onChange={e=>setIncomeDate(e.target.value)}/></label>
                <label className="text-xs font-medium">{locale==="fr"?"Référence (facultative)":"Reference (optional)"}<input maxLength={80} style={field} value={incomeReference} onChange={e=>setIncomeReference(e.target.value)}/></label>
              </>:kind==="expense"?<>
                <label className="text-xs font-medium">{locale==="fr"?"Nature de la dépense":locale==="ar"?"نوع المصروف":"Expense category"}<select required style={field} value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)}><option value="">{w.choose}</option>{["Loyer","Électricité","Matériel pédagogique","Fournitures","Entretien","Logiciels","Transport","Assurance","Autre"].map(c=><option key={c} value={c}>{c}</option>)}</select></label>
                <label className="text-xs font-medium">{locale==="fr"?"Fournisseur / bénéficiaire":locale==="ar"?"المورد / المستفيد":"Vendor / payee"}<input required maxLength={150} style={field} value={expenseVendor} onChange={e=>setExpenseVendor(e.target.value)}/></label>
                <label className="text-xs font-medium">{locale==="fr"?"Date de dépense":locale==="ar"?"تاريخ المصروف":"Expense date"}<input required type="date" style={field} value={expenseDate} onChange={e=>setExpenseDate(e.target.value)}/></label>
              </>:kind==="tuition"?<><label className="text-xs font-medium">{w.due}<input required type="date" style={field} value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label><label className="text-xs font-medium">{w.receipt}<input required maxLength={60} style={field} value={receiptNo} onChange={e=>setReceiptNo(e.target.value)}/></label></>:<label className="text-xs font-medium">{w.period}<input required type="month" style={field} value={period} onChange={e=>setPeriod(e.target.value)}/></label>}
              <label className="text-xs font-medium">{w.status}<select style={field} value={status} onChange={e=>setStatus(e.target.value)}>
                {kind==="tuition"&&<><option value="pending">{w.pendingStatus}</option><option value="paid">{w.paid}</option></>}
                {kind==="payroll"&&<><option value="due">{w.dueStatus}</option><option value="paid">{w.paidOut}</option></>}
                {kind==="expense"&&<><option value="due">{w.toPay}</option><option value="paid">{w.paid}</option></>}
                {kind==="income"&&<><option value="pending">{w.awaiting}</option><option value="received">{w.receivedLabel}</option></>}
              </select></label>
              {kind!=="expense"&&<label className="text-xs font-medium">{w.method}<input maxLength={80} style={field} value={method} onChange={e=>setMethod(e.target.value)}/></label>}
              <label className="text-xs font-medium">{w.notes}<input maxLength={500} style={field} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
              <div className="flex items-end"><button disabled={busy||((kind==="tuition"||kind==="payroll")&&!people.length)} type="submit" className="w-full rounded-xl bg-[#173f2d] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?w.saving:w.save}</button></div>
            </form><p className="mt-5 text-xs text-[#8a958c]">{w.hint2}</p>
          </section>
          {<section style={panel}><h2 className="mb-5 text-lg font-semibold">{w.tuitionHistory}</h2><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-start text-sm"><thead className="border-b border-[#e4e8e0] text-xs text-[#829087]"><tr>{[w.receipt,w.student,w.due,w.amount,w.status,w.docColumn,w.document,w.actions].map(h=><th key={h} className="px-3 py-3 text-start font-medium">{h}</th>)}</tr></thead><tbody>{filteredTuition.map(r=><tr key={r.id} className="border-b border-[#edf0e9] last:border-0"><td className="px-3 py-4 font-medium">{r.receiptNo}</td><td className="px-3 py-4">{personName(r.studentId,"student")}</td><td className="px-3 py-4" dir="ltr">{r.dueDate}</td><td className={`px-3 py-4 font-semibold ${isCancelled(r.status)?"line-through text-[#9a9f9a]":""}`} dir="ltr">{money(r.amount)}</td><td className="px-3 py-4"><span className={`rounded-full px-3 py-1 text-xs ${isCancelled(r.status)?"bg-[#efe9e3] text-[#8a7a70]":r.status==="paid"?"bg-[#e6f1e8] text-[#356a4c]":"bg-[#f8efda] text-[#9a793c]"}`}>{statusLabel(r.status)}</span></td><td className="px-3 py-4">{documentsFor("tuition", r.id)}</td><td className="px-3 py-4"><div className="flex flex-wrap items-center gap-2"><button type="button" className="inline-flex items-center gap-2 rounded-lg border border-[#e0e6dd] px-3 py-2 text-xs text-[#356a4c]" onClick={()=>printReceipt(r)}><Printer size={14}/>{w.print}</button>{actionsFor({kind:"tuition",row:r})}</div></td></tr>)}</tbody></table>{!filteredTuition.length&&<p className="p-5 text-center text-sm text-[#8a958c]">{w.empty}</p>}</div></section>}
          <section style={panel}>
            <h2 className="mb-4 text-lg font-semibold">{locale==="fr"?"Dépenses par nature":locale==="ar"?"المصروفات حسب النوع":"Expenses by category"}</h2>
            <div className="mb-5 flex flex-wrap gap-2">{expenseByCategory.map(([category,total])=><div key={category} className="rounded-xl border border-[#e4e8e0] bg-[#faf9f5] px-4 py-3 text-sm"><span className="font-medium">{category}</span><span className="ms-3" dir="ltr">{money(total)}</span></div>)}</div>
            <h3 className="mb-3 text-sm font-semibold">{locale==="fr"?"Historique détaillé des dépenses":locale==="ar"?"سجل المصروفات التفصيلي":"Detailed expense history"}</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="border-b border-[#e4e8e0] text-xs text-[#829087]">
                  <tr>{[locale==="fr"?"Date":"Date",locale==="fr"?"Nature":"Category",locale==="fr"?"Fournisseur":"Vendor",w.amount,w.status,w.notes,w.docColumn,w.actions].map(h=><th key={h} className="px-3 py-3 text-start font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {filteredPayroll.filter(r=>r.status==="paid"&&(!periodFilter||(r.paidAt??"").startsWith(periodFilter))).map(r=><tr key={`salary-${r.id}`} className="border-b border-[#edf0e9]">
                    <td className="px-3 py-3" dir="ltr">{r.paidAt??"—"}</td>
                    <td className="px-3 py-3 font-medium">Salaires des enseignants</td>
                    <td className="px-3 py-3">{personName((r.school==="otrojah"?r.otrojahStaffId:r.aqTeacherId)??0,"teacher")}</td>
                    <td className="px-3 py-3" dir="ltr">{money(r.amount)}</td>
                    <td className="px-3 py-3"><span className="rounded-full bg-[#e6f1e8] px-3 py-1 text-xs text-[#356a4c]">{w.paid}</span></td>
                    <td className="px-3 py-3">{r.period}</td>
                    <td className="px-3 py-3">{documentsFor("payroll", r.id)}</td>
                    {/* V5-6.37 : une paie versée est une dépense — elle se corrige donc
                        ici aussi. Le « — » laissé en 6.34 laissait croire le contraire. */}
                    <td className="px-3 py-3">{actionsFor({kind:"payroll",row:r})}</td>
                  </tr>)}
                  {filteredExpenses.map(r=>{
                    const settled = (r.status ?? "paid") === "paid";
                    const cancelled = isCancelled(r.status);
                    return <tr key={r.id} className="border-b border-[#edf0e9]">
                      <td className="px-3 py-3" dir="ltr">{r.date}</td>
                      <td className={`px-3 py-3 font-medium ${cancelled?"text-[#9a9f9a]":""}`}>{r.category}</td>
                      <td className={`px-3 py-3 ${cancelled?"text-[#9a9f9a]":""}`}>{r.vendor}</td>
                      <td className={`px-3 py-3 ${cancelled?"line-through text-[#9a9f9a]":""}`} dir="ltr">{money(r.amount)}</td>
                      <td className="px-3 py-3"><span className={`rounded-full px-3 py-1 text-xs ${cancelled?"bg-[#efe9e3] text-[#8a7a70]":settled?"bg-[#e6f1e8] text-[#356a4c]":"bg-[#f8efda] text-[#9a793c]"}`}>{cancelled?statusLabel(CANCELLED_STATUS):settled?w.paid:w.awaiting}</span></td>
                      <td className="px-3 py-3">{r.notes||"—"}</td>
                      <td className="px-3 py-3">{documentsFor("expense", r.id)}</td>
                      <td className="px-3 py-3">{actionsFor({kind:"expense",row:r})}</td>
                    </tr>;
                  })}
                </tbody>
              </table>
              {!filteredExpenses.length&&!salariesPaid&&<p className="p-4 text-sm text-[#8a958c]">{w.empty}</p>}
            </div>
          </section>
          <section style={panel}>
            <h2 className="mb-4 text-lg font-semibold">{locale==="fr"?"Historique des dons et autres recettes":locale==="ar"?"سجل التبرعات والإيرادات الأخرى":"Donations and other income"}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="border-b border-[#e4e8e0] text-xs text-[#829087]">
                  <tr>{[locale==="fr"?"Date":"Date",locale==="fr"?"Nature":"Category",locale==="fr"?"Provenance":"Source",w.amount,w.status,locale==="fr"?"Référence":"Reference",w.docColumn,w.actions].map(h=><th key={h} className="px-3 py-3 text-start font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {filteredOtherIncome.map(r=>{
                    const settled = (r.status ?? "received") === "received";
                    const cancelled = isCancelled(r.status);
                    return <tr key={r.id} className="border-b border-[#edf0e9]">
                      <td className="px-3 py-3" dir="ltr">{r.date}</td>
                      <td className={`px-3 py-3 ${cancelled?"text-[#9a9f9a]":""}`}>{r.category}</td>
                      <td className={`px-3 py-3 ${cancelled?"text-[#9a9f9a]":""}`}>{r.source}</td>
                      <td className={`px-3 py-3 ${cancelled?"line-through text-[#9a9f9a]":""}`} dir="ltr">{money(r.amount)}</td>
                      <td className="px-3 py-3"><span className={`rounded-full px-3 py-1 text-xs ${cancelled?"bg-[#efe9e3] text-[#8a7a70]":settled?"bg-[#e6f1e8] text-[#356a4c]":"bg-[#f8efda] text-[#9a793c]"}`}>{cancelled?statusLabel(CANCELLED_STATUS):settled?w.paid:w.awaiting}</span></td>
                      <td className="px-3 py-3">{r.reference??"—"}</td>
                      <td className="px-3 py-3">{documentsFor("income", r.id)}</td>
                      <td className="px-3 py-3">{actionsFor({kind:"income",row:r})}</td>
                    </tr>;
                  })}
                </tbody>
              </table>
              {!filteredOtherIncome.length&&<p className="p-3 text-sm">{w.empty}</p>}
            </div>
          </section>
          <section style={panel}><h2 className="mb-5 text-lg font-semibold">{w.payrollHistory}</h2><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-start text-sm"><thead className="border-b border-[#e4e8e0] text-xs text-[#829087]"><tr>{[w.teacher,w.period,w.amount,w.status,w.paymentDate,w.docColumn,w.actions].map(h=><th key={h} className="px-3 py-3 text-start font-medium">{h}</th>)}</tr></thead><tbody>{filteredPayroll.map(r=><tr key={r.id} className="border-b border-[#edf0e9] last:border-0"><td className="px-3 py-4 font-medium">{personName((r.school==="otrojah"?r.otrojahStaffId:r.aqTeacherId)??0,"teacher")}</td><td className="px-3 py-4" dir="ltr">{r.period}</td><td className={`px-3 py-4 font-semibold ${isCancelled(r.status)?"line-through text-[#9a9f9a]":""}`} dir="ltr">{money(r.amount)}</td><td className="px-3 py-4"><span className={`rounded-full px-3 py-1 text-xs ${isCancelled(r.status)?"bg-[#efe9e3] text-[#8a7a70]":r.status==="paid"?"bg-[#e6f1e8] text-[#356a4c]":"bg-[#f8efda] text-[#9a793c]"}`}>{statusLabel(r.status)}</span></td><td className="px-3 py-4" dir="ltr">{r.paidAt??"—"}</td><td className="px-3 py-4">{documentsFor("payroll", r.id)}</td><td className="px-3 py-4">{actionsFor({kind:"payroll",row:r})}</td></tr>)}</tbody></table>{!filteredPayroll.length&&<p className="p-5 text-center text-sm text-[#8a958c]">{w.empty}</p>}</div></section>
        </>}

        {/* V5-6.39 — Annuler une écriture : un motif est exigé, la ligne reste. */}
        {cancelling && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setCancelling(null); setCancelReason(""); } }}>
            <div role="dialog" aria-modal="true" aria-label={cancelUi.cancelTitle} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
              <h2 className="text-lg font-semibold">{cancelUi.cancelTitle}</h2>
              <p className="mt-2 text-xs leading-6 text-[#6d7b71]">{cancelUi.cancelHint}</p>
              <p className="mt-3 rounded-xl bg-[#faf7f2] px-3 py-2 text-xs font-semibold" dir="ltr">{money(Number((cancelling.row as { amount?: number }).amount ?? 0))}</p>
              <label className="mt-4 block text-xs font-medium">
                {cancelUi.cancelReason}
                <textarea className="mt-2 min-h-[90px] w-full rounded-xl border border-[#e0e6dc] p-3 text-sm" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} autoFocus />
              </label>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => { setCancelling(null); setCancelReason(""); }} className="rounded-xl border border-[#dce4da] bg-white px-4 py-2.5 text-xs font-semibold text-[#2d6148]">{w.cancel}</button>
                <button type="button" disabled={rowBusy !== null || cancelReason.trim().length < MIN_CANCEL_REASON} onClick={() => void cancelOrRestore(cancelling, "cancel")} className="rounded-xl bg-[#9c5b48] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{rowBusy !== null ? cancelUi.cancelBusy : cancelUi.cancelConfirm}</button>
              </div>
            </div>
          </div>
        )}

        {editing && (
          <FinanceEntryDialog
            entry={editing}
            school={school}
            people={editing.kind === "tuition" ? data?.students ?? [] : data?.teachers ?? []}
            labels={{
              title: w.editTitle,
              kind: w.type,
              amount: w.amount,
              date: w.due,
              due: w.due,
              period: w.period,
              receipt: w.receipt,
              status: w.status,
              method: w.method,
              notes: w.notes,
              person: editing.kind === "payroll" ? w.teacher : w.student,
              category: locale === "fr" ? "Nature" : locale === "ar" ? "النوع" : "Category",
              vendor: locale === "fr" ? "Fournisseur / bénéficiaire" : locale === "ar" ? "المورد" : "Vendor / payee",
              source: locale === "fr" ? "Provenance / donateur" : locale === "ar" ? "المصدر" : "Source / donor",
              reference: locale === "fr" ? "Référence" : locale === "ar" ? "المرجع" : "Reference",
              save: w.save,
              saving: w.saving,
              cancel: w.cancel,
              statusOpen: editing.kind === "income" ? w.awaiting : editing.kind === "tuition" ? w.pendingStatus : editing.kind === "expense" ? w.toPay : w.dueStatus,
              statusSettled: editing.kind === "income" ? w.receivedLabel : editing.kind === "payroll" ? w.paidOut : w.paid,
              settlementDate: w.settlementDate,
              editFailed: w.editFailed,
              settledNotice: w.settledNotice,
            }}
            onClose={() => setEditing(null)}
            onSaved={load}
          />
        )}
      </main>
  </section>;
}
