-- V5-6.16 — Justification d'absence avec pièce jointe.
--
-- ADDITIF : une seule table, aucune colonne existante modifiée. `attendance`
-- garde son statut (`absent` / `excused`) : une justification acceptée fait
-- passer une absence à `excused`, une justification refusée la laisse `absent`.
-- Rien n'est jamais converti en `late` : un retard n'est pas une absence.
--
-- La pièce jointe est stockée DANS la ligne (base64), comme les enregistrements
-- audio du Studio : l'école n'a pas de stockage objet, et un lien externe
-- perdu rendrait une absence injustifiable après coup.

CREATE TABLE IF NOT EXISTS public.attendance_justifications (
  id            serial PRIMARY KEY,
  attendance_id integer NOT NULL REFERENCES public.attendance(id) ON DELETE CASCADE,
  student_id    integer NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  reason        text NOT NULL,
  status        text NOT NULL DEFAULT 'pending',
  file_name     text,
  file_type     text,
  file_size     integer,
  file_sha256   text,
  file_data     text,
  submitted_by      integer REFERENCES public.users(id) ON DELETE SET NULL,
  submitted_by_role text NOT NULL DEFAULT 'parent',
  decided_by    integer REFERENCES public.users(id) ON DELETE SET NULL,
  decided_at    text,
  decision_note text,
  created_at    text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
);

CREATE INDEX IF NOT EXISTS attendance_justifications_student_idx
  ON public.attendance_justifications (student_id, attendance_id);

-- Une seule demande EN ATTENTE par absence : une famille qui appuie deux fois
-- ne crée pas de doublon, alors que l'historique des demandes reste complet.
CREATE UNIQUE INDEX IF NOT EXISTS attendance_justification_pending_unique
  ON public.attendance_justifications (attendance_id)
  WHERE status = 'pending';
