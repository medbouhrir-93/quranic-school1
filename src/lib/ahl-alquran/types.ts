export type AqRole = "admin" | "teacher" | "student";
export type AqLang = "ar" | "fr" | "en";

export type AqUser = {
  id: number;
  name: string;
  email: string;
  role: AqRole;
  phone: string | null;
  notes: string | null;
  canManageHalaqas: boolean;
  status: string; // active | inactive
  language: AqLang;
  createdAt: string;
};

export type AqHalaqa = {
  id: number;
  name: string;
  schedule: string;
  description: string | null;
  deliveryMode: "onsite" | "online" | "hybrid";
  meetingUrl: string | null;
  whiteboardUrl: string | null;
  status: string; // active | archived
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
};

export type AqHalaqaTeacher = {
  id: number;
  halaqaId: number;
  teacherId: number;
  assignedAt: string;
};

export type AqEnrollment = {
  id: number;
  halaqaId: number | null;
  halaqaName: string;
  studentId: number;
  status: string; // active | transferred | removed
  transferredToHalaqaId: number | null;
  transferredToName: string | null;
  note: string | null;
  enrolledAt: string;
  endedAt: string | null;
};

export type AqAttendance = {
  id: number;
  halaqaId: number | null;
  halaqaName: string;
  studentId: number;
  recordedBy: number | null;
  date: string;
  status: string; // present | late | excused | absent
  note: string | null;
  createdAt: string;
};

export type AqProgress = {
  id: number;
  halaqaId: number | null;
  halaqaName: string;
  studentId: number;
  teacherId: number | null;
  type: string; // recitation | hifz | morajaa
  surah: string;
  fromAyah: number;
  toAyah: number;
  pages: number;
  rating: string; // excellent | good | needs_review
  notes: string | null;
  date: string;
  createdAt: string;
};

export type AqEvaluation = {
  id: number;
  halaqaId: number | null;
  halaqaName: string;
  studentId: number;
  teacherId: number | null;
  passage: string;
  score: number;
  rating: string; // excellent | good | needs_support
  feedback: string;
  date: string;
  createdAt: string;
};

export type AqTask = {
  id: number;
  halaqaId: number | null;
  halaqaName: string;
  studentId: number;
  teacherId: number | null;
  type: string; // recitation | hifz | morajaa
  title: string;
  passage: string;
  instructions: string | null;
  dueDate: string | null;
  status: string; // pending | completed
  studentNote: string | null;
  completedAt: string | null;
  createdAt: string;
};

export type AqData = {
  halaqas: AqHalaqa[];
  halaqaTeachers: AqHalaqaTeacher[];
  enrollments: AqEnrollment[];
  teachers: AqUser[];
  students: AqUser[];
  attendance: AqAttendance[];
  progress: AqProgress[];
  evaluations: AqEvaluation[];
  tasks: AqTask[];
};

/** Full 114 Surah names in Arabic and English for quick selection when logging progress. */
export const AQ_SURAHS: { n: number; ar: string; en: string; ayahs: number }[] = [
  { n: 1, ar: "الفاتحة", en: "Al-Fatihah", ayahs: 7 },
  { n: 2, ar: "البقرة", en: "Al-Baqarah", ayahs: 286 },
  { n: 3, ar: "آل عمران", en: "Ali 'Imran", ayahs: 200 },
  { n: 4, ar: "النساء", en: "An-Nisa", ayahs: 176 },
  { n: 5, ar: "المائدة", en: "Al-Ma'idah", ayahs: 120 },
  { n: 6, ar: "الأنعام", en: "Al-An'am", ayahs: 165 },
  { n: 12, ar: "يوسف", en: "Yusuf", ayahs: 111 },
  { n: 18, ar: "الكهف", en: "Al-Kahf", ayahs: 110 },
  { n: 19, ar: "مريم", en: "Maryam", ayahs: 98 },
  { n: 24, ar: "النور", en: "An-Nur", ayahs: 64 },
  { n: 36, ar: "يس", en: "Ya-Sin", ayahs: 83 },
  { n: 49, ar: "الحجرات", en: "Al-Hujurat", ayahs: 18 },
  { n: 55, ar: "الرحمن", en: "Ar-Rahman", ayahs: 78 },
  { n: 56, ar: "الواقعة", en: "Al-Waqi'ah", ayahs: 96 },
  { n: 58, ar: "المجادلة", en: "Al-Mujadilah", ayahs: 22 },
  { n: 67, ar: "الملك", en: "Al-Mulk", ayahs: 30 },
  { n: 68, ar: "القلم", en: "Al-Qalam", ayahs: 52 },
  { n: 71, ar: "نوح", en: "Nuh", ayahs: 28 },
  { n: 73, ar: "المزمل", en: "Al-Muzzammil", ayahs: 20 },
  { n: 76, ar: "الإنسان", en: "Al-Insan", ayahs: 31 },
  { n: 78, ar: "النبأ", en: "An-Naba", ayahs: 40 },
  { n: 79, ar: "النازعات", en: "An-Nazi'at", ayahs: 46 },
  { n: 80, ar: "عبس", en: "'Abasa", ayahs: 42 },
  { n: 87, ar: "الأعلى", en: "Al-A'la", ayahs: 19 },
  { n: 89, ar: "الفجر", en: "Al-Fajr", ayahs: 30 },
  { n: 93, ar: "الضحى", en: "Ad-Duha", ayahs: 11 },
  { n: 96, ar: "العلق", en: "Al-'Alaq", ayahs: 19 },
  { n: 97, ar: "القدر", en: "Al-Qadr", ayahs: 5 },
  { n: 103, ar: "العصر", en: "Al-'Asr", ayahs: 3 },
  { n: 112, ar: "الإخلاص", en: "Al-Ikhlas", ayahs: 4 },
  { n: 113, ar: "الفلق", en: "Al-Falaq", ayahs: 5 },
  { n: 114, ar: "الناس", en: "An-Nas", ayahs: 6 },
];
