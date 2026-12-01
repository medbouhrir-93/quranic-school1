-- ============================================================================
-- Migration 0015_v5_finance_entry_status
-- V5-6.34 — « J'ai reçu les frais », « j'ai payé l'enseignant » : pouvoir le dire.
--
-- Le constat du client : une recette ou une dépense se crée, puis plus rien.
-- Une fois le chèque encaissé, il fallait créer un second enregistrement pour le
-- dire — donc deux lignes pour un seul fait, et des totaux qui comptent double.
--
-- Ce qui existait déjà :
--   * les frais de scolarité ont un statut (`pending` | `paid`) + `paid_at` ;
--   * les rémunérations ont un statut (`due` | `paid`) + `paid_at`.
-- Ce qui manquait :
--   * les dépenses et les recettes n'ont AUCUN statut : une facture « à payer »
--     et une facture « payée » sont indiscernables, et les deux comptent dans les
--     totaux comme si l'argent était sorti.
--
-- Propriétés de cette migration :
--   * ADDITIVE : trois colonnes par table, avec un DÉFAUT. Aucune ligne réécrite,
--     aucune contrainte retirée, aucun `SELECT` d'avant cassé.
--   * Les lignes existantes deviennent « réglées » : elles ont été saisies comme
--     des faits accomplis. On ne réécrit pas le passé en « en attente ».
--   * IDEMPOTENTE : `IF NOT EXISTS` partout, rejouable sans erreur.
--   * Transactionnelle : BEGIN / COMMIT, compatible `psql -1`.
--
-- Retour arrière : drizzle/0015_v5_finance_entry_status.down.sql
-- ============================================================================

BEGIN;

-- ── Autres recettes (les deux écoles) ───────────────────────────────────────
-- 'pending' = promesse de don, subvention annoncée, non encore encaissée.
-- 'received' = l'argent est arrivé.
ALTER TABLE school_other_income ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'received';
ALTER TABLE school_other_income ADD COLUMN IF NOT EXISTS settled_at date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'school_other_income_status_check'
  ) THEN
    ALTER TABLE school_other_income
      ADD CONSTRAINT school_other_income_status_check CHECK (status IN ('pending', 'received'));
  END IF;
END $$;

-- ── Dépenses Otrojah ────────────────────────────────────────────────────────
-- 'due' = facture reçue, pas encore payée. 'paid' = argent sorti.
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'paid';
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS settled_at date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'expenses_status_check'
  ) THEN
    ALTER TABLE expenses ADD CONSTRAINT expenses_status_check CHECK (status IN ('due', 'paid'));
  END IF;
END $$;

-- ── Dépenses Ahl Al-Quran ───────────────────────────────────────────────────
ALTER TABLE aq_school_expenses ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'paid';
ALTER TABLE aq_school_expenses ADD COLUMN IF NOT EXISTS settled_at date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'aq_school_expenses_status_check'
  ) THEN
    ALTER TABLE aq_school_expenses
      ADD CONSTRAINT aq_school_expenses_status_check CHECK (status IN ('due', 'paid'));
  END IF;
END $$;

-- Index partiels : les écrans ne demandent « ce qui reste à payer » que sur une
-- petite partie de la table, et c'est cette question-là qui sera posée souvent.
CREATE INDEX IF NOT EXISTS expenses_due_idx ON expenses (date) WHERE status = 'due';
CREATE INDEX IF NOT EXISTS aq_school_expenses_due_idx ON aq_school_expenses (date) WHERE status = 'due';
CREATE INDEX IF NOT EXISTS school_other_income_pending_idx ON school_other_income (date) WHERE status = 'pending';

COMMIT;
