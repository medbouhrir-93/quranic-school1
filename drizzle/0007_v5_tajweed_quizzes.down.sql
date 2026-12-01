-- Lot 4.1 — Annulation des questionnaires de Tajwid.
--
-- Supprime UNIQUEMENT les cinq tables ajoutées par 0007. Les évaluations, devoirs,
-- progressions, Halaqas, comptes adultes, jeux du Coran et le Studio V5-6 ne sont
-- pas touchés : c'était la condition pour que le lot soit réversible sans perte.

BEGIN;

DROP TABLE IF EXISTS aq_quiz_attempts;
DROP TABLE IF EXISTS tajweed_quiz_assignments;
DROP TABLE IF EXISTS tajweed_quiz_items_link;
DROP TABLE IF EXISTS tajweed_quizzes;
DROP TABLE IF EXISTS tajweed_quiz_items;

DO $$
BEGIN
    RAISE NOTICE '0007 (annulation) : tables de questionnaires supprimées, Ahl Al-Quran et le Studio intacts.';
END $$;

COMMIT;
