import { toWesternDigits } from "@/lib/utils";
import type { AqLang } from "./types";
import { SCHOOL_LANGUAGES, isSchoolLanguage, schoolDate, interpolateTranslation } from "@/lib/school-locale";

export const AQ_LANGS = SCHOOL_LANGUAGES;
export const isAqLang = isSchoolLanguage;

// Tuple order: [Arabic, French, English] (Arabic-first)
const M: Record<string, [string, string, string]> = {
  // Brand & Switcher
  "brand.name": ["أهل القرآن", "Ahl Al-Quran", "Ahl Al-Quran"],
  "brand.subtitle": ["مدرسة القرآن للكبار · إدارة الحلقات", "École de Coran pour adultes · Gestion des Halaqas", "Adult Quran School · Halaqa Management"],
  "switch.otrojah": ["أترجة (مدرسة الناشئة)", "Otrojah (École des jeunes)", "Otrojah (Youth School)"],
  "switch.ahl": ["أهل القرآن (حلقات الكبار)", "Ahl Al-Quran (Halaqas adultes)", "Ahl Al-Quran (Adult Halaqas)"],

  // Navigation
  "nav.halaqas": ["إدارة الحلقات", "Halaqas", "Halaqas"],
  "nav.myHalaqas": ["حلقاتي", "Mes Halaqas", "My Halaqas"],
  "nav.teachers": ["المعلمون", "Enseignants", "Teachers"],
  "nav.students": ["الطلاب", "Étudiants", "Students"],
  "nav.tasks": ["مهامي وواجباتي", "Mes tâches", "My Tasks"],
  "nav.progress": ["سجل التلاوة والحفظ", "Mon progrès", "My Progress"],
  "nav.attendance": ["الحضور والتقييمات", "Présence & retours", "Attendance & Feedback"],
  "nav.studio": ["استوديو القرآن والتسميع", "Studio Coranique", "Quran Studio"],
  "nav.tajweed": ["اختبارات التجويد", "Questionnaires de Tajwid", "Tajweed Quizzes"],
  "nav.signOut": ["تسجيل الخروج", "Se déconnecter", "Sign out"],
  "nav.menu": ["القائمة", "Menu", "Menu"],

  // Roles
  "role.admin": ["مدير النظام", "Administrateur", "Administrator"],
  "role.teacher": ["معلم حلقة", "Enseignant", "Teacher"],
  "role.student": ["طالب", "Étudiant", "Student"],

  // Login
  "login.kicker": ["نظام مبسّط لإدارة الحلقات المستقلة", "Gestion simple de Halaqas indépendantes", "Simple Independent Halaqa Management"],
  "login.heroTitle": ["حلقات قرآنية للكبار، بوضوح ومرونة كاملة.", "Des Halaqas de Coran pour adultes, claires et autonomes.", "Independent adult Quran Halaqas, organized with clarity."],
  "login.heroBody": ["أنشئ الحلقات بحرية، عيّن المعلمين، أدر تسجيل الطلاب وانتقالهم، وتابع الحضور والتلاوة والحفظ والمراجعة في مكان واحد مستقل تماماً عن مدرسة أترجة.", "Créez librement des Halaqas, affectez les enseignants, gérez les inscriptions et suivez la présence, le Hifz et la Morajaa dans un espace séparé d'Otrojah.", "Create Halaqas freely, assign teachers, manage adult enrollments & transfers, and track attendance, recitation, Hifz, and Morajaa — completely separate from Otrojah."],
  "login.welcome": ["مرحباً بك في أهل القرآن", "Bienvenue sur Ahl Al-Quran", "Welcome to Ahl Al-Quran"],
  "login.subtitle": ["سجّل الدخول للوصول إلى لوحة الحلقات.", "Connectez-vous pour accéder à vos Halaqas.", "Sign in to access your Halaqa dashboard."],
  "login.email": ["البريد الإلكتروني", "Adresse e-mail", "Email address"],
  "login.password": ["كلمة المرور", "Mot de passe", "Password"],
  "login.demoHint": ["كلمة المرور التجريبية: demo123", "Mot de passe démo : demo123", "Demo password: demo123"],
  "login.submit": ["الدخول إلى أهل القرآن", "Se connecter à Ahl Al-Quran", "Sign in to Ahl Al-Quran"],
  "login.submitting": ["جارٍ تسجيل الدخول…", "Connexion…", "Signing in…"],
  "login.orDemo": ["أو الدخول السريع بحساب تجريبي", "Ou accès rapide démo", "Or sign in with a demo account"],
  "login.demoAdmin": ["الإدارة الكاملة للحلقات والأعضاء", "Gestion complète des Halaqas et membres", "Full control of Halaqas & members"],
  "login.demoTeacher1": ["معلم الحلقة الأولى", "Enseignant — Halaqa 1", "Teacher — Halaqa 1"],
  "login.demoTeacher2": ["معلمة الحلقة الثانية", "Enseignante — Halaqa 2", "Teacher — Halaqa 2"],
  "login.demoStudent": ["طالب مسجّل في حلقتين", "Étudiant inscrit dans 2 Halaqas", "Adult student in 2 Halaqas"],
  "login.invalid": ["البريد الإلكتروني أو كلمة المرور غير صحيحة.", "Adresse e-mail ou mot de passe incorrect.", "Invalid email or password."],
  "login.separateNote": ["بيانات أهل القرآن مستقلة تماماً عن مدرسة أترجة للناشئة.", "Les données d'Ahl Al-Quran sont entièrement séparées d'Otrojah.", "All Ahl Al-Quran data is stored separately from Otrojah."],

  // Dashboard & KPIs
  "dash.title": ["لوحة الحلقات", "Tableau des Halaqas", "Halaqa Dashboard"],
  "dash.adminSub": ["أنشئ الحلقات المستقلة وأدر معلميها وطلابها ومواعيدها بحرية كاملة.", "Créez et gérez librement vos Halaqas indépendantes, enseignants, étudiants et horaires.", "Create and manage independent Halaqas, teachers, adult students, and schedules freely."],
  "dash.teacherSub": ["الحلقات المسندة إليك لمتابعة الحضور والتلاوة والحفظ والمراجعة والتقييمات.", "Vos Halaqas assignées : présence, récitation, Hifz, Morajaa, évaluations et tâches.", "Your assigned Halaqas — record attendance, recitation, Hifz, Morajaa, evaluations, and tasks."],
  "dash.studentSub": ["حلقاتك المسجّلة ومواعيدها وواجباتك وسجل تقدمك وحضورك.", "Vos Halaqas, horaires, tâches assignées, progrès et retours de vos enseignants.", "Your enrolled Halaqas, schedules, learning assignments, progress, attendance, and feedback."],
  "kpi.activeHalaqas": ["الحلقات النشطة", "Halaqas actives", "Active Halaqas"],
  "kpi.archivedCount": ["المؤرشفة: {n}", "Archivées : {n}", "Archived: {n}"],
  "kpi.teachers": ["المعلمون", "Enseignants", "Teachers"],
  "kpi.students": ["الطلاب المسجّلون", "Étudiants adultes", "Adult Students"],
  "kpi.enrollments": ["مقاعد نشطة: {n}", "Inscriptions actives : {n}", "Active enrollments: {n}"],
  "kpi.unassigned": ["غير مسجّلين في حلقة: {n}", "Sans Halaqa : {n}", "Unassigned: {n}"],
  "kpi.pendingTasks": ["المهام القائمة", "Tâches en cours", "Pending Tasks"],
  "kpi.completedTasks": ["المكتملة: {n}", "Terminées : {n}", "Completed: {n}"],
  "kpi.progressLogs": ["سجلات التلاوة والحفظ", "Séances enregistrées", "Progress Logs"],
  "kpi.attendanceRate": ["نسبة الحضور", "Taux de présence", "Attendance Rate"],

  // Halaqa Cards & Controls
  "halaqa.create": ["إنشاء حلقة جديدة", "Nouvelle Halaqa", "Create Halaqa"],
  "halaqa.edit": ["تعديل الحلقة", "Modifier la Halaqa", "Edit Halaqa"],
  "halaqa.manageStudents": ["إدارة الطلاب", "Gérer les étudiants", "Manage Students"],
  "halaqa.manageTeachers": ["إدارة المعلمين", "Gérer les enseignants", "Manage Teachers"],
  "halaqa.archive": ["أرشفة الحلقة", "Archiver la Halaqa", "Archive Halaqa"],
  "halaqa.restore": ["استعادة الحلقة", "Restaurer la Halaqa", "Restore Halaqa"],
  "halaqa.deleteEmpty": ["حذف الحلقة الفارغة", "Supprimer (vide)", "Delete Empty Halaqa"],
  "halaqa.open": ["فتح الحلقة", "Ouvrir la Halaqa", "Open Halaqa"],
  "halaqa.teacher": ["المعلم", "Enseignant", "Teacher"],
  "halaqa.teachers": ["المعلمون", "Enseignants", "Teachers"],
  "halaqa.noTeacher": ["لم يُعيّن معلم بعد", "Aucun enseignant assigné", "No teacher assigned"],
  "halaqa.students": ["الطلاب", "Étudiants", "Students"],
  "halaqa.studentCount": ["{n} طلاب", "{n} étudiants", "{n} students"],
  "halaqa.schedule": ["الموعد", "Horaire", "Schedule"],
  "halaqa.noSchedule": ["غير محدد", "Non défini", "Not set"],
  "halaqa.status": ["الحالة", "Statut", "Status"],
  "halaqa.active": ["نشطة", "Active", "Active"],
  "halaqa.archived": ["مؤرشفة", "Archivée", "Archived"],
  "halaqa.description": ["الوصف (اختياري)", "Description (facultative)", "Description (optional)"],
  "halaqa.name": ["اسم الحلقة أو رقمها", "Nom ou numéro de la Halaqa", "Halaqa name or number"],
  "halaqa.namePh": ["مثال: الحلقة الخامسة أو حلقة 5", "ex. Halaqa 5 ou الحلقة الخامسة", "e.g. الحلقة الخامسة or Halaqa 5"],
  "halaqa.schedulePh": ["مثال: السبت والثلاثاء، 10:00 صباحاً", "ex. Samedi, 10:00", "e.g. Saturday, 10:00 AM"],
  "halaqa.descPh": ["ملاحظة مختصرة عن الحلقة أو القاعة (اختياري)…", "Brève note ou salle (facultatif)…", "Optional note about the group or room…"],
  "halaqa.filterAll": ["الكل", "Toutes", "All"],
  "halaqa.filterActive": ["النشطة", "Actives", "Active"],
  "halaqa.filterArchived": ["المؤرشفة", "Archivées", "Archived"],
  "halaqa.searchPh": ["ابحث باسم الحلقة أو المعلم أو الطالب…", "Rechercher une Halaqa, un enseignant ou un étudiant…", "Search Halaqa, teacher, or student…"],
  "halaqa.emptyTitle": ["لا توجد حلقات مطابقة", "Aucune Halaqa trouvée", "No Halaqas found"],
  "halaqa.emptyDesc": ["يمكنك إنشاء حلقة جديدة في أي وقت وإضافة المعلمين والطلاب إليها.", "Créez une nouvelle Halaqa à tout moment et affectez enseignants et étudiants.", "Create a new Halaqa at any time or adjust your search filter."],
  "halaqa.preserveNotice": ["أرشفة الحلقة أو حذفها لا يحذف حسابات الطلاب أو المعلمين ولا يمس سجلات الحضور والتعلم السابقة.", "L'archivage ou la suppression ne supprime jamais les comptes ni l'historique de présence et d'apprentissage.", "Archiving or deleting a Halaqa never deletes student/teacher accounts or historical learning records."],
  "halaqa.confirmDelete": ["هل تريد حذف هذه الحلقة الفارغة نهائياً؟ ستبقى جميع السجلات التاريخية وحسابات الأعضاء محفوظة.", "Supprimer définitivement cette Halaqa vide ? Tous les comptes et historiques seront conservés.", "Delete this empty Halaqa? All user accounts and historical records will remain preserved."],
  "halaqa.allMembersOverview": ["نظرة شاملة على الحلقات والأعضاء", "Vue d'ensemble des Halaqas et membres", "All Halaqas & Members Overview"],

  // Manage Teachers & Students Modals
  "mt.assigned": ["المعلمون المعيّنون حالياً", "Enseignants assignés", "Currently Assigned Teachers"],
  "mt.available": ["إضافة معلم إلى الحلقة", "Ajouter un enseignant", "Assign a Teacher"],
  "mt.replaceWith": ["استبدال بـ…", "Remplacer par…", "Replace with…"],
  "mt.assign": ["تعيين", "Assigner", "Assign"],
  "mt.remove": ["إزالة", "Retirer", "Remove"],
  "mt.quickNew": ["إضافة معلم جديد وتعيينه", "Créer et assigner un enseignant", "Register & Assign New Teacher"],

  "ms.enrolled": ["الطلاب المسجّلون في هذه الحلقة ({n})", "Étudiants inscrits ({n})", "Enrolled Students ({n})"],
  "ms.addExisting": ["إضافة طالب إلى الحلقة", "Ajouter un étudiant existant", "Add Adult Student to Halaqa"],
  "ms.addBtn": ["إضافة للحلقة", "Inscrire", "Add"],
  "ms.removeBtn": ["إخراج", "Retirer", "Remove"],
  "ms.transferTo": ["نقل إلى حلقة…", "Transférer vers…", "Transfer to…"],
  "ms.alsoIn": ["مسجّل أيضاً في: {list}", "Aussi dans : {list}", "Also in: {list}"],
  "ms.unassignedBadge": ["غير مسجّل في أي حلقة", "Sans Halaqa", "Not in any Halaqa"],
  "ms.quickNew": ["تسجيل طالب جديد وإضافته مباشرة", "Inscrire un nouvel étudiant adulte", "Register & Enroll New Student"],
  "ms.searchPh": ["ابحث عن طالب بالاسم أو البريد أو الهاتف…", "Rechercher par nom, e-mail ou téléphone…", "Search student by name, email, or phone…"],
  "ms.noStudents": ["لا يوجد طلاب مسجّلون في هذه الحلقة حالياً.", "Aucun étudiant inscrit dans cette Halaqa.", "No students currently enrolled in this Halaqa."],
  "ms.historySafe": ["عند نقل الطالب أو إخراجه تبقى جميع سجلات حضوره وتلاوته وتقييماته محفوظة بالكامل.", "Le transfert ou le retrait conserve l'intégralité de l'historique de présence et de progrès.", "Transferring or removing a student preserves all attendance, progress, and evaluation history."],

  // Halaqa Workspace Tabs
  "ws.back": ["العودة إلى جميع الحلقات", "Retour aux Halaqas", "Back to all Halaqas"],
  "ws.members": ["الأعضاء", "Membres", "Members"],
  "ws.attendance": ["الحضور", "Présence", "Attendance"],
  "ws.progress": ["التلاوة والحفظ والمراجعة", "Récitation, Hifz & Morajaa", "Recitation, Hifz & Morajaa"],
  "ws.evaluations": ["التقييمات والملاحظات", "Évaluations & retours", "Evaluations & Feedback"],
  "ws.tasks": ["المهام والواجبات", "Tâches assignées", "Tasks & Assignments"],

  // Attendance
  "att.date": ["تاريخ الجلسة", "Date de la séance", "Session date"],
  "att.markAllPresent": ["تحضير الجميع", "Tous présents", "Mark all present"],
  "att.save": ["حفظ سجل الحضور", "Enregistrer la présence", "Save Attendance"],
  "att.present": ["حاضر", "Présent", "Present"],
  "att.late": ["متأخر", "En retard", "Late"],
  "att.excused": ["معذور", "Excusé", "Excused"],
  "att.absent": ["غائب", "Absent", "Absent"],
  "att.notePh": ["ملاحظة اختيارية…", "Note facultative…", "Optional note…"],
  "att.history": ["سجل الجلسات السابقة", "Historique des présences", "Recent Attendance Records"],
  "att.empty": ["لا توجد سجلات حضور بعد.", "Aucune présence enregistrée.", "No attendance records yet."],

  // Progress (Recitation, Hifz, Morajaa)
  "prog.add": ["تسجيل تلاوة / حفظ / مراجعة", "Enregistrer un progrès", "Record Progress"],
  "prog.recitation": ["تلاوة", "Récitation", "Recitation"],
  "prog.hifz": ["حفظ جديد", "Hifz (Mémorisation)", "Hifz"],
  "prog.morajaa": ["مراجعة", "Morajaa (Révision)", "Morajaa"],
  "prog.type": ["النوع", "Type", "Type"],
  "prog.surah": ["السورة", "Sourate", "Surah"],
  "prog.fromAyah": ["من الآية", "Du verset", "From Ayah"],
  "prog.toAyah": ["إلى الآية", "Au verset", "To Ayah"],
  "prog.pages": ["عدد الأوجه / الصفحات", "Pages", "Pages"],
  "prog.rating": ["الإتقان", "Appréciation", "Quality"],
  "prog.excellent": ["متقن / ممتاز", "Excellent", "Excellent"],
  "prog.good": ["جيد", "Bien", "Good"],
  "prog.needs_review": ["يحتاج مراجعة", "À consolider", "Needs review"],
  "prog.notes": ["ملاحظات المعلم", "Observations", "Teacher notes"],
  "prog.empty": ["لم تُسجّل جلسات تلاوة أو حفظ أو مراجعة بعد.", "Aucun progrès enregistré pour le moment.", "No recitation, Hifz, or Morajaa progress recorded yet."],
  "prog.fromHalaqa": ["سُجّل في: {name}", "Enregistré dans : {name}", "Recorded in: {name}"],

  // Evaluations
  "eval.add": ["إضافة تقييم وملاحظات", "Nouvelle évaluation", "Add Evaluation"],
  "eval.passage": ["الموضع / المقطع المقيَّم", "Passage évalué", "Evaluated passage"],
  "eval.passagePh": ["مثال: سورة الملك (1 - 30)", "ex. Sourate Al-Mulk (1 - 30)", "e.g. Surah Al-Mulk (1 - 30)"],
  "eval.score": ["الدرجة (من 100)", "Note (sur 100)", "Score (0–100)"],
  "eval.feedback": ["التقييم والتوجيهات", "Commentaire et conseils", "Evaluation & feedback"],
  "eval.needs_support": ["يحتاج متابعة", "Besoin d'appui", "Needs support"],
  "eval.empty": ["لا توجد تقييمات مسجّلة بعد.", "Aucune évaluation enregistrée.", "No evaluations recorded yet."],

  // Tasks
  "task.add": ["تكليف بمهمة جديدة", "Assigner une tâche", "Assign Task"],
  "task.target": ["المستهدف", "Destinataire", "Assign to"],
  "task.allStudents": ["جميع طلاب الحلقة ({n})", "Tous les étudiants de la Halaqa ({n})", "All students in this Halaqa ({n})"],
  "task.title": ["عنوان المهمة", "Titre de la tâche", "Task title"],
  "task.titlePh": ["مثال: حفظ الوجه الأول وتثبيته", "ex. Mémoriser la première page", "e.g. Memorize and review first page"],
  "task.passage": ["المقطع القرآني", "Passage coranique", "Quran passage"],
  "task.passagePh": ["مثال: سورة البقرة الآيات 1 - 16", "ex. Al-Baqarah 1 - 16", "e.g. Al-Baqarah 1 - 16"],
  "task.dueDate": ["تاريخ التسليم", "Échéance", "Due date"],
  "task.instructions": ["التعليمات (اختياري)", "Instructions (facultatif)", "Instructions (optional)"],
  "task.pending": ["قيد الإنجاز", "En cours", "Pending"],
  "task.completed": ["مكتملة", "Terminée", "Completed"],
  "task.markDone": ["إتمام المهمة", "Marquer terminée", "Mark complete"],
  "task.reopen": ["إعادة للانتظار", "Rouvrir", "Reopen"],
  "task.empty": ["لا توجد مهام مسندة حالياً.", "Aucune tâche assignée.", "No tasks assigned yet."],

  // People Management (Teachers & Adult Students)
  "people.addTeacher": ["إضافة معلم", "Ajouter un enseignant", "Add Teacher"],
  "people.editTeacher": ["تعديل بيانات المعلم", "Modifier l'enseignant", "Edit Teacher"],
  "people.addStudent": ["إضافة طالب", "Ajouter un étudiant", "Add Adult Student"],
  "people.editStudent": ["تعديل بيانات الطالب", "Modifier l'étudiant", "Edit Student"],
  "people.name": ["الاسم الكامل", "Nom complet", "Full name"],
  "people.email": ["البريد الإلكتروني", "Adresse e-mail", "Email"],
  "people.phone": ["رقم الجوال (اختياري)", "Téléphone (facultatif)", "Phone (optional)"],
  "people.password": ["كلمة المرور", "Mot de passe", "Password"],
  "people.passwordHint": ["كلمة مرور جديدة (12 حرفًا على الأقل)", "Nouveau mot de passe (12 caractères minimum)", "New password (at least 12 characters)"],
  "people.notes": ["ملاحظات (اختياري)", "Notes (facultatif)", "Notes (optional)"],
  "people.canManage": ["صلاحية إنشاء وإدارة الحلقات", "Autoriser à créer/gérer des Halaqas", "Allow creating & managing Halaqas"],
  "people.canManageBadge": ["صلاحية إدارة الحلقات", "Gestion Halaqas autorisée", "Can manage Halaqas"],
  "people.assignedHalaqas": ["الحلقات المسندة", "Halaqas assignées", "Assigned Halaqas"],
  "people.viewHistory": ["السجل الكامل", "Historique complet", "Full History"],
  "people.enrollmentHistory": ["سجل العضوية والتنقل بين الحلقات", "Historique d'inscription et transferts", "Halaqa Enrollment & Transfer History"],
  "people.transferredTo": ["نُقل إلى {name}", "Transféré vers {name}", "Transferred to {name}"],
  "people.removed": ["أُنهي التسجيل", "Retiré", "Removed"],

  // Common
  "common.save": ["حفظ", "Enregistrer", "Save"],
  "common.saving": ["جارٍ الحفظ…", "Enregistrement…", "Saving…"],
  "common.cancel": ["إلغاء", "Annuler", "Cancel"],
  "common.create": ["إنشاء", "Créer", "Create"],
  "common.edit": ["تعديل", "Modifier", "Edit"],
  "common.delete": ["حذف", "Supprimer", "Delete"],
  "common.close": ["إغلاق", "Fermer", "Close"],
  "common.student": ["الطالب", "Étudiant", "Student"],
  "common.date": ["التاريخ", "Date", "Date"],
  "common.saved": ["تم الحفظ بنجاح", "Enregistré avec succès", "Saved successfully"],
  "common.deleted": ["تم الحذف", "Supprimé", "Deleted"],
  "common.error": ["تعذّر إتمام العملية", "L'opération a échoué", "Action failed"],
};

const IDX: Record<AqLang, number> = { ar: 0, fr: 1, en: 2 };

export function aqt(lang: AqLang, key: string, vars?: Record<string, string | number>): string {
  const entry = M[key];
  let text = entry ? entry[IDX[lang]] : key;
  text = interpolateTranslation(text, vars);
  return toWesternDigits(text);
}

/** Always formats dates with Western digits (0–9) in AR, FR, and EN. */
export function aqFormatDate(lang: AqLang, value?: string | null): string {
  if (!value) return "—";
  return toWesternDigits(schoolDate(lang, value));
}

export function aqToday(offsetDays = 0): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}
