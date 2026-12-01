import { toWesternDigits } from "@/lib/utils";

export type StudioLang = "ar" | "fr" | "en";

const S: Record<string, [string, string, string]> = {
  "studio.title": ["استوديو القرآن ووضع التسميع", "Studio Coranique & Récitation", "Quran Studio & Recitation Mode"],
  "studio.subtitle.youth": ["اقرأ واستمع وسجّل تلاوتك بسهولة خطوة بخطوة", "Lis, écoute et enregistre ta récitation pas à pas", "Read, listen, and record your recitation step by step"],
  "studio.subtitle.adult": ["تلاوة، حفظ، مراجعة، وتحليل صوتي مرتبط بحلقتك", "Lecture, mémorisation, révision et analyse liées à votre Halaqa", "Full Mushaf reading, Hifz, Morajaa, and recitation analysis"],
  "tab.workspace": ["مساحة التسميع", "Atelier de récitation", "Recitation Workspace"],
  "tab.library": ["مكتبة التسجيلات", "Mes enregistrements", "Recording Library"],
  "tab.teacher": ["مراجعة المعلم", "Révision enseignant", "Teacher Review"],
  "tab.admin": ["إعدادات الإدارة", "Contrôle administrateur", "Admin Controls"],

  "mode.reading": ["وضع القراءة", "Mode Lecture", "Reading Mode"],
  "mode.memorization": ["وضع الحفظ", "Mode Mémorisation", "Memorization Mode"],
  "mode.revision": ["وضع المراجعة", "Mode Révision", "Revision Mode"],

  "top.surah": ["السورة", "Sourate", "Surah"],
  "top.fromAyah": ["من الآية", "Du verset", "From Ayah"],
  "top.toAyah": ["إلى الآية", "Au verset", "To Ayah"],
  "top.reciter": ["القارئ", "Récitateur", "Reciter"],
  "top.mode": ["وضع التسميع", "Mode", "Mode"],
  "top.loadingSurah": ["جارٍ تحميل السورة…", "Chargement de la sourate…", "Loading Surah…"],

  "mushaf.title": ["المصحف الرقمي", "Mushaf Numérique", "Digital Mushaf"],
  "mushaf.hiddenMsg": ["النص مخفي في وضع الحفظ — اتلُ من حفظك، ويمكنك إظهار تلميح عند الحاجة.", "Texte masqué en mode mémorisation : récitez de mémoire ou demandez un indice.", "Text hidden for Memorization Mode — recite from memory or tap Reveal Hint when needed."],
  "mushaf.reveal": ["إظهار النص للمساعدة", "Afficher un indice", "Reveal Text / Hint"],
  "mushaf.hide": ["إخفاء النص", "Masquer le texte", "Hide Text"],
  "mushaf.translation": ["الترجمة", "Traduction", "Translation"],
  "mushaf.revisionTargets": ["مقاطع المراجعة الموصى بها", "Passages à réviser", "Recommended Revision Passages"],
  "mushaf.noRevision": ["لا توجد مقاطع متأخرة حالياً — اختر أي سورة للمراجعة.", "Aucun passage en retard — choisissez une sourate à réviser.", "No overdue passages — choose any Surah to revise."],

  "rec.start": ["ابدأ التسميع", "Commencer l'enregistrement", "Start Reciting"],
  "rec.stop": ["إيقاف التسجيل", "Arrêter", "Stop Recording"],
  "rec.again": ["إعادة التسجيل", "Réenregistrer", "Record Again"],
  "rec.listen": ["استمع للقارئ", "Écouter le récitateur", "Listen to Reciter"],
  "rec.save": ["حفظ في المكتبة", "Enregistrer", "Save"],
  "rec.submit": ["إرسال للمعلم", "Soumettre à l'enseignant", "Submit to Teacher"],
  "rec.consent": ["أوافق على حفظ هذا التسجيل الصوتي للمراجعة التعليمية فقط (يمكن حذفه في أي وقت).", "J'autorise l'enregistrement privé à des fins pédagogiques (supprimable à tout moment).", "I consent to saving this private recording for educational review (deletable anytime)."],
  "rec.transcriptLabel": ["النص المسموع (قابل للمراجعة والتعديل)", "Transcription reconnue (modifiable)", "Recognized Transcript (editable)"],
  "rec.analyze": ["تحليل التلاوة", "Analyser la récitation", "Analyze Recitation"],
  "rec.youthGuide": ["اضغط الزر الأخضر واتلُ الآية بصوت واضح، ثم اضغط إيقاف للاستماع والمقارنة.", "Appuie sur le bouton vert, récite clairement, puis arrête pour écouter.", "Tap the green button, recite clearly, then tap Stop to replay and compare."],

  "player.comparison": ["مشغل المقارنة", "Lecteur comparatif", "Comparison Player"],
  "player.myTake": ["تسجيلي", "Mon enregistrement", "My Recording"],
  "player.reference": ["تلاوة القارئ المرجعية", "Récitation de référence", "Reference Reciter"],
  "player.repeat": ["تكرار", "Répéter", "Repeat"],
  "player.speed": ["السرعة", "Vitesse", "Speed"],
  "player.playRange": ["تشغيل المقطع", "Lire la plage", "Play Range"],
  "player.playSurah": ["السورة كاملة", "Sourate entière", "Whole Surah"],

  "an.title": ["نتيجة تحليل التلاوة", "Analyse de la récitation", "Recitation Analysis"],
  "an.accuracy": ["نسبة التطابق", "Correspondance", "Alignment"],
  "an.confidence": ["ثقة النموذج", "Confiance", "Confidence"],
  "an.continuity": ["الاستمرارية", "Continuité", "Continuity"],
  "an.green": ["أخضر: لا توجد ملاحظة", "Vert : aucun souci détecté", "Green: No issue detected"],
  "an.amber": ["كهرماني: موضع يحتاج مراجعة", "Ambre : à vérifier", "Amber: Possible mistake for review"],
  "an.red": ["أحمر: خطأ مؤكد", "Rouge : erreur confirmée", "Red: Confirmed error"],
  "an.tajweed": ["ملاحظات التجويد", "Indicateurs Tajwid", "Tajweed Observations"],
  "an.suggestions": ["تمارين مقترحة", "Conseils de pratique", "Suggested Practice"],
  "an.nplNotice": ["النتائج استرشادية عبر نموذج الذكاء الاصطناعي (NPL-1.2) ولا تُعد حكماً شرعياً ولا بديلاً عن تقييم المعلم.", "Observations assistées par IA (NPL-1.2) à titre indicatif : elles ne remplacent jamais l'enseignant.", "Assistive AI indicators (NPL-1.2): never a religious ruling or substitute for a teacher."],

  "lib.empty": ["لا توجد تسجيلات محفوظة بعد.", "Aucun enregistrement sauvegardé.", "No saved recordings yet."],
  "lib.delete": ["حذف", "Supprimer", "Delete"],
  "lib.teacherNote": ["ملاحظة المعلم", "Retour de l'enseignant", "Teacher Feedback"],

  "teach.queue": ["التسجيلات المرسلة للمراجعة", "Enregistrements soumis", "Submitted Recordings"],
  "teach.dismiss": ["تجاهل التنبيه", "Ignorer", "Dismiss AI flag"],
  "teach.confirm": ["تأكيد الخطأ", "Confirmer", "Confirm error"],
  "teach.commentPh": ["اكتب توجيهك وتعليقك للطالب…", "Écrivez votre commentaire pour l'élève…", "Write your evaluation & guidance for the student…"],
  "teach.recordVoice": ["تسجيل تعليق صوتي", "Enregistrer un avis vocal", "Record Voice Feedback"],
  "teach.markReviewed": ["اعتماد وإتمام", "Valider la récitation", "Mark Reviewed"],
  "teach.needsRevision": ["يحتاج مراجعة", "À réviser", "Needs Revision"],

  "adm.enabled": ["تفعيل استوديو القرآن لهذه المدرسة", "Activer le Studio Coranique", "Enable Quran Studio for this school"],
  "adm.recAllowed": ["السماح بحفظ التسجيلات الصوتية", "Autoriser l'enregistrement audio", "Allow saving audio recordings"],
  "adm.consentReq": ["اشتراط الموافقة قبل حفظ التسجيل", "Exiger le consentement", "Require consent before saving recordings"],
  "adm.retention": ["مدة الاحتفاظ بالتسجيلات (أيام)", "Durée de conservation (jours)", "Recording retention period (days)"],
  "adm.qlKey": ["مفتاح Quran-Lab TajweedFormer Web (qlk_v1_...)", "Clé Web Quran-Lab TajweedFormer", "Quran-Lab TajweedFormer Web Key (qlk_v1_...)"],
  "adm.approvedReciters": ["القراء المعتمدون", "Récitateurs approuvés", "Approved Quran Reciters"],
  "adm.save": ["حفظ إعدادات الاستوديو", "Enregistrer la configuration", "Save Studio Settings"],
  "adm.errors": ["سجل الأخطاء التشغيلية", "Journal des erreurs techniques", "Operational Error Log"],
  "adm.disabledNotice": ["تم إيقاف استوديو القرآن مؤقتاً من قبل إدارة المدرسة.", "Le Studio Coranique est temporairement désactivé par l'administrateur.", "Quran Studio is currently disabled by the school administrator."],
};

const IDX: Record<StudioLang, number> = { ar: 0, fr: 1, en: 2 };

export function st(lang: StudioLang, key: string): string {
  const val = S[key]?.[IDX[lang]] ?? S[key]?.[0] ?? key;
  return toWesternDigits(val);
}
