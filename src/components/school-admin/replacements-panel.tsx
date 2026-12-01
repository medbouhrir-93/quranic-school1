"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { authFetch } from "@/lib/client-session";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { ReplacementsCalendar, type CalendarReplacement } from "@/components/school-admin/replacements-calendar";
import { defaultHolder, holderOptions, substituteOptions } from "@/lib/replacement-holders";

type School = "otrojah" | "ahl-alquran";
type Lang = "en" | "fr" | "ar";

type Replacement = {
  id: number;
  groupId: number;
  groupName: string;
  holderUserId: number;
  holderName: string;
  substituteUserId: number;
  substituteName: string;
  startsAt: string;
  endsAt: string;
  status: string;
  effectiveActive: boolean;
  reason: string | null;
  createdAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
  overlapOverride?: boolean;
  overlapOverrideReason?: string | null;
};

/** A replacement decorated with the calendar day keys (computed after fetching). */
type CalendarItem = Replacement & CalendarReplacement;

type Conflict = {
  kind: "substitute_busy" | "group_already_covered" | "holder_busy";
  replacementId: number;
  groupId: number;
  startsAt: string;
  endsAt: string;
};

type Teacher = { id: number; name: string };
type Group = { id: number; name: string; teacherIds?: number[]; holderNames?: string[] };

const SCHOOL_TIMEZONE = "America/Toronto";

/** Local day in the school timezone for an ISO instant ("YYYY-MM-DD"). */
function dayKeyFromMs(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SCHOOL_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

function dayKey(iso: string): string {
  return dayKeyFromMs(Date.parse(iso));
}

/** Last covered day: endsAt is exclusive, so step back one millisecond. */
function lastCoveredDay(iso: string): string {
  return dayKeyFromMs(Date.parse(iso) - 1);
}

/** "YYYY-MM-DDTHH:mm" for an <input type="datetime-local">, offset from `days`. */
function localInputValue(date: Date, days = 0): string {
  const shifted = new Date(date.getTime() + days * 86400000);
  const offset = shifted.getTimezoneOffset() * 60000;
  return new Date(shifted.getTime() - offset).toISOString().slice(0, 16);
}

async function readJson(response: Response) {
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? `HTTP ${response.status}`);
  return data;
}

/**
 * V5-2 temporary teacher replacements, with overlap prevention.
 *
 * Management only: delegates a class/Halaqa from its holder to a substitute for
 * a bounded window. Expiry is enforced server-side on every request, so a
 * forgotten replacement stops granting access on its own.
 *
 * Overlaps: before writing, the server rejects a substitute who already covers
 * another group, a group that is already covered, or a holder who is themselves
 * substituting elsewhere. A "substitute busy" conflict can be overridden by an
 * administrator, but only with a written reason (stored and audited).
 *
 * React purity: no clock read in render or state initialisers; the month and the
 * default period are produced by user actions or after the first await.
 */
export function ReplacementsPanel({ school, lang, admin }: { school: School; lang: Lang; admin: boolean }) {
  const tr = (en: string, fr: string, ar: string) => (lang === "ar" ? ar : lang === "fr" ? fr : en);
  const send = useCallback(
    (url: string, init?: RequestInit) => (school === "otrojah" ? authFetch(url, init) : aqFetch(url, init)),
    [school],
  );

  const [items, setItems] = useState<CalendarItem[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [view, setView] = useState<"list" | "calendar">("list");
  const [month, setMonth] = useState("");
  const [selectedDay, setSelectedDay] = useState("");

  const [groupId, setGroupId] = useState(0);
  const [holder, setHolder] = useState(0);
  const [substitute, setSubstitute] = useState(0);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [reason, setReason] = useState("");

  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [blocking, setBlocking] = useState(false);
  const [override, setOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [checking, setChecking] = useState(false);

  const refresh = useCallback(async () => {
    const data = await readJson(await send(`/api/replacements?school=${school}`));
    const meta = await readJson(await send(`/api/teacher-attendance?school=${school}`));
    const rows = (data.replacements ?? []) as Replacement[];
    return {
      // Day keys are computed here (after the network await), never in render.
      replacements: rows.map((item) => ({
        ...item,
        startDay: dayKey(item.startsAt),
        endDay: lastCoveredDay(item.endsAt),
      })) as CalendarItem[],
      teachers: (meta.teachers ?? []) as Teacher[],
      groups: (meta.groups ?? []) as Group[],
    };
  }, [school, send]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const next = await refresh();
        if (!active) return;
        setItems(next.replacements);
        setTeachers(next.teachers);
        setGroups(next.groups);
        // Computed after the first await (never during render).
        setMonth((current) => (current ? current : dayKey(new Date().toISOString()).slice(0, 7)));
      } catch (e) {
        if (active) setError(String((e as Error).message));
      }
    })();
    return () => {
      active = false;
    };
  }, [refresh]);

  const reload = useCallback(async () => {
    const next = await refresh();
    setItems(next.replacements);
    setTeachers(next.teachers);
    setGroups(next.groups);
  }, [refresh]);

  /** POST returning the full body, so a 409 can expose its conflict list. */
  async function post(body: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await send("/api/replacements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ school, ...body }),
      });
      const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (!response.ok) {
        const incoming = (data?.conflicts ?? []) as Conflict[];
        setConflicts(incoming);
        setBlocking(
          incoming.some((conflict) => conflict.kind === "group_already_covered" || conflict.kind === "holder_busy"),
        );
        setError(String(data?.error ?? `HTTP ${response.status}`));
        return { ok: false, status: response.status, data };
      }
      setConflicts([]);
      setBlocking(false);
      setOverride(false);
      setOverrideReason("");
      await reload();
      return { ok: true, status: response.status, data };
    } catch (e) {
      setError(String((e as Error).message));
      return { ok: false, status: 0, data: null };
    } finally {
      setBusy(false);
    }
  }

  // Validity is checked with a plain string comparison: <input type="datetime-local">
  // values are lexicographically ordered, so no Date is constructed during render.
  const windowValid = Boolean(startsAt && endsAt && endsAt > startsAt);

  /** Built on demand (event handlers only), so the component stays pure. */
  function buildWindow(): { startsAt: string; endsAt: string } | null {
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return null;
    return { startsAt: start.toISOString(), endsAt: end.toISOString() };
  }

  async function checkConflicts() {
    const window = buildWindow();
    if (!window || !groupId || !holder || !substitute) {
      setError(tr("Fill group, teachers and period first.", "Renseignez d'abord le groupe, les enseignants et la période.", "املأ المجموعة والمعلمين والفترة أولاً."));
      return;
    }
    setChecking(true);
    setError("");
    setNotice("");
    try {
      const data = await readJson(
        await send("/api/replacements", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            school,
            action: "check",
            groupId,
            holderUserId: holder,
            substituteUserId: substitute,
            startsAt: window.startsAt,
            endsAt: window.endsAt,
          }),
        }),
      );
      const found = (data.conflicts ?? []) as Conflict[];
      setConflicts(found);
      setBlocking(Boolean(data.blocking));
      setNotice(
        found.length
          ? tr("Conflicts detected — read them below.", "Conflits détectés — à lire ci-dessous.", "تم اكتشاف تعارضات — اقرأها أدناه.")
          : tr("No conflict: this period is free.", "Aucun conflit : la période est libre.", "لا يوجد تعارض: الفترة متاحة."),
      );
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setChecking(false);
    }
  }

  // V5-6.27 — le titulaire absent est celui de la classe choisie ; les
  // remplaçants restent tous les enseignants de l'école, moins ce titulaire.
  const currentGroup = useMemo(() => groups.find((group) => group.id === groupId), [groups, groupId]);
  const holders = useMemo(() => holderOptions(currentGroup, teachers), [currentGroup, teachers]);
  const substitutes = useMemo(() => substituteOptions(teachers, holder), [teachers, holder]);

  const visible = useMemo(() => (showAll ? items : items.filter((r) => r.effectiveActive)), [items, showAll]);
  const dayItems = useMemo(
    () => (selectedDay ? items.filter((item) => item.startDay <= selectedDay && item.endDay >= selectedDay) : []),
    [items, selectedDay],
  );

  async function download() {
    const response = await send(`/api/replacements?school=${school}&format=csv`);
    if (!response.ok) {
      setError(tr("Export failed.", "Échec de l'export.", "فشل التصدير."));
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `replacements-${school}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const statusLabel = (r: Replacement) => {
    if (r.status === "active") {
      return r.effectiveActive ? tr("Active", "Actif", "نشط") : tr("Scheduled / expired", "Programmé ou expiré", "مجدول أو منتهٍ");
    }
    if (r.status === "revoked") return tr("Revoked", "Révoqué", "ملغى");
    return tr("Expired", "Expiré", "منتهٍ");
  };

  const conflictLabel = (kind: Conflict["kind"]) => {
    if (kind === "substitute_busy") {
      return tr(
        "Substitute already committed during this period",
        "Le remplaçant est déjà engagé sur cette période",
        "المعلم البديل مشغول خلال هذه الفترة",
      );
    }
    if (kind === "group_already_covered") {
      return tr(
        "This group is already covered during this period",
        "Ce groupe est déjà couvert sur cette période",
        "هذه المجموعة مغطاة خلال هذه الفترة",
      );
    }
    return tr(
      "The holder is themselves substituting elsewhere",
      "Le titulaire remplace lui-même ailleurs",
      "المعلم الأصلي ينوب في مكان آخر",
    );
  };

  const canSubmit = Boolean(groupId && holder && substitute && windowValid) && !busy;

  return (
    <section className="space-y-4 rounded-xl border bg-white p-5 text-gray-900" dir={lang === "ar" ? "rtl" : "ltr"}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">
          {tr("Temporary teacher replacements", "Remplacements temporaires", "الإنابة المؤقتة للمعلمين")}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex overflow-hidden rounded border text-sm">
            <button
              type="button"
              className={view === "list" ? "bg-emerald-800 px-3 py-1 text-white" : "px-3 py-1"}
              onClick={() => setView("list")}
            >
              {tr("List", "Liste", "قائمة")}
            </button>
            <button
              type="button"
              className={view === "calendar" ? "bg-emerald-800 px-3 py-1 text-white" : "px-3 py-1"}
              onClick={() => setView("calendar")}
            >
              {tr("Calendar", "Calendrier", "تقويم")}
            </button>
          </div>
          <label className="text-sm">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />{" "}
            {tr("Show history", "Afficher l'historique", "إظهار السجل")}
          </label>
          <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => void download()}>
            {tr("Export CSV", "Exporter CSV", "تصدير CSV")}
          </button>
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded bg-red-50 p-2 text-red-700">
          {error}
        </p>
      )}
      {notice && <p className="rounded bg-emerald-50 p-2 text-emerald-900">{notice}</p>}

      {conflicts.length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="font-semibold">
            {tr("Overlapping coverage", "Chevauchement détecté", "تداخل في التغطية")} ({conflicts.length})
          </p>
          <ul className="mt-2 list-disc space-y-1 ps-5">
            {conflicts.map((conflict) => (
              <li key={`${conflict.kind}-${conflict.replacementId}`}>
                <span className="font-medium">{conflictLabel(conflict.kind)}</span>
                {" — "}
                {new Date(conflict.startsAt).toLocaleString()} → {new Date(conflict.endsAt).toLocaleString()}
                {" "}
                <span className="text-gray-600">({tr("group", "groupe", "مجموعة")} #{conflict.groupId})</span>
              </li>
            ))}
          </ul>
          {blocking ? (
            <p className="mt-2 text-xs text-red-800">
              {tr(
                "These conflicts cannot be overridden: revoke or adjust the other replacement first.",
                "Ces conflits ne peuvent pas être forcés : révoquez ou ajustez d'abord l'autre remplacement.",
                "لا يمكن تجاوز هذه التعارضات: ألغِ أو عدّل الإنابة الأخرى أولاً.",
              )}
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} />
                {tr(
                  "Override deliberately (team teaching, shared Halaqa) — justification required",
                  "Forcer volontairement (co-enseignement, Halaqa partagée) — justification obligatoire",
                  "التجاوز عن قصد (تعليم مشترك) — التبرير إلزامي",
                )}
              </label>
              <input
                className="w-full rounded border p-2 text-sm"
                placeholder={tr("Why is this overlap acceptable?", "Pourquoi ce chevauchement est-il acceptable ?", "لماذا هذا التداخل مقبول؟")}
                maxLength={1000}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
              />
            </div>
          )}
        </div>
      )}

      {admin && (
        <form
          className="flex flex-wrap items-end gap-3 rounded-lg bg-gray-50 p-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const window = buildWindow();
            if (!window) {
              setError(tr("Invalid period.", "Période invalide.", "فترة غير صحيحة."));
              return;
            }
            const result = await post({
              action: "create",
              groupId,
              holderUserId: holder,
              substituteUserId: substitute,
              startsAt: window.startsAt,
              endsAt: window.endsAt,
              reason,
              override: override && !blocking,
              overrideReason: override && !blocking ? overrideReason : undefined,
            });
            if (result.ok) {
              setReason("");
              setNotice(tr("Replacement saved.", "Remplacement enregistré.", "تم حفظ الإنابة."));
            }
          }}
        >
          <label className="text-sm">
            {school === "otrojah" ? tr("Class", "Classe", "القسم") : tr("Halaqa", "Halaqa", "الحلقة")}
            <select
              required
              className="block rounded border p-2"
              value={groupId || ""}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                const nextGroup = groups.find((group) => group.id === nextId);
                setGroupId(nextId);
                // Changer de classe change de titulaire : on repart de la règle.
                setHolder(defaultHolder(nextGroup, teachers));
                setSubstitute(0);
                setConflicts([]);
                setBlocking(false);
              }}
            >
              <option value="">—</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            {tr("Holder (absent)", "Titulaire (absent)", "المعلم الأصلي")}
            <select
              required
              className="block rounded border p-2 disabled:bg-gray-100"
              value={holder || ""}
              disabled={!groupId || holders.options.length === 0}
              onChange={(e) => {
                setHolder(Number(e.target.value));
                // Le remplaçant ne peut pas être le titulaire : on relance le choix.
                setSubstitute(0);
              }}
            >
              <option value="">{groupId ? "—" : tr("Choose a group first", "Choisissez d'abord la classe", "اختر المجموعة أولاً")}</option>
              {holders.options.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {groupId > 0 && holders.options.length === 1 && !holders.fallback && (
              <span className="mt-1 block text-xs text-gray-500">
                {tr("Homeroom teacher of this class", "Titulaire de cette classe", "المعلم المسؤول عن هذا القسم")}
              </span>
            )}
            {groupId > 0 && !holders.fallback && holders.options.length > 1 && (
              <span className="mt-1 block text-xs text-gray-500">
                {tr(
                  "This group has several teachers: pick the one who is absent",
                  "Ce groupe a plusieurs enseignants : choisissez celui qui est absent",
                  "لهذه المجموعة عدة معلمين: اختر الغائب",
                )}
              </span>
            )}
            {groupId > 0 && holders.fallback && (
              <span className="mt-1 block text-xs text-amber-700">
                {holders.missingAccounts.length
                  ? tr(
                      `No account for ${holders.missingAccounts.join(", ")}: pick the absent teacher manually.`,
                      `Aucun compte pour ${holders.missingAccounts.join(", ")} : choisissez l'absent manuellement.`,
                      `لا يوجد حساب لـ ${holders.missingAccounts.join(", ")}: اختر الغائب يدوياً.`,
                    )
                  : tr(
                      "This group has no homeroom teacher: pick the absent teacher manually.",
                      "Ce groupe n'a pas de titulaire : choisissez l'absent manuellement.",
                      "لا يوجد معلم مسؤول لهذه المجموعة: اختر الغائب يدوياً.",
                    )}
              </span>
            )}
          </label>
          <label className="text-sm">
            {tr("Substitute", "Remplaçant", "المعلم البديل")}
            <select required className="block rounded border p-2" value={substitute || ""} onChange={(e) => setSubstitute(Number(e.target.value))}>
              <option value="">—</option>
              {substitutes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-gray-500">
              {tr(
                "Any teacher of the school",
                "Tout enseignant de l'école",
                "أي معلم في المدرسة",
              )}
            </span>
          </label>
          <label className="text-sm">
            {tr("From", "Du", "من")}
            <input required type="datetime-local" className="block rounded border p-2" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </label>
          <label className="text-sm">
            {tr("To", "Au", "إلى")}
            <input required type="datetime-local" className="block rounded border p-2" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </label>
          <button
            type="button"
            className="rounded border px-3 py-2 text-sm"
            onClick={() => {
              const now = new Date();
              setStartsAt(localInputValue(now));
              setEndsAt(localInputValue(now, 7));
            }}
          >
            {tr("This week", "Cette semaine", "هذا الأسبوع")}
          </button>
          <label className="text-sm">
            {tr("Reason", "Motif", "السبب")}
            <input className="block rounded border p-2" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
          </label>
          <button type="button" disabled={checking || !canSubmit} className="rounded border px-3 py-2 text-sm" onClick={() => void checkConflicts()}>
            {checking ? tr("Checking…", "Vérification…", "جار التحقق…") : tr("Check overlaps", "Vérifier les chevauchements", "تحقق من التداخل")}
          </button>
          <button disabled={!canSubmit || (conflicts.length > 0 && (!override || overrideReason.trim().length < 10))} className="rounded bg-emerald-800 px-4 py-2 text-white">
            {tr("Delegate access", "Déléguer l'accès", "تفويض الوصول")}
          </button>
        </form>
      )}

      {view === "calendar" ? (
        <div className="space-y-3">
          <ReplacementsCalendar
            lang={lang}
            month={month}
            items={items}
            onMonthChange={setMonth}
            onSelectDay={(day) => setSelectedDay(day)}
          />
          {selectedDay && (
            <div className="rounded border p-3 text-sm">
              <p className="font-semibold">
                {tr("Covers on", "Couverture le", "التغطية في")} {selectedDay}
              </p>
              {dayItems.length ? (
                <ul className="mt-2 space-y-1">
                  {dayItems.map((item) => (
                    <li key={item.id}>
                      {item.groupName} · {item.holderName} → {item.substituteName} — {statusLabel(item)}
                      {item.overlapOverride && (
                        <span className="ms-2 rounded bg-amber-200 px-1 text-[10px]">
                          {tr("override", "dérogation", "تجاوز")}: {item.overlapOverrideReason}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-gray-500">
                  {tr("No replacement that day.", "Aucun remplacement ce jour-là.", "لا توجد إنابة في هذا اليوم.")}
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {[
                  tr("Group", "Groupe", "المجموعة"),
                  tr("Holder", "Titulaire", "الأصلي"),
                  tr("Substitute", "Remplaçant", "البديل"),
                  tr("Period", "Période", "الفترة"),
                  tr("Status", "Statut", "الحالة"),
                  tr("Actions", "Actions", "الإجراءات"),
                ].map((label, index) => (
                  <th key={index} className="p-2 text-start">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-2">{r.groupName}</td>
                  <td className="p-2">{r.holderName}</td>
                  <td className="p-2">{r.substituteName}</td>
                  <td className="p-2">
                    {new Date(r.startsAt).toLocaleDateString()} → {new Date(r.endsAt).toLocaleDateString()}
                  </td>
                  <td className="p-2">
                    {statusLabel(r)}
                    {r.overlapOverride && (
                      <span className="ms-1 rounded bg-amber-200 px-1 text-[10px]">{tr("override", "dérogation", "تجاوز")}</span>
                    )}
                    {r.reason ? <span className="block text-xs text-gray-500">{r.reason}</span> : null}
                  </td>
                  <td className="space-x-2 p-2">
                    {admin && r.status === "active" && (
                      <>
                        <button
                          disabled={busy}
                          className="rounded border px-2 py-1"
                          onClick={() => {
                            const next = window.prompt(tr("Revocation reason", "Motif de révocation", "سبب الإلغاء"), "");
                            if (next !== null) void post({ action: "revoke", id: r.id, revokedReason: next });
                          }}
                        >
                          {tr("Revoke", "Révoquer", "إلغاء")}
                        </button>
                        <button
                          disabled={busy}
                          className="rounded border px-2 py-1"
                          onClick={() => {
                            const next = window.prompt(
                              tr("New end date (YYYY-MM-DD)", "Nouvelle date de fin (AAAA-MM-JJ)", "تاريخ الانتهاء الجديد"),
                              r.endsAt.slice(0, 10),
                            );
                            if (!next) return;
                            void post({
                              action: "extend",
                              id: r.id,
                              startsAt: r.startsAt,
                              endsAt: new Date(`${next}T23:59:00`).toISOString(),
                            });
                          }}
                        >
                          {tr("Extend", "Prolonger", "تمديد")}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-gray-500">
                    {tr("No replacement recorded.", "Aucun remplacement enregistré.", "لا توجد إنابة مسجلة.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-gray-500">
        {tr(
          "Access ends automatically at the end date; the permanent holder keeps their own access at all times.",
          "L'accès se termine automatiquement à la date de fin ; le titulaire conserve toujours son propre accès.",
          "ينتهي الوصول تلقائياً في تاريخ الانتهاء، ويحتفظ المعلم الأصلي بوصوله دائماً.",
        )}
      </p>
    </section>
  );
}
