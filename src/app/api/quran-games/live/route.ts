import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  qgCustomGames, qgLiveRooms, qgPlayerProfiles, qgQuestions, qgSessions, qgSettings, students,
  type QgLiveParticipant, type QgStudioQuestion,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ensureQgSeeded } from "@/lib/qg-seed";
import { shuffleArr } from "@/lib/qg-hifz";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });

function generateJoinCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

/** Fair competition score: 60% accuracy + 25% participation + 15% improvement over baseline. */
export function fairCompetitionScore(p: QgLiveParticipant, totalQuestions: number) {
  const acc = p.answered ? (p.correct / p.answered) * 100 : 0;
  const participation = totalQuestions ? (p.answered / totalQuestions) * 100 : 0;
  const improvement = Math.max(0, Math.min(100, acc - p.baselineAccuracy + 50));
  return Math.round(acc * 6 + participation * 2.5 + improvement * 1.5);
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  await ensureQgSeeded();
  const code = new URL(request.url).searchParams.get("code")?.trim().toUpperCase();
  if (code) {
    const [room] = await db.select().from(qgLiveRooms).where(eq(qgLiveRooms.code, code)).limit(1);
    if (!room) return fail("No classroom room found with that code.", 404);
    return Response.json({ room });
  }
  const rooms = await db.select().from(qgLiveRooms).orderBy(desc(qgLiveRooms.id)).limit(20);
  return Response.json({ rooms });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  await ensureQgSeeded();
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "");
  const isStaff = user.role === "admin" || user.role === "teacher";

  try {
    // 1. Host creates a live competition room with a 6-char join code
    if (action === "create") {
      if (!isStaff) return fail("Only teachers and administrators can host live classroom competitions.", 403);
      const [settings] = await db.select().from(qgSettings).where(eq(qgSettings.id, 1)).limit(1);
      if (user.role === "teacher" && settings && !settings.teacherCanHostLive) {
        return fail("Hosting live competitions is currently disabled for teachers.", 403);
      }

      const mode = ["individual", "team", "live"].includes(String(body.mode)) ? String(body.mode) : "team";
      const topicSlug = String(body.topicSlug ?? "noon-sakinah");
      const count = Math.max(4, Math.min(20, Number(body.questionCount) || 8));
      const lang = (["en", "fr", "ar"].includes(String(body.language)) ? String(body.language) : "en") as "en" | "fr" | "ar";
      const customGameId = body.customGameId ? Number(body.customGameId) : null;

      let questions: QgStudioQuestion[] = [];
      let title = String(body.title ?? "").trim();

      if (customGameId) {
        const [cg] = await db.select().from(qgCustomGames).where(eq(qgCustomGames.id, customGameId)).limit(1);
        if (cg && cg.questions.length) {
          questions = cg.questions.slice(0, count);
          if (!title) title = cg.title;
        }
      }

      if (!questions.length) {
        const bank = await db.select().from(qgQuestions).where(eq(qgQuestions.verified, true));
        const filtered = topicSlug === "all" ? bank : bank.filter((q) => q.topicSlug === topicSlug);
        const pool = shuffleArr(filtered.length >= 4 ? filtered : bank).slice(0, count);
        questions = pool.map((q) => ({
          id: `live-${q.id}`,
          topicSlug: q.topicSlug,
          difficulty: q.difficulty,
          prompt: lang === "ar" ? q.promptAr : lang === "fr" ? q.promptFr : q.promptEn,
          quranicText: q.quranicText ?? undefined,
          surahRef: q.surahRef ?? undefined,
          globalAyah: q.globalAyah ?? null,
          options: q.options.map((o) => (lang === "ar" ? o.ar : lang === "fr" ? o.fr : o.en)),
          correctIndex: q.correctIndex,
          explanation: lang === "ar" ? q.explanationAr : lang === "fr" ? q.explanationFr : q.explanationEn,
        }));
      }

      const teams = mode === "team"
        ? [
            { id: "emerald", name: "Emerald Lanterns", color: "#0F4C3A" },
            { id: "turquoise", name: "Turquoise Stars", color: "#0D9488" },
            { id: "gold", name: "Golden Quills", color: "#D99B26" },
          ]
        : [];

      const code = generateJoinCode();
      const [room] = await db.insert(qgLiveRooms).values({
        code,
        title: title || `Live Tajweed Challenge (${code})`,
        hostUserId: user.id,
        classId: body.classId ? Number(body.classId) : null,
        mode,
        gameKey: String(body.gameKey ?? "quick-fire"),
        customGameId,
        topicSlug,
        status: "lobby",
        currentIndex: 0,
        questions,
        teams,
        participants: [],
        deadline: body.deadline ? String(body.deadline) : null,
      }).returning();

      return Response.json({ room }, { status: 201 });
    }

    // 2. Student joins a room by 6-char code
    if (action === "join") {
      const code = String(body.code ?? "").trim().toUpperCase();
      const studentId = Number(body.studentId);
      const [room] = await db.select().from(qgLiveRooms).where(eq(qgLiveRooms.code, code)).limit(1);
      if (!room) return fail("Room code not found. Double-check the 6 characters on the board.", 404);
      if (room.status === "finished") return fail("This competition has already ended.");

      const [stu] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
      if (!stu) return fail("Student not found.", 404);

      const exists = room.participants.find((p) => p.studentId === studentId);
      if (exists) return Response.json({ room });

      const [profile] = await db.select().from(qgPlayerProfiles).where(eq(qgPlayerProfiles.studentId, studentId)).limit(1);
      const priorSessions = await db.select().from(qgSessions).where(eq(qgSessions.studentId, studentId));
      const baselineAccuracy = priorSessions.length
        ? Math.round(priorSessions.reduce((sum, s) => sum + s.accuracy, 0) / priorSessions.length)
        : 65;

      const teamId = room.mode === "team" && room.teams.length
        ? String(body.teamId || room.teams[room.participants.length % room.teams.length].id)
        : undefined;

      const nextParticipants: QgLiveParticipant[] = [
        ...room.participants,
        {
          studentId: stu.id,
          name: stu.name,
          avatarId: profile?.avatarId ?? "lantern",
          teamId,
          score: 0,
          correct: 0,
          answered: 0,
          baselineAccuracy,
          answers: {},
          joinedAt: new Date().toISOString(),
        },
      ];

      const [updated] = await db.update(qgLiveRooms).set({
        participants: nextParticipants,
        updatedAt: new Date(),
      }).where(eq(qgLiveRooms.id, room.id)).returning();

      return Response.json({ room: updated });
    }

    // 3. Student submits an answer in real time
    if (action === "answer") {
      const code = String(body.code ?? "").trim().toUpperCase();
      const studentId = Number(body.studentId);
      const questionIndex = Number(body.questionIndex);
      const choice = Number(body.choice);
      const responseMs = Math.max(300, Math.min(60000, Number(body.responseMs) || 4000));

      const [room] = await db.select().from(qgLiveRooms).where(eq(qgLiveRooms.code, code)).limit(1);
      if (!room) return fail("Room not found.", 404);
      if (room.status !== "active") return fail("Waiting for the teacher to resume the competition.");
      const q = room.questions[questionIndex];
      if (!q) return fail("Invalid question.");

      const ok = choice === q.correctIndex;
      const updatedParticipants = room.participants.map((p) => {
        if (p.studentId !== studentId) return p;
        if (p.answers[String(questionIndex)]) return p; // already answered
        const nextAnswers = { ...p.answers, [String(questionIndex)]: { choice, ok, responseMs } };
        const nextCorrect = p.correct + (ok ? 1 : 0);
        const nextAnswered = p.answered + 1;
        const nextP: QgLiveParticipant = { ...p, correct: nextCorrect, answered: nextAnswered, answers: nextAnswers };
        nextP.score = fairCompetitionScore(nextP, room.questions.length);
        return nextP;
      });

      const [updated] = await db.update(qgLiveRooms).set({
        participants: updatedParticipants,
        updatedAt: new Date(),
      }).where(eq(qgLiveRooms.id, room.id)).returning();

      return Response.json({ room: updated, ok, correctIndex: q.correctIndex, explanation: q.explanation });
    }

    // 4. Host controls: start | pause | resume | next | finish
    if (action === "control") {
      if (!isStaff) return fail("Only teachers can control a live room.", 403);
      const code = String(body.code ?? "").trim().toUpperCase();
      const command = String(body.command ?? "");
      const [room] = await db.select().from(qgLiveRooms).where(eq(qgLiveRooms.code, code)).limit(1);
      if (!room) return fail("Room not found.", 404);

      if (command === "start" || command === "resume") {
        const [updated] = await db.update(qgLiveRooms).set({ status: "active", updatedAt: new Date() }).where(eq(qgLiveRooms.id, room.id)).returning();
        return Response.json({ room: updated });
      }
      if (command === "pause") {
        const [updated] = await db.update(qgLiveRooms).set({ status: "paused", updatedAt: new Date() }).where(eq(qgLiveRooms.id, room.id)).returning();
        return Response.json({ room: updated });
      }
      if (command === "next") {
        const nextIdx = room.currentIndex + 1;
        if (nextIdx >= room.questions.length) {
          // Auto-finish if past last question
          return await finishRoom(room);
        }
        const [updated] = await db.update(qgLiveRooms).set({ currentIndex: nextIdx, updatedAt: new Date() }).where(eq(qgLiveRooms.id, room.id)).returning();
        return Response.json({ room: updated });
      }
      if (command === "finish") {
        return await finishRoom(room);
      }
      if (command === "assign-team") {
        const targetStudentId = Number(body.studentId);
        const teamId = String(body.teamId ?? "");
        const nextParticipants = room.participants.map((p) => (p.studentId === targetStudentId ? { ...p, teamId } : p));
        const [updated] = await db.update(qgLiveRooms).set({ participants: nextParticipants, updatedAt: new Date() }).where(eq(qgLiveRooms.id, room.id)).returning();
        return Response.json({ room: updated });
      }
      if (command === "kick") {
        const targetStudentId = Number(body.studentId);
        const nextParticipants = room.participants.filter((p) => p.studentId !== targetStudentId);
        const [updated] = await db.update(qgLiveRooms).set({ participants: nextParticipants, updatedAt: new Date() }).where(eq(qgLiveRooms.id, room.id)).returning();
        return Response.json({ room: updated });
      }
      return fail("Unknown host command.");
    }

    return fail("Unknown live room action.");
  } catch (err) {
    console.error("Live room API error:", err);
    return fail("Live room update failed.", 500);
  }
}

async function finishRoom(room: typeof qgLiveRooms.$inferSelect) {
  const [updated] = await db.update(qgLiveRooms).set({ status: "finished", updatedAt: new Date() }).where(eq(qgLiveRooms.id, room.id)).returning();
  // Persist every participant's score & XP into qgSessions and student points
  for (const p of room.participants) {
    if (p.answered === 0) continue;
    const acc = Math.round((p.correct / p.answered) * 100);
    const xpEarned = Math.max(20, p.correct * 12 + (acc >= 75 ? 25 : 10));
    await db.insert(qgSessions).values({
      studentId: p.studentId,
      gameKey: room.gameKey,
      customGameId: room.customGameId,
      category: "classroom",
      topicSlug: room.topicSlug,
      difficulty: 2,
      questionsTotal: p.answered,
      correctCount: p.correct,
      accuracy: acc,
      avgResponseMs: 3500,
      durationSec: room.questions.length * 25,
      score: p.score,
      xpEarned,
      weakTopics: acc < 70 ? [room.topicSlug] : [],
    });
    await db.update(students).set({ points: sql`${students.points} + ${xpEarned}` }).where(eq(students.id, p.studentId));
  }
  return Response.json({ room: updated, savedResults: true });
}
