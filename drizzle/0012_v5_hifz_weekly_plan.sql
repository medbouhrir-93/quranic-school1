-- ============================================================================
-- Migration 0012_v5_hifz_weekly_plan
-- V5-6.20 — Plan hebdomadaire Hifz / Muraja'a.
--
-- Deux tables ADDITIVES, aucune table existante touchée, aucune donnée réécrite :
--   * hifz_week_plans    — une semaine pédagogique par élève (samedi → vendredi) ;
--   * hifz_week_sessions — les séances de la semaine, une par jour et par type.
--
-- Propriétés :
--   * Idempotente : IF NOT EXISTS partout, rejouable sans effet de bord.
--   * Transactionnelle : BEGIN / COMMIT, compatible `psql -1`.
--   * Non destructive : uniquement des CREATE.
--
-- Pourquoi une table de séances plutôt qu'un simple champ « objectif » :
-- une semaine de Hifz n'est pas un chiffre, c'est un calendrier. L'enseignant
-- place la nouvelle mémorisation sur cinq jours, la révision espacée sur les
-- mêmes jours, et l'école veut savoir le dimanche soir quelle séance a été
-- faite, reportée ou manquée. Un entier ne dit rien de tout cela.
--
-- Retour arrière : drizzle/0012_v5_hifz_weekly_plan.down.sql
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. La semaine d'un élève
--    `week_start` est TOUJOURS un samedi : l'école travaille du samedi au
--    vendredi. Un index unique interdit deux semaines pour le même élève, ce
--    qui rend le « replanifier » sûr (on met à jour, on ne duplique pas).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hifz_week_plans (
    id                    serial PRIMARY KEY,
    student_id            integer NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    week_start            date NOT NULL,
    status                text NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft', 'published', 'closed')),
    new_ayah_target       integer NOT NULL DEFAULT 0 CHECK (new_ayah_target >= 0 AND new_ayah_target <= 140),
    revision_ayah_target  integer NOT NULL DEFAULT 0 CHECK (revision_ayah_target >= 0 AND revision_ayah_target <= 1400),
    focus                 text,
    note                  text,
    created_by            integer REFERENCES public.users(id) ON DELETE SET NULL,
    published_by          integer REFERENCES public.users(id) ON DELETE SET NULL,
    published_at          timestamptz,
    created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS hifz_week_plan_student_week
    ON public.hifz_week_plans (student_id, week_start);

CREATE INDEX IF NOT EXISTS hifz_week_plan_status_idx
    ON public.hifz_week_plans (status, week_start);

-- ----------------------------------------------------------------------------
-- 2. Les séances de la semaine
--    day_index : 0 = samedi … 6 = vendredi. Deux séances maximum par jour
--    (Hifz le matin, Muraja'a l'après-midi), et un jour de repos explicite :
--    « rien ce jour-là » doit pouvoir s'écrire, sinon il ressemble à un oubli.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hifz_week_sessions (
    id             serial PRIMARY KEY,
    plan_id        integer NOT NULL REFERENCES public.hifz_week_plans(id) ON DELETE CASCADE,
    day_index      integer NOT NULL CHECK (day_index >= 0 AND day_index <= 6),
    kind           text NOT NULL CHECK (kind IN ('hifz', 'murajaa', 'rest')),
    surah_number   integer CHECK (surah_number IS NULL OR (surah_number >= 1 AND surah_number <= 114)),
    from_ayah      integer CHECK (from_ayah IS NULL OR from_ayah >= 1),
    to_ayah        integer CHECK (to_ayah IS NULL OR to_ayah >= 1),
    target_ayahs   integer NOT NULL DEFAULT 0 CHECK (target_ayahs >= 0 AND target_ayahs <= 200),
    label          text,
    status         text NOT NULL DEFAULT 'scheduled'
                   CHECK (status IN ('scheduled', 'done', 'missed')),
    completed_at   timestamptz,
    note           text,
    CHECK (to_ayah IS NULL OR from_ayah IS NULL OR to_ayah >= from_ayah)
);

CREATE UNIQUE INDEX IF NOT EXISTS hifz_week_session_day_kind
    ON public.hifz_week_sessions (plan_id, day_index, kind);

CREATE INDEX IF NOT EXISTS hifz_week_session_status_idx
    ON public.hifz_week_sessions (status);

DO $$
BEGIN
    RAISE NOTICE '0012 : plan hebdomadaire Hifz/Muraja''a prêt (2 tables, aucune donnée existante modifiée).';
END $$;

COMMIT;
