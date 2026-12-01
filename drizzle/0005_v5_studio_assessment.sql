-- V5-6 — Moteur d'évaluation unifié de la récitation (Quran Studio)
--
-- Deux tables seulement, additives : aucune table existante n'est modifiée, donc
-- un rollback (0005.down.sql) ne touche ni les takes, ni les analyses déjà
-- enregistrées dans ot_studio_takes / aq_studio_takes.
--
-- `studio_assessments`      : une évaluation par take (school + take_id unique)
-- `studio_assessment_findings`: une ligne par constat, pour que l'enseignant
--                               puisse confirmer ou écarter chacun d'eux.
--
-- Idempotente : rejouable sans erreur (IF NOT EXISTS partout).

BEGIN;

CREATE TABLE IF NOT EXISTS studio_assessments (
    id                serial PRIMARY KEY,
    school            text NOT NULL,
    take_id           integer NOT NULL,
    student_user_id   integer NOT NULL,
    engine            text NOT NULL,
    engine_version    text NOT NULL,
    segment           text NOT NULL DEFAULT 'child',
    flags             jsonb NOT NULL DEFAULT '{}'::jsonb,
    metrics           jsonb NOT NULL DEFAULT '{}'::jsonb,
    payload           jsonb NOT NULL,
    status            text NOT NULL DEFAULT 'pending',
    reviewed_by       integer,
    reviewed_at       timestamptz,
    review_note       text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS studio_assessment_take_unique
    ON studio_assessments (school, take_id);
CREATE INDEX IF NOT EXISTS studio_assessment_student_idx
    ON studio_assessments (school, student_user_id);

CREATE TABLE IF NOT EXISTS studio_assessment_findings (
    id             serial PRIMARY KEY,
    assessment_id  integer NOT NULL REFERENCES studio_assessments(id) ON DELETE CASCADE,
    kind           text NOT NULL,
    rule           text,
    rule_variant   text,
    ayah_number    integer NOT NULL DEFAULT 1,
    word_index     integer NOT NULL DEFAULT 0,
    expected       text NOT NULL DEFAULT '',
    received       text,
    evidence       text NOT NULL,
    confidence     integer NOT NULL DEFAULT 0,
    verdict        text NOT NULL,
    start_ms       integer,
    end_ms         integer,
    decision       text NOT NULL DEFAULT 'pending',
    decided_by     integer,
    decided_at     timestamptz,
    note           text,
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS studio_finding_assessment_idx
    ON studio_assessment_findings (assessment_id);
CREATE INDEX IF NOT EXISTS studio_finding_decision_idx
    ON studio_assessment_findings (decision);

-- Contraintes de domaine (ajoutées seulement si absentes : le client peut avoir
-- des noms de contraintes hérités, on ne suppose jamais un nom libre).
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'studio_assessments_school_check') THEN
        ALTER TABLE studio_assessments
            ADD CONSTRAINT studio_assessments_school_check
            CHECK (school IN ('otrojah', 'ahl-alquran'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'studio_assessments_segment_check') THEN
        ALTER TABLE studio_assessments
            ADD CONSTRAINT studio_assessments_segment_check
            CHECK (segment IN ('child', 'adult'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'studio_assessments_status_check') THEN
        ALTER TABLE studio_assessments
            ADD CONSTRAINT studio_assessments_status_check
            CHECK (status IN ('pending', 'reviewed'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'studio_finding_evidence_check') THEN
        ALTER TABLE studio_assessment_findings
            ADD CONSTRAINT studio_finding_evidence_check
            CHECK (evidence IN ('transcript', 'phonetic', 'acoustic', 'expected_only'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'studio_finding_decision_check') THEN
        ALTER TABLE studio_assessment_findings
            ADD CONSTRAINT studio_finding_decision_check
            CHECK (decision IN ('pending', 'confirmed', 'dismissed'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'studio_finding_confidence_range') THEN
        ALTER TABLE studio_assessment_findings
            ADD CONSTRAINT studio_finding_confidence_range
            CHECK (confidence >= 0 AND confidence <= 100);
    END IF;
END $$;

DO $$
DECLARE
    n integer;
BEGIN
    SELECT count(*) INTO n FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name IN ('studio_assessments', 'studio_assessment_findings');
    RAISE NOTICE '0005: % table(s) d''évaluation de la récitation disponibles (aucune donnée existante modifiée).', n;
END $$;

COMMIT;
