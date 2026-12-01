import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  achievements, challengeEntries, challenges, dailyGoals, learningPlans, memorizations,
  notifications, revisions, students,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canAccessStudent } from "@/lib/student-access";
import { localDate, nextInterval } from "@/lib/planner";
import { getSurah } from "@/lib/quran";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json() as Record<string, unknown>;
  const action = String(body.action || "");
  try {
    if (action === "complete-revision") {
      const revisionId = Number(body.revisionId);
      const result = ["excellent", "good", "needs-work"].includes(String(body.result)) ? String(body.result) : "good";
      const current = await db.select().from(revisions).where(eq(revisions.id, revisionId)).limit(1);
      if (!current[0]) return Response.json({ error: "Revision not found." }, { status: 404 });
      if (!(await canAccessStudent(user, current[0].studentId, "learning"))) return Response.json({ error: "Forbidden" }, { status: 403 });
      if (current[0].completedAt) return Response.json({ error: "This revision is already complete." }, { status: 409 });
      const memorizationId = current[0].memorizationId;
      let memory: (typeof memorizations.$inferSelect) | undefined;
      if (memorizationId !== null) {
        memory = (await db.select().from(memorizations).where(eq(memorizations.id, memorizationId)).limit(1))[0];
      }
      const delta = result === "excellent" ? 9 : result === "good" ? 4 : -13;
      const mastery = memory ? Math.max(5, Math.min(100, memory.mastery + delta)) : 0;
      const lapses = memory ? memory.lapses + (result === "needs-work" ? 1 : 0) : 0;
      const interval = memory ? nextInterval(mastery, memory.difficulty, lapses) : 2;
      const earned = result === "excellent" ? 35 : result === "good" ? 25 : 10;
      const errorCount = Math.max(0, Number(body.errorCount) || (result === "needs-work" ? 3 : 0));
      const updated = await db.update(revisions).set({
        completedAt: new Date(), result, errorCount,
        notes: String(body.notes || current[0].notes || ""),
      }).where(eq(revisions.id, revisionId)).returning();
      let updatedMemory = null;
      if (memory) {
        updatedMemory = (await db.update(memorizations).set({
          mastery, lapses, lastRecited: localDate(), nextReview: localDate(interval),
          status: mastery >= 70 ? "memorized" : memory.status,
        }).where(eq(memorizations.id, memory.id)).returning())[0];
      }
      const amount = memory ? memory.toAyah - memory.fromAyah + 1 : 1;
      const goal = await db.select().from(dailyGoals).where(and(eq(dailyGoals.studentId, current[0].studentId), eq(dailyGoals.date, localDate()))).limit(1);
      let updatedGoal;
      if (goal[0]) {
        updatedGoal = (await db.update(dailyGoals).set({ revisedCompleted: sql`${dailyGoals.revisedCompleted} + ${amount}` }).where(eq(dailyGoals.id, goal[0].id)).returning())[0];
      } else {
        updatedGoal = (await db.insert(dailyGoals).values({ studentId: current[0].studentId, date: localDate(), revisionTarget: amount * 2, revisedCompleted: amount }).returning())[0];
      }
      const updatedStudent = (await db.update(students).set({ points: sql`${students.points} + ${earned}`, streak: sql`CASE WHEN ${students.lastActive} = ${localDate()} THEN ${students.streak} WHEN ${students.lastActive} = ${localDate(-1)} THEN ${students.streak} + 1 ELSE 1 END`, lastActive: localDate() }).where(eq(students.id, current[0].studentId)).returning())[0];
      return Response.json({ revision: updated[0], memory: updatedMemory, goal: updatedGoal, student: updatedStudent, earned });
    }

    if (action === "log-hifz") {
      const studentId = Number(body.studentId);
      const surah = getSurah(Number(body.surahNumber));
      const fromAyah = Math.max(1, Number(body.fromAyah) || 1);
      const toAyah = Math.min(surah.ayahs.length, Math.max(fromAyah, Number(body.toAyah) || fromAyah));
      const difficulty = Math.max(1, Math.min(5, Number(body.difficulty) || surah.difficulty));
      const mastery = Math.max(5, Math.min(100, Number(body.mastery) || 60));
      const complete = fromAyah === 1 && toAyah === surah.ayahs.length && mastery >= 70;
      const student = (await db.select().from(students).where(eq(students.id, studentId)).limit(1))[0];
      if (!student) return Response.json({ error: "Student not found." }, { status: 404 });
      if (!(await canAccessStudent(user, studentId, "learning"))) return Response.json({ error: "Forbidden" }, { status: 403 });
      const memory = (await db.insert(memorizations).values({
        studentId, surahNumber: surah.number, surahName: surah.name, fromAyah, toAyah, page: surah.page,
        status: complete ? "memorized" : "learning", mastery, difficulty, lastRecited: localDate(), nextReview: localDate(nextInterval(mastery, difficulty, 0)),
      }).returning())[0];
      const amount = toAyah - fromAyah + 1;
      const earned = amount * 10 + (complete ? 100 : 0);
      const updatedStudent = (await db.update(students).set({ points: sql`${students.points} + ${earned}`, streak: sql`CASE WHEN ${students.lastActive} = ${localDate()} THEN ${students.streak} WHEN ${students.lastActive} = ${localDate(-1)} THEN ${students.streak} + 1 ELSE 1 END`, lastActive: localDate() }).where(eq(students.id, studentId)).returning())[0];
      const goal = (await db.select().from(dailyGoals).where(and(eq(dailyGoals.studentId, studentId), eq(dailyGoals.date, localDate()))).limit(1))[0];
      const updatedGoal = goal
        ? (await db.update(dailyGoals).set({ memorizedCompleted: sql`${dailyGoals.memorizedCompleted} + ${amount}` }).where(eq(dailyGoals.id, goal.id)).returning())[0]
        : (await db.insert(dailyGoals).values({ studentId, date: localDate(), memorizationTarget: amount, memorizedCompleted: amount }).returning())[0];
      let achievement = null;
      if (complete) {
        const certificateCode = `NQS-CERT-${student.admissionNo}-${surah.number}`;
        const existing = await db.select().from(achievements).where(eq(achievements.certificateCode, certificateCode)).limit(1);
        if (!existing.length) {
          achievement = (await db.insert(achievements).values({
            studentId, title: `${surah.name} Complete`, type: "surah",
            description: `Memorised all ${surah.ayahs.length} Ayahs with ${mastery}% mastery.`, points: 100, certificateCode,
          }).returning())[0];
          if (student.parentId) await db.insert(notifications).values({ userId: student.parentId, studentId, title: `Milestone: ${surah.name} complete`, body: `${student.name} completed ${surah.name} and unlocked a digital certificate.`, type: "milestone" });
        }
      }
      return Response.json({ memory, student: updatedStudent, goal: updatedGoal, achievement, earned }, { status: 201 });
    }

    if (action === "save-plan") {
      const planStudentId = Number(body.studentId);
      if (!(await canAccessStudent(user, planStudentId, "learning"))) return Response.json({ error: "Forbidden" }, { status: 403 });
      const studentId = Number(body.studentId);
      const values = {
        dailyNewAyahs: Math.max(1, Math.min(20, Number(body.dailyNewAyahs) || 3)),
        dailyRevisionAyahs: Math.max(1, Math.min(100, Number(body.dailyRevisionAyahs) || 10)),
        sessionsPerWeek: Math.max(1, Math.min(7, Number(body.sessionsPerWeek) || 5)),
        focus: String(body.focus || "Accurate memorisation and consistent revision"), pace: String(body.pace || "Steady"), updatedAt: new Date(),
      };
      const existing = (await db.select().from(learningPlans).where(eq(learningPlans.studentId, studentId)).limit(1))[0];
      const plan = existing
        ? (await db.update(learningPlans).set(values).where(eq(learningPlans.id, existing.id)).returning())[0]
        : (await db.insert(learningPlans).values({ studentId, ...values }).returning())[0];
      const goal = (await db.select().from(dailyGoals).where(and(eq(dailyGoals.studentId, studentId), eq(dailyGoals.date, localDate()))).limit(1))[0];
      const updatedGoal = goal
        ? (await db.update(dailyGoals).set({ memorizationTarget: values.dailyNewAyahs, revisionTarget: values.dailyRevisionAyahs }).where(eq(dailyGoals.id, goal.id)).returning())[0]
        : (await db.insert(dailyGoals).values({ studentId, date: localDate(), memorizationTarget: values.dailyNewAyahs, revisionTarget: values.dailyRevisionAyahs }).returning())[0];
      return Response.json({ plan, goal: updatedGoal });
    }

    if (action === "join-challenge") {
      const challengeId = Number(body.challengeId);
      const studentId = Number(body.studentId);
      const student = (await db.select().from(students).where(eq(students.id, studentId)).limit(1))[0];
      if (!student) return Response.json({ error: "Student not found." }, { status: 404 });
      if (!(await canAccessStudent(user, studentId, "learning"))) return Response.json({ error: "Forbidden" }, { status: 403 });
      const entry = (await db.insert(challengeEntries).values({
        challengeId, studentId, participantName: String(body.participantName || `${student.name} Family`),
        progress: 1, note: String(body.note || "Started a shared Quran habit."),
      }).returning())[0];
      return Response.json({ entry, completed: false }, { status: 201 });
    }

    if (action === "challenge-progress") {
      const entryId = Number(body.entryId);
      const entry = (await db.select().from(challengeEntries).where(eq(challengeEntries.id, entryId)).limit(1))[0];
      if (!entry) return Response.json({ error: "Challenge entry not found." }, { status: 404 });
      if (entry.studentId == null || !(await canAccessStudent(user, entry.studentId, "learning"))) return Response.json({ error: "Forbidden" }, { status: 403 });
      const challenge = (await db.select().from(challenges).where(eq(challenges.id, entry.challengeId)).limit(1))[0];
      const progress = Math.min(challenge?.target ?? entry.progress + 1, entry.progress + 1);
      const completedNow = progress === challenge?.target && entry.progress < progress;
      const updated = (await db.update(challengeEntries).set({ progress, updatedAt: new Date(), note: String(body.note || entry.note || "") }).where(eq(challengeEntries.id, entryId)).returning())[0];
      let updatedStudent;
      let achievement = null;
      if (completedNow && entry.studentId && challenge) {
        updatedStudent = (await db.update(students).set({ points: sql`${students.points} + ${challenge.rewardPoints}` }).where(eq(students.id, entry.studentId)).returning())[0];
        achievement = (await db.insert(achievements).values({
          studentId: entry.studentId, title: challenge.title, type: "challenge",
          description: `Completed ${challenge.target} ${challenge.metric} together with family.`,
          points: challenge.rewardPoints,
        }).returning())[0];
      }
      return Response.json({ entry: updated, completed: completedNow, student: updatedStudent, achievement });
    }
    return Response.json({ error: "Unknown learning action." }, { status: 400 });
  } catch (error) {
    console.error(`Learning action ${action} failed`, error);
    return Response.json({ error: "This learning update could not be saved." }, { status: 500 });
  }
}
