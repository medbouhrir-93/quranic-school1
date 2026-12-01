import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  achievements, announcements, assignments, attendance, challengeEntries, challenges, classes,
  dailyGoals, evaluations, events, expenses, learningPlans, memorizations, notifications,
  payments, paymentReminders, recordings, revisions, staff, students, users, nouraniaProgress,
} from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import { localDate } from "@/lib/planner";
import { analyzeRecitation } from "@/lib/recitation";

let seedPromise: Promise<void> | null = null;

export function ensureSeeded() {
  if (!seedPromise) seedPromise = seed().catch((error) => { seedPromise = null; throw error; });
  return seedPromise;
}

async function seed() {
  const existing = await db.select({ id: users.id }).from(users).limit(1);
  if (existing.length) return;

  const passwordHash = hashPassword("demo123");
  const people = await db.insert(users).values([
    { name: "Dr. Ahmed Mansour", email: "admin@noorschool.org", passwordHash, role: "admin", phone: "+1 555 010 1000" },
    { name: "Yusuf Rahman", email: "teacher@noorschool.org", passwordHash, role: "teacher", phone: "+1 555 010 1001" },
    { name: "Amina Bello", email: "amina@noorschool.org", passwordHash, role: "teacher", phone: "+1 555 010 1002" },
    { name: "Bilal Hussein", email: "bilal@noorschool.org", passwordHash, role: "teacher", phone: "+1 555 010 1003" },
    { name: "Khadija Noor", email: "office@noorschool.org", passwordHash, role: "admin", phone: "+1 555 010 1004" },
    { name: "Samir Haddad", email: "parent@noorschool.org", passwordHash, role: "parent", phone: "+1 555 010 2001" },
    { name: "Laila Karim", email: "laila@example.com", passwordHash, role: "parent", phone: "+1 555 010 2002" },
    { name: "Omar Farouk", email: "omar@example.com", passwordHash, role: "parent", phone: "+1 555 010 2003" },
    { name: "Ibrahim Haddad", email: "student@noorschool.org", passwordHash, role: "student", phone: null },
  ]).returning({ id: users.id });
  const [admin, yusufUser, aminaUser, bilalUser, office, samir, laila, omar, ibrahimUser] = people;

  const team = await db.insert(staff).values([
    { userId: yusufUser.id, name: "Yusuf Rahman", email: "teacher@noorschool.org", role: "teacher", jobTitle: "Head of Hifz · Ijazah in Hafs", phone: "+1 555 010 1001", hiredAt: "2021-08-16", salary: 420000 },
    { userId: aminaUser.id, name: "Amina Bello", email: "amina@noorschool.org", role: "teacher", jobTitle: "Tajweed & Junior Quran Teacher", phone: "+1 555 010 1002", hiredAt: "2022-01-10", salary: 385000 },
    { userId: bilalUser.id, name: "Bilal Hussein", email: "bilal@noorschool.org", role: "teacher", jobTitle: "Senior Recitation Evaluator", phone: "+1 555 010 1003", hiredAt: "2020-09-01", salary: 405000 },
    { userId: office.id, name: "Khadija Noor", email: "office@noorschool.org", role: "staff", jobTitle: "Admissions & Family Coordinator", phone: "+1 555 010 1004", hiredAt: "2023-03-20", salary: 330000 },
  ]).returning({ id: staff.id });
  const [yusuf, amina, bilal] = team;

  const groups = await db.insert(classes).values([
    { name: "Noor Beginners", level: "Foundation · Ages 6–9", teacherId: amina.id, room: "Room 1 · Junior wing", schedule: "Mon, Wed, Fri · 16:00–17:15", capacity: 12, color: "#d99842" },
    { name: "Itqan Circle", level: "Intermediate · Ages 10–12", teacherId: yusuf.id, room: "Room 3 · Hifz hall", schedule: "Mon–Thu · 17:30–18:45", capacity: 10, color: "#317963" },
    { name: "Huffaz Cohort", level: "Upper intermediate · Ages 13–15", teacherId: yusuf.id, room: "Room 3 · Hifz hall", schedule: "Mon–Thu · 19:00–20:15", capacity: 10, color: "#2b5f78" },
    { name: "Sanad Advanced", level: "Advanced · Ages 16–18", teacherId: bilal.id, room: "Room 4 · Recitation studio", schedule: "Tue, Thu, Sat · 18:00–19:30", capacity: 8, color: "#76568e" },
    { name: "Weekend Foundations", level: "Mixed foundation · Ages 7–12", teacherId: amina.id, room: "Community hall", schedule: "Sat, Sun · 09:30–11:00", capacity: 16, color: "#a95f4f" },
  ]).returning({ id: classes.id });
  const [beginners, itqan, huffaz, sanad, weekend] = groups;

  const learnerRows = await db.insert(students).values([
    { userId: ibrahimUser.id, parentId: samir.id, teacherId: yusuf.id, classId: huffaz.id, admissionNo: "NQS-2023-014", name: "Ibrahim Haddad", age: 13, gender: "male", level: "Intermediate", memorizedPages: 82, points: 1840, streak: 12, lastActive: localDate(), joinedAt: "2023-09-04" },
    { parentId: samir.id, teacherId: amina.id, classId: beginners.id, admissionNo: "NQS-2024-031", name: "Maryam Haddad", age: 9, gender: "female", level: "Foundation", memorizedPages: 19, points: 960, streak: 6, lastActive: localDate(-1), joinedAt: "2024-01-15" },
    { parentId: laila.id, teacherId: amina.id, classId: beginners.id, admissionNo: "NQS-2025-006", name: "Aisha Karim", age: 7, gender: "female", level: "Foundation", memorizedPages: 7, points: 520, streak: 4, lastActive: localDate(), joinedAt: "2025-02-03" },
    { parentId: laila.id, teacherId: yusuf.id, classId: huffaz.id, admissionNo: "NQS-2022-009", name: "Zaynab Karim", age: 15, gender: "female", level: "Advanced", memorizedPages: 204, points: 3250, streak: 28, lastActive: localDate(), joinedAt: "2022-08-22" },
    { parentId: omar.id, teacherId: yusuf.id, classId: itqan.id, admissionNo: "NQS-2024-018", name: "Yusuf Farouk", age: 11, gender: "male", level: "Intermediate", memorizedPages: 47, points: 1120, streak: 3, lastActive: localDate(-2), joinedAt: "2024-03-11" },
    { parentId: omar.id, teacherId: bilal.id, classId: sanad.id, admissionNo: "NQS-2021-003", name: "Fatima Farouk", age: 17, gender: "female", level: "Advanced", memorizedPages: 361, points: 4680, streak: 41, lastActive: localDate(), joinedAt: "2021-09-06" },
    { teacherId: amina.id, classId: weekend.id, admissionNo: "NQS-2025-011", name: "Hamza Diallo", age: 8, gender: "male", level: "Foundation", memorizedPages: 11, points: 610, streak: 2, lastActive: localDate(-4), joinedAt: "2025-04-14" },
    { teacherId: yusuf.id, classId: itqan.id, admissionNo: "NQS-2023-027", name: "Safiya Nur", age: 12, gender: "female", level: "Intermediate", memorizedPages: 66, points: 1430, streak: 9, lastActive: localDate(-1), joinedAt: "2023-11-20" },
    { teacherId: bilal.id, classId: sanad.id, admissionNo: "NQS-2021-017", name: "Adam Chowdhury", age: 16, gender: "male", level: "Advanced", memorizedPages: 287, points: 3940, streak: 18, lastActive: localDate(), joinedAt: "2021-11-08" },
    { teacherId: amina.id, classId: beginners.id, admissionNo: "NQS-2025-019", name: "Layla Osman", age: 6, gender: "female", level: "Foundation", memorizedPages: 4, points: 330, streak: 5, lastActive: localDate(), joinedAt: "2025-08-25" },
    { teacherId: yusuf.id, classId: huffaz.id, admissionNo: "NQS-2022-024", name: "Musa Adebayo", age: 14, gender: "male", level: "Intermediate", memorizedPages: 113, points: 1760, streak: 1, lastActive: localDate(-6), joinedAt: "2022-10-17" },
    { teacherId: yusuf.id, classId: itqan.id, admissionNo: "NQS-2024-009", name: "Hafsa Rahman", age: 10, gender: "female", level: "Intermediate", memorizedPages: 39, points: 1040, streak: 8, lastActive: localDate(), joinedAt: "2024-02-05" },
  ]).returning({ id: students.id, name: students.name });
  const [ibrahim, maryam, aisha, zaynab, yusufF, fatima, hamza, safiya, adam, layla, musa, hafsa] = learnerRows;

  await db.insert(learningPlans).values(learnerRows.map((student, index) => ({
    studentId: student.id,
    dailyNewAyahs: [5, 3, 2, 8, 4, 10, 2, 5, 8, 2, 5, 4][index],
    dailyRevisionAyahs: [15, 9, 6, 25, 12, 35, 7, 16, 30, 6, 18, 12][index],
    sessionsPerWeek: index % 3 === 0 ? 6 : 5,
    focus: ["Strengthen Al-Ma’un endings", "Fluency without prompts", "Letter clarity and short Surahs", "Long-session Juz revision", "Accuracy before pace", "Ijazah readiness and precision", "Consistent attendance", "Confident recitation aloud", "Connected revision chains", "Listening and repetition", "Recover revision habit", "Smooth similar-verse transitions"][index],
    pace: index === 10 ? "Recovery" : index % 4 === 0 ? "Focused" : "Steady",
  })));

  const memoryInput = [
    [ibrahim.id, 107, "Al-Ma'un", 1, 7, 602, "memorized", 72, 4, 2, -5, -1], [ibrahim.id, 108, "Al-Kawthar", 1, 3, 602, "memorized", 91, 2, 0, -2, 3], [ibrahim.id, 109, "Al-Kafirun", 1, 6, 603, "learning", 54, 3, 1, -1, 0], [ibrahim.id, 105, "Al-Fil", 1, 5, 601, "memorized", 43, 4, 3, -19, -4],
    [maryam.id, 112, "Al-Ikhlas", 1, 4, 604, "memorized", 88, 1, 0, -2, 4], [maryam.id, 109, "Al-Kafirun", 1, 6, 603, "learning", 61, 3, 1, -3, 0], [maryam.id, 110, "An-Nasr", 1, 3, 603, "memorized", 76, 2, 0, -8, 1],
    [aisha.id, 114, "An-Nas", 1, 6, 604, "memorized", 82, 2, 0, -4, 2], [aisha.id, 113, "Al-Falaq", 1, 5, 604, "learning", 58, 2, 1, -2, 0],
    [zaynab.id, 1, "Al-Fatihah", 1, 7, 1, "memorized", 97, 2, 0, -1, 9], [zaynab.id, 104, "Al-Humazah", 1, 9, 601, "memorized", 84, 4, 1, -7, 0], [zaynab.id, 103, "Al-'Asr", 1, 3, 601, "memorized", 93, 2, 0, -3, 6],
    [yusufF.id, 108, "Al-Kawthar", 1, 3, 602, "memorized", 65, 2, 2, -9, -2], [yusufF.id, 107, "Al-Ma'un", 1, 7, 602, "learning", 48, 4, 2, -6, 0],
    [fatima.id, 1, "Al-Fatihah", 1, 7, 1, "memorized", 99, 2, 0, -1, 12], [fatima.id, 104, "Al-Humazah", 1, 9, 601, "memorized", 95, 4, 0, -2, 14], [fatima.id, 105, "Al-Fil", 1, 5, 601, "memorized", 96, 3, 0, -4, 10],
    [hamza.id, 114, "An-Nas", 1, 6, 604, "learning", 44, 2, 2, -8, 0], [hamza.id, 112, "Al-Ikhlas", 1, 4, 604, "memorized", 69, 1, 1, -10, -1],
    [safiya.id, 106, "Quraysh", 1, 4, 602, "memorized", 86, 3, 0, -4, 3], [safiya.id, 105, "Al-Fil", 1, 5, 601, "memorized", 79, 3, 1, -6, 1],
    [adam.id, 104, "Al-Humazah", 1, 9, 601, "memorized", 92, 4, 0, -5, 8], [adam.id, 103, "Al-'Asr", 1, 3, 601, "memorized", 98, 2, 0, -2, 15],
    [layla.id, 112, "Al-Ikhlas", 1, 4, 604, "learning", 55, 1, 0, -1, 0], [layla.id, 114, "An-Nas", 1, 6, 604, "memorized", 74, 2, 0, -7, 2],
    [musa.id, 109, "Al-Kafirun", 1, 6, 603, "memorized", 38, 3, 4, -22, -6], [musa.id, 110, "An-Nasr", 1, 3, 603, "memorized", 57, 2, 2, -15, -3],
    [hafsa.id, 108, "Al-Kawthar", 1, 3, 602, "memorized", 89, 2, 0, -3, 4], [hafsa.id, 107, "Al-Ma'un", 1, 7, 602, "learning", 67, 4, 1, -2, 0],
  ] as const;
  const memories = await db.insert(memorizations).values(memoryInput.map((m) => ({
    studentId: m[0], surahNumber: m[1], surahName: m[2], fromAyah: m[3], toAyah: m[4], page: m[5], status: m[6], mastery: m[7], difficulty: m[8], lapses: m[9], lastRecited: localDate(m[10]), nextReview: localDate(m[11]),
  }))).returning({ id: memorizations.id, studentId: memorizations.studentId, surahName: memorizations.surahName, fromAyah: memorizations.fromAyah, toAyah: memorizations.toAyah, nextReview: memorizations.nextReview });

  await db.insert(revisions).values([
    ...memories.map((memory, index) => ({ studentId: memory.studentId, memorizationId: memory.id, title: `${memory.surahName} ${memory.fromAyah}–${memory.toAyah}`, scheduledFor: memory.nextReview, priority: index % 7 === 0 ? "urgent" : index % 3 === 0 ? "high" : "normal", source: "smart", notes: index % 4 === 0 ? "Begin without looking; mark every hesitation." : "Recite once slowly, then once at natural pace." })),
    { studentId: ibrahim.id, memorizationId: memories[0].id, title: "Al-Ma'un 1–7", scheduledFor: localDate(-8), completedAt: new Date(Date.now() - 8 * 86400000), result: "needs-work", errorCount: 4, priority: "high", source: "teacher", notes: "Ayah 5 and 7 needed prompts." },
    { studentId: zaynab.id, memorizationId: memories[9].id, title: "Al-Fatihah 1–7", scheduledFor: localDate(-5), completedAt: new Date(Date.now() - 5 * 86400000), result: "excellent", errorCount: 0, priority: "normal", source: "smart", notes: "Confident, measured recitation." },
  ]);

  await db.insert(dailyGoals).values(learnerRows.map((student, index) => ({ studentId: student.id, date: localDate(), memorizationTarget: [5,3,2,8,4,10,2,5,8,2,5,4][index], revisionTarget: [15,9,6,25,12,35,7,16,30,6,18,12][index], memorizedCompleted: [3,2,1,6,1,8,0,3,7,1,0,4][index], revisedCompleted: [9,6,3,21,5,30,0,12,24,4,0,10][index] })));

  await db.insert(assignments).values([
    { studentId: ibrahim.id, teacherId: yusuf.id, title: "Secure Al-Kafirun", type: "Hifz", surahName: "Al-Kafirun", fromAyah: 1, toAyah: 6, dueDate: localDate(2), instructions: "Memorise in three pairs. Record Ayahs 3–5 without looking.", status: "in-progress" },
    { studentId: ibrahim.id, teacherId: yusuf.id, title: "Repair Al-Ma’un", type: "Morajaa", surahName: "Al-Ma'un", fromAyah: 1, toAyah: 7, dueDate: localDate(1), instructions: "Focus on waaw connectors and the ending of Ayah 7.", status: "assigned" },
    { studentId: maryam.id, teacherId: amina.id, title: "Al-Kafirun listening practice", type: "Hifz", surahName: "Al-Kafirun", fromAyah: 1, toAyah: 3, dueDate: localDate(2), instructions: "Listen and repeat each Ayah five times with a parent.", status: "in-progress" },
    { studentId: aisha.id, teacherId: amina.id, title: "Al-Falaq with clear endings", type: "Hifz", surahName: "Al-Falaq", fromAyah: 1, toAyah: 5, dueDate: localDate(3), instructions: "Use the repetition studio; stop clearly at each Ayah.", status: "assigned" },
    { studentId: zaynab.id, teacherId: yusuf.id, title: "Juz 30 connected revision", type: "Morajaa", surahName: "Al-Humazah", fromAyah: 1, toAyah: 9, dueDate: localDate(4), instructions: "Connect to Al-'Asr and Al-Fil in one sitting.", status: "in-progress" },
    { studentId: yusufF.id, teacherId: yusuf.id, title: "Al-Ma’un rescue plan", type: "Morajaa", surahName: "Al-Ma'un", fromAyah: 1, toAyah: 7, dueDate: localDate(-1), instructions: "Two short sessions daily; send the second recording.", status: "overdue" },
    { studentId: fatima.id, teacherId: bilal.id, title: "Precision assessment preparation", type: "Evaluation", surahName: "Al-Fatihah", fromAyah: 1, toAyah: 7, dueDate: localDate(5), instructions: "Prepare with full Tajweed and no prompts for Ijazah benchmarking.", status: "assigned" },
    { studentId: hamza.id, teacherId: amina.id, title: "An-Nas family repetition", type: "Family", surahName: "An-Nas", fromAyah: 1, toAyah: 6, dueDate: localDate(1), instructions: "Parent reads a line, Hamza repeats, then swap roles.", status: "assigned" },
    { studentId: safiya.id, teacherId: yusuf.id, title: "Al-Fil confident chains", type: "Morajaa", surahName: "Al-Fil", fromAyah: 1, toAyah: 5, dueDate: localDate(2), instructions: "Complete the continue-the-Aayah exercise twice.", status: "in-progress" },
    { studentId: adam.id, teacherId: bilal.id, title: "Advanced recitation recording", type: "Evaluation", surahName: "Al-Humazah", fromAyah: 1, toAyah: 9, dueDate: localDate(3), instructions: "Record a single take at measured pace for madd review.", status: "assigned" },
    { studentId: musa.id, teacherId: yusuf.id, title: "Seven-day recovery", type: "Morajaa", surahName: "Al-Kafirun", fromAyah: 1, toAyah: 6, dueDate: localDate(-2), instructions: "Restart with Ayahs 1–2 and check in daily.", status: "overdue" },
    { studentId: hafsa.id, teacherId: yusuf.id, title: "Al-Ma’un new Hifz", type: "Hifz", surahName: "Al-Ma'un", fromAyah: 5, toAyah: 7, dueDate: localDate(2), instructions: "Compare similar openings before moving to the next line.", status: "submitted", score: 88, feedback: "Good effort. Repeat the transition from Ayah 4 to 5." },
  ]);

  await db.insert(evaluations).values([
    { studentId: ibrahim.id, teacherId: yusuf.id, scheduledFor: localDate(2), surahName: "Al-Kafirun", status: "scheduled" },
    { studentId: ibrahim.id, teacherId: yusuf.id, scheduledFor: localDate(-12), surahName: "Al-Ma'un", status: "completed", score: 74, tajweed: 78, fluency: 69, mistakes: "Two hesitations in Ayah 5; omitted connector in Ayah 7.", comments: "Ibrahim understands the passage well. Prioritise short daily retrievals over longer weekend sessions." },
    { studentId: maryam.id, teacherId: amina.id, scheduledFor: localDate(-6), surahName: "Al-Ikhlas", status: "completed", score: 91, tajweed: 89, fluency: 93, mistakes: "Slight rush in the final Ayah.", comments: "Beautiful confidence. Keep the same measured pace when reciting for family." },
    { studentId: zaynab.id, teacherId: yusuf.id, scheduledFor: localDate(6), surahName: "Al-Humazah", status: "scheduled" },
    { studentId: fatima.id, teacherId: bilal.id, scheduledFor: localDate(-9), surahName: "Al-Fatihah", status: "completed", score: 98, tajweed: 99, fluency: 97, mistakes: "No word errors; one madd timing note.", comments: "Excellent consistency and presence. Ready for a longer chained assessment." },
    { studentId: musa.id, teacherId: yusuf.id, scheduledFor: localDate(-4), surahName: "Al-Kafirun", status: "completed", score: 52, tajweed: 63, fluency: 44, mistakes: "Four word-order errors and repeated restarts.", comments: "Musa needs a recovery plan and more frequent check-ins. Please keep sessions to ten focused minutes." },
    { studentId: hafsa.id, teacherId: yusuf.id, scheduledFor: localDate(1), surahName: "Al-Ma'un", status: "scheduled" },
    { studentId: safiya.id, teacherId: yusuf.id, scheduledFor: localDate(-7), surahName: "Quraysh", status: "completed", score: 87, tajweed: 85, fluency: 90, mistakes: "One prompt at Ayah 3.", comments: "Strong improvement. Connect Al-Fil to Quraysh next week." },
  ]);

  await db.insert(recordings).values([
    { studentId: ibrahim.id, surahName: "Al-Ikhlas", ayah: 1, transcript: "قل هو الله احد", analysis: analyzeRecitation("قُلْ هُوَ اللَّهُ أَحَدٌ", "قل هو الله احد"), duration: 8, createdAt: new Date(Date.now() - 86400000) },
    { studentId: ibrahim.id, surahName: "Al-Kawthar", ayah: 2, transcript: "فصل لربك فصل لربك وانحر", analysis: analyzeRecitation("فَصَلِّ لِرَبِّكَ وَانْحَرْ", "فصل لربك فصل لربك وانحر"), duration: 11, teacherFeedback: "Listen for the repeated phrase. One calm take is enough.", createdAt: new Date(Date.now() - 3 * 86400000) },
    { studentId: maryam.id, surahName: "Al-Ikhlas", ayah: 3, transcript: "لم يلد ولم يولد", analysis: analyzeRecitation("لَمْ يَلِدْ وَلَمْ يُولَدْ", "لم يلد ولم يولد"), duration: 7, teacherFeedback: "Clear and confident, masha’Allah.", createdAt: new Date(Date.now() - 2 * 86400000) },
  ]);

  const attendanceRows = learnerRows.flatMap((student, studentIndex) => Array.from({ length: 8 }, (_, dayIndex) => ({
    studentId: student.id,
    classId: [huffaz.id,beginners.id,beginners.id,huffaz.id,itqan.id,sanad.id,weekend.id,itqan.id,sanad.id,beginners.id,huffaz.id,itqan.id][studentIndex],
    date: localDate(-(dayIndex * 2 + 1)),
    status: studentIndex === 10 && dayIndex < 4 ? "absent" : studentIndex === 6 && dayIndex % 3 === 0 ? "late" : (studentIndex + dayIndex) % 17 === 0 ? "excused" : "present",
    notes: studentIndex === 10 && dayIndex < 4 ? "Family notified; recovery check-in scheduled." : null,
  })));
  await db.insert(attendance).values(attendanceRows);

  // Beginners are enrolled in Al-Qaïda An-Nourania with lesson 1 open. No lesson content is
  // marked as approved here: a teacher must review each lesson before students can open it.
  const nouraniaLearners = await db.select({ id: students.id }).from(students).where(eq(students.level, "Foundation"));
  if (nouraniaLearners.length) await db.insert(nouraniaProgress).values(nouraniaLearners.flatMap((student) => Array.from({ length: 17 }, (_, index) => ({ studentId: student.id, lessonId: index + 1, status: index === 0 ? "open" : "locked" })))).onConflictDoNothing();

  // Unpaid demo invoices sit at different points of the follow-up timeline:
  // index 2 grace period, 4 day 6, 3 day 12, 5 day 16, 6 day 8 with no parent account.
  const sessionOffsets: Record<number, number> = { 2: -2, 4: -6, 3: -12, 5: -16, 6: -8 };
  const paidIndexes = [0, 1, 7, 8, 9, 10, 11];
  const paymentRows = await db.insert(payments).values(learnerRows.map((student, index) => ({
    studentId: student.id, amount: index % 4 === 0 ? 14500 : 12000, kind: "Monthly tuition", status: paidIndexes.includes(index) ? "paid" : "pending", method: paidIndexes.includes(index) ? (index % 2 ? "Bank transfer" : "Card") : null,
    sessionStart: localDate(sessionOffsets[index] ?? (index % 2 ? -4 : 3)),
    dueDate: localDate(sessionOffsets[index] ?? (index % 2 ? -4 : 3)), paidAt: paidIndexes.includes(index) ? localDate(-(index + 2)) : null, receiptNo: `NQS-${new Date().getFullYear()}-${String(1041 + index)}`, notes: null,
  }))).returning();
  // Historical day-5 reminders for the older invoices, so the timeline reads naturally.
  for (const index of [3, 5]) {
    const payment = paymentRows[index];
    if (!payment?.studentId) continue;
    const [learner] = await db.select({ parentId: students.parentId }).from(students).where(eq(students.id, payment.studentId));
    const [parentUser] = learner?.parentId ? await db.select({ email: users.email, phone: users.phone }).from(users).where(eq(users.id, learner.parentId)) : [];
    if (!parentUser) continue;
    const sentAt = new Date(Date.now() + (sessionOffsets[index] + 5) * 86400000);
    await db.insert(paymentReminders).values([
      { paymentId: payment.id, stage: "day5", channel: "email", recipient: parentUser.email, status: "logged", provider: "none", message: "Friendly reminder: monthly tuition is unpaid.", createdAt: sentAt },
      { paymentId: payment.id, stage: "day5", channel: "sms", recipient: parentUser.phone?.replace(/[^\d+]/g, "") ?? null, status: "logged", provider: "none", message: "Noor Quran School: tuition reminder.", createdAt: sentAt },
    ]);
  }
  await db.insert(expenses).values([
    { category: "Learning materials", vendor: "Madani Islamic Books", amount: 28450, date: localDate(-3), notes: "24 colour-coded Juz Amma workbooks and bookmark sets." },
    { category: "Facilities", vendor: "Community Centre Trust", amount: 85000, date: localDate(-6), notes: "Monthly classroom and prayer hall rental." },
    { category: "Technology", vendor: "ClearSound Audio", amount: 13999, date: localDate(-12), notes: "Two boundary microphones for recitation studio." },
    { category: "Student rewards", vendor: "Noor Stationery", amount: 7650, date: localDate(-15), notes: "Certificates, badges and family challenge prizes." },
    { category: "Staff development", vendor: "Tajweed Circle Institute", amount: 22000, date: localDate(-21), notes: "Teacher workshop on corrective recitation." },
    { category: "Events", vendor: "Saffron Catering", amount: 31000, date: localDate(-28), notes: "Juz completion celebration refreshments." },
  ]);

  await db.insert(announcements).values([
    { title: "Spring Quran Exhibition · family seating opens Friday", body: "Students will present recitation, Tajweed demonstrations and their journey maps. Families may reserve two seats per learner from the office.", audience: "Everyone", authorId: admin.id, pinned: true, publishedAt: new Date(Date.now() - 3600000) },
    { title: "New recovery plans for missed revision", body: "Teachers now assign a seven-day recovery plan after two missed Morajaa sessions. Parents receive a concise daily check-in.", audience: "Parents", authorId: admin.id, publishedAt: new Date(Date.now() - 2 * 86400000) },
    { title: "Teacher moderation on Thursday", body: "Bring the latest evaluation notes and one recording per student. We will calibrate scoring for fluency and independence.", audience: "Teachers", authorId: admin.id, publishedAt: new Date(Date.now() - 4 * 86400000) },
    { title: "Junior room pickup change", body: "Noor Beginners will be dismissed from the junior wing side door this week while the main entrance is cleaned.", audience: "Parents", authorId: office.id, publishedAt: new Date(Date.now() - 5 * 86400000) },
  ]);
  await db.insert(events).values([
    { title: "Spring Quran Exhibition", type: "Celebration", startDate: localDate(12), endDate: localDate(12), description: "Recitation showcase, journey-map gallery and digital certificate presentations.", location: "Main prayer hall" },
    { title: "Individual Hifz evaluations", type: "Assessment", startDate: localDate(2), endDate: localDate(6), description: "Twenty-minute booked evaluations with written teacher feedback.", location: "Rooms 3 and 4" },
    { title: "Family Quran Challenge check-in", type: "Family", startDate: localDate(4), description: "A guided parent-child revision session and habit-building workshop.", location: "Community hall" },
    { title: "Staff moderation & planning", type: "Staff", startDate: localDate(1), description: "Assessment calibration, struggling-learner reviews and next month's timetable.", location: "Staff room" },
    { title: "Ramadan preparation evening", type: "School", startDate: localDate(26), description: "Practical revision schedules for students and families before Ramadan.", location: "Main campus" },
  ]);

  await db.insert(notifications).values([
    { userId: samir.id, studentId: ibrahim.id, title: "Today’s Hifz is ready", body: "Ibrahim: Al-Kafirun 1–6, plus Al-Ma’un revision. Estimated time: 24 minutes.", type: "daily" },
    { userId: samir.id, studentId: ibrahim.id, title: "Revision needs attention", body: "Al-Fil is 4 days overdue with three previous lapses. A short session is recommended tonight.", type: "reminder" },
    { userId: samir.id, studentId: maryam.id, title: "Milestone: Al-Ikhlas secured", body: "Maryam reached 88% mastery and earned the Clear Reciter badge.", type: "milestone" },
    { userId: samir.id, studentId: ibrahim.id, title: "Teacher feedback received", body: "Yusuf Rahman left a note on Ibrahim’s Al-Kawthar recording.", type: "feedback" },
    { userId: laila.id, studentId: zaynab.id, title: "28-day consistency streak", body: "Zaynab completed her planned Quran session every day for four weeks.", type: "milestone" },
    { userId: omar.id, studentId: yusufF.id, title: "Homework reminder", body: "Al-Ma’un rescue plan was due yesterday. Two ten-minute sessions will complete it.", type: "reminder" },
    { userId: admin.id, title: "Four tuition payments pending", body: "Outstanding tuition totals $460. Receipts are ready for all settled invoices.", type: "finance" },
  ]);

  await db.insert(achievements).values([
    { studentId: ibrahim.id, title: "Al-Kawthar Complete", type: "surah", description: "Memorised all three Ayahs with 91% mastery.", points: 150, certificateCode: "NQS-CERT-IB-108", earnedAt: new Date(Date.now() - 2 * 86400000) },
    { studentId: ibrahim.id, title: "12-Day Quran Streak", type: "streak", description: "Showed up for Hifz or Morajaa twelve days in a row.", points: 120, earnedAt: new Date(Date.now() - 86400000) },
    { studentId: maryam.id, title: "Clear Reciter", type: "badge", description: "Three recordings above 85% accuracy.", points: 100, earnedAt: new Date(Date.now() - 2 * 86400000) },
    { studentId: zaynab.id, title: "10 Juz Milestone", type: "juz", description: "Completed ten Juz with connected teacher assessment.", points: 1000, certificateCode: "NQS-CERT-ZK-10J", earnedAt: new Date(Date.now() - 12 * 86400000) },
    { studentId: fatima.id, title: "18 Juz Milestone", type: "juz", description: "A long-term memorisation milestone with excellent retention.", points: 1800, certificateCode: "NQS-CERT-FF-18J", earnedAt: new Date(Date.now() - 20 * 86400000) },
    { studentId: fatima.id, title: "41-Day Quran Streak", type: "streak", description: "Forty-one days of consistent worship and learning.", points: 300, earnedAt: new Date(Date.now() - 86400000) },
    { studentId: adam.id, title: "Tajweed Craftsman", type: "badge", description: "Scored above 90% in three precision evaluations.", points: 250, earnedAt: new Date(Date.now() - 8 * 86400000) },
    { studentId: hafsa.id, title: "First Five Surahs", type: "surah", description: "Five short Surahs memorised and reviewed.", points: 250, certificateCode: "NQS-CERT-HR-5S", earnedAt: new Date(Date.now() - 5 * 86400000) },
    { studentId: safiya.id, title: "Revision Ranger", type: "badge", description: "Completed ten scheduled Morajaa sessions.", points: 200, earnedAt: new Date(Date.now() - 4 * 86400000) },
    { studentId: layla.id, title: "Brave First Recitation", type: "badge", description: "Recited independently in front of the junior circle.", points: 75, earnedAt: new Date(Date.now() - 3 * 86400000) },
  ]);

  const challengeRows = await db.insert(challenges).values([
    { title: "Consistency Cup", description: "Classes earn one point for every student who completes either Hifz or Morajaa. Effort and showing up count more than speed.", type: "class", startDate: localDate(-8), endDate: localDate(13), target: 40, metric: "consistent learner-days", rewardPoints: 500 },
    { title: "Seven Evenings Together", description: "Parent and child revise for at least ten minutes together on seven evenings. Listening, prompting and encouraging all count.", type: "family", startDate: localDate(-3), endDate: localDate(11), target: 7, metric: "family sessions", rewardPoints: 200 },
    { title: "Morajaa Rescue Mission", description: "Recover overdue passages without adding new memorisation until the queue is healthy again.", type: "individual", startDate: localDate(-5), endDate: localDate(9), target: 5, metric: "repaired passages", rewardPoints: 250 },
  ]).returning({ id: challenges.id });
  await db.insert(challengeEntries).values([
    { challengeId: challengeRows[0].id, classId: huffaz.id, participantName: "Huffaz Cohort", progress: 34, note: "Strongest weekday attendance; 4 learners on full streaks." },
    { challengeId: challengeRows[0].id, classId: sanad.id, participantName: "Sanad Advanced", progress: 32, note: "Excellent long revision, two absent sessions this week." },
    { challengeId: challengeRows[0].id, classId: itqan.id, participantName: "Itqan Circle", progress: 29, note: "Most improved: 8% more completed goals than last week." },
    { challengeId: challengeRows[0].id, classId: beginners.id, participantName: "Noor Beginners", progress: 26, note: "Highest family listening participation." },
    { challengeId: challengeRows[1].id, studentId: ibrahim.id, participantName: "Haddad Family", progress: 5, note: "Ibrahim and Maryam revise after Maghrib with their father." },
    { challengeId: challengeRows[1].id, studentId: zaynab.id, participantName: "Karim Family", progress: 7, note: "Completed — Aisha now leads the opening repetition." },
    { challengeId: challengeRows[1].id, studentId: fatima.id, participantName: "Farouk Family", progress: 4, note: "Alternating listener and reciter roles each evening." },
    { challengeId: challengeRows[2].id, studentId: musa.id, participantName: "Musa Adebayo", progress: 2, note: "Two passages recovered; next focus is Al-Kafirun." },
    { challengeId: challengeRows[2].id, studentId: ibrahim.id, participantName: "Ibrahim Haddad", progress: 3, note: "Al-Kawthar repaired; Al-Fil remains urgent." },
  ]);
}
