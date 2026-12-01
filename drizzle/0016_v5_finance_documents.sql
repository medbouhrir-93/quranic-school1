-- ============================================================================
-- Migration 0016_v5_finance_documents
-- V5-6.37 — La preuve, à côté de l'écriture.
--
-- Le constat : une dépense de 450 $ et un virement de 800 $ ne disent rien de
-- l'existence du paiement. La facture, le reçu, la capture Interac ou le bordereau
-- vivaient dans un dossier Windows, hors de l'application — donc hors de portée du
-- jour où l'on cherche « pourquoi cette dépense ? ».
--
-- Choix de stockage : les octets du fichier sont dans la base (`bytea`).
--   * une école tient sa base dans une seule sauvegarde : un fichier posé sur le
--     disque du serveur ne serait PAS dans cette sauvegarde, et disparaîtrait au
--     premier déménagement ;
--   * pas de dossier partagé à configurer, pas de droits NTFS à expliquer.
-- Le prix est une base un peu plus lourde ; la taille est donc bornée (5 Mio par
-- justificatif, 8 justificatifs par écriture, vérifié côté serveur ET par une
-- contrainte de table).
--
-- Propriétés : ADDITIVE (une table nouvelle, rien de touché), IDEMPOTENTE,
-- transactionnelle.
--
-- Retour arrière : drizzle/0016_v5_finance_documents.down.sql
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS school_finance_documents (
  id           serial PRIMARY KEY,
  school       text NOT NULL,
  kind         text NOT NULL,
  entry_id     integer NOT NULL,
  filename     text NOT NULL,
  mime         text NOT NULL,
  size         integer NOT NULL,
  content      bytea NOT NULL,
  uploaded_by  integer,
  created_at   timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'school_finance_documents_kind_check') THEN
    ALTER TABLE school_finance_documents
      ADD CONSTRAINT school_finance_documents_kind_check
      CHECK (kind IN ('tuition', 'payroll', 'expense', 'income'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'school_finance_documents_school_check') THEN
    ALTER TABLE school_finance_documents
      ADD CONSTRAINT school_finance_documents_school_check
      CHECK (school IN ('otrojah', 'ahl-alquran'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'school_finance_documents_size_check') THEN
    ALTER TABLE school_finance_documents
      ADD CONSTRAINT school_finance_documents_size_check
      CHECK (size > 0 AND size <= 5242880);
  END IF;
END $$;

-- L'écran demande toujours « les justificatifs de cette écriture ».
CREATE INDEX IF NOT EXISTS school_finance_documents_entry_idx
  ON school_finance_documents (school, kind, entry_id);

COMMIT;
