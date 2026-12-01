import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { academicYears, classes, dailyGoals, learningPlans, notifications, studentEnrollments, students, users, staff } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { checkEnrolment, enrolmentStatusLabel } from "@/lib/academic-year";
import {
  INTAKE_COLUMNS,
  LEVELS,
  intakeSummary,
  intakeTemplateCsv,
  intakeTemplateXlsx,
  planIntake,
  planIntakeXlsx,
  suggestAdmissionNo,
  type IntakePlan,
} from "@/lib/enrolment-intake";
import { localDate } from "@/lib/planner";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.19 — Nouvelles inscriptions d'une année scolaire.
 *
 * `GET  /api/academic-years/registrations?yearId=3&template=1`
 *        modèle CSV à remplir (une ligne d'exemple, à supprimer).
 * `GET  /api/academic-years/registrations?yearId=3&template=1&format=xlsx`
 *        le même modèle, en classeur Excel — V5-6.22.
 * `POST /api/academic-years/registrations`
 *        **un** élève : il est créé, puis inscrit dans l'année choisie.
 * `PUT  /api/academic-years/registrations`
 *        **un fichier** : aperçu (`commit:false`) ou import réel (`commit:true`).
 *        Le fichier est passé soit en `csv` (texte), soit en `xlsx` (classeur
 *        encodé en base64). Les deux passent par le même plan d'import : mêmes
 *        colonnes, mêmes refus, mêmes numéros de ligne.
 *
 * Ce que la route garantit :
 *  - la direction seule écrit : un fichier de rentrée contient des noms d'enfants ;
 *  - une ligne fautive **n'annule pas le fichier** : elle est refusée avec son
 *    numéro de ligne et sa raison, les lignes saines entrent (décision du client) ;
 *  - un aperçu n'écrit **rien** : `commit:false` est un devoir de lecture ;
 *  - l'inscription est `confirmed` ou `pending` selon la case cochée, et une
 *    inscription confirmée trace son auteur et sa date de décision ;
 *  - V5-6.24 : la date de naissance, le sexe, le tuteur et son téléphone sont
 *    repris du fichier **à la création** de l'élève. Une réinscription ne les
 *    réécrit pas : on ne corrige pas une fiche existante par un import ;
 *  - aucune inscription dans une année clôturée, jamais ;
 *  - tout est journalisé, y compris le nombre de lignes refusées.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "otrojah";

async function loadYear(yearId: number) {
  const [year] = await db
    .select()
    .from(academicYears)
    .where(and(eq(academicYears.id, yearId), eq(academicYears.school, SCHOOL)))
    .limit(1);
  return year ?? null;
}

function dailyAyahsFor(level: string): number {
  return level === "Advanced" ? 8 : level === "Intermediate" ? 5 : 3;
}

function xlsxResponse(bytes: Uint8Array, filename: string) {
  // `Buffer` plutôt que le tableau brut : Next envoie un `Uint8Array` en JSON
  // dans certains chemins, et Excel refuserait alors d'ouvrir le fichier.
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
    },
  });
}

function csvResponse(body: string, filename: string) {
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
    },
  });
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Le modèle d'inscription est réservé à la direction." }, { status: 403 });
  }

  const url = new URL(request.url);
  const yearId = Number(url.searchParams.get("yearId"));
  if (!Number.isSafeInteger(yearId) || yearId <= 0) {
    return Response.json({ error: "Un yearId valide est requis." }, { status: 400 });
  }
  const year = await loadYear(yearId);
  if (!year) return Response.json({ error: "Année introuvable." }, { status: 404 });

  if (url.searchParams.get("template") === "1") {
    const classRows = await db.select({ id: classes.id, name: classes.name }).from(classes);
    // Le modèle Excel est celui qu'on met en avant (V5-6.22) ; le CSV reste
    // servi tel quel pour les écoles qui l'ont déjà automatisé.
    if (url.searchParams.get("format") === "xlsx") {
      return xlsxResponse(intakeTemplateXlsx(classRows), `modele-inscriptions-${year.label}.xlsx`);
    }
    return csvResponse(intakeTemplateCsv(classRows), `modele-inscriptions-${year.label}.csv`);
  }

  // Sans `template`, on renvoie les colonnes attendues : pratique pour un script
  // qui vérifie le format avant d'envoyer un fichier.
  const classRows = await db.select({ id: classes.id, name: classes.name }).from(classes);
  return Response.json({ year, columns: INTAKE_COLUMNS, levels: LEVELS, classes: classRows });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Seule la direction inscrit un nouvel élève." }, { status: 403 });
  }

  let body: {
    yearId?: number;
    name?: string;
    admissionNo?: string;
    age?: number | string;
    level?: string;
    classId?: number | null;
    parentId?: number | null;
    teacherId?: number | null;
    note?: string;
    confirm?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const yearId = Number(body.yearId);
  if (!Number.isSafeInteger(yearId) || yearId <= 0) {
    return Response.json({ error: "Un yearId valide est requis." }, { status: 400 });
  }
  const year = await loadYear(yearId);
  if (!year) return Response.json({ error: "Année introuvable." }, { status: 404 });
  if (year.status === "closed") {
    return Response.json(
      { error: `L'année « ${year.label} » est clôturée : on n'y inscrit personne. Rouvrez-la explicitement si nécessaire.` },
      { status: 409 },
    );
  }

  const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 120) {
    return Response.json({ error: "Le nom de l'élève doit contenir entre 2 et 120 caractères." }, { status: 400 });
  }
  const age = Number(String(body.age ?? "").trim().match(/^\d{1,3}/)?.[0]);
  if (!Number.isSafeInteger(age) || age < 1 || age > 120) {
    return Response.json({ error: "L'âge doit être un nombre entier entre 1 et 120." }, { status: 400 });
  }
  const level = body.level === undefined || body.level === null || String(body.level).trim() === ""
    ? "Foundation"
    : String(body.level);
  if (!(LEVELS as readonly string[]).includes(level)) {
    return Response.json({ error: `Niveau inconnu : utilisez ${LEVELS.join(", ")}.` }, { status: 400 });
  }

  const classId = body.classId === null || body.classId === undefined || String(body.classId) === "" ? null : Number(body.classId);
  if (classId !== null) {
    if (!Number.isSafeInteger(classId) || classId <= 0) return Response.json({ error: "classId invalide." }, { status: 400 });
    const [target] = await db.select({ id: classes.id }).from(classes).where(eq(classes.id, classId)).limit(1);
    if (!target) return Response.json({ error: "Classe introuvable." }, { status: 404 });
  }
  const parentId = body.parentId === null || body.parentId === undefined || String(body.parentId) === "" ? null : Number(body.parentId);
  if (parentId !== null) {
    const [parent] = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, parentId)).limit(1);
    if (!parent) return Response.json({ error: "Compte parent introuvable." }, { status: 404 });
    if (parent.role !== "parent") return Response.json({ error: "Ce compte n'est pas un compte parent." }, { status: 400 });
  }
  const teacherId = body.teacherId === null || body.teacherId === undefined || String(body.teacherId) === "" ? null : Number(body.teacherId);
  if (teacherId !== null) {
    const [teacher] = await db.select({ id: staff.id, role: staff.role }).from(staff).where(eq(staff.id, teacherId)).limit(1);
    if (!teacher) return Response.json({ error: "Enseignant introuvable." }, { status: 404 });
    if (teacher.role !== "teacher") return Response.json({ error: "Ce membre du personnel n'est pas enseignant." }, { status: 400 });
  }

  const existingStudents = await db.select({ admissionNo: students.admissionNo }).from(students);
  const takenNumbers = existingStudents.map((row) => row.admissionNo);
  const admissionNo = String(body.admissionNo ?? "").trim().toUpperCase();
  if (admissionNo) {
    const [duplicate] = await db.select({ id: students.id, name: students.name }).from(students).where(eq(students.admissionNo, admissionNo)).limit(1);
    if (duplicate) {
      return Response.json(
        { error: `Le numéro d'admission « ${admissionNo} » appartient déjà à ${duplicate.name}. Utilisez la réinscription pour cet élève.` },
        { status: 409 },
      );
    }
  }
  const finalAdmissionNo = admissionNo || suggestAdmissionNo(takenNumbers, Number(year.startsOn.slice(0, 4)) || new Date().getFullYear());
  const confirm = body.confirm !== false;
  const note = body.note ? String(body.note).slice(0, 500) : null;

  const created = await db.transaction(async (tx) => {
    const [student] = await tx
      .insert(students)
      .values({
        name,
        admissionNo: finalAdmissionNo,
        age,
        level,
        status: "active",
        classId,
        teacherId,
        parentId,
        joinedAt: localDate(),
      })
      .returning();
    const dailyNewAyahs = dailyAyahsFor(level);
    await tx.insert(learningPlans).values({ studentId: student.id, dailyNewAyahs, dailyRevisionAyahs: dailyNewAyahs * 3 });
    await tx.insert(dailyGoals).values({ studentId: student.id, date: localDate(), memorizationTarget: dailyNewAyahs, revisionTarget: dailyNewAyahs * 3 });
    const [enrolment] = await tx
      .insert(studentEnrollments)
      .values({
        studentId: student.id,
        yearId,
        classId,
        status: confirm ? "confirmed" : "pending",
        note,
        requestedBy: user.id,
        requestedByRole: user.role,
        decidedBy: confirm ? user.id : null,
        decidedAt: confirm ? new Date().toISOString() : null,
      })
      .returning();
    return { student, enrolment };
  });

  if (confirm && parentId) {
    try {
      await db.insert(notifications).values({
        userId: parentId,
        studentId: created.student.id,
        title: "Inscription confirmée",
        body: `${year.label} · ${name} est inscrit${classId ? " dans sa classe" : ""}. Bienvenue à l'école.`,
        type: "enrollment",
      });
    } catch (error) {
      console.error("Registration notification failed", error);
    }
  }

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: "academic_year.registration.create",
    entityType: "student",
    entityId: created.student.id,
    groupId: classId,
    after: { status: confirm ? "confirmed" : "pending", yearId, label: year.label, admissionNo: finalAdmissionNo },
    metadata: { level, age, classId },
  });

  return Response.json(
    {
      student: created.student,
      enrolment: created.enrolment,
      admissionNo: finalAdmissionNo,
      message: confirm
        ? `${name} est inscrit dans « ${year.label} » (N° ${finalAdmissionNo}).`
        : `${name} est créé ; son inscription dans « ${year.label} » attend votre validation (N° ${finalAdmissionNo}).`,
    },
    { status: 201 },
  );
}

export async function PUT(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Seule la direction importe une liste d'élèves." }, { status: 403 });
  }

  let body: { yearId?: number; csv?: string; xlsx?: string; commit?: boolean; confirm?: boolean };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const yearId = Number(body.yearId);
  if (!Number.isSafeInteger(yearId) || yearId <= 0) {
    return Response.json({ error: "Un yearId valide est requis." }, { status: 400 });
  }
  const year = await loadYear(yearId);
  if (!year) return Response.json({ error: "Année introuvable." }, { status: 404 });

  const csv = String(body.csv ?? "");
  const xlsx = String(body.xlsx ?? "");
  if (csv.length > 2_000_000 || xlsx.length > 4_000_000) {
    // Un classeur en base64 pèse ~4/3 de son poids réel : 4 M de texte ≈ 3 Mo de
    // fichier, ce qui couvre une liste d'école avec de la marge.
    return Response.json({ error: "Fichier trop volumineux : 2 Mo maximum (3 Mo pour un classeur Excel)." }, { status: 413 });
  }
  if (!csv.trim() && !xlsx.trim()) {
    return Response.json({ error: "Aucun fichier reçu : choisissez un CSV ou un classeur Excel." }, { status: 400 });
  }

  const [existingStudents, classRows, enrolmentRows] = await Promise.all([
    db.select({ id: students.id, name: students.name, admissionNo: students.admissionNo, classId: students.classId, status: students.status }).from(students),
    db.select({ id: classes.id, name: classes.name }).from(classes),
    db.select().from(studentEnrollments).where(eq(studentEnrollments.yearId, yearId)),
  ]);

  // Un seul plan pour les deux formats : l'aperçu, les refus nommés et les numéros
  // de ligne ne peuvent pas diverger entre un CSV et un classeur.
  const plan: IntakePlan = xlsx.trim()
    ? planIntakeXlsx({ bytes: new Uint8Array(Buffer.from(xlsx, "base64")), classes: classRows, existingStudents })
    : planIntake({ csv, classes: classRows, existingStudents });
  if (plan.error) return Response.json({ error: plan.error, preview: plan }, { status: 400 });

  const commit = body.commit === true;
  const confirm = body.confirm !== false;
  const summary = intakeSummary(plan);

  if (!commit) {
    // Aperçu : aucune écriture, aucune réservation de numéro.
    return Response.json({ preview: plan, summary, commit: false, confirm });
  }

  if (year.status === "closed") {
    return Response.json(
      { error: `L'année « ${year.label} » est clôturée : on n'y inscrit personne. Rouvrez-la explicitement si nécessaire.`, preview: plan },
      { status: 409 },
    );
  }

  const takenNumbers = existingStudents.map((row) => row.admissionNo);
  const enrolmentByStudent = new Map(enrolmentRows.map((row) => [row.studentId, row]));
  const studentById = new Map(existingStudents.map((row) => [row.id, row]));

  const result = await db.transaction(async (tx) => {
    let created = 0;
    let enrolled = 0;
    const rejected: { line: number; name: string; reason: string }[] = [];

    for (const entry of plan.entries) {
      if (entry.status === "rejected") {
        rejected.push({ line: entry.line, name: entry.name, reason: entry.reason ?? "Ligne refusée." });
        continue;
      }

      if (entry.status === "existing") {
        const student = entry.studentId === null ? null : studentById.get(entry.studentId) ?? null;
        const check = checkEnrolment({ year, student, existing: student ? enrolmentByStudent.get(student.id) ?? null : null });
        if (!student || !check.ok) {
          rejected.push({ line: entry.line, name: entry.name, reason: check.ok ? "Élève introuvable." : check.message });
          continue;
        }
        const values = {
          studentId: student.id,
          yearId,
          classId: entry.classId ?? student.classId ?? null,
          status: confirm ? "confirmed" : "pending",
          note: entry.note || null,
          requestedBy: user.id,
          requestedByRole: user.role,
          decidedBy: confirm ? user.id : null,
          decidedAt: confirm ? new Date().toISOString() : null,
        };
        if (check.action === "update") {
          const current = enrolmentByStudent.get(student.id)!;
          await tx.update(studentEnrollments).set(values).where(eq(studentEnrollments.id, current.id));
        } else {
          await tx.insert(studentEnrollments).values(values);
        }
        if (confirm && entry.classId !== null) {
          await tx.update(students).set({ classId: entry.classId }).where(eq(students.id, student.id));
        }
        enrolled += 1;
        continue;
      }

      // Nouvel élève : numéro fourni, sinon généré dans la série de l'école.
      const admissionNo = entry.admissionNo || suggestAdmissionNo(takenNumbers, Number(year.startsOn.slice(0, 4)) || new Date().getFullYear());
      takenNumbers.push(admissionNo);
      const [student] = await tx
        .insert(students)
        .values({
          name: entry.name,
          admissionNo,
          age: entry.age ?? 1,
          level: entry.level,
          status: "active",
          classId: entry.classId,
          joinedAt: localDate(),
          // V5-6.24 — identité reprise du fichier. Écrite **à la création**
          // seulement : une réinscription ne réécrit jamais la fiche d'un élève
          // déjà connu (l'import reste insert-only).
          birthDate: entry.birthDate,
          gender: entry.gender ?? undefined,
          guardianName: entry.guardianName || null,
          guardianPhone: entry.guardianPhone || null,
        })
        .returning();
      const dailyNewAyahs = dailyAyahsFor(entry.level);
      await tx.insert(learningPlans).values({ studentId: student.id, dailyNewAyahs, dailyRevisionAyahs: dailyNewAyahs * 3 });
      await tx.insert(dailyGoals).values({ studentId: student.id, date: localDate(), memorizationTarget: dailyNewAyahs, revisionTarget: dailyNewAyahs * 3 });
      await tx.insert(studentEnrollments).values({
        studentId: student.id,
        yearId,
        classId: entry.classId,
        status: confirm ? "confirmed" : "pending",
        note: entry.note || null,
        requestedBy: user.id,
        requestedByRole: user.role,
        decidedBy: confirm ? user.id : null,
        decidedAt: confirm ? new Date().toISOString() : null,
      });
      created += 1;
    }

    return { created, enrolled, rejected };
  });

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: "academic_year.registration.import",
    entityType: "academic_year",
    entityId: year.id,
    after: { created: result.created, enrolled: result.enrolled, rejected: result.rejected.length, status: confirm ? "confirmed" : "pending" },
    metadata: { label: year.label, lines: plan.counts.total },
  });

  const parts = [
    result.created ? `${result.created} nouvel élève${result.created > 1 ? "s" : ""}` : null,
    result.enrolled ? `${result.enrolled} réinscription${result.enrolled > 1 ? "s" : ""}` : null,
    result.rejected.length ? `${result.rejected.length} ligne${result.rejected.length > 1 ? "s" : ""} refusée${result.rejected.length > 1 ? "s" : ""}` : null,
  ].filter(Boolean);

  return Response.json(
    {
      created: result.created,
      enrolled: result.enrolled,
      rejected: result.rejected,
      status: confirm ? "confirmed" : "pending",
      enrolmentLabel: enrolmentStatusLabel(confirm ? "confirmed" : "pending"),
      message: parts.length ? `${parts.join(", ")}.` : "Rien n'a été importé.",
    },
    { status: result.created + result.enrolled ? 201 : 409 },
  );
}
