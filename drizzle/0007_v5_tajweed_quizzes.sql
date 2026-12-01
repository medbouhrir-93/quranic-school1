-- Lot 4.1 — Questionnaires de Tajwid pour adultes (Ahl Al-Quran)
--
-- Quatre tables ADDITIVES. Aucune table existante n'est modifiée : ni les
-- évaluations (aq_evaluations), ni les devoirs (aq_tasks), ni la progression
-- (aq_progress), ni les jeux du Coran, ni le Studio.
--
-- Décisions du client appliquées ici :
--   * 5 formats de question (cf. colonne `format`) ;
--   * validation à deux temps : l'enseignant PROPOSE (`approved_by`), la
--     direction PUBLIE (`published_by`) — un item non publié ne sort jamais ;
--   * questionnaire IMPOSÉ par l'enseignant (table `tajweed_quiz_assignments`) ;
--   * deux colonnes distinctes au bulletin : connaissance (ici) et récitation
--     (Studio V5-6) — rien n'est mélangé en base.
--
-- Idempotente : rejouable sans erreur.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Banque d'items
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tajweed_quiz_items (
    id            serial PRIMARY KEY,
    -- Préfixe d'école dès le départ : la même banque servira Otrojah plus tard
    -- sans migration. Ahl Al-Quran n'utilise que `ahl-alquran` aujourd'hui.
    school        text NOT NULL DEFAULT 'ahl-alquran',
    segment       text NOT NULL DEFAULT 'adult',
    format        text NOT NULL DEFAULT 'identify_variant',
    topic_slug    text NOT NULL DEFAULT 'tajweed',
    rule          text NOT NULL,
    variant       text,
    difficulty    integer NOT NULL DEFAULT 1,
    prompt        jsonb NOT NULL DEFAULT '{}'::jsonb,
    options       jsonb NOT NULL DEFAULT '[]'::jsonb,
    correct_index integer,
    answer_text   jsonb,
    explanation   jsonb NOT NULL DEFAULT '{}'::jsonb,
    surah         integer,
    ayah          integer,
    global_ayah   integer,
    quranic_word  text,
    letter        text,
    mora          integer,
    -- Provenance : `text` = calculé sur le mushaf (aucune mesure acoustique).
    evidence      text NOT NULL DEFAULT 'expected_only',
    source        text NOT NULL DEFAULT 'generated',
    status        text NOT NULL DEFAULT 'draft',
    proposed_by   integer REFERENCES aq_users(id) ON DELETE SET NULL,
    approved_by   integer REFERENCES aq_users(id) ON DELETE SET NULL,
    published_by  integer REFERENCES aq_users(id) ON DELETE SET NULL,
    published_at  timestamptz,
    signature     text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

-- `signature` est la clé d'idempotence du semis : rejouer le seed ne duplique rien.
CREATE UNIQUE INDEX IF NOT EXISTS tajweed_quiz_item_signature_unique
    ON tajweed_quiz_items (school, signature);
CREATE INDEX IF NOT EXISTS tajweed_quiz_item_status_idx
    ON tajweed_quiz_items (school, status);
CREATE INDEX IF NOT EXISTS tajweed_quiz_item_rule_idx
    ON tajweed_quiz_items (school, rule, variant);

-- ---------------------------------------------------------------------------
-- 2. Questionnaires
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tajweed_quizzes (
    id          serial PRIMARY KEY,
    school      text NOT NULL DEFAULT 'ahl-alquran',
    title       text NOT NULL,
    segment     text NOT NULL DEFAULT 'adult',
    rule_filter jsonb NOT NULL DEFAULT '{}'::jsonb,
    status      text NOT NULL DEFAULT 'draft',   -- draft | published | archived
    created_by  integer REFERENCES aq_users(id) ON DELETE SET NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tajweed_quiz_items_link (
    id       serial PRIMARY KEY,
    quiz_id  integer NOT NULL REFERENCES tajweed_quizzes(id) ON DELETE CASCADE,
    item_id  integer NOT NULL REFERENCES tajweed_quiz_items(id) ON DELETE CASCADE,
    position integer NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS tajweed_quiz_link_unique
    ON tajweed_quiz_items_link (quiz_id, item_id);
CREATE INDEX IF NOT EXISTS tajweed_quiz_link_order_idx
    ON tajweed_quiz_items_link (quiz_id, position);

-- Questionnaire imposé par l'enseignant à une Halaqa (et/ou à un élève).
CREATE TABLE IF NOT EXISTS tajweed_quiz_assignments (
    id         serial PRIMARY KEY,
    school     text NOT NULL DEFAULT 'ahl-alquran',
    quiz_id    integer NOT NULL REFERENCES tajweed_quizzes(id) ON DELETE CASCADE,
    halaqa_id  integer REFERENCES aq_halaqas(id) ON DELETE SET NULL,
    halaqa_name text,
    student_id integer REFERENCES aq_users(id) ON DELETE CASCADE,
    teacher_id integer REFERENCES aq_users(id) ON DELETE SET NULL,
    due_date   text,
    note       text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tajweed_quiz_assignment_halaqa_idx
    ON tajweed_quiz_assignments (school, halaqa_id);
CREATE INDEX IF NOT EXISTS tajweed_quiz_assignment_student_idx
    ON tajweed_quiz_assignments (student_id);

-- ---------------------------------------------------------------------------
-- 3. Passations (identité Ahl Al-Quran : aq_users)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aq_quiz_attempts (
    id            serial PRIMARY KEY,
    quiz_id       integer NOT NULL REFERENCES tajweed_quizzes(id) ON DELETE CASCADE,
    student_id    integer NOT NULL REFERENCES aq_users(id) ON DELETE CASCADE,
    halaqa_id     integer REFERENCES aq_halaqas(id) ON DELETE SET NULL,
    answers       jsonb NOT NULL DEFAULT '[]'::jsonb,
    answers_count integer NOT NULL DEFAULT 0,
    score         integer NOT NULL DEFAULT 0,
    max_score     integer NOT NULL DEFAULT 0,
    -- Les réponses « justifier » ne sont jamais notées par une machine.
    open_pending  integer NOT NULL DEFAULT 0,
    status        text NOT NULL DEFAULT 'submitted', -- submitted | reviewed
    reviewed_by   integer REFERENCES aq_users(id) ON DELETE SET NULL,
    reviewed_at   timestamptz,
    teacher_note  text,
    started_at    timestamptz NOT NULL DEFAULT now(),
    submitted_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS aq_quiz_attempt_student_idx
    ON aq_quiz_attempts (student_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS aq_quiz_attempt_quiz_idx
    ON aq_quiz_attempts (quiz_id);
CREATE INDEX IF NOT EXISTS aq_quiz_attempt_halaqa_idx
    ON aq_quiz_attempts (halaqa_id, submitted_at DESC);

-- ---------------------------------------------------------------------------
-- 4. Contraintes de domaine (ajoutées seulement si absentes)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tajweed_quiz_items_school_check') THEN
        ALTER TABLE tajweed_quiz_items ADD CONSTRAINT tajweed_quiz_items_school_check
            CHECK (school IN ('otrojah', 'ahl-alquran'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tajweed_quiz_items_segment_check') THEN
        ALTER TABLE tajweed_quiz_items ADD CONSTRAINT tajweed_quiz_items_segment_check
            CHECK (segment IN ('child', 'adult'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tajweed_quiz_items_format_check') THEN
        ALTER TABLE tajweed_quiz_items ADD CONSTRAINT tajweed_quiz_items_format_check
            CHECK (format IN ('identify_variant', 'measure', 'listen_name', 'find_error', 'justify'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tajweed_quiz_items_status_check') THEN
        ALTER TABLE tajweed_quiz_items ADD CONSTRAINT tajweed_quiz_items_status_check
            CHECK (status IN ('draft', 'proposed', 'approved', 'archived'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tajweed_quiz_items_evidence_check') THEN
        ALTER TABLE tajweed_quiz_items ADD CONSTRAINT tajweed_quiz_items_evidence_check
            CHECK (evidence IN ('transcript', 'phonetic', 'acoustic', 'expected_only'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tajweed_quiz_items_difficulty_check') THEN
        ALTER TABLE tajweed_quiz_items ADD CONSTRAINT tajweed_quiz_items_difficulty_check
            CHECK (difficulty BETWEEN 1 AND 3);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tajweed_quizzes_status_check') THEN
        ALTER TABLE tajweed_quizzes ADD CONSTRAINT tajweed_quizzes_status_check
            CHECK (status IN ('draft', 'published', 'archived'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aq_quiz_attempts_status_check') THEN
        ALTER TABLE aq_quiz_attempts ADD CONSTRAINT aq_quiz_attempts_status_check
            CHECK (status IN ('submitted', 'reviewed'));
    END IF;
END $$;

DO $$
DECLARE
    n integer;
BEGIN
    SELECT count(*) INTO n FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_name IN ('tajweed_quiz_items', 'tajweed_quizzes', 'tajweed_quiz_items_link',
                          'tajweed_quiz_assignments', 'aq_quiz_attempts');
    RAISE NOTICE '0007 : % table(s) de questionnaires disponibles (aucune table existante modifiée).', n;
END $$;

COMMIT;
