import { describe, expect, it } from "vitest";
import {
  DELIVERY_MODES,
  TEACHER_CLASS_FIELDS,
  deliveryModeLabel,
  isDeliveryMode,
  joinLinkLabel,
  meetingProvider,
  needsMeetingLink,
  normalizeMeetingUrl,
} from "@/lib/class-link";

/**
 * V5-6.42 — Le lien de la réunion d'une classe.
 *
 * Ce que ces tests protègent :
 *  1. un lien vide **efface** (null), un lien invalide est **refusé** (undefined) :
 *     ce ne sont pas les mêmes gestes, et les confondre effacerait un lien par
 *     accident ;
 *  2. seuls http(s) et un vrai nom d'hôte passent — `javascript:` ou `https://`
 *     seul ne peuvent pas atterrir dans une fiche que des enfants ouvrent ;
 *  3. le service est nommé (Meet, Zoom, Teams, Jitsi) pour que le bouton dise
 *     « Rejoindre sur Zoom » et pas « Cliquez ici » ;
 *  4. un enseignant ne peut changer que le lien et le mode de sa classe.
 */

describe("normalizeMeetingUrl", () => {
  it("accepte un lien http(s) et le normalise", () => {
    expect(normalizeMeetingUrl("https://meet.google.com/abc-defg-hij")).toBe(
      "https://meet.google.com/abc-defg-hij",
    );
    expect(normalizeMeetingUrl("  https://zoom.us/j/123456  ")).toBe("https://zoom.us/j/123456");
  });

  it("traite le vide comme un effacement, pas comme une erreur", () => {
    expect(normalizeMeetingUrl("")).toBeNull();
    expect(normalizeMeetingUrl("   ")).toBeNull();
    expect(normalizeMeetingUrl(null)).toBeNull();
    expect(normalizeMeetingUrl(undefined)).toBeNull();
  });

  it("refuse ce qui n'est pas un lien utilisable", () => {
    expect(normalizeMeetingUrl("meet.google.com/abc")).toBeUndefined();
    expect(normalizeMeetingUrl("javascript:alert(1)")).toBeUndefined();
    expect(normalizeMeetingUrl("ftp://example.com/x")).toBeUndefined();
    expect(normalizeMeetingUrl("https://")).toBeUndefined();
    expect(normalizeMeetingUrl(42)).toBeUndefined();
    expect(normalizeMeetingUrl(`https://example.com/${"a".repeat(2100)}`)).toBeUndefined();
  });
});

describe("le service derrière le lien", () => {
  it("reconnaît les quatre services utilisés par les écoles", () => {
    expect(meetingProvider("https://meet.google.com/abc-defg-hij")).toBe("meet");
    expect(meetingProvider("https://us02web.zoom.us/j/8123")).toBe("zoom");
    expect(meetingProvider("https://teams.microsoft.com/l/meetup-join/x")).toBe("teams");
    expect(meetingProvider("https://meet.jit.si/HalaqaDuSamedi")).toBe("jitsi");
  });

  it("nomme l'inconnu sans mentir", () => {
    expect(meetingProvider("https://visio.ecole.example/room/1")).toBe("other");
    expect(meetingProvider(null)).toBeNull();
    expect(meetingProvider("pas un lien")).toBeNull();
  });

  it("écrit le bouton dans les trois langues", () => {
    expect(joinLinkLabel("https://meet.google.com/abc-defg-hij", "fr")).toBe("Rejoindre sur Google Meet");
    expect(joinLinkLabel("https://us02web.zoom.us/j/1", "en")).toBe("Join on Zoom");
    expect(joinLinkLabel("https://us02web.zoom.us/j/1", "ar")).toContain("Zoom");
    expect(joinLinkLabel("https://visio.ecole.example/r/1", "fr")).toBe("Rejoindre la réunion");
  });
});

describe("le mode de la séance", () => {
  it("n'accepte que les trois modes connus", () => {
    for (const mode of DELIVERY_MODES) expect(isDeliveryMode(mode)).toBe(true);
    expect(isDeliveryMode("distanciel")).toBe(false);
    expect(isDeliveryMode(null)).toBe(false);
  });

  it("ne réclame un lien que pour une séance à distance", () => {
    expect(needsMeetingLink("online")).toBe(true);
    expect(needsMeetingLink("hybrid")).toBe(true);
    expect(needsMeetingLink("onsite")).toBe(false);
    expect(needsMeetingLink(null)).toBe(false);
  });

  it("écrit le mode dans les trois langues", () => {
    expect(deliveryModeLabel("online", "fr")).toBe("En ligne");
    expect(deliveryModeLabel("hybrid", "en")).toBe("Hybrid");
    expect(deliveryModeLabel("onsite", "ar")).toBe("حضوري");
    expect(deliveryModeLabel(null, "fr")).toBe("Présentiel");
  });
});

describe("ce qu'un enseignant peut changer", () => {
  it("se limite au lien et au mode", () => {
    expect([...TEACHER_CLASS_FIELDS]).toEqual(["meetingUrl", "deliveryMode"]);
    expect(TEACHER_CLASS_FIELDS).not.toContain("name");
    expect(TEACHER_CLASS_FIELDS).not.toContain("teacherId");
  });
});
