-- V5-3.2 — Annulation du rattachement des comptes enseignants
--
-- Volontairement NON destructif : cette migration ne crée aucune structure, elle
-- donne simplement une identité aux enseignants qui n'en avaient pas. Supprimer
-- ces comptes à l'annulation ferait perdre le lien entre les heures déjà
-- saisies et les personnes concernées (teacher_attendance.teacherId pointe sur
-- users.id). On se contente donc de le signaler, sans rien modifier.
--
-- Pour revenir réellement en arrière, c'est le script 05-rollback.ps1 (schéma
-- complet) ou la restauration du dump qui doivent être utilisés, en connaissance
-- de cause.

DO $$
DECLARE
  linked integer;
BEGIN
  SELECT count(*) INTO linked FROM staff WHERE user_id IS NOT NULL AND lower(coalesce(role, '')) = 'teacher';
  RAISE NOTICE '0004 (annulation) : aucun compte supprimé, % enseignant(s) restent rattachés.', linked;
END $$;
