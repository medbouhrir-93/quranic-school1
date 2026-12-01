-- ============================================================================
-- Migration 0017_v5_aq_attendance_justifications
-- V5-6.38 — La même parole donnée aux deux écoles.
--
-- Otrojah sait, depuis le lot 6.16, reconnaître une absence justifiée : la
-- famille dépose un motif et une pièce, l'école décide, le registre passe à
-- « excusée ». Ahl Al-Quran, la seconde école du même produit, tenait le
-- registre (`aq_attendance`) mais n'avait **aucun** circuit de justification :
-- un adulte inscrit à une halaqa ne pouvait pas expliquer un jour manqué, et
-- l'administration ne pouvait rien décider, donc rien corriger proprement.
--
-- Cette migration crée le registre des demandes de la seconde école. Les règles
-- sont celles du lot 6.16, réutilisées telles quelles (`lib/absence-justification`) :
--   * on ne justifie qu'une absence **réellement inscrite** ;
--   * un retard n'est jamais justifié ni converti ;
--   * une demande ne change **rien** au registre avant la décision de l'école ;
--   * une décision acceptée transforme l'absence en `excused`, un refus laisse
--     la ligne telle quelle.
--
-- Choix de stockage : les octets de la pièce sont dans la base (comme 0016),
-- pour qu'une sauvegarde de la base contienne aussi les preuves. La taille est
-- bornée à 2 Mio, exactement comme la première école, et vérifiée deux fois :
-- par le code et par une contrainte de table.
--
-- Propriétés : ADDITIVE (une table nouvelle), IDEMPOTENTE, transactionnelle.
--
-- Retour arrière : drizzle/0017_v5_aq_attendance_justifications.down.sql
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS aq_attendance_justifications (
  id             serial PRIMARY KEY,
  attendance_id  integer NOT NULL REFERENCES aq_attendance(id) ON DELETE CASCADE,
  student_id     integer NOT NULL REFERENCES aq_users(id) ON DELETE CASCADE,
  -- Dénormalisé à dessein : la halaqa d'une ligne de registre peut être
  -- supprimée (ON DELETE SET NULL), la justification reste lisible.
  halaqa_id      integer REFERENCES aq_halaqas(id) ON DELETE SET NULL,
  reason         text NOT NULL,
  status         text NOT NULL DEFAULT 'pending',
  file_name      text,
  file_type      text,
  file_size      integer,
  file_sha256    text,
  -- base64 : même convention que la table `attendance_justifications`
  file_data      text,
  submitted_by   integer REFERENCES aq_users(id) ON DELETE SET NULL,
  decided_by     integer REFERENCES aq_users(id) ON DELETE SET NULL,
  decided_at     timestamptz,
  decision_note  text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aq_attendance_justifications_status_check') THEN
    ALTER TABLE aq_attendance_justifications
      ADD CONSTRAINT aq_attendance_justifications_status_check
      CHECK (status IN ('pending', 'accepted', 'rejected'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aq_attendance_justifications_size_check') THEN
    ALTER TABLE aq_attendance_justifications
      ADD CONSTRAINT aq_attendance_justifications_size_check
      CHECK (file_size IS NULL OR (file_size > 0 AND file_size <= 2097152));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aq_attendance_justifications_decision_check') THEN
    -- Une décision est un acte daté : elle a un auteur ET une date, ou elle
    -- n'existe pas. Deux demandes « en attente » sur la même absence sont
    -- impossibles (index partiel ci-dessous), une demande décidée peut être
    -- redéposée si le registre est rouvert.
    ALTER TABLE aq_attendance_justifications
      ADD CONSTRAINT aq_attendance_justifications_decision_check
      CHECK (status = 'pending' OR (decided_by IS NOT NULL AND decided_at IS NOT NULL));
  END IF;
END $$;

-- Une seule demande ouverte par ligne de registre : la deuxième serait un
-- doublon, pas une démarche.
CREATE UNIQUE INDEX IF NOT EXISTS aq_attendance_justifications_pending_unique
  ON aq_attendance_justifications (attendance_id)
  WHERE status = 'pending';

-- L'écran d'un élève demande « mes demandes », celui de l'école « celles à traiter ».
CREATE INDEX IF NOT EXISTS aq_attendance_justifications_student_idx
  ON aq_attendance_justifications (student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS aq_attendance_justifications_status_idx
  ON aq_attendance_justifications (status, created_at DESC);

COMMIT;
