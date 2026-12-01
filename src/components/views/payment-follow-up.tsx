"use client";

import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { BellRing, CheckCircle2, Clock3, Mail, MessageSquareText, PhoneCall, PlayCircle, UserRoundCheck, AlertTriangle, ChevronDown } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { Avatar, Badge, Button, EmptyState, Modal } from "@/components/ui";
import { authFetch } from "@/lib/client-session";
import { formatDate, money } from "@/lib/utils";
import { localDate } from "@/lib/planner";
import type { Payment, PaymentReminder } from "@/lib/types";

const REMINDER_DAYS = [5, 10];
const IN_PERSON_DAY = 11;
type Config = { email: boolean; sms: boolean };

function daysSince(start: string) {
  return Math.floor((Date.parse(`${localDate()}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400000);
}
const startOf = (p: Payment) => p.sessionStart || p.dueDate;

function DeliveryChip({ row }: { row?: PaymentReminder }) {
  if (!row) return null;
  const Icon = row.channel === "email" ? Mail : MessageSquareText;
  const tone = row.status === "sent" ? "green" : row.status === "failed" ? "red" : "gold";
  const label = row.status === "sent" ? "sent" : row.status === "failed" ? "failed" : row.status === "logged" ? "logged" : row.status;
  return <span title={row.error ?? `${row.channel} to ${row.recipient ?? "—"}`}><Badge tone={tone}><Icon size={10} />{label}</Badge></span>;
}

function StageCell({ day, days, rows, noContact }: { day: number; days: number; rows: PaymentReminder[]; noContact?: boolean }) {
  const { t } = useI18n();
  if (noContact) return <span className="text-[10px] text-[#a74c3e]" title={t("No parent account is linked to this student, so nothing can be sent.")}>{t("no contact")}</span>;
  if (rows.some((row) =>row.channel === "skipped")) return<span className="text-[10px] text-[#9aa29b]" title={t("Invoice was first checked after this stage; only the latest reminder was sent.")}>{t("skipped")}</span>;
  if (!rows.length) return<span className="text-[10px] text-[#9aa29b]">{days < day ? `in ${day - days}d` : "queued"}</span>;
  return<div className="flex flex-wrap gap-1"><DeliveryChip row={rows.find((row) => row.channel === "email")} /><DeliveryChip row={rows.find((row) => row.channel === "sms")} /></div>;
}

export function PaymentFollowUp() {
  const { t } = useI18n();
  const { data, setData, toast } = useSchool();
  const [config, setConfig] = useState<Config | null>(null);
  const [running, setRunning] = useState(false);
  const [contact, setContact] = useState<{ task: PaymentReminder; payment: Payment } | null>(null);
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    authFetch("/api/payments/reminders").then(async (response) => {
      if (!response.ok) return;
      const result = await response.json();
      setConfig(result.config);
    }).catch(() => undefined);
  }, []);

  const unpaid = useMemo(() => data.payments
    .filter((item) => !["paid", "waived"].includes(item.status))
    .map((payment) => ({ payment, days: daysSince(startOf(payment)), rows: data.paymentReminders.filter((row) => row.paymentId === payment.id) }))
    .sort((a, b) => b.days - a.days), [data.payments, data.paymentReminders]);

  const openVisits = unpaid.filter((item) => item.rows.some((row) => row.stage === "in_person" && row.status === "open"));
  const sentCount = data.paymentReminders.filter((row) => ["email", "sms"].includes(row.channel)).length;
  const awaiting = unpaid.filter((item) =>item.days< REMINDER_DAYS[0]).length;

  async function runNow() {
    setRunning(true);
    try {
      const response = await authFetch("/api/payments/reminders", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Run failed");
      setData((current) => ({ ...current, paymentReminders: result.reminders, payments: result.payments }));
      setConfig(result.config);
      const s = result.summary as { emails: number; sms: number; logged: number; failed: number; inPerson: number };
      const total = s.emails + s.sms + s.logged + s.failed;
      toast(total || s.inPerson ? "Reminder run complete" : "Everything is up to date",
        total || s.inPerson ? `${s.emails} email · ${s.sms} SMS delivered${s.logged ? ` · ${s.logged} logged (provider off)` : ""}${s.failed ? ` · ${s.failed} failed` : ""}${s.inPerson ? ` · ${s.inPerson} new in-person follow-up` : ""}` : "No new reminders were due today.");
    } catch (error) {
      toast(t("Could not run reminders"), error instanceof Error ? error.message : "Try again", "error");
    } finally { setRunning(false); }
  }

  const steps = [
    { day: "Day 0", title: t("Session starts"), text: "Invoice is due", icon: Clock3 },
    { day: `Day ${REMINDER_DAYS[0]}`, title: t("First reminder"), text: "Email + SMS to parent", icon: BellRing },
    { day: `Day ${REMINDER_DAYS[1]}`, title: t("Second reminder"), text: "Email + SMS, notice of visit", icon: BellRing },
    { day: `Day ${IN_PERSON_DAY}+`, title: t("In-person contact"), text: "Office calls or meets parent", icon: PhoneCall },
  ];

  return <section className="card p-5 sm:p-6">
    <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[.17em] text-[#9a7b43]">{t("Automated follow-up")}</p>
        <h2 className="font-display text-[25px] leading-tight tracking-[-.025em] text-forest-950">{t("Unpaid tuition reminders")}</h2>
        <p className="mt-1.5 max-w-2xl text-[12px] leading-5 text-[#7c877f]">Parents are reminded automatically by email and SMS {REMINDER_DAYS[0]} and {REMINDER_DAYS[1]} days after the session begins. If tuition is still unpaid, the invoice moves to an in-person follow-up list. Reminders stop as soon as the invoice is marked paid.</p>
      </div>
      <Button size="sm" onClick={runNow} loading={running}><PlayCircle size={14} />{t("Run reminders now")}</Button>
    </div>

    <ol className="mb-5 grid gap-2 sm:grid-cols-4">
      {steps.map((step, index) => <li key={step.day} className={`relative rounded-xl border p-3 ${index === 3 ? "border-[#ecd2c9] bg-[#fdf6f3]" : "border-[#e4e8e0] bg-[#fafbf7]"}`}>
        <div className="flex items-center gap-2"><span className={`grid h-7 w-7 place-items-center rounded-lg ${index === 3 ? "bg-[#f6e3dc] text-[#a45e4c]" : "bg-[#e7f0e4] text-forest-700"}`}><step.icon size={13} /></span><span className="text-[10px] font-bold uppercase tracking-wider text-[#9a7b43]">{step.day}</span></div>
        <p className="mt-2 text-xs font-semibold text-forest-950">{step.title}</p>
        <p className="text-[10px] text-[#859087]">{step.text}</p>
      </li>)}
    </ol>

    <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-[#e4e8e0] p-3 text-[11px]">
      <span className="font-semibold text-forest-950">{t("Delivery channels:")}</span>
      {!config ? <span className="text-[#9aa29b]">{t("checking…")}</span> : <>
        <Badge tone={config.email ? "green" : "gold"}><Mail size={10} />Email {config.email ? "connected (Resend)" : "not configured — logged only"}</Badge>
        <Badge tone={config.sms ? "green" : "gold"}><MessageSquareText size={10} />SMS {config.sms ? "connected (Twilio)" : "not configured — logged only"}</Badge>
        {(!config.email || !config.sms) && <span className="text-[10px] text-[#8a948d]">Add {[!config.email && "RESEND_API_KEY", !config.sms && "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER"].filter(Boolean).join(" and ")} to deliver real messages. Parents still get an in-app notice.</span>}
      </>}
    </div>

    <div className="mb-5 grid gap-3 sm:grid-cols-3">
      {[{ label: t("Within grace period"), value: awaiting, note: `Unpaid, under ${REMINDER_DAYS[0]} days`, tone: "bg-[#eef0eb] text-[#68746b]", icon: Clock3 },
        { label: t("Messages logged"), value: sentCount, note: "Emails & SMS across all invoices", tone: "bg-[#e7f0e4] text-forest-700", icon: BellRing },
        { label: t("Contact in person"), value: openVisits.length, note: "Both reminders sent, still unpaid", tone: "bg-[#fbe9e5] text-[#a74c3e]", icon: PhoneCall }].map((item) =>
        <div key={item.label} className="flex items-center gap-3 rounded-xl border border-[#e4e8e0] p-3"><span className={`grid h-10 w-10 place-items-center rounded-xl ${item.tone}`}><item.icon size={16} /></span><div><p className="font-display text-2xl leading-none">{item.value}</p><p className="mt-1 text-[10px] font-semibold">{item.label}</p><p className="text-[9px] text-[#9aa29b]">{item.note}</p></div></div>)}
    </div>

    {unpaid.length === 0 ? <EmptyState icon={CheckCircle2} title={t("All tuition is settled")} description={t("There are no unpaid invoices, so no reminders are scheduled.")} /> :
      <div className="scroll-thin overflow-x-auto"><table className="w-full min-w-[860px] text-start">
        <thead><tr className="border-b border-[#e4e8e0] text-[9px] uppercase tracking-wider text-[#929b93]"><th className="pb-3 pe-4">{t("Student / parent")}</th><th className="pb-3 pe-4">{t("Amount")}</th><th className="pb-3 pe-4">{t("Session start")}</th><th className="pb-3 pe-4">Day {REMINDER_DAYS[0]}</th><th className="pb-3 pe-4">Day {REMINDER_DAYS[1]}</th><th className="pb-3 pe-4">{t("In person")}</th><th className="pb-3 text-end">{t("Action")}</th></tr></thead>
        <tbody>{unpaid.map(({ payment, days, rows }) => {
          const student = data.students.find((row) => row.id === payment.studentId);
          const contacts = [rows.find((row) => row.channel === "email")?.recipient, rows.find((row) => row.channel === "sms")?.recipient].filter(Boolean).join(" · ");
          const visit = rows.find((row) =>row.stage === "in_person");
          const noContact = visit?.error === "no_contact";
          return<tr key={payment.id} className={`border-b border-[#edf0e9] last:border-0 ${visit?.status === "open" ? "bg-[#fdf8f6]" : ""}`}>
            <td className="py-3 pe-4"><div className="flex items-center gap-2"><Avatar name={student?.name ?? "Former student"} size="sm" /><div><p className="text-xs font-semibold">{student?.name ?? "Former student"}</p><p className={`mt-0.5 text-[9px] ${noContact ? "text-[#a74c3e]" : "text-[#929b93]"}`}>{noContact ? "No parent contact on file" : contacts || payment.receiptNo}</p></div></div></td>
            <td className="py-3 pe-4 text-xs font-semibold">{money(payment.amount)}<p className="text-[9px] font-normal text-[#929b93]">{payment.kind}</p></td>
            <td className="py-3 pe-4 text-[10px] text-[#7d8880]">{formatDate(startOf(payment), { month: "short", day: "numeric" })}<p className={`mt-0.5 font-semibold ${days >= IN_PERSON_DAY ? "text-[#a74c3e]" : days >= REMINDER_DAYS[0] ? "text-[#94671e]" : "text-[#7d8880]"}`}>{days < 0 ? `starts in ${-days}d` : `day ${days}`}</p></td>
            <td className="py-3 pe-4"><StageCell day={REMINDER_DAYS[0]} days={days} noContact={noContact} rows={rows.filter((row) => row.stage === "day5")} /></td>
            <td className="py-3 pe-4"><StageCell day={REMINDER_DAYS[1]} days={days} noContact={noContact} rows={rows.filter((row) => row.stage === "day10")} /></td>
            <td className="py-3 pe-4">{!visit ? <span className="text-[10px] text-[#9aa29b]">{days < IN_PERSON_DAY ? `from day ${IN_PERSON_DAY}` : "queued"}</span>: visit.status === "open" ?<Badge tone="red"><AlertTriangle size={10} />{visit.outcome ? "retry" : "needed"}</Badge> : <Badge tone="green"><UserRoundCheck size={10} />{visit.outcome ?? "done"}</Badge>}</td>
            <td className="py-3 text-end">{visit?.status === "open" ? <Button size="sm" variant="secondary" onClick={() => setContact({ task: visit, payment })}><PhoneCall size={12} />{t("Log contact")}</Button> : <span className="text-[10px] text-[#9aa29b]">{t("automatic")}</span>}</td>
          </tr>;
        })}</tbody>
      </table></div>}

    {data.paymentReminders.length > 0 && <div className="mt-5 border-t border-[#edf0e9] pt-4">
      <button onClick={() => setShowLog(!showLog)} className="flex items-center gap-1.5 text-[11px] font-semibold text-forest-800"><ChevronDown size={14} className={`transition ${showLog ? "rotate-180" : ""}`} />Message log ({data.paymentReminders.length})</button>
      {showLog && <ul className="mt-3 space-y-2">{[...data.paymentReminders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 25).map((row) => {
        const payment = data.payments.find((item) => item.id === row.paymentId);
        const student = data.students.find((item) =>item.id === payment?.studentId);
        return<li key={row.id} className="flex flex-col gap-1 rounded-lg bg-[#fafbf7] px-3 py-2 text-[10px] sm:flex-row sm:items-center sm:gap-3">
          <span className="w-28 shrink-0 text-[#929b93]">{formatDate(row.createdAt, { month: "short", day: "numeric" })} · {row.stage.replace("day", "day ").replace("in_person", "in person")}</span>
          <span className="w-32 shrink-0 font-semibold">{student?.name ?? "—"}</span>
          <span className="w-20 shrink-0 capitalize">{row.channel}</span>
          <span className="min-w-0 flex-1 truncate text-[#748077]" title={row.note ?? row.message ?? ""}>{row.note ?? row.recipient ?? row.message}</span>
          <Badge tone={["sent", "done"].includes(row.status) ? "green" : row.status === "failed" || row.status === "open" ? "red" : "gold"}>{row.status}</Badge>
        </li>;
      })}</ul>}
    </div>}

    {contact && <ContactModal task={contact.task} payment={contact.payment} onClose={() => setContact(null)} />}
  </section>;
}

function ContactModal({ task, payment, onClose }: { task: PaymentReminder; payment: Payment; onClose: () => void }) {
  const { t } = useI18n();
  const { data, setData, toast } = useSchool();
  const [outcome, setOutcome] = useState("promised");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const student = data.students.find((row) => row.id === payment.studentId);
  const contacts = data.paymentReminders.filter((row) => row.paymentId === payment.id && ["email", "sms"].includes(row.channel));
  const email = contacts.find((row) => row.channel === "email")?.recipient;
  const phone = contacts.find((row) => row.channel === "sms")?.recipient ?? task.recipient;
  const options = [
    { value: "paid", label: t("Paid in person"), hint: "Marks the invoice paid (cash) and generates the receipt." },
    { value: "promised", label: t("Promised to pay"), hint: "Closes the follow-up; note the promised date." },
    { value: "plan", label: t("Payment plan agreed"), hint: "Closes the follow-up; record the agreed schedule." },
    { value: "unreachable", label: t("Could not reach parent"), hint: "Keeps the follow-up open for another attempt." },
    { value: "other", label: t("Other"), hint: "Closes the follow-up with your note." },
  ];

  async function save() {
    setSaving(true);
    try {
      const response = await authFetch("/api/payments/reminders", { method: "PATCH", body: JSON.stringify({ id: task.id, outcome, note }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Save failed");
      setData((current) => ({
        ...current,
        paymentReminders: current.paymentReminders.map((row) => row.id === result.reminder.id ? result.reminder : row),
        payments: result.payment ? current.payments.map((row) => row.id === result.payment.id ? result.payment : row) : current.payments,
      }));
      toast(outcome === "unreachable" ? "Attempt logged" : "Follow-up completed", outcome === "paid" ? `${money(payment.amount)} recorded as paid. Receipt ${payment.receiptNo} is ready.` : outcome === "unreachable" ? "The follow-up stays open for another attempt." : "The contact outcome was saved.");
      onClose();
    } catch (error) {
      toast(t("Could not save contact"), error instanceof Error ? error.message : "Try again", "error");
    } finally { setSaving(false); }
  }

  return <Modal open onClose={onClose} title={t("Log in-person contact")} description={`${student?.name ?? "Student"} · ${payment.kind} · ${money(payment.amount)} · ${daysSince(startOf(payment))} days after session start`}>
    <div className="space-y-4">
      <div className="grid gap-2 rounded-xl bg-[#fafbf7] p-3 text-[11px] sm:grid-cols-2">
        <p><span className="text-[#929b93]">{t("Phone:")}</span>{phone ? <a className="font-semibold text-forest-800 underline" href={`tel:${phone}`}>{phone}</a> : "not on file"}</p>
        <p><span className="text-[#929b93]">{t("Email:")}</span>{email ? <a className="font-semibold text-forest-800 underline" href={`mailto:${email}`}>{email}</a> : "not on file"}</p>
      </div>
      {task.error === "no_contact" && <p className="rounded-xl border border-[#f0d6cf] bg-[#fdf6f3] p-3 text-[11px] text-[#a45e4c]">No parent account is linked to {student?.name ?? "this student"}, so automatic email and SMS reminders could not be sent. After speaking with the family, add a parent account in Students so future reminders reach them.</p>}
      {task.note && <div className="rounded-xl border border-[#e4e8e0] p-3"><p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#929b93]">{t("Previous attempts")}</p><p className="whitespace-pre-line text-[11px] text-[#5f6d64]">{task.note}</p></div>}
      <fieldset className="space-y-2"><legend className="label">{t("Outcome")}</legend>
        {options.map((option) => <label key={option.value} className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition ${outcome === option.value ? "border-forest-700 bg-[#f1f6f0]" : "border-[#e4e8e0] hover:bg-[#fafbf7]"}`}>
          <input type="radio" name="outcome" value={option.value} checked={outcome === option.value} onChange={() => setOutcome(option.value)} className="mt-0.5 accent-[#1f4d3a]" />
          <span><span className="block text-xs font-semibold">{option.label}</span><span className="text-[10px] text-[#859087]">{option.hint}</span></span>
        </label>)}
      </fieldset>
      <div><label className="label" htmlFor="contact-note">{t("Note")}</label><textarea id="contact-note" className="input min-h-20 py-2" placeholder={t("e.g. Spoke with father at pickup, will pay Friday.")} value={note} onChange={(event) => setNote(event.target.value)} /></div>
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>{t("Cancel")}</Button><Button onClick={save} loading={saving}>{t("Save contact")}</Button></div>
    </div>
  </Modal>;
}
