-- ============================================================================
-- Migration 0014_v5_student_identity
-- V5-6.24 — L'identité de l'élève, telle qu'elle arrive d'Excel.
--
-- Décision du client : l'import des inscriptions doit accepter **l'identité de
-- l'élève** — date de naissance, sexe, tuteur et téléphone du tuteur.
--
-- Ce qui existait déjà :
--   * `students.gender` existe depuis le début ('female' | 'male'). Le sexe ne
--     demande donc AUCUNE colonne nouvelle : l'import apprend simplement à la lire.
-- Ce qui manquait :
--   * la date de naissance ;
--   * le tuteur et son téléphone.
--
-- Propriétés de cette migration :
--   * ADDITIVE : trois colonnes NULLABLES, aucun défaut, aucune ligne réécrite,
--     aucune contrainte retirée. Un `SELECT` d'avant continue de fonctionner.
--   * IDEMPOTENTE : `IF NOT EXISTS` partout, rejouable sans erreur.
--   * Transactionnelle : BEGIN / COMMIT, compatible `psql -1`.
--   * La contrainte de vraisemblance sur la date tolère NULL : les élèves déjà
--     en base (dont on ignore la naissance) restent valides.
--
-- Pourquoi garder le tuteur sur `students` et non sur `users` : le tuteur d'un
-- élève n'a pas forcément de compte. Écrire son nom dans `users` obligerait à
-- créer des comptes fantômes — exactement ce qu'il ne faut pas faire.
--
-- Retour arrière : drizzle/0014_v5_student_identity.down.sql
-- ============================================================================

BEGIN;

ALTER TABLE public.students ADD COLUMN IF NOT EXISTS birth_date date;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS guardian_name text;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS guardian_phone text;

COMMENT ON COLUMN public.students.birth_date IS
    'Date de naissance (V5-6.24). NULL = inconnue, jamais inventée.';
COMMENT ON COLUMN public.students.guardian_name IS
    'Nom du tuteur ou de la tutrice (V5-6.24), tel que l''école l''écrit.';
COMMENT ON COLUMN public.students.guardian_phone IS
    'Téléphone du tuteur (V5-6.24), chiffres et indicatif conservés tels quels.';

-- Vraisemblance, pas validation métier : une date manifestement fausse (année
-- 0202, 9999) vient d'une conversion Excel ratée. NULL passe.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'students_birth_date_sane'
           AND conrelid = 'public.students'::regclass
    ) THEN
        ALTER TABLE public.students
            ADD CONSTRAINT students_birth_date_sane
            CHECK (birth_date IS NULL OR (birth_date >= DATE '1900-01-01' AND birth_date <= DATE '2100-12-31'));
    END IF;
END $$;

-- Un téléphone n'est pas un nombre : on ne le convertit pas, on le garde tel
-- quel. La contrainte se limite donc à une longueur plausible.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'students_guardian_phone_sane'
           AND conrelid = 'public.students'::regclass
    ) THEN
        ALTER TABLE public.students
            ADD CONSTRAINT students_guardian_phone_sane
            CHECK (guardian_phone IS NULL OR length(btrim(guardian_phone)) BETWEEN 6 AND 40);
    END IF;
END $$;

-- Compte-rendu lisible dans le journal de l'installateur.
DO $$
DECLARE
    known integer;
BEGIN
    SELECT count(*) INTO known FROM public.students WHERE birth_date IS NOT NULL;
    RAISE NOTICE '0014 : identité de l''élève disponible (naissance, tuteur, téléphone) — % élève(s) avec une date de naissance.', known;
END $$;

COMMIT;
