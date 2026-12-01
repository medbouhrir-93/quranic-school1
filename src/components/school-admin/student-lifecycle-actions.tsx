"use client";

import { useState } from "react";
import { ArrowRightLeft, Archive, Loader2 } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { useSchool } from "@/components/school-context";
import { authFetch } from "@/lib/client-session";
import type { Student } from "@/lib/types";

/**
 * V5.5 — Deux gestes qui n'existaient pas : déplacer un élève de classe, archiver
 * un ancien élève.
 *
 * Avant ce lot, les deux se faisaient en modifiant la fiche à la main : la classe
 * changeait sans motif, et le statut `archived` ne s'atteignait nulle part. Ici :
 *  - le motif est obligatoire (le bouton reste désactivé sans lui) ;
 *  - la liste des classes de destination est celle de l'école, jamais saisie ;
 *  - le message d'erreur du serveur est affiché tel quel (classe pleine, motif
 *    manquant, classe inactive) au lieu d'un « échec » générique.
 */
export function StudentLifecycleActions({ student }: { student: Student }) {
  const labels = useI18nLite();
  const { data, setData, toast } = useSchool();
  const [mode, setMode] = useState<"transfer" | "archive" | null>(null);
  const [classId, setClassId] = useState(String(data.classes[0]?.id ?? ""));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const archived = student.status === "archived";
  const destinations = data.classes.filter((entry) => entry.id !== student.classId && entry.status !== "archived");

  async function submit() {
    if (!mode || reason.trim().length < 3) return;
    setSaving(true);
    try {
      const response =
        mode === "transfer"
          ? await authFetch("/api/students/transfer", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ studentId: student.id, classId: Number(classId), reason }),
            })
          : await authFetch("/api/students/archive", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ studentId: student.id, reason }),
            });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Failed");
      const updated = result.student as Student;
      setData((current) => ({
        ...current,
        students: current.students.map((entry) => (entry.id === updated.id ? { ...entry, ...updated } : entry)),
      }));
      toast(
        mode === "transfer" ? "Élève transféré" : "Élève archivé",
        mode === "transfer" ? `${student.name} a changé de classe.` : `${student.name} est archivé (historique conservé).`,
      );
      setMode(null);
      setReason("");
    } catch (error) {
      toast("Opération impossible", error instanceof Error ? error.message : "Réessayez", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="ghost" onClick={() => setMode("transfer")} disabled={archived || !destinations.length}>
          <ArrowRightLeft size={12} />
          {labels.transfer}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setMode("archive")} disabled={archived}>
          <Archive size={12} />
          {labels.archive}
        </Button>
      </div>

      <Modal
        open={mode !== null}
        onClose={() => {
          setMode(null);
          setReason("");
        }}
        title={mode === "transfer" ? `Transférer ${student.name}` : `Archiver ${student.name}`}
        description={
          mode === "transfer"
            ? "L'élève change de classe ; les anciennes présences restent attachées à leur classe d'origine."
            : "Le statut devient « archivé ». Rien n'est supprimé : présences, notes et paiements restent lisibles."
        }
        size="sm"
      >
        <div className="space-y-4 px-5 py-4 sm:px-7">
          {mode === "transfer" && (
            <label className="block">
              <span className="label">Classe de destination</span>
              <select className="input" value={classId} onChange={(event) => setClassId(event.target.value)}>
                {destinations.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name} · {entry.level}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            <span className="label">Motif (obligatoire, conservé dans l&apos;audit)</span>
            <textarea
              className="input min-h-[84px]"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={
                mode === "transfer" ? "Ex. passage au niveau suivant" : "Ex. déménagement de la famille"
              }
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMode(null)}>
              Annuler
            </Button>
            <Button onClick={submit} disabled={saving || reason.trim().length < 3}>
              {saving ? <Loader2 size={14} className="animate-spin" /> : null}
              {mode === "transfer" ? "Transférer" : "Archiver"}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** Traductions locales : les deux libellés de bouton, sans toucher au dictionnaire. */
function useI18nLite() {
  // Le dictionnaire global est anglais→français/arabe ; ces deux libellés sont
  // ajoutés ici pour ne pas imposer une entrée de plus à `domain-b`.
  return { transfer: "Transférer", archive: "Archiver" };
}
