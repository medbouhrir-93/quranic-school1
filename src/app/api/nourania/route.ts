import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  achievements, nouraniaAssignments, nouraniaAudio, nouraniaCompetitions, nouraniaGames, nouraniaMastery,
  nouraniaProgress, nouraniaResults, nouraniaReviews, notifications, students,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canAccessStudent } from "@/lib/student-access";
import { GAME_TYPES, GAMES_TO_COMPLETE, PASS_SCORE, findItem, lessonItems, planGame, scoreOf, starsOf, xpOf, type GameType } from "@/lib/nourania";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const isStaff = (user: User) => user.role === "admin" || user.role === "teacher";
const lessonOk = (value: unknown) => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 17;
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

async function canActFor(user: User, studentId: number) {
  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) return null;
  // V5: teachers are scoped to students they actually hold (permanent or active replacement).
  if (user.role === "admin") return student;
  if (user.role === "teacher") return (await canAccessStudent(user, studentId)) ? student : null;
  if ((user.role === "parent" && student.parentId === user.id) || (user.role === "student" && student.userId === user.id)) return student;
  return null;
}

/** The model name setting is ignored unless it looks like one (it has been seen holding other values). */
function aiModel() {
  const configured = (process.env.NOURANIA_AI_MODEL || process.env.OPENAI_MODEL || "").trim();
  return /^[a-z0-9][a-z0-9.\-:]{1,48}$/i.test(configured) && !/^nvapi/i.test(configured) ? configured : "gpt-4o-mini";
}

/** Asks the AI model to interpret a teacher's objective. Returns null (with a reason) when it cannot. */
async function aiHint(objective: string): Promise<{ hint?: Record<string, unknown>; error?: string }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return { error: "No AI key is configured." };
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        model: aiModel(), response_format: { type: "json_object" }, temperature: 0.2,
        messages: [
          { role: "system", content: `You help a Quran teacher plan one practice game for the Al-Qaida An-Nourania method. Reply with JSON only: {"lessonIds": number[], "letters": string[], "gameType": string, "difficulty": 1|2|3, "title": string, "description": string}.
Lessons: 1 individual letters, 2 connected letters, 3 disjointed letters, 4 harakat (fatha, kasra, damma), 5 tanween, 6 harakat and tanween exercises, 7 small alif/waw/yaa, 8 madd and leen, 9 madd and tanween exercises, 10 sukoon, 11 sukoon exercises, 12 shaddah, 13 shaddah exercises, 14 shaddah with sukoon, 15 shaddah with tanween, 16 shaddah with madd, 17 comprehensive revision.
gameType is one of: ${GAME_TYPES.join(", ")}.
"letters" may only contain single Arabic letters to focus on (or be empty). Never write Arabic words or sentences: the game's content is taken from a teacher-reviewed bank, not from you. Write title and description in the language of the request.` },
          { role: "user", content: objective.slice(0, 600) },
        ],
      }),
    });
    const data = await response.json() as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
    if (!response.ok) return { error: data.error?.message?.slice(0, 160) ?? `AI service error ${response.status}` };
    return { hint: JSON.parse(data.choices?.[0]?.message?.content ?? "{}") as Record<string, unknown> };
  } catch (error) {
    return { error: error instanceof Error ? error.message.slice(0, 160) : "AI request failed" };
  }
}

async function hiddenByLesson() {
  const reviews = await db.select().from(nouraniaReviews);
  return { reviews, hidden: Object.fromEntries(reviews.map((review) => [review.lessonId, review.hidden])) as Record<number, string[]> };
}

async function grantBadge(studentId: number, title: string, description: string, points: number) {
  const existing = await db.select({ id: achievements.id }).from(achievements).where(and(eq(achievements.studentId, studentId), eq(achievements.title, title), eq(achievements.type, "nourania"))).limit(1);
  if (existing.length) return null;
  const [row] = await db.insert(achievements).values({ studentId, title, type: "nourania", description, points }).returning();
  return row;
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  const item = new URL(request.url).searchParams.get("audio");
  if (!item) return fail("Missing item");
  const [row] = await db.select().from(nouraniaAudio).where(eq(nouraniaAudio.item, item)).limit(1);
  if (!row) return fail("No recording", 404);
  const bytes = Buffer.from(row.audioData, "base64");
  return new Response(bytes, { headers: { "Content-Type": row.mime, "Content-Length": String(bytes.length), "Cache-Control": "private, max-age=300" } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Unauthorized", 401);
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "");
  const staff = isStaff(user);
  const staffOnly = ["enrol", "progress", "review", "assign", "assign-delete", "game-save", "game-status", "game-delete", "ai-plan", "competition-save", "competition-delete", "audio-save", "audio-delete"];
  if (staffOnly.includes(action) && !staff) return fail("Only teachers and administrators can do this.", 403);

  try {
    // ───────── A finished game ─────────
    if (action === "result") {
      const studentId = Number(body.studentId);
      const lessonId = Number(body.lessonId);
      const gameType = String(body.gameType ?? "");
      const mode = ["solo", "assignment", "tutor"].includes(String(body.mode)) ? String(body.mode) : "solo";
      if (!lessonOk(lessonId) || !(GAME_TYPES as readonly string[]).includes(gameType)) return fail("Unknown lesson or game.");
      const student = await canActFor(user, studentId);
      if (!student) return fail("You cannot record results for this student.", 403);
      if (staff) return fail("Staff play in preview mode; results are recorded from a student or parent account.", 403);

      const gameId = body.gameId ? Number(body.gameId) : null;
      const game = gameId ? (await db.select().from(nouraniaGames).where(eq(nouraniaGames.id, gameId)).limit(1))[0] : undefined;
      if (gameId && (!game || game.status !== "published")) return fail("This game is not published.", 403);
      const lessonIds = game?.lessonIds.length ? game.lessonIds : [lessonId];
      const [{ reviews }, progressRows] = await Promise.all([hiddenByLesson(), db.select().from(nouraniaProgress).where(eq(nouraniaProgress.studentId, studentId))]);
      if (!progressRows.length) return fail("This student is not enrolled in Nourania.", 403);
      for (const id of lessonIds) {
        if (reviews.find((review) => review.lessonId === id)?.status !== "approved") return fail("This lesson has not been approved by a teacher yet.", 403);
        if ((progressRows.find((row) => row.lessonId === id)?.status ?? "locked") === "locked") return fail("This lesson is still locked for this student.", 403);
      }

      const details = (Array.isArray(body.details) ? body.details : []).slice(0, 60).flatMap((entry) => {
        const detail = entry as { item?: unknown; ok?: unknown; heard?: unknown };
        const item = findItem(String(detail.item ?? ""));
        return item ? [{ item: item.text, skill: item.skill as string, ok: detail.ok === true, lesson: item.lesson, ...(typeof detail.heard === "string" ? { heard: detail.heard.slice(0, 60) } : {}) }] : [];
      });
      if (!details.length) return fail("No answers were recorded.");
      const correct = details.filter((detail) => detail.ok).length;
      const total = details.length;
      const score = scoreOf(correct, total);
      const difficulty = Math.max(1, Math.min(3, Number(body.difficulty) || 1));
      let xp = xpOf(correct, total, difficulty);
      const spoken = gameType === "speak" || mode === "tutor";

      const previous = await db.select().from(nouraniaResults).where(eq(nouraniaResults.studentId, studentId));
      const previousBest = Math.max(-1, ...previous.filter((row) => row.lessonId === lessonId && row.gameType === gameType).map((row) => row.score));

      // Mastery: one running tally per item. Flashcards are self-rated, so they are not counted as evidence.
      const selfRated = gameType === "flashcards";
      for (const detail of selfRated ? [] : details) {
        const ok = detail.ok ? 1 : 0;
        await db.insert(nouraniaMastery).values({
          studentId, item: detail.item, skill: detail.skill, lessonId: detail.lesson,
          correct: spoken ? 0 : ok, wrong: spoken ? 0 : 1 - ok, spokenCorrect: spoken ? ok : 0, spokenWrong: spoken ? 1 - ok : 0,
        }).onConflictDoUpdate({
          target: [nouraniaMastery.studentId, nouraniaMastery.item, nouraniaMastery.skill],
          set: spoken
            ? { spokenCorrect: sql`${nouraniaMastery.spokenCorrect} + ${ok}`, spokenWrong: sql`${nouraniaMastery.spokenWrong} + ${1 - ok}`, lastSeen: new Date() }
            : { correct: sql`${nouraniaMastery.correct} + ${ok}`, wrong: sql`${nouraniaMastery.wrong} + ${1 - ok}`, lastSeen: new Date() },
        });
      }

      // Progression: a lesson is complete after three different games are passed.
      const changed: (typeof nouraniaProgress.$inferSelect)[] = [];
      let lessonDone = false;
      const current = progressRows.find((row) => row.lessonId === lessonId);
      if (current && mode !== "tutor" && !selfRated) {
        const passed = score >= PASS_SCORE && total >= 4 && !current.gamesPassed.includes(gameType) ? [...current.gamesPassed, gameType] : current.gamesPassed;
        lessonDone = current.status !== "done" && passed.length >= GAMES_TO_COMPLETE;
        const [updated] = await db.update(nouraniaProgress).set({
          attempts: current.attempts + 1, bestScore: Math.max(current.bestScore, score), stars: Math.max(current.stars, starsOf(score)),
          gamesPassed: passed, status: lessonDone ? "done" : current.status, updatedAt: new Date(),
        }).where(eq(nouraniaProgress.id, current.id)).returning();
        changed.push(updated);
        const next = progressRows.find((row) => row.lessonId === lessonId + 1);
        if (lessonDone && next && next.status === "locked" && !next.teacherLocked) {
          const [opened] = await db.update(nouraniaProgress).set({ status: "open", updatedAt: new Date() }).where(eq(nouraniaProgress.id, next.id)).returning();
          changed.push(opened);
        }
      }

      // Rewards for accuracy, consistency and improvement.
      const earned: (typeof achievements.$inferSelect)[] = [];
      const badge = async (title: string, description: string, bonus: number) => { const row = await grantBadge(studentId, title, description, bonus); if (row) { earned.push(row); xp += bonus; } };
      if (!previous.length) await badge("Nourania: First Steps", "Played a first Nourania game.", 10);
      if (score === 100 && total >= 8) await badge("Nourania: Sharp Ear", "A perfect score on eight or more questions.", 15);
      if (previousBest >= 0 && score - previousBest >= 20) await badge("Nourania: Rising Reader", "Beat a previous best on the same game by 20 points or more.", 15);
      const days = new Set([...previous.map((row) => dayOf(row.createdAt)), dayOf(new Date())]);
      const streak = (() => { let count = 0; const cursor = new Date(); while (days.has(dayOf(cursor))) { count++; cursor.setDate(cursor.getDate() - 1); } return count; })();
      if (streak >= 3) await badge("Nourania: 3-Day Streak", "Practised three days in a row.", 20);
      if (streak >= 7) await badge("Nourania: 7-Day Streak", "Practised seven days in a row.", 40);
      if (lessonDone) {
        await badge(`Nourania: Lesson ${lessonId} Complete`, `Passed three different games in lesson ${lessonId}.`, 50);
        if (student.parentId) await db.insert(notifications).values({ userId: student.parentId, studentId, type: "milestone", title: `Nourania lesson ${lessonId} completed`, body: `${student.name} passed three different games in Nourania lesson ${lessonId}${lessonId < 17 ? ` and can now start lesson ${lessonId + 1}` : ""}.` });
      }

      const [result] = await db.insert(nouraniaResults).values({ studentId, lessonId, gameType, gameId, difficulty, mode, correct, total, score, xp, durationSec: Math.max(0, Math.min(3600, Number(body.durationSec) || 0)), details: details.map((detail) => ({ item: detail.item, skill: detail.skill, ok: detail.ok, ...(detail.heard ? { heard: detail.heard } : {}) })) }).returning();
      const [updatedStudent] = await db.update(students).set({ points: sql`${students.points} + ${xp}` }).where(eq(students.id, studentId)).returning();
      const mastery = await db.select().from(nouraniaMastery).where(and(eq(nouraniaMastery.studentId, studentId), inArray(nouraniaMastery.item, details.map((detail) => detail.item))));
      return Response.json({ result, progress: changed, mastery, achievements: earned, student: updatedStudent, lessonDone });
    }

    // ───────── Teacher control ─────────
    if (action === "enrol") {
      const ids = (Array.isArray(body.studentIds) ? body.studentIds : []).map(Number).filter(Boolean);
      if (!ids.length) return fail("Choose at least one student.");
      if (body.enrolled === false) {
        await db.delete(nouraniaProgress).where(inArray(nouraniaProgress.studentId, ids));
        return Response.json({ studentIds: ids, progress: [] });
      }
      await db.insert(nouraniaProgress).values(ids.flatMap((studentId) => Array.from({ length: 17 }, (_, index) => ({ studentId, lessonId: index + 1, status: index === 0 ? "open" : "locked" })))).onConflictDoNothing();
      return Response.json({ studentIds: ids, progress: await db.select().from(nouraniaProgress).where(inArray(nouraniaProgress.studentId, ids)) });
    }
    if (action === "progress") {
      const status = String(body.status);
      if (!lessonOk(body.lessonId) || !["locked", "open", "done"].includes(status)) return fail("Unknown lesson or status.");
      const [row] = await db.update(nouraniaProgress).set({ status, teacherLocked: status === "locked", updatedAt: new Date() })
        .where(and(eq(nouraniaProgress.studentId, Number(body.studentId)), eq(nouraniaProgress.lessonId, Number(body.lessonId)))).returning();
      return row ? Response.json({ progress: [row] }) : fail("This student is not enrolled.", 404);
    }
    if (action === "review") {
      if (!lessonOk(body.lessonId)) return fail("Unknown lesson.");
      const lessonId = Number(body.lessonId);
      const status = body.status === "approved" ? "approved" : "pending";
      const valid = new Set(lessonItems(lessonId).map((item) => item.text));
      const hidden = (Array.isArray(body.hidden) ? body.hidden : []).map(String).filter((text) => valid.has(text));
      if (status === "approved" && valid.size - hidden.length < 4) return fail("A lesson needs at least four items.");
      const values = { status, hidden, note: typeof body.note === "string" ? body.note.slice(0, 500) : null, reviewedBy: user.id, reviewedAt: new Date() };
      const [row] = await db.insert(nouraniaReviews).values({ lessonId, ...values }).onConflictDoUpdate({ target: nouraniaReviews.lessonId, set: values }).returning();
      return Response.json({ review: row });
    }
    if (action === "assign") {
      if (!lessonOk(body.lessonId)) return fail("Choose a lesson.");
      const studentId = body.studentId ? Number(body.studentId) : null;
      const classId = body.classId ? Number(body.classId) : null;
      if (!studentId && !classId) return fail("Choose a student or a class.");
      const gameType = (GAME_TYPES as readonly string[]).includes(String(body.gameType)) ? String(body.gameType) : null;
      const [row] = await db.insert(nouraniaAssignments).values({
        studentId, classId, lessonId: Number(body.lessonId), gameType, gameId: body.gameId ? Number(body.gameId) : null,
        difficulty: Math.max(1, Math.min(3, Number(body.difficulty) || 1)), dueDate: typeof body.dueDate === "string" && body.dueDate ? body.dueDate : null,
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 300) : null, assignedBy: user.id,
      }).returning();
      const targets = await db.select().from(students).where(studentId ? eq(students.id, studentId) : eq(students.classId, classId!));
      const parents = targets.filter((student) => student.parentId);
      if (parents.length) await db.insert(notifications).values(parents.map((student) => ({ userId: student.parentId!, studentId: student.id, type: "daily", title: "New Nourania practice", body: `${user.name} assigned Nourania lesson ${row.lessonId} practice for ${student.name}${row.dueDate ? `, due ${row.dueDate}` : ""}.` })));
      return Response.json({ assignment: row });
    }
    if (action === "assign-delete") {
      await db.delete(nouraniaAssignments).where(eq(nouraniaAssignments.id, Number(body.id)));
      return Response.json({ ok: true });
    }

    // ───────── Game Studio ─────────
    if (action === "ai-plan") {
      const objective = String(body.objective ?? "").trim();
      if (objective.length < 3) return fail("Describe the game you need.");
      const { hidden } = await hiddenByLesson();
      const { hint, error } = await aiHint(objective);
      const explicit = { lessonIds: Array.isArray(body.lessonIds) ? body.lessonIds.map(Number) : undefined, gameType: (GAME_TYPES as readonly string[]).includes(String(body.gameType)) ? (String(body.gameType) as GameType) : ("" as const), difficulty: Number(body.difficulty) || undefined, questionCount: Number(body.questionCount) || undefined, hidden };
      const plan = planGame(objective, { ...explicit, hint: hint as NonNullable<Parameters<typeof planGame>[1]>["hint"] });
      return Response.json({ plan, engine: hint ? "ai" : "generator", aiError: hint ? null : error });
    }
    if (action === "game-save") {
      const gameType = String(body.gameType ?? "");
      const lessonIds = [...new Set((Array.isArray(body.lessonIds) ? body.lessonIds : []).map(Number).filter(lessonOk))].sort((a, b) => a - b);
      const title = String(body.title ?? "").trim().slice(0, 80);
      if (!title || !(GAME_TYPES as readonly string[]).includes(gameType) || !lessonIds.length) return fail("A game needs a name, a game type and at least one lesson.");
      const bank = new Set(lessonIds.flatMap((id) => lessonItems(id).map((item) => item.text)));
      const items = [...new Set((Array.isArray(body.items) ? body.items : []).map(String))];
      const foreign = items.filter((text) => !bank.has(text));
      if (foreign.length) return fail("Every item must come from the chosen lessons' reviewed bank.");
      if (items.length && items.length < 4) return fail("Choose at least four items, or none to use the whole lesson.");
      const values = {
        title, description: typeof body.description === "string" ? body.description.trim().slice(0, 300) || null : null, gameType, lessonIds, items,
        difficulty: Math.max(1, Math.min(3, Number(body.difficulty) || 1)), questionCount: Math.max(4, Math.min(20, Number(body.questionCount) || 10)),
        objective: typeof body.objective === "string" ? body.objective.trim().slice(0, 600) || null : null, shared: body.shared === true,
      };
      const source = ["manual", "generator", "ai", "copy"].includes(String(body.source)) ? String(body.source) : "manual";
      const status = body.submit === true ? "pending" : "draft";
      if (body.id) {
        const [existing] = await db.select().from(nouraniaGames).where(eq(nouraniaGames.id, Number(body.id))).limit(1);
        if (!existing) return fail("Game not found.", 404);
        if (existing.createdBy !== user.id && user.role !== "admin") return fail("Only the author or an administrator can edit this game. Duplicate it to make your own.", 403);
        // Any edit sends a published game back for approval.
        const [row] = await db.update(nouraniaGames).set({ ...values, status, approvedBy: null, approvedAt: null }).where(eq(nouraniaGames.id, existing.id)).returning();
        return Response.json({ game: row });
      }
      const [row] = await db.insert(nouraniaGames).values({ ...values, source, status, createdBy: user.id }).returning();
      return Response.json({ game: row }, { status: 201 });
    }
    if (action === "game-status") {
      const status = String(body.status);
      if (!["draft", "pending", "published"].includes(status)) return fail("Unknown status.");
      const [existing] = await db.select().from(nouraniaGames).where(eq(nouraniaGames.id, Number(body.id))).limit(1);
      if (!existing) return fail("Game not found.", 404);
      if (status === "published") {
        const { reviews } = await hiddenByLesson();
        const unapproved = existing.lessonIds.filter((id) => reviews.find((review) => review.lessonId === id)?.status !== "approved");
        if (unapproved.length) return fail(`Approve the content of lesson ${unapproved.join(", ")} first.`, 409);
      }
      const [row] = await db.update(nouraniaGames).set({ status, approvedBy: status === "published" ? user.id : null, approvedAt: status === "published" ? new Date() : null }).where(eq(nouraniaGames.id, existing.id)).returning();
      return Response.json({ game: row });
    }
    if (action === "game-delete") {
      const [existing] = await db.select().from(nouraniaGames).where(eq(nouraniaGames.id, Number(body.id))).limit(1);
      if (!existing) return fail("Game not found.", 404);
      if (existing.createdBy !== user.id && user.role !== "admin") return fail("Only the author or an administrator can delete this game.", 403);
      await db.delete(nouraniaGames).where(eq(nouraniaGames.id, existing.id));
      return Response.json({ ok: true });
    }

    // ───────── Live classroom competitions ─────────
    if (action === "competition-save") {
      const teams = (Array.isArray(body.teams) ? body.teams : []).slice(0, 6).map((entry) => {
        const team = entry as { name?: unknown; color?: unknown; studentIds?: unknown; score?: unknown };
        return { name: String(team.name ?? "Team").slice(0, 40), color: String(team.color ?? "#2f6c50").slice(0, 20), studentIds: (Array.isArray(team.studentIds) ? team.studentIds : []).map(Number).filter(Boolean), score: Math.max(0, Number(team.score) || 0) };
      });
      if (teams.length < 2) return fail("A team game needs at least two teams.");
      const lessonIds = (Array.isArray(body.lessonIds) ? body.lessonIds : []).map(Number).filter(lessonOk);
      const [competition] = await db.insert(nouraniaCompetitions).values({ title: String(body.title ?? "Classroom game").slice(0, 80), mode: "team", lessonIds, classId: body.classId ? Number(body.classId) : null, status: "closed", teams, startDate: dayOf(new Date()), endDate: dayOf(new Date()), createdBy: user.id }).returning();
      // Everyone who took part earns XP; the winning team earns more. A tie has no winner.
      const top = Math.max(...teams.map((team) => team.score));
      const winners = teams.filter((team) => team.score === top);
      const enrolled = new Set((await db.select({ studentId: nouraniaProgress.studentId }).from(nouraniaProgress)).map((row) => row.studentId));
      const results = [];
      const updated = [];
      for (const team of teams) for (const studentId of team.studentIds.filter((id) => enrolled.has(id))) {
        const xp = winners.length === 1 && winners[0] === team ? 20 : 10;
        results.push((await db.insert(nouraniaResults).values({ studentId, lessonId: lessonIds[0] ?? 1, gameType: "live", mode: "live", xp, score: 0, total: 0, correct: 0 }).returning())[0]);
        updated.push((await db.update(students).set({ points: sql`${students.points} + ${xp}` }).where(eq(students.id, studentId)).returning())[0]);
      }
      return Response.json({ competition, results, students: updated }, { status: 201 });
    }
    if (action === "competition-delete") {
      await db.delete(nouraniaCompetitions).where(eq(nouraniaCompetitions.id, Number(body.id)));
      return Response.json({ ok: true });
    }

    // ───────── Teacher recordings ─────────
    if (action === "audio-save") {
      const item = findItem(String(body.item ?? ""));
      const audioData = String(body.audioData ?? "");
      if (!item) return fail("Unknown item.");
      if (!audioData || audioData.length > 700_000) return fail("The recording is empty or too long (keep it under about 20 seconds).");
      const values = { audioData, mime: String(body.mime ?? "audio/webm").split(";")[0].slice(0, 40), recordedBy: user.id, createdAt: new Date() };
      await db.insert(nouraniaAudio).values({ item: item.text, ...values }).onConflictDoUpdate({ target: nouraniaAudio.item, set: values });
      return Response.json({ audio: { item: item.text, recordedBy: user.id } });
    }
    if (action === "audio-delete") {
      await db.delete(nouraniaAudio).where(eq(nouraniaAudio.item, String(body.item ?? "")));
      return Response.json({ ok: true });
    }
    return fail("Unknown action.");
  } catch (error) {
    console.error(`Nourania action "${action}" failed`, error);
    return fail("Something went wrong. Please try again.", 500);
  }
}
