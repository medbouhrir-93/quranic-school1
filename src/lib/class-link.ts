/**
 * V5-6.42 — Le lien de la réunion d'une classe.
 *
 * Une halaqa peut se tenir en présentiel, en ligne ou les deux. La salle et le
 * lieu disent où l'on entre ; il manquait **le lien** par lequel on entre quand
 * la séance est à distance. Il vit à côté de la salle, dans la même fiche :
 * - la direction et l'enseignant de la classe l'écrivent, le corrigent ou
 *   l'effacent ;
 * - les élèves et leurs parents le lisent — c'est la seule chose qu'ils ont à
 *   faire de cette fiche.
 *
 * Ce module ne touche ni à la base ni au réseau : il décide seulement ce qu'est
 * un lien acceptable et comment on le nomme. La même décision sert aux deux
 * écoles (Otrojah et Ahl Al-Quran), pour qu'un lien refusé ici ne soit pas
 * accepté là.
 */

export type MeetingProvider = "meet" | "zoom" | "teams" | "jitsi" | "other";

export type DeliveryMode = "onsite" | "online" | "hybrid";

export const DELIVERY_MODES: readonly DeliveryMode[] = ["onsite", "online", "hybrid"];

/**
 * Les seuls champs qu'un **enseignant** peut changer sur une classe.
 *
 * Il organise sa séance : il ajoute le lien, il le corrige, il l'efface. Il ne
 * renomme pas la classe, ne la supprime pas, ne change ni son niveau ni son
 * enseignant — cela reste la décision de la direction.
 */
export const TEACHER_CLASS_FIELDS = ["meetingUrl", "deliveryMode"] as const;

/** Un lien vide efface ; un lien invalide est refusé (ce n'est pas la même chose). */
export function normalizeMeetingUrl(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 2048) return undefined;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    // Un lien sans nom d'hôte (`https://`) n'emmène personne.
    if (!url.hostname || !url.hostname.includes(".")) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export function isDeliveryMode(value: unknown): value is DeliveryMode {
  return value === "onsite" || value === "online" || value === "hybrid";
}

/** Une séance à distance a besoin d'un lien ; une séance sur place n'en a pas besoin. */
export function needsMeetingLink(mode: DeliveryMode | null | undefined): boolean {
  return mode === "online" || mode === "hybrid";
}

/** Le service derrière le lien, pour l'appeler par son nom plutôt que « le lien ». */
export function meetingProvider(url: string | null | undefined): MeetingProvider | null {
  const normalized = normalizeMeetingUrl(url);
  if (!normalized) return null;
  let host: string;
  try {
    host = new URL(normalized).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (host.endsWith("meet.google.com")) return "meet";
  if (host.endsWith("zoom.us")) return "zoom";
  if (host.endsWith("teams.microsoft.com") || host.endsWith("teams.live.com")) return "teams";
  if (host.endsWith("meet.jit.si") || host.startsWith("jitsi.")) return "jitsi";
  return "other";
}

const PROVIDER_NAMES: Record<MeetingProvider, string> = {
  meet: "Google Meet",
  zoom: "Zoom",
  teams: "Microsoft Teams",
  jitsi: "Jitsi",
  other: "la visioconférence",
};

/** « Rejoindre sur Zoom » — ou « Rejoindre la réunion » quand on ne sait pas. */
export function joinLinkLabel(url: string | null | undefined, lang: "fr" | "ar" | "en" = "fr"): string {
  const provider = meetingProvider(url);
  const name = provider ? PROVIDER_NAMES[provider] : null;
  if (lang === "ar") return name ? `الانضمام عبر ${name}` : "الانضمام إلى الاجتماع";
  if (lang === "en") return name ? `Join on ${name}` : "Join the meeting";
  return name && provider !== "other" ? `Rejoindre sur ${name}` : "Rejoindre la réunion";
}

/** Le libellé du mode, tel qu'il s'écrit dans une fiche. */
export function deliveryModeLabel(mode: DeliveryMode | null | undefined, lang: "fr" | "ar" | "en" = "fr"): string {
  if (lang === "ar") return mode === "online" ? "عن بُعد" : mode === "hybrid" ? "هجين" : "حضوري";
  if (lang === "en") return mode === "online" ? "Online" : mode === "hybrid" ? "Hybrid" : "On-site";
  return mode === "online" ? "En ligne" : mode === "hybrid" ? "Hybride" : "Présentiel";
}
