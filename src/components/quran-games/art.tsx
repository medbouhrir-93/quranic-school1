"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSchool } from "@/components/school-context";
import { useI18n } from "@/i18n/provider";
import { authFetch } from "@/lib/client-session";
import { QG_AVATARS, SEED_TOPICS, type QgGameDef } from "@/lib/qg-curriculum";
import { qgt, type QgLang } from "@/lib/qg-i18n";
import { isGameMuted, setGameMuted, stopVerseAudio } from "@/lib/game-sound";
import type {
  Achievement, QgPlayerProfile, QgSession, QgSettings, QgTopic, QgTopicMastery, Student,
} from "@/lib/types";
import { cn } from "@/lib/utils";

// ───────────────────────── Subtle Geometric Background Pattern ─────────────────────────

export function GeometricPattern({ className, opacity = 0.07 }: { className?: string; opacity?: number }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 h-full w-full", className)}
      style={{ opacity }}
    >
      <defs>
        <pattern id="qg-star-tile" width="64" height="64" patternUnits="userSpaceOnUse">
          <path
            d="M32 4 L39 21 L56 16 L45 32 L56 48 L39 43 L32 60 L25 43 L8 48 L19 32 L8 16 L25 21 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <circle cx="32" cy="32" r="6" fill="none" stroke="currentColor" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#qg-star-tile)" />
    </svg>
  );
}

// ───────────────────────── Custom Student Avatars (Original SVG) ─────────────────────────

export function StudentAvatar({ avatarId = "lantern", size = 48, className }: { avatarId?: string; size?: number; className?: string }) {
  const def = QG_AVATARS.find((a) => a.id === avatarId) ?? QG_AVATARS[0];
  return (
    <span
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-2xl shadow-sm ring-2 ring-white/80", className)}
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${def.bg}, #0B2E24)` }}
    >
      <svg width={size * 0.68} height={size * 0.68} viewBox="0 0 36 36" fill="none" aria-hidden="true">
        {avatarId === "lantern" && (
          <>
            <path d="M18 4v4M13 10h10l2 6-3 12H14l-3-12 2-6Z" stroke={def.accent} strokeWidth="2" fill={def.accent} fillOpacity=".22" />
            <circle cx="18" cy="18" r="3.5" fill={def.accent} />
            <path d="M14 31h8" stroke={def.accent} strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {avatarId === "compass" && (
          <>
            <circle cx="18" cy="18" r="12" stroke={def.accent} strokeWidth="2" />
            <path d="M18 9l3.2 9-3.2 9-3.2-9L18 9Z" fill={def.accent} />
            <circle cx="18" cy="18" r="2.2" fill="#0B2E24" />
          </>
        )}
        {avatarId === "quill" && (
          <>
            <path d="M27 7C18 9 12 16 10 27l5-2c6-3 12-10 12-18Z" fill={def.accent} fillOpacity=".28" stroke={def.accent} strokeWidth="2" />
            <path d="M9 29L23 13" stroke={def.accent} strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {avatarId === "astrolabe" && (
          <>
            <circle cx="18" cy="19" r="10.5" stroke={def.accent} strokeWidth="2" />
            <circle cx="18" cy="19" r="5" stroke={def.accent} strokeWidth="1.6" strokeDasharray="2 2" />
            <path d="M18 5v4M10 19h16M18 11v16" stroke={def.accent} strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}
        {avatarId === "olive" && (
          <>
            <path d="M10 27C15 21 20 15 26 9" stroke={def.accent} strokeWidth="2.2" strokeLinecap="round" />
            <ellipse cx="14" cy="17" rx="4" ry="2.2" transform="rotate(-35 14 17)" fill={def.accent} />
            <ellipse cx="22" cy="19" rx="4" ry="2.2" transform="rotate(20 22 19)" fill={def.accent} />
            <ellipse cx="20" cy="11" rx="3.8" ry="2" transform="rotate(-40 20 11)" fill={def.accent} />
          </>
        )}
        {avatarId === "falcon" && (
          <>
            <path d="M6 19c5-6 11-7 16-3l8-4-4 8c-4 6-11 7-20-1Z" fill={def.accent} fillOpacity=".26" stroke={def.accent} strokeWidth="2" strokeLinejoin="round" />
            <circle cx="22" cy="15" r="1.7" fill={def.accent} />
          </>
        )}
        {avatarId === "scroll" && (
          <>
            <rect x="9" y="8" width="18" height="20" rx="3" stroke={def.accent} strokeWidth="2" fill={def.accent} fillOpacity=".2" />
            <path d="M13 14h10M13 18h10M13 22h6" stroke={def.accent} strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}
        {avatarId === "crescent" && (
          <>
            <path d="M18 5l3 8 8 3-8 3-3 8-3-8-8-3 8-3 3-8Z" fill={def.accent} fillOpacity=".28" stroke={def.accent} strokeWidth="2" strokeLinejoin="round" />
            <circle cx="18" cy="16" r="2.5" fill={def.accent} />
          </>
        )}
      </svg>
    </span>
  );
}

// ───────────────────────── Original Game Card Illustrations ─────────────────────────

export function GameArt({ art, accent }: { art: string; accent: string }) {
  return (
    <div
      className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-2xl shadow-sm"
      style={{ background: `linear-gradient(135deg, ${accent}20, ${accent}0d)`, border: `1px solid ${accent}33` }}
    >
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        {art === "wheel" && (
          <>
            <circle cx="18" cy="18" r="13" stroke={accent} strokeWidth="2.2" />
            <path d="M18 5v26M5 18h26M9 9l18 18M27 9L9 27" stroke={accent} strokeWidth="1.3" opacity=".55" />
            <circle cx="18" cy="18" r="4" fill="#D99B26" />
          </>
        )}
        {art === "timer" && (
          <>
            <circle cx="18" cy="20" r="11" stroke={accent} strokeWidth="2.2" />
            <path d="M18 20l5-5M15 6h6" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="18" cy="20" r="2" fill="#D99B26" />
          </>
        )}
        {art === "crown" && (
          <>
            <path d="M6 25l3-13 6 6 3-9 3 9 6-6 3 13H6Z" fill="#D99B26" fillOpacity=".28" stroke="#D99B26" strokeWidth="2" strokeLinejoin="round" />
            <path d="M7 29h22" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}
        {art === "blocks" && (
          <>
            <rect x="5" y="10" width="11" height="11" rx="3" fill={accent} fillOpacity=".22" stroke={accent} strokeWidth="2" />
            <rect x="20" y="10" width="11" height="11" rx="3" stroke={accent} strokeWidth="2" strokeDasharray="3 2" />
            <rect x="13" y="23" width="10" height="7" rx="2.5" fill="#D99B26" />
          </>
        )}
        {art === "cards" && (
          <>
            <rect x="6" y="10" width="16" height="20" rx="3.5" fill="#fff" stroke={accent} strokeWidth="2" />
            <rect x="14" y="6" width="16" height="20" rx="3.5" fill={accent} fillOpacity=".18" stroke={accent} strokeWidth="2" />
            <path d="M18 13h8M18 17h6" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {art === "bird" && (
          <>
            <path d="M7 22c3-8 10-12 18-9 2 1 4 0 5-1-1 4-2 8-7 11-5 3-11 3-16-1Z" fill={accent} fillOpacity=".25" stroke={accent} strokeWidth="2" strokeLinejoin="round" />
            <path d="M13 18c2-4 5-5 8-3" stroke="#D99B26" strokeWidth="2" strokeLinecap="round" />
            <circle cx="23" cy="15" r="1.5" fill={accent} />
          </>
        )}
        {art === "racer" && (
          <>
            <path d="M5 23h26l-3-7h-7l-4-4H9l-4 11Z" fill={accent} fillOpacity=".22" stroke={accent} strokeWidth="2" strokeLinejoin="round" />
            <circle cx="11" cy="25" r="3" fill="#0F4C3A" />
            <circle cx="25" cy="25" r="3" fill="#0F4C3A" />
            <path d="M4 15h5" stroke="#D99B26" strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {art === "maze" && (
          <>
            <rect x="6" y="6" width="24" height="24" rx="4" stroke={accent} strokeWidth="2" />
            <path d="M6 14h10v8h8M16 6v4M22 14v10" stroke={accent} strokeWidth="2" strokeLinecap="round" />
            <circle cx="25" cy="25" r="2.2" fill="#D99B26" />
          </>
        )}
        {art === "bricks" && (
          <>
            <rect x="5" y="7" width="11" height="5" rx="1.5" fill={accent} />
            <rect x="19" y="7" width="12" height="5" rx="1.5" fill="#D99B26" />
            <rect x="9" y="14" width="12" height="5" rx="1.5" fill="#0D9488" />
            <circle cx="18" cy="23" r="2.5" fill={accent} />
            <rect x="10" y="28" width="16" height="3.5" rx="1.75" fill="#0F4C3A" />
          </>
        )}
        {art === "runner" && (
          <>
            <circle cx="22" cy="9" r="3" fill={accent} />
            <path d="M13 27l5-7 4 3 4-7M14 16l6-2 4 4" stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M5 19h5M6 23h4" stroke="#D99B26" strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}
        {art === "wave" && (
          <>
            <path d="M5 20c3-9 6-9 9 0s6 9 9 0 5-7 8 0" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="10" cy="11" r="2" fill="#D99B26" />
            <circle cx="18" cy="11" r="2" fill="#D99B26" />
            <circle cx="26" cy="11" r="2" fill="#D99B26" />
          </>
        )}
        {art === "sort" && (
          <>
            <rect x="5" y="19" width="11" height="10" rx="2.5" stroke={accent} strokeWidth="2" fill={accent} fillOpacity=".15" />
            <rect x="20" y="19" width="11" height="10" rx="2.5" stroke="#D99B26" strokeWidth="2" fill="#D99B26" fillOpacity=".2" />
            <path d="M18 7v9M14 12l4 4 4-4" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {art === "flask" && (
          <>
            <path d="M14 6h8M15 6v8l-7 13a2 2 0 001.8 3h16.4A2 2 0 0028 27l-7-13V6" stroke={accent} strokeWidth="2" strokeLinejoin="round" fill={accent} fillOpacity=".16" />
            <circle cx="16" cy="23" r="2" fill="#D99B26" />
            <circle cx="21" cy="25" r="1.5" fill="#0D9488" />
          </>
        )}
        {art === "castle" && (
          <>
            <path d="M8 29V16l10-8 10 8v13H8Z" fill="#D99B26" fillOpacity=".22" stroke={accent} strokeWidth="2" strokeLinejoin="round" />
            <path d="M15 29v-7a3 3 0 016 0v7" stroke={accent} strokeWidth="2" />
            <circle cx="18" cy="14" r="2" fill="#D99B26" />
          </>
        )}
        {art === "compass" && (
          <>
            <circle cx="18" cy="18" r="12" stroke={accent} strokeWidth="2" />
            <path d="M18 9l3.5 9-3.5 9-3.5-9L18 9Z" fill="#D99B26" />
          </>
        )}
        {!["wheel", "timer", "crown", "blocks", "cards", "bird", "racer", "maze", "bricks", "runner", "wave", "sort", "flask", "castle", "compass"].includes(art) && (
          <>
            <path d="M18 5l3.5 9 9.5 3.5-9.5 3.5L18 30l-3.5-9L5 17.5 14.5 14 18 5Z" fill={accent} fillOpacity=".22" stroke={accent} strokeWidth="2" strokeLinejoin="round" />
            <circle cx="18" cy="17.5" r="3" fill="#D99B26" />
          </>
        )}
      </svg>
    </div>
  );
}

// ───────────────────────── Shared Quran Games Context ─────────────────────────

export type SaveSessionInput = {
  gameKey: string;
  customGameId?: number | null;
  category: string;
  topicSlug: string;
  difficulty: number;
  questionsTotal: number;
  correctCount: number;
  avgResponseMs: number;
  durationSec: number;
  adventureStage?: number;
  details?: { topicSlug: string; ok: boolean; responseMs?: number }[];
};

export type SaveSessionOutcome = {
  saved: boolean;
  previewOnly?: boolean;
  session?: QgSession;
  achievements?: Achievement[];
  resourcesGained?: { scrolls: number; gold: number; gems: number };
};

type QgCtxValue = {
  lang: QgLang;
  setLang: (l: QgLang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  rtl: boolean;
  muted: boolean;
  toggleMute: () => void;
  student: Student;
  staff: boolean;
  admin: boolean;
  profile: QgPlayerProfile;
  settings: QgSettings;
  topics: QgTopic[];
  topicName: (slug: string) => string;
  gameTitle: (g: QgGameDef) => string;
  gameObjective: (g: QgGameDef) => string;
  api: (body: Record<string, unknown>, path?: string) => Promise<{ ok: boolean; data: Record<string, unknown> }>;
  saveSession: (input: SaveSessionInput) => Promise<SaveSessionOutcome>;
  updateProfile: (subAction: string, payload: Record<string, unknown>) => Promise<boolean>;
};

const QgContext = createContext<QgCtxValue | null>(null);

export function useQg() {
  const ctx = useContext(QgContext);
  if (!ctx) throw new Error("useQg must be used inside QgProvider");
  return ctx;
}

export function QgProvider({ children }: { children: ReactNode }) {
  const { user, data, setData, activeStudent, toast } = useSchool();
  const { locale: lang, setLocale: setLang } = useI18n();
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    // Restore the browser preference after mount, preserving SSR hydration.
    let active = true;
    queueMicrotask(() => {
      if (active) setMuted(isGameMuted());
    });
    return () => { active = false; stopVerseAudio(); };
  }, []);


  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      setGameMuted(next);
      return next;
    });
  }, []);

  const t = useCallback((key: string, vars?: Record<string, string | number>) => qgt(lang, key, vars), [lang]);

  const staff = user.role === "admin" || user.role === "teacher";
  const admin = user.role === "admin";

  const profile = useMemo<QgPlayerProfile>(() => {
    const found = data.qgPlayerProfiles.find((p) => p.studentId === activeStudent.id);
    if (found) return found;
    return {
      id: 0, studentId: activeStudent.id, avatarId: "lantern", unlockedAvatars: ["lantern", "compass"],
      empireResources: { scrolls: 40, gold: 60, gems: 10 }, empireBuildings: { library: 1, garden: 1 },
      empireDecorations: [], adventureStage: 1, adventureStars: {}, flashcardSrs: {},
      dailyChallengeDate: null, dailyChallengeCount: 0, updatedAt: new Date().toISOString(),
    };
  }, [data.qgPlayerProfiles, activeStudent.id]);

  const settings = useMemo<QgSettings>(() => {
    return data.qgSettings[0] ?? {
      id: 1, xpPerCorrect: 10, xpCompletionBonus: 20, xpConsistencyBonus: 25, xpImprovementBonus: 15,
      dailyGoalGames: 3, teacherCanCreate: true, teacherCanUseAi: true, teacherCanPublish: false,
      teacherCanHostLive: true, enabledCategories: ["tajweed", "hifz", "morajaa", "letters", "knowledge", "classroom"],
      updatedAt: new Date().toISOString(),
    };
  }, [data.qgSettings]);

  const topics = useMemo<QgTopic[]>(() => {
    if (data.qgTopics.length) return [...data.qgTopics].sort((a, b) => a.sortOrder - b.sortOrder);
    return SEED_TOPICS.map((item, idx) => ({ ...item, id: idx + 1, active: true, createdAt: "" }));
  }, [data.qgTopics]);

  const topicName = useCallback((slug: string) => {
    const found = topics.find((item) => item.slug === slug);
    if (!found) {
      if (slug === "hifz-retention") return lang === "ar" ? "الحفظ والتثبيت" : lang === "fr" ? "Mémorisation Hifz" : "Hifz Retention";
      if (slug === "morajaa-fluency") return lang === "ar" ? "المراجعة والطلاقة" : lang === "fr" ? "Révision Morajaa" : "Morajaa Fluency";
      return slug.replace(/-/g, " ");
    }
    return lang === "ar" ? found.titleAr : lang === "fr" ? found.titleFr : found.titleEn;
  }, [topics, lang]);

  const gameTitle = useCallback((g: QgGameDef) => (lang === "ar" ? g.titleAr : lang === "fr" ? g.titleFr : g.titleEn), [lang]);
  const gameObjective = useCallback((g: QgGameDef) => (lang === "ar" ? g.objectiveAr : lang === "fr" ? g.objectiveFr : g.objectiveEn), [lang]);

  const api = useCallback(async (body: Record<string, unknown>, path = "/api/quran-games") => {
    try {
      const res = await authFetch(path, { method: "POST", body: JSON.stringify(body) });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) toast("Action failed", String(json.error ?? "Please try again."), "error");
      return { ok: res.ok, data: json };
    } catch {
      toast("Connection error", "Please try again.", "error");
      return { ok: false, data: {} };
    }
  }, [toast]);

  const saveSession = useCallback(async (input: SaveSessionInput): Promise<SaveSessionOutcome> => {
    if (staff) return { saved: false, previewOnly: true };
    const { ok, data: res } = await api({ action: "save-session", studentId: activeStudent.id, ...input });
    if (!ok) return { saved: false };
    const typed = res as {
      session: QgSession; profile: QgPlayerProfile; student: Student;
      mastery: QgTopicMastery[]; achievements: Achievement[];
      resourcesGained: { scrolls: number; gold: number; gems: number };
    };
    setData((cur) => ({
      ...cur,
      qgSessions: [typed.session, ...cur.qgSessions],
      qgPlayerProfiles: cur.qgPlayerProfiles.some((p) => p.studentId === typed.profile.studentId)
        ? cur.qgPlayerProfiles.map((p) => (p.studentId === typed.profile.studentId ? typed.profile : p))
        : [typed.profile, ...cur.qgPlayerProfiles],
      qgTopicMastery: [
        ...cur.qgTopicMastery.filter((m) => !typed.mastery.some((nm) => nm.id === m.id)),
        ...typed.mastery,
      ],
      students: cur.students.map((s) => (s.id === typed.student.id ? typed.student : s)),
      achievements: [...typed.achievements, ...cur.achievements],
    }));
    return { saved: true, session: typed.session, achievements: typed.achievements, resourcesGained: typed.resourcesGained };
  }, [staff, api, activeStudent.id, setData]);

  const updateProfile = useCallback(async (subAction: string, payload: Record<string, unknown>) => {
    const { ok, data: res } = await api({ action: "update-profile", studentId: activeStudent.id, subAction, ...payload });
    if (!ok || !res.profile) return false;
    const nextProfile = res.profile as QgPlayerProfile;
    setData((cur) => ({
      ...cur,
      qgPlayerProfiles: cur.qgPlayerProfiles.some((p) => p.studentId === nextProfile.studentId)
        ? cur.qgPlayerProfiles.map((p) => (p.studentId === nextProfile.studentId ? nextProfile : p))
        : [nextProfile, ...cur.qgPlayerProfiles],
    }));
    return true;
  }, [api, activeStudent.id, setData]);

  const value: QgCtxValue = {
    lang, setLang, t, rtl: lang === "ar", muted, toggleMute, student: activeStudent,
    staff, admin, profile, settings, topics, topicName, gameTitle, gameObjective,
    api, saveSession, updateProfile,
  };

  return (
    <QgContext.Provider value={value}>
      <div dir={lang === "ar" ? "rtl" : "ltr"} className={cn(lang === "ar" && "nr-ui-ar")}>
        {children}
      </div>
    </QgContext.Provider>
  );
}
