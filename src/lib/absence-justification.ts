/**
 * V5-6.16 — Justification d'absence : les règles, sans base de données.
 *
 * Ces règles sont écrites ici, pures, pour deux raisons : elles sont testables
 * sans PostgreSQL, et surtout elles sont **lisibles par l'école** — un
 * enseignant doit pouvoir expliquer à un parent pourquoi une demande est
 * refusée, avec la même phrase que celle affichée à l'écran.
 *
 * Les trois distinctions qui comptent (et qui étaient jusqu'ici confondues) :
 *
 *  1. **Un oubli de saisie n'est pas une absence.** S'il n'existe aucune ligne
 *     de registre pour ce jour, il n'y a rien à justifier : le message le dit,
 *     et l'école est invitée à saisir le registre.
 *  2. **Un retard n'est pas une absence.** Une justification déposée sur un
 *     retard est refusée : elle serait un mensonge administratif.
 *  3. **Une absence justifiée est reconnue, pas réclamée.** Une fois acceptée,
 *     l'école ne relance plus la famille ; le message de décision le dit.
 *
 * Une demande déposée ne change **rien** au registre tant que l'école n'a pas
 * décidé : c'est la même validation à deux temps que pour les questionnaires.
 */

/** 2 Mio : au-delà, la pièce jointe n'est plus une preuve mais un dossier. */
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

/** Types acceptés : ce qu'un téléphone produit, plus le PDF qu'une administration signe. */
export const ALLOWED_ATTACHMENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MIN_REASON_LENGTH = 10;
export const MAX_REASON_LENGTH = 500;
export const MAX_FILE_NAME_LENGTH = 120;

export type AttachmentInput = {
  name: string;
  type: string;
  /** Contenu base64, sans préfixe `data:`. */
  base64: string;
};

export type JustificationRequest = {
  /** Statut du registre ce jour-là, `null` si aucune ligne n'existe. */
  attendanceStatus: string | null;
  reason: string;
  attachment?: AttachmentInput | null;
};

export type Attachment = {
  fileName: string;
  fileType: string;
  fileSize: number;
  fileBase64: string;
};

export type JustificationCheck =
  | { ok: true; reason: string; attachment: Attachment | null }
  | { ok: false; code: string; message: string };

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Taille réelle d'un base64, sans le décoder : `n * 3/4` moins le remplissage. */
export function base64Bytes(base64: string): number {
  const clean = base64.replace(/\s+/g, "");
  if (!clean) return 0;
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

export function checkJustificationRequest(input: JustificationRequest): JustificationCheck {
  const status = input.attendanceStatus;

  if (status === null) {
    return {
      ok: false,
      code: "no_record",
      message:
        "Aucune absence n'est enregistrée à cette date. Un jour non saisi n'est pas une absence : l'école doit d'abord remplir le registre.",
    };
  }
  if (status === "present") {
    return {
      ok: false,
      code: "not_absent",
      message: "La présence est déjà enregistrée ce jour-là : il n'y a rien à justifier.",
    };
  }
  if (status === "late") {
    return {
      ok: false,
      code: "is_late",
      message:
        "Un retard n'est pas une absence : la justification ne s'applique pas. Le retard reste visible au registre.",
    };
  }
  if (status !== "absent" && status !== "excused") {
    return {
      ok: false,
      code: "unknown_status",
      message: `Statut de registre inconnu : ${status}.`,
    };
  }

  const reason = input.reason.trim().replace(/\s+/g, " ");
  if (reason.length < MIN_REASON_LENGTH) {
    return {
      ok: false,
      code: "reason_too_short",
      message: `Expliquez l'absence en ${MIN_REASON_LENGTH} caractères au moins (motif médical, voyage, raison familiale).`,
    };
  }
  if (reason.length > MAX_REASON_LENGTH) {
    return {
      ok: false,
      code: "reason_too_long",
      message: `Le motif ne peut pas dépasser ${MAX_REASON_LENGTH} caractères.`,
    };
  }

  const attachment = input.attachment ?? null;
  if (!attachment) return { ok: true, reason, attachment: null };

  const name = attachment.name.trim();
  if (!name) return { ok: false, code: "file_name_missing", message: "Le fichier joint n'a pas de nom." };
  if (name.length > MAX_FILE_NAME_LENGTH) {
    return { ok: false, code: "file_name_too_long", message: `Le nom du fichier dépasse ${MAX_FILE_NAME_LENGTH} caractères.` };
  }
  const type = attachment.type.trim().toLowerCase();
  if (!(ALLOWED_ATTACHMENT_TYPES as readonly string[]).includes(type)) {
    return {
      ok: false,
      code: "file_type_refused",
      message: "Formats acceptés : PDF, JPEG, PNG ou WEBP. Convertissez le document avant de le joindre.",
    };
  }
  const base64 = attachment.base64.replace(/\s+/g, "");
  if (!base64 || !BASE64.test(base64)) {
    return { ok: false, code: "file_invalid", message: "Le fichier joint est illisible (encodage invalide)." };
  }
  const size = base64Bytes(base64);
  if (size === 0) return { ok: false, code: "file_empty", message: "Le fichier joint est vide." };
  if (size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      code: "file_too_large",
      message: `Pièce jointe trop lourde (${Math.round(size / 1024)} Kio) : ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} Mio maximum.`,
    };
  }

  return { ok: true, reason, attachment: { fileName: name, fileType: type, fileSize: size, fileBase64: base64 } };
}

/** Décision de l'école. Ne produit jamais `late`, ne « corrige » jamais une présence. */
export function applyJustificationDecision(input: {
  attendanceStatus: string;
  decision: "accepted" | "rejected";
}): { attendanceStatus: string; changed: boolean; familyMessage: string } {
  if (input.decision === "rejected") {
    return {
      attendanceStatus: input.attendanceStatus,
      changed: false,
      familyMessage: "Justification non retenue : l'absence reste inscrite comme non justifiée. L'école peut être contactée.",
    };
  }
  if (input.attendanceStatus === "excused") {
    return {
      attendanceStatus: "excused",
      changed: false,
      familyMessage: "Absence justifiée : déjà reconnue par l'école, aucune démarche supplémentaire n'est demandée.",
    };
  }
  if (input.attendanceStatus === "present" || input.attendanceStatus === "late") {
    return {
      attendanceStatus: input.attendanceStatus,
      changed: false,
      familyMessage: "La justification ne modifie pas une présence ni un retard.",
    };
  }
  return {
    attendanceStatus: "excused",
    changed: true,
    familyMessage: "Absence justifiée : reconnue par l'école, aucune démarche supplémentaire n'est demandée.",
  };
}

/** Libellé d'état d'une demande, tel qu'affiché (jamais de code brut à l'écran). */
export function justificationStatusLabel(status: string): string {
  if (status === "pending") return "En attente de décision de l'école";
  if (status === "accepted") return "Justification acceptée";
  if (status === "rejected") return "Justification non retenue";
  return `Statut inconnu : ${status}`;
}
