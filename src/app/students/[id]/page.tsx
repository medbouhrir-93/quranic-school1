import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { canAccessStudent } from "@/lib/student-access";
import { todayInSchoolTimezone } from "@/lib/school-access";
import { dossierAccess, formatCents } from "@/lib/student-dossier";
import { loadStudentDossier } from "@/lib/student-dossier-data";

export const dynamic = "force-dynamic";

/**
 * V5-6.40 — Le dossier d'un élève, en une page.
 *
 * Une seule question, une seule réponse : « où en est cet élève ? » — identité,
 * présences et justifications, frais et preuves, progression, historique
 * administratif. Les cinq écrans qu'il fallait ouvrir auparavant restent, mais on
 * n'a plus besoin d'eux pour répondre au téléphone.
 *
 * Choix de mise en œuvre : **page serveur**. Les droits sont vérifiés avant qu'un
 * octet ne parte, il n'y a aucun appel d'API depuis le navigateur ni état de
 * chargement ; un visiteur hors périmètre reçoit une page qui le dit, pas une
 * page vide. Les chiffres viennent de `lib/student-dossier`, testé sans base, et
 * les données de `lib/student-dossier-data`, testé sur la vraie base.
 */
export default async function StudentDossierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const studentId = Number(id);
  const user = await getCurrentUser();

  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    return <Shell title="Dossier introuvable"><p className="text-sm text-[#7b887e]">Identifiant d’élève invalide.</p></Shell>;
  }

  const dossier = await loadStudentDossier(studentId, { since: shiftDays(todayInSchoolTimezone(), -90) });
  if (!dossier) {
    return <Shell title="Dossier introuvable"><p className="text-sm text-[#7b887e]">Aucun élève ne porte ce numéro.</p></Shell>;
  }

  const inTeachingScope = user ? await canAccessStudent(user, studentId) : false;
  const access = dossierAccess({
    role: user?.role ?? null,
    isSelf: Boolean(user && dossier.student.userId === user.id),
    isParent: Boolean(user && dossier.student.parentId === user.id),
    inTeachingScope,
  });
  if (!access.canView) {
    return (
      <Shell title="Dossier non accessible">
        <p className="text-sm text-[#7b887e]">{access.reason}</p>
        <p className="mt-2 text-xs text-[#9aa59c]">Connectez-vous avec le compte de la direction, du parent ou de l’enseignant en charge.</p>
      </Shell>
    );
  }

  const { student, attendance, tuition, justifications, progress, documentCount } = dossier;

  return (
    <Shell
      title={student.name}
      subtitle={`${student.admissionNo} · ${student.level} · ${student.status === "active" ? "inscrit" : student.status} — vu par : ${access.reason}`}
    >
      <Link href="/dashboard" className="mb-1 inline-block text-xs font-semibold text-[#356a4c] underline">← Retour au tableau de bord</Link>

      <Section title="Identité">
        <Grid>
          <Field label="Nom" value={student.name} />
          <Field label="Matricule" value={student.admissionNo} />
          <Field label="Âge" value={`${student.age} ans`} />
          <Field label="Sexe" value={student.gender === "female" ? "Féminin" : "Masculin"} />
          <Field label="Date de naissance" value={student.birthDate ?? "non renseignée"} />
          <Field label="Tuteur" value={student.guardianName ?? "non renseigné"} />
          <Field label="Téléphone du tuteur" value={student.guardianPhone ?? "non renseigné"} />
          <Field label="Classe" value={dossier.classRow[0] ? `${dossier.classRow[0].name} · ${dossier.classRow[0].level}` : "non affectée"} />
          <Field label="Enseignant" value={dossier.teacherRow[0]?.name ?? "non affecté"} />
          <Field label="Inscription" value={student.joinedAt} />
          <Field label="Pages mémorisées" value={String(student.memorizedPages)} />
          <Field label="Niveau" value={student.level} />
        </Grid>
      </Section>

      <Section title="Présences (90 derniers jours)">
        <Metrics>
          <Metric label="Taux de présence" value={attendance.rate === null ? "—" : `${attendance.rate} %`} />
          <Metric label="Jours au registre" value={String(attendance.total)} />
          <Metric label="Retards" value={String(attendance.late)} />
          <Metric label="Absences non justifiées" value={String(attendance.unjustified)} />
          <Metric label="Absences justifiées" value={String(attendance.excused)} />
        </Metrics>
        <p className="mt-3 text-xs text-[#7b887e]">
          Justifications : {justifications.pending} en attente · {justifications.accepted} reconnue(s) · {justifications.rejected} non retenue(s).
        </p>
        <Table
          head={["Date", "Statut", "Note"]}
          rows={dossier.attendanceRows.slice(0, 12).map((row) => [row.date, statusLabel(row.status), row.notes ?? "—"])}
          empty="Aucune ligne de registre sur la période."
        />
      </Section>

      <Section title="Frais de scolarité">
        <Metrics>
          <Metric label="Reçu" value={`${formatCents(tuition.received)} $`} />
          <Metric label="Restant dû" value={`${formatCents(tuition.outstanding)} $`} />
          <Metric label="Annulé" value={`${formatCents(tuition.cancelledAmount)} $ (${tuition.cancelledCount})`} />
          <Metric label="Justificatifs joints" value={countDocuments(documentCount)} />
          <Metric label="Écritures" value={String(tuition.entries)} />
        </Metrics>
        <Table
          head={["Reçu", "Échéance", "Montant", "Statut", "Preuves"]}
          rows={dossier.tuitionRows.map((row) => [
            row.receiptNo,
            row.dueDate,
            `${formatCents(row.amount)} $`,
            statusLabel(row.status),
            String(documentCount.get(row.id) ?? 0),
          ])}
          empty="Aucun frais enregistré."
        />
      </Section>

      <Section title="Progression">
        <Metrics>
          <Metric label="Plages suivies" value={String(progress.ranges)} />
          <Metric label="Pages cumulées" value={String(progress.pages)} />
          <Metric label="Maîtrise moyenne" value={progress.averageMastery === null ? "—" : `${progress.averageMastery} %`} />
        </Metrics>
        <Table
          head={["Évaluation", "Date", "Résultat", "Commentaire"]}
          rows={dossier.evaluationRows.map((row) => [
            row.surahName,
            row.scheduledFor,
            row.score === null ? statusLabel(row.status) : `${row.score} %`,
            row.comments ?? "—",
          ])}
          empty="Aucune évaluation enregistrée."
        />
      </Section>

      <Section title="Historique administratif">
        <Table
          head={["Action", "Objet", "Quand", "Motif"]}
          rows={dossier.auditRows.map((row) => [
            row.action,
            `${row.entityType} #${row.entityId ?? "—"}`,
            new Date(row.createdAt).toISOString().slice(0, 16).replace("T", " "),
            row.reason ?? "—",
          ])}
          empty="Aucun événement administratif pour cet élève."
        />
      </Section>
    </Shell>
  );
}

const STATUS_LABELS: Record<string, string> = {
  present: "Présent",
  late: "Retard",
  absent: "Absent",
  excused: "Justifié",
  paid: "Payé",
  pending: "En attente",
  overdue: "En retard",
  waived: "Exonéré",
  cancelled: "Annulé",
  scheduled: "Planifiée",
  completed: "Terminée",
};

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

function countDocuments(documentCount: Map<number, number>): string {
  let total = 0;
  for (const value of documentCount.values()) total += value;
  return String(total);
}

/** Décale une date `YYYY-MM-DD` de `days` jours (négatif pour reculer). */
function shiftDays(date: string, days: number): string {
  const base = new Date(`${date}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-[1100px] space-y-5 px-4 py-8 sm:px-8">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-[#b3955d]">Dossier de l’élève</p>
        <h1 className="mt-1 font-display text-2xl font-semibold text-[#173729]">{title}</h1>
        {subtitle && <p className="mt-1 text-xs text-[#7b887e]">{subtitle}</p>}
      </header>
      {children}
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#e4e8e0] bg-white p-5 shadow-sm sm:p-6">
      <h2 className="mb-4 font-display text-lg font-semibold text-[#173729]">{title}</h2>
      {children}
    </section>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</dl>;
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#eef1ec] bg-[#faf9f5] px-3 py-2">
      <dt className="text-[10px] uppercase tracking-wide text-[#8d988f]">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-[#173729]">{value}</dd>
    </div>
  );
}

function Metrics({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">{children}</div>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#f1f4ef] px-3 py-3">
      <p className="text-[10px] text-[#78857c]">{label}</p>
      <p className="mt-1 font-display text-lg font-semibold text-[#173729]" dir="ltr">{value}</p>
    </div>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: string[][]; empty: string }) {
  if (!rows.length) return <p className="mt-4 text-xs text-[#8a958c]">{empty}</p>;
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="border-b border-[#e4e8e0] text-[11px] text-[#829087]">
          <tr>{head.map((label) => <th key={label} className="px-3 py-2 text-start font-medium">{label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row[0]}-${index}`} className="border-b border-[#f0f2ed] last:border-0">
              {row.map((cell, cellIndex) => (
                <td key={`${cellIndex}-${cell.slice(0, 8)}`} className="px-3 py-2">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
