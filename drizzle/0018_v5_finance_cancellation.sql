-- ============================================================================
-- Migration 0018_v5_finance_cancellation
-- V5-6.39 — Annuler une écriture, sans l'effacer.
--
-- Le constat : une écriture saisie par erreur (mauvais montant, mauvais
-- bénéficiaire, doublon d'un reçu) ne pouvait pas être annulée. On pouvait la
-- corriger, la rouvrir, la régler — jamais la sortir des comptes. La seule issue
-- était de la laisser fausser les totaux, ou de la supprimer à la main en base,
-- ce qui effaçait justement la trace de ce qui s'était passé.
--
-- Ce que cette migration ajoute, sur les SIX tables d'écritures des deux écoles :
--   * `cancelled_at`         — la date de l'annulation ;
--   * `cancelled_by`         — qui l'a prononcée (compte utilisateur) ;
--   * `cancel_reason`        — pourquoi, en clair ;
--   * `status_before_cancel` — l'état d'avant, pour que « Rétablir » rende
--                              exactement ce qui existait (payée reste payée).
--
-- Et trois garde-fous portés par la BASE, pas seulement par le code :
--   1. le statut `cancelled` est autorisé par les contraintes CHECK existantes,
--      élargies (les statuts d'origine restent valides) ;
--   2. une écriture `cancelled` exige une date d'annulation, un auteur et un
--      motif : une annulation anonyme est impossible ;
--   3. une écriture NON annulée ne peut pas porter de trace d'annulation :
--      les deux états ne se mélangent pas.
--
-- Propriétés : ADDITIVE (colonnes et contraintes seulement, aucune ligne
-- réécrite, aucun montant modifié), IDEMPOTENTE, transactionnelle.
--
-- Retour arrière : drizzle/0018_v5_finance_cancellation.down.sql
-- ============================================================================

BEGIN;

-- ── 1. Les quatre colonnes, sur les six tables d'écritures ───────────────────
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'payments',              -- frais de scolarité, Otrojah
    'aq_tuition_payments',   -- frais de scolarité, Ahl Al-Quran
    'teacher_payroll',       -- rémunérations (les deux écoles)
    'expenses',              -- dépenses, Otrojah
    'aq_school_expenses',    -- dépenses, Ahl Al-Quran
    'school_other_income'    -- dons et autres recettes (les deux écoles)
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS cancelled_at date', t);
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS cancelled_by integer', t);
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS cancel_reason text', t);
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS status_before_cancel text', t);
  END LOOP;
END $$;

-- ── 2. Les statuts autorisés s'élargissent de `cancelled` ────────────────────
-- Les contraintes d'origine (0015) n'admettaient que deux valeurs ; on les
-- remplace par la même liste plus `cancelled`. Aucune donnée existante n'est
-- concernée : toutes leurs valeurs restent acceptées.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_status_check') THEN
    ALTER TABLE expenses DROP CONSTRAINT expenses_status_check;
  END IF;
  ALTER TABLE expenses
    ADD CONSTRAINT expenses_status_check CHECK (status IN ('due', 'paid', 'cancelled'));

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aq_school_expenses_status_check') THEN
    ALTER TABLE aq_school_expenses DROP CONSTRAINT aq_school_expenses_status_check;
  END IF;
  ALTER TABLE aq_school_expenses
    ADD CONSTRAINT aq_school_expenses_status_check CHECK (status IN ('due', 'paid', 'cancelled'));

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'school_other_income_status_check') THEN
    ALTER TABLE school_other_income DROP CONSTRAINT school_other_income_status_check;
  END IF;
  ALTER TABLE school_other_income
    ADD CONSTRAINT school_other_income_status_check CHECK (status IN ('pending', 'received', 'cancelled'));

  -- Les trois autres tables n'avaient AUCUNE contrainte de statut : on n'en pose
  -- pas, et c'est volontaire. Leur vocabulaire est plus large que deux valeurs
  -- (`overdue`, `waived` existent déjà chez Otrojah) et une liste fermée
  -- refuserait, sur une base client, une valeur légitime que nous n'avons pas
  -- vue. La cohérence de l'annulation, elle, est garantie plus bas pour les six
  -- tables — c'est cette partie qui compte ici.
END $$;

-- ── 3. Cohérence de l'annulation, table par table ────────────────────────────
-- Une annulation est un acte : daté, signé, motivé. Et une écriture qui n'est
-- pas annulée ne porte aucune trace d'annulation.
DO $$
DECLARE
  t text;
  constraint_name text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'payments', 'aq_tuition_payments', 'teacher_payroll',
    'expenses', 'aq_school_expenses', 'school_other_income'
  ]
  LOOP
    constraint_name := t || '_cancellation_check';
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = constraint_name) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I CHECK (
           (status = ''cancelled''
              AND cancelled_at IS NOT NULL
              AND cancelled_by IS NOT NULL
              AND cancel_reason IS NOT NULL
              AND length(btrim(cancel_reason)) >= 10)
           OR
           (status <> ''cancelled''
              AND cancelled_at IS NULL
              AND cancelled_by IS NULL
              AND cancel_reason IS NULL
              AND status_before_cancel IS NULL)
         )',
        t, constraint_name
      );
    END IF;
  END LOOP;
END $$;

-- ── 4. Index : « qu'y a-t-il d'annulé ? » et « qu'est-ce qui reste dû ? » ────
CREATE INDEX IF NOT EXISTS payments_cancelled_idx ON payments (status) WHERE status = 'cancelled';
CREATE INDEX IF NOT EXISTS aq_tuition_payments_cancelled_idx ON aq_tuition_payments (status) WHERE status = 'cancelled';
CREATE INDEX IF NOT EXISTS teacher_payroll_cancelled_idx ON teacher_payroll (school, status) WHERE status = 'cancelled';
CREATE INDEX IF NOT EXISTS expenses_cancelled_idx ON expenses (status) WHERE status = 'cancelled';
CREATE INDEX IF NOT EXISTS aq_school_expenses_cancelled_idx ON aq_school_expenses (status) WHERE status = 'cancelled';
CREATE INDEX IF NOT EXISTS school_other_income_cancelled_idx ON school_other_income (school, status) WHERE status = 'cancelled';

COMMIT;
