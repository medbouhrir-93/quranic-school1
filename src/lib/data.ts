import { db } from "@/db";
import {
  achievements, announcements, assignments, attendance, challengeEntries, challenges, classes,
  dailyGoals, evaluations, events, expenses, learningPlans, memorizations, notifications,
  payments, paymentReminders, recordings, revisions, staff, students,
  nouraniaAssignments, nouraniaAudio, nouraniaCompetitions, nouraniaGames, nouraniaMastery, nouraniaProgress, nouraniaResults, nouraniaReviews,
  qgAssignments, qgCustomGames, qgLiveRooms, qgPlayerProfiles, qgQuestions, qgSessions, qgSettings, qgTopicMastery, qgTopics,
} from "@/db/schema";
import { runPaymentReminders } from "@/lib/payment-reminders";
import { ensureSeeded } from "@/db/seed";
import { ensureQgSeeded } from "@/lib/qg-seed";
import type { SchoolData } from "@/lib/types";
import { buildRevisionQueue, localDate } from "@/lib/planner";
import { scopeSchoolData, type ViewerScope } from "@/lib/data-scope";
import { getEffectiveGroupIds } from "@/lib/school-access";
import { and, eq } from "drizzle-orm";

async function ensureDailySchedules() {
  const [studentRows, memories, revisionRows, goalRows, planRows, notificationRows, gameAssignments, gameSessions] = await Promise.all([
    db.select().from(students), db.select().from(memorizations), db.select().from(revisions),
    db.select().from(dailyGoals), db.select().from(learningPlans), db.select().from(notifications),
    db.select().from(qgAssignments), db.select().from(qgSessions),
  ]);
  const today = localDate();
  const missingGoals = studentRows.filter((student) => student.status === "active" && !goalRows.some((goal) => goal.studentId === student.id && goal.date === today));
  for (const student of missingGoals) {
    const plan = planRows.find((item) => item.studentId === student.id);
    await db.insert(dailyGoals).values({
      studentId: student.id, date: today,
      memorizationTarget: plan?.dailyNewAyahs ?? 3, revisionTarget: plan?.dailyRevisionAyahs ?? 10,
    }).onConflictDoNothing();
    if (student.parentId) await db.insert(notifications).values({
      userId: student.parentId, studentId: student.id, title: "Today’s Quran plan is ready",
      body: `${plan?.dailyNewAyahs ?? 3} new Ayahs and ${plan?.dailyRevisionAyahs ?? 10} revision Ayahs. A little consistency goes a long way.`, type: "daily",
    });
  }
  if (new Date().getHours() >= 17) {
    for (const student of studentRows) {
      const goal = goalRows.find((item) => item.studentId === student.id && item.date === today);
      const plan = planRows.find((item) => item.studentId === student.id);
      const newTarget = goal?.memorizationTarget ?? plan?.dailyNewAyahs ?? 3;
      const revisionTarget = goal?.revisionTarget ?? plan?.dailyRevisionAyahs ?? 10;
      const incomplete = (goal?.memorizedCompleted ?? 0) < newTarget || (goal?.revisedCompleted ?? 0) < revisionTarget;
      const alreadySent = notificationRows.some((item) => item.studentId === student.id && item.type === "reminder" && item.body.startsWith(today));
      if (student.parentId && incomplete && !alreadySent) await db.insert(notifications).values({
        userId: student.parentId, studentId: student.id, title: "Gentle Quran plan reminder",
        body: `${today} · ${student.name} still has ${Math.max(0, newTarget - (goal?.memorizedCompleted ?? 0))} new Ayahs and ${Math.max(0, revisionTarget - (goal?.revisedCompleted ?? 0))} revision Ayahs planned. A short session together can be enough.`, type: "reminder",
      });
    }
  }
  // Automatic parent reminders for due/overdue Quran Games assignments not yet completed
  for (const assign of gameAssignments) {
    if (!assign.dueDate || assign.dueDate > today) continue;
    const targets = studentRows.filter((s) => s.parentId && (assign.studentId === s.id || (assign.classId !== null && assign.classId === s.classId)));
    for (const s of targets) {
      const done = gameSessions.some((sess) => sess.studentId === s.id && sess.gameKey === assign.gameKey && sess.createdAt >= assign.createdAt);
      const tag = `qg-rem:${assign.id}:${today}`;
      const already = notificationRows.some((n) => n.studentId === s.id && n.body.includes(tag));
      if (!done && !already) {
        await db.insert(notifications).values({
          userId: s.parentId!,
          studentId: s.id,
          type: "reminder",
          title: "Assigned Quran Game Reminder",
          body: `${s.name} still has "${assign.gameKey.replace(/-/g, " ")}" assigned (due ${assign.dueDate}). A quick 5-minute round will complete it! [${tag}]`,
        });
      }
    }
  }
  const pending = new Set(revisionRows.filter((revision) => !revision.completedAt && revision.memorizationId).map((revision) => revision.memorizationId));
  const queue = buildRevisionQueue(memories.filter((memory) => memory.nextReview <= localDate(7) && !pending.has(memory.id)));
  for (const item of queue) {
    await db.insert(revisions).values({
      studentId: item.studentId, memorizationId: item.id,
      title: `${item.surahName} ${item.fromAyah}–${item.toAyah}`, scheduledFor: item.nextReview,
      priority: item.priority, source: "smart", notes: item.reason,
    });
  }
}

/**
 * V5.1 — Le tableau de bord ne livre QUE ce que l'utilisateur a le droit de voir.
 *
 * Jusqu'ici `getSchoolData()` renvoyait toutes les tables à tout le monde : un
 * enseignant recevait dans son navigateur les élèves des autres classes, les
 * salaires, les dépenses et les coordonnées des familles. Les routes d'API étaient
 * déjà filtrées, mais la page elle-même ne l'était pas — et ce qu'un navigateur
 * reçoit, il peut le lire.
 *
 * Le filtrage est fait ici, une fois, plutôt que dans chaque écran : un écran
 * oublié ne peut plus exposer une donnée que le serveur n'envoie pas.
 */
export async function getSchoolData(user?: { id: number; role: string } | null): Promise<SchoolData> {
  await ensureSeeded();
  await ensureQgSeeded();
  await ensureDailySchedules();
  // Automatic tuition follow-up (idempotent). Never block the dashboard on it.
  await runPaymentReminders().catch((error) => console.error("Payment reminders failed", error));
  const result = await Promise.all([
    db.select().from(students), db.select().from(staff), db.select().from(classes),
    db.select().from(learningPlans), db.select().from(memorizations), db.select().from(revisions),
    db.select().from(dailyGoals), db.select().from(assignments), db.select().from(evaluations),
    db.select().from(recordings), db.select().from(attendance), db.select().from(payments),
    // V5-6.36 — colonnes explicites : le tableau de bord n'a jamais eu besoin du
    // statut de paiement d'une dépense. Les nommer le rend indifférent à l'ordre
    // d'application des migrations (un écran ne tombe plus sur « Failed query »).
    db.select({
      id: expenses.id,
      category: expenses.category,
      vendor: expenses.vendor,
      amount: expenses.amount,
      date: expenses.date,
      notes: expenses.notes,
    }).from(expenses),
    db.select().from(announcements), db.select().from(events),
    db.select().from(notifications), db.select().from(achievements), db.select().from(challenges),
    db.select().from(challengeEntries), db.select().from(paymentReminders),
    db.select().from(nouraniaProgress), db.select().from(nouraniaResults), db.select().from(nouraniaMastery), db.select().from(nouraniaGames),
    db.select().from(nouraniaAssignments), db.select().from(nouraniaReviews), db.select().from(nouraniaCompetitions),
    db.select({ item: nouraniaAudio.item, recordedBy: nouraniaAudio.recordedBy }).from(nouraniaAudio),
    db.select().from(qgTopics), db.select().from(qgQuestions), db.select().from(qgCustomGames), db.select().from(qgSessions),
    db.select().from(qgTopicMastery), db.select().from(qgPlayerProfiles), db.select().from(qgAssignments), db.select().from(qgLiveRooms),
    db.select().from(qgSettings),
  ]);
  const keys: (keyof SchoolData)[] = [
    "students", "staff", "classes", "learningPlans", "memorizations", "revisions", "dailyGoals",
    "assignments", "evaluations", "recordings", "attendance", "payments", "expenses", "announcements",
    "events", "notifications", "achievements", "challenges", "challengeEntries", "paymentReminders",
    "nouraniaProgress", "nouraniaResults", "nouraniaMastery", "nouraniaGames", "nouraniaAssignments", "nouraniaReviews", "nouraniaCompetitions", "nouraniaAudio",
    "qgTopics", "qgQuestions", "qgCustomGames", "qgSessions", "qgTopicMastery", "qgPlayerProfiles", "qgAssignments", "qgLiveRooms", "qgSettings",
  ];
  const data = Object.fromEntries(keys.map((key, index) => [key, result[index]])) as unknown as SchoolData;

  if (!user) return data;
  if (user.role === "admin") return data;

  const scope: ViewerScope = { role: user.role, userId: user.id, staffIds: [], classIds: [] };
  if (user.role === "teacher") {
    const rows = await db
      .select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.userId, user.id), eq(staff.role, "teacher"), eq(staff.status, "active")));
    scope.staffIds = rows.map((row) => row.id);
    scope.classIds = await getEffectiveGroupIds("otrojah", user.id);
  }
  return scopeSchoolData(data, scope);
}
