import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { notifications, students } from "@/db/schema";

/**
 * V5.4 — Prévenir la famille quand un élève est absent.
 *
 * Le déclencheur manquait : `src/lib/data.ts` notifie le plan quotidien et les
 * devoirs, les rappels de paiement notifient les impayés, mais **aucune absence
 * n'était signalée à personne**. Un parent ne l'apprenait qu'en appelant l'école.
 *
 * Règles, choisies pour être défendables :
 *  - on notifie l'absence **injustifiée** et l'absence **justifiée** (avec un texte
 *    différent : la seconde reconnaît la justification, elle ne la réclame pas) ;
 *  - on ne notifie pas un **retard** : il est visible au registre et une
 *    notification par retard deviendrait du bruit, donc serait ignorée ;
 *  - on ne notifie pas une **présence** ;
 *  - un élève **sans compte parent** ne produit rien (pas de destinataire) ;
 *  - un même élève et une même date ne produisent **qu'un** message, même si
 *    l'enseignant réenregistre le registre dix fois ;
 *  - une correction (absent → présent) n'efface pas le message déjà envoyé, mais
 *    n'en crée pas d'autre : le parent a reçu une information vraie à l'instant où
 *    elle a été saisie, et l'école l'appelle pour la suite.
 */

export type AttendanceNotice = {
  studentId: number;
  parentId: number;
  title: string;
  body: string;
  type: string;
};

export type NoticeInput = {
  date: string;
  records: { studentId: number; status: string }[];
  students: { id: number; name: string; parentId: number | null }[];
};

/** Marqueur stable : une seule notification par élève et par date. */
export function noticeTag(studentId: number, date: string): string {
  return `absence:${studentId}:${date}`;
}

/** Partie pure : décide, sans base, quels messages créer. */
export function planAbsenceNotices(input: NoticeInput): AttendanceNotice[] {
  const byId = new Map(input.students.map((student) => [student.id, student]));
  const notices: AttendanceNotice[] = [];
  const seen = new Set<number>();

  for (const record of input.records) {
    if (record.status !== "absent" && record.status !== "excused") continue;
    const student = byId.get(record.studentId);
    if (!student || student.parentId === null) continue;
    if (seen.has(student.id)) continue;
    seen.add(student.id);

    const tag = noticeTag(student.id, input.date);
    const justified = record.status === "excused";
    notices.push({
      studentId: student.id,
      parentId: student.parentId,
      title: justified ? "Absence justifiée enregistrée" : "Absence enregistrée",
      body: justified
        ? `${input.date} · ${student.name} : absence justifiée enregistrée par l'école. ${tag}`
        : `${input.date} · ${student.name} : absence signalée. Contactez l'école si elle est justifiée. ${tag}`,
      type: "absence",
    });
  }
  return notices;
}

/**
 * Partie serveur : écrit les messages manquants et renvoie le nombre créé.
 * N'échoue jamais l'enregistrement du registre : une notification ratée ne doit
 * pas faire perdre une saisie de présence déjà validée.
 */
export async function sendAbsenceNotices(input: NoticeInput): Promise<number> {
  const planned = planAbsenceNotices(input);
  if (!planned.length) return 0;

  const studentIds = planned.map((notice) => notice.studentId);
  const existing = await db
    .select({ studentId: notifications.studentId, body: notifications.body })
    .from(notifications)
    .where(and(eq(notifications.type, "absence"), inArray(notifications.studentId, studentIds)));

  const alreadySent = new Set(
    existing
      .filter((row) => row.studentId !== null)
      .filter((row) => (row.body ?? "").includes(noticeTag(row.studentId as number, input.date)))
      .map((row) => row.studentId as number),
  );

  const toInsert = planned.filter((notice) => !alreadySent.has(notice.studentId));
  if (!toInsert.length) return 0;

  await db.insert(notifications).values(
    toInsert.map((notice) => ({
      userId: notice.parentId,
      studentId: notice.studentId,
      title: notice.title,
      body: notice.body,
      type: notice.type,
    })),
  );
  return toInsert.length;
}

/** Charge les élèves nécessaires au calcul, sans exposer la table aux routes. */
export async function absenceNoticeStudents(studentIds: number[]) {
  if (!studentIds.length) return [];
  return db
    .select({ id: students.id, name: students.name, parentId: students.parentId })
    .from(students)
    .where(inArray(students.id, studentIds));
}
