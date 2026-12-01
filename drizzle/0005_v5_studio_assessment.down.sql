-- V5-6 — Annulation du moteur d'évaluation de la récitation.
--
-- Supprime UNIQUEMENT les deux tables ajoutées par 0005. Les takes, les analyses
-- Studio existantes (ot_studio_takes / aq_studio_takes), les enregistrements
-- audio et l'historique d'évaluation des enseignants ne sont pas touchés : c'était
-- la condition pour que le lot soit réversible sans perte.

BEGIN;

DROP TABLE IF EXISTS studio_assessment_findings;
DROP TABLE IF EXISTS studio_assessments;

DO $$
BEGIN
    RAISE NOTICE '0005 (annulation) : tables d''évaluation supprimées, Quran Studio et les takes existants intacts.';
END $$;

COMMIT;
