import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { aqAttendance, aqEnrollments, aqHalaqas, aqUsers, attendance, classes, expenses, payments, staff, students, aqTuitionPayments, teacherPayroll } from "@/db/schema";

export const dynamic = "force-dynamic";

function formatAmount(cents: number) {
  return (cents / 100).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function Metric({ title, value }: { title: string; value: string | number }) {
  return <div style={{ padding: 18, border: "1px solid #d1d5db", borderRadius: 12, background: "#fff", color: "#111827" }}><div style={{ fontSize: 14, color: "#4b5563" }}>{title}</div><strong style={{ fontSize: 26 }}>{value}</strong></div>;
}

export default async function SchoolOverviewPage() {
  const [otrojah, adult] = await Promise.all([getCurrentUser(), getAqUser()]);
  const otAdmin = otrojah?.role === "admin";
  const aqAdmin = adult?.role === "admin";
  if (!otAdmin && !aqAdmin) return <main style={{ padding: 32 }}><h1>Accès réservé</h1><p>Connectez-vous avec un compte administrateur de votre école.</p></main>;

  const ot = otAdmin ? await Promise.all([
    db.select({ id: students.id }).from(students),
    db.select({ id: staff.id }).from(staff),
    db.select({ id: classes.id }).from(classes),
    db.select({ status: attendance.status }).from(attendance),
    db.select({ amount: payments.amount, status: payments.status }).from(payments),
    db.select({ amount: expenses.amount }).from(expenses),
  ]) : null;
  const aq = aqAdmin ? await Promise.all([
    db.select({ id: aqUsers.id }).from(aqUsers).where(eq(aqUsers.role, "student")),
    db.select({ id: aqUsers.id }).from(aqUsers).where(eq(aqUsers.role, "teacher")),
    db.select({ id: aqHalaqas.id }).from(aqHalaqas).where(eq(aqHalaqas.status, "active")),
    db.select({ id: aqEnrollments.id }).from(aqEnrollments).where(eq(aqEnrollments.status, "active")),
    db.select({ status: aqAttendance.status }).from(aqAttendance),
  ]) : null;

  const otPayroll = otAdmin ? await db.select().from(teacherPayroll).where(eq(teacherPayroll.school, "otrojah")) : [];
  const aqPayroll = aqAdmin ? await db.select().from(teacherPayroll).where(eq(teacherPayroll.school, "ahl-alquran")) : [];
  const aqTuition = aqAdmin ? await db.select().from(aqTuitionPayments) : [];
  const sum = (rows: {amount: number}[]) => rows.reduce((n, row) => n + row.amount, 0);
  const paid = ot?.[4].filter(p => p.status === "paid").reduce((n, p) => n + p.amount, 0) ?? 0;
  const pending = ot?.[4].filter(p => p.status !== "paid" && p.status !== "cancelled").reduce((n, p) => n + p.amount, 0) ?? 0;
  const costs = ot?.[5].reduce((n, e) => n + e.amount, 0) ?? 0;

  return <main style={{ maxWidth: 1050, margin: "0 auto", padding: "32px 20px", fontFamily: "system-ui", color: "#111827" }}>
    <h1 style={{ fontSize: 30, fontWeight: 700 }}>Vue administrative des écoles</h1>
    <p style={{ marginBottom: 28 }}>Lecture seule — aucun enregistrement n&apos;est modifié. Les montants sont exprimés dans l&apos;unité monétaire configurée par l&apos;école.</p>
    {ot && <section style={{ marginBottom: 40 }}><h2 style={{ fontSize: 24, fontWeight: 650, marginBottom: 16 }}>Otrojah — Enfants</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        <Metric title="Élèves" value={ot[0].length}/><Metric title="Personnel" value={ot[1].length}/><Metric title="Classes" value={ot[2].length}/><Metric title="Présences enregistrées" value={ot[3].length}/>
        <Metric title="Paiements reçus" value={formatAmount(paid)}/><Metric title="Paiements en attente" value={formatAmount(pending)}/><Metric title="Dépenses" value={formatAmount(costs)}/><Metric title="Paie versée" value={formatAmount(sum(otPayroll.filter(p => p.status === "paid")))}/><Metric title="Paie due" value={formatAmount(sum(otPayroll.filter(p => p.status === "due")))}/>
      </div><p style={{ marginTop: 12, fontSize: 13 }}>Les paiements et dépenses sont des totaux historiques, sans filtre de période. Le salaire déclaré du personnel n&apos;est pas une paie versée.</p>
      <p style={{ marginTop: 16 }}>
        <Link href="/admin/quran-games">Questions de Tajwid à vérifier</Link>
        {" · "}
        <Link href="/dashboard">Retour au tableau de bord Otrojah</Link>
      </p>
    </section>}
    {aq && <section><h2 style={{ fontSize: 24, fontWeight: 650, marginBottom: 16 }}>Ahl Al-Quran — Adultes</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        <Metric title="Élèves" value={aq[0].length}/><Metric title="Enseignants" value={aq[1].length}/><Metric title="Halaqas actives" value={aq[2].length}/><Metric title="Inscriptions actives" value={aq[3].length}/><Metric title="Présences enregistrées" value={aq[4].length}/><Metric title="Scolarité encaissée" value={formatAmount(sum(aqTuition.filter(p => p.status === "paid")))}/><Metric title="Scolarité en attente" value={formatAmount(sum(aqTuition.filter(p => p.status === "pending")))}/><Metric title="Paie versée" value={formatAmount(sum(aqPayroll.filter(p => p.status === "paid")))}/><Metric title="Paie due" value={formatAmount(sum(aqPayroll.filter(p => p.status === "due")))}/>
      </div><p style={{ marginTop: 12, fontSize: 13 }}>Les montants reflètent uniquement les écritures enregistrées dans le nouveau module financier.</p>
      <p style={{ marginTop: 16 }}>
        <Link href="/ahl-alquran/tajweed">Questionnaires de Tajwid</Link>
        {" · "}
        <Link href="/ahl-alquran">Retour à Ahl Al-Quran</Link>
      </p>
    </section>}
  </main>;
}
