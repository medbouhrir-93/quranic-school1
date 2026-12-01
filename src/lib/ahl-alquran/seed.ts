import { db } from "@/db";
import {
  aqAttendance,
  aqEnrollments,
  aqEvaluations,
  aqHalaqaTeachers,
  aqHalaqas,
  aqProgress,
  aqTasks,
  aqUsers,
} from "@/db/schema";
import { hashAqPassword } from "./auth";
import { aqToday } from "./i18n";

let aqSeedPromise: Promise<void> | null = null;

export function ensureAqSeeded() {
  if (!aqSeedPromise) {
    aqSeedPromise = seedAhlAlQuran().catch((err) => {
      aqSeedPromise = null;
      throw err;
    });
  }
  return aqSeedPromise;
}

async function seedAhlAlQuran() {
  const existing = await db.select({ id: aqUsers.id }).from(aqUsers).limit(1);
  if (existing.length) return;

  const passwordHash = hashAqPassword("demo123");

  // 1. Administrator + 4 Teachers + 14 Adult Students (completely separate from Otrojah)
  const [admin] = await db.insert(aqUsers).values([
    {
      name: "أ. عبدالرحمن الفهد",
      email: "admin@ahlalquran.org",
      passwordHash,
      role: "admin",
      phone: "+966 50 410 1000",
      language: "ar",
      notes: "المشرف العام على حلقات أهل القرآن للكبار",
    },
  ]).returning();

  const teachers = await db.insert(aqUsers).values([
    { name: "الشيخ أحمد المنصور", email: "ahmed@ahlalquran.org", passwordHash, role: "teacher", phone: "+966 50 410 2001", canManageHalaqas: false, language: "ar" },
    { name: "الأستاذة مريم السالم", email: "maryam@ahlalquran.org", passwordHash, role: "teacher", phone: "+966 50 410 2002", canManageHalaqas: false, language: "ar" },
    { name: "الشيخ طارق العبدالله", email: "tariq@ahlalquran.org", passwordHash, role: "teacher", phone: "+966 50 410 2003", canManageHalaqas: false, language: "ar" },
    { name: "الشيخ خالد الحمادي", email: "khalid@ahlalquran.org", passwordHash, role: "teacher", phone: "+966 50 410 2004", canManageHalaqas: false, language: "ar" },
  ]).returning();

  const adultStudents = await db.insert(aqUsers).values([
    { name: "عبدالله الراشد", email: "student@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1101", language: "ar" },
    { name: "محمد العتيبي", email: "mohammed.o@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1102", language: "ar" },
    { name: "سعيد الغامدي", email: "saeed.g@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1103", language: "ar" },
    { name: "ياسر الحربي", email: "yasser.h@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1104", language: "ar" },
    { name: "عمر الدوسري", email: "omar.d@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1105", language: "ar" },
    { name: "فاطمة الزهراني", email: "fatima.z@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1106", language: "ar" },
    { name: "نورة القحطاني", email: "noura.q@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1107", language: "ar" },
    { name: "هدى الشمري", email: "huda.s@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1108", language: "ar" },
    { name: "سارة المالكي", email: "sara.m@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1109", language: "ar" },
    { name: "إبراهيم الشهري", email: "ibrahim.s@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1110", language: "ar" },
    { name: "بلال الأنصاري", email: "bilal.a@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1111", language: "ar" },
    { name: "حسن السبيعي", email: "hassan.s@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1112", language: "ar" },
    { name: "ماجد المطيري", email: "majed.m@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1113", language: "ar" },
    { name: "سليمان البكر", email: "sulaiman.b@ahlalquran.org", passwordHash, role: "student", phone: "+966 55 301 1114", language: "ar", notes: "مسجّل جديد بانتظار التوزيع على حلقة" },
  ]).returning();

  // 2. Four independent Halaqas (simple numbered groups — NEVER categorized by subject)
  const halaqas = await db.insert(aqHalaqas).values([
    {
      name: "الحلقة الأولى",
      schedule: "السبت والثلاثاء · 10:00 صباحاً",
      description: "القاعة الرئيسية — الفترة الصباحية",
      status: "active",
      createdBy: admin.id,
    },
    {
      name: "الحلقة الثانية",
      schedule: "الأحد والأربعاء · 6:30 مساءً",
      description: "الجناح الشرقي — القاعة 2",
      status: "active",
      createdBy: admin.id,
    },
    {
      name: "الحلقة الثالثة",
      schedule: "الإثنين والخميس · 8:00 مساءً",
      description: "بعد صلاة العشاء — القاعة 3",
      status: "active",
      createdBy: admin.id,
    },
    {
      name: "الحلقة الرابعة",
      schedule: "الجمعة · 9:00 صباحاً",
      description: "حلقة نهاية الأسبوع الصباحية",
      status: "active",
      createdBy: admin.id,
    },
  ]).returning();

  const [h1, h2, h3, h4] = halaqas;
  const [tAhmed, tMaryam, tTariq, tKhalid] = teachers;

  // 3. Teacher assignments (supports 1 or multiple teachers per Halaqa)
  await db.insert(aqHalaqaTeachers).values([
    { halaqaId: h1.id, teacherId: tAhmed.id },
    { halaqaId: h2.id, teacherId: tMaryam.id },
    { halaqaId: h3.id, teacherId: tTariq.id },
    { halaqaId: h4.id, teacherId: tKhalid.id },
    { halaqaId: h4.id, teacherId: tAhmed.id }, // Ahmed teaches both Halaqa 1 and co-teaches Halaqa 4
  ]);

  // 4. Student Enrollment Records (including multi-Halaqa membership + preserved transfer history)
  const enrollmentsToInsert = [
    // Halaqa 1 (5 students: indices 0..4)
    ...[0, 1, 2, 3, 4].map((i) => ({ halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[i].id, status: "active" })),
    // Halaqa 2 (4 students: indices 5..8)
    ...[5, 6, 7, 8].map((i) => ({ halaqaId: h2.id, halaqaName: h2.name, studentId: adultStudents[i].id, status: "active" })),
    // Halaqa 3 (4 students: index 0 also enrolled here + indices 9, 10, 11)
    ...[0, 9, 10, 11].map((i) => ({ halaqaId: h3.id, halaqaName: h3.name, studentId: adultStudents[i].id, status: "active" })),
    // Halaqa 4 (3 students: indices 11, 12, 2)
    ...[2, 11, 12].map((i) => ({ halaqaId: h4.id, halaqaName: h4.name, studentId: adultStudents[i].id, status: "active" })),
    // Historical transferred record for student[1] (moved from Halaqa 3 -> Halaqa 1 earlier)
    {
      halaqaId: h3.id,
      halaqaName: h3.name,
      studentId: adultStudents[1].id,
      status: "transferred",
      transferredToHalaqaId: h1.id,
      transferredToName: h1.name,
      note: "انتقل لمناسبة الفترة الصباحية",
      enrolledAt: new Date(Date.now() - 45 * 86400000),
      endedAt: new Date(Date.now() - 14 * 86400000),
    },
  ];
  await db.insert(aqEnrollments).values(enrollmentsToInsert);

  // 5. Realistic Attendance Records
  await db.insert(aqAttendance).values([
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[0].id, recordedBy: tAhmed.id, date: aqToday(-2), status: "present" },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[1].id, recordedBy: tAhmed.id, date: aqToday(-2), status: "present" },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[2].id, recordedBy: tAhmed.id, date: aqToday(-2), status: "late", note: "حضر بعد 10 دقائق" },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[3].id, recordedBy: tAhmed.id, date: aqToday(-2), status: "present" },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[4].id, recordedBy: tAhmed.id, date: aqToday(-2), status: "excused", note: "ظرف عمل" },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[0].id, recordedBy: tAhmed.id, date: aqToday(-5), status: "present" },
    { halaqaId: h3.id, halaqaName: h3.name, studentId: adultStudents[0].id, recordedBy: tTariq.id, date: aqToday(-1), status: "present" },
    { halaqaId: h3.id, halaqaName: h3.name, studentId: adultStudents[9].id, recordedBy: tTariq.id, date: aqToday(-1), status: "present" },
    { halaqaId: h3.id, halaqaName: h3.name, studentId: adultStudents[10].id, recordedBy: tTariq.id, date: aqToday(-1), status: "absent" },
    { halaqaId: h2.id, halaqaName: h2.name, studentId: adultStudents[5].id, recordedBy: tMaryam.id, date: aqToday(-1), status: "present" },
    { halaqaId: h2.id, halaqaName: h2.name, studentId: adultStudents[6].id, recordedBy: tMaryam.id, date: aqToday(-1), status: "present" },
    { halaqaId: h2.id, halaqaName: h2.name, studentId: adultStudents[7].id, recordedBy: tMaryam.id, date: aqToday(-1), status: "present" },
    { halaqaId: h4.id, halaqaName: h4.name, studentId: adultStudents[12].id, recordedBy: tKhalid.id, date: aqToday(-3), status: "present" },
    // Preserved historical attendance of student[1] from before transferring out of Halaqa 3
    { halaqaId: h3.id, halaqaName: h3.name, studentId: adultStudents[1].id, recordedBy: tTariq.id, date: aqToday(-20), status: "present", note: "سجل محفوظ قبل النقل" },
  ]);

  // 6. Recitation, Hifz, and Morajaa Progress Logs
  await db.insert(aqProgress).values([
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[0].id, teacherId: tAhmed.id, type: "hifz", surah: "البقرة", fromAyah: 1, toAyah: 24, pages: 4, rating: "excellent", notes: "حفظ متقن وأداء هادئ مع ضبط المدود.", date: aqToday(-2) },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[0].id, teacherId: tAhmed.id, type: "morajaa", surah: "الملك", fromAyah: 1, toAyah: 30, pages: 3, rating: "excellent", notes: "سرد كامل دون تنبيه.", date: aqToday(-5) },
    { halaqaId: h3.id, halaqaName: h3.name, studentId: adultStudents[0].id, teacherId: tTariq.id, type: "recitation", surah: "الكهف", fromAyah: 1, toAyah: 31, pages: 4, rating: "good", notes: "تلاوة طيبة مع العناية بمخارج الحروف المفخمة.", date: aqToday(-1) },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[1].id, teacherId: tAhmed.id, type: "hifz", surah: "يس", fromAyah: 1, toAyah: 27, pages: 2, rating: "good", notes: "تحسن واضح في الوقف والابتداء.", date: aqToday(-2) },
    { halaqaId: h3.id, halaqaName: h3.name, studentId: adultStudents[1].id, teacherId: tTariq.id, type: "morajaa", surah: "الرحمن", fromAyah: 1, toAyah: 45, pages: 2, rating: "excellent", notes: "سجل مراجعة سابق محفوظ من الحلقة الثالثة.", date: aqToday(-21) },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[2].id, teacherId: tAhmed.id, type: "morajaa", surah: "النبأ", fromAyah: 1, toAyah: 40, pages: 2, rating: "needs_review", notes: "يحتاج تثبيت الآيات 21 إلى 30.", date: aqToday(-2) },
    { halaqaId: h2.id, halaqaName: h2.name, studentId: adultStudents[5].id, teacherId: tMaryam.id, type: "hifz", surah: "آل عمران", fromAyah: 1, toAyah: 29, pages: 4, rating: "excellent", notes: "إتقان ممتاز وثبات في المتشابهات.", date: aqToday(-1) },
    { halaqaId: h2.id, halaqaName: h2.name, studentId: adultStudents[6].id, teacherId: tMaryam.id, type: "recitation", surah: "النور", fromAyah: 1, toAyah: 20, pages: 3, rating: "good", notes: "تلاوة منضبطة مع مراجعة أحكام النون الساكنة.", date: aqToday(-1) },
    { halaqaId: h3.id, halaqaName: h3.name, studentId: adultStudents[9].id, teacherId: tTariq.id, type: "hifz", surah: "مريم", fromAyah: 1, toAyah: 33, pages: 3, rating: "good", notes: "أداء جميل ومستقر.", date: aqToday(-1) },
    { halaqaId: h4.id, halaqaName: h4.name, studentId: adultStudents[12].id, teacherId: tKhalid.id, type: "morajaa", surah: "الواقعة", fromAyah: 1, toAyah: 56, pages: 2, rating: "excellent", notes: "مراجعة متقنة ما شاء الله.", date: aqToday(-3) },
  ]);

  // 7. Teacher Evaluations & Feedback
  await db.insert(aqEvaluations).values([
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[0].id, teacherId: tAhmed.id, passage: "سورة البقرة (1 - 24)", score: 94, rating: "excellent", feedback: "حفظ راسخ وتلاوة متأنية مع التزام ممتاز بأحكام المد والغنة. استمر على نفس الورد اليومي.", date: aqToday(-2) },
    { halaqaId: h3.id, halaqaName: h3.name, studentId: adultStudents[0].id, teacherId: tTariq.id, passage: "سورة الكهف (1 - 31)", score: 88, rating: "good", feedback: "طلاقة جيدة في التلاوة، يُنصح بتكرار الآيات 18 - 22 لإتقان الوقف الاختياري.", date: aqToday(-1) },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[2].id, teacherId: tAhmed.id, passage: "سورة النبأ كاملة", score: 74, rating: "needs_support", feedback: "بداية قوية، وتحتاج أواخر السورة إلى مراجعة يومية هادئة قبل الانتقال لمقطع جديد.", date: aqToday(-2) },
    { halaqaId: h2.id, halaqaName: h2.name, studentId: adultStudents[5].id, teacherId: tMaryam.id, passage: "سورة آل عمران (1 - 29)", score: 96, rating: "excellent", feedback: "تمكّن عالٍ في الحفظ وضبط مخارج الحروف، بارك الله في همتك.", date: aqToday(-1) },
  ]);

  // 8. Student Tasks & Assignments
  await db.insert(aqTasks).values([
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[0].id, teacherId: tAhmed.id, type: "hifz", title: "حفظ المقطع التالي من سورة البقرة", passage: "سورة البقرة الآيات 25 - 37", instructions: "الاستماع للمقطع 3 مرات ثم الحفظ والربط بالوجه السابق.", dueDate: aqToday(3), status: "pending" },
    { halaqaId: h3.id, halaqaName: h3.name, studentId: adultStudents[0].id, teacherId: tTariq.id, type: "recitation", title: "تحضير تلاوة سورة الكهف", passage: "سورة الكهف الآيات 32 - 59", instructions: "قراءة المقطع نظراً مع تطبيق أحكام الإدغام والإخفاء.", dueDate: aqToday(4), status: "pending" },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[0].id, teacherId: tAhmed.id, type: "morajaa", title: "مراجعة سورة الملك والقلم", passage: "تبارك (سورتا الملك والقلم)", instructions: "سرد غيبي كامل قبل الجلسة.", dueDate: aqToday(-2), status: "completed", completedAt: new Date(Date.now() - 2 * 86400000) },
    { halaqaId: h1.id, halaqaName: h1.name, studentId: adultStudents[1].id, teacherId: tAhmed.id, type: "hifz", title: "إتمام الوجه الثالث من سورة يس", passage: "سورة يس الآيات 28 - 40", instructions: "تثبيت أواخر الآيات المتشابهة.", dueDate: aqToday(3), status: "pending" },
    { halaqaId: h2.id, halaqaName: h2.name, studentId: adultStudents[5].id, teacherId: tMaryam.id, type: "morajaa", title: "مراجعة أول حزب من آل عمران", passage: "سورة آل عمران الآيات 1 - 52", instructions: "مراجعة متصلة استعداداً للتسميع الأسبوعي.", dueDate: aqToday(2), status: "pending" },
    { halaqaId: h4.id, halaqaName: h4.name, studentId: adultStudents[12].id, teacherId: tKhalid.id, type: "morajaa", title: "مراجعة سورة الواقعة كاملة", passage: "سورة الواقعة الآيات 1 - 96", instructions: "تقسيم السورة إلى ثلاثة مقاطع يومية.", dueDate: aqToday(5), status: "pending" },
  ]);
}
