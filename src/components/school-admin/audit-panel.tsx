"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/client-session";
import { aqFetch } from "@/lib/ahl-alquran/client";

type School = "otrojah" | "ahl-alquran";
type Lang = "en" | "fr" | "ar";

type AuditRow = {
  id: number;
  actorUserId: number | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: number | null;
  groupId: number | null;
  reason: string | null;
  before: unknown;
  after: unknown;
  metadata: unknown;
  createdAt: string;
};

/** Entity types written by V5 / V5-2, grouped the way an administrator thinks. */
const ENTITY_TYPES: { value: string; en: string; fr: string; ar: string }[] = [
  { value: "student", en: "Students", fr: "Élèves", ar: "الطلاب" },
  { value: "class_group", en: "Class groups", fr: "Classes", ar: "الأقسام" },
  { value: "staff", en: "Employees & teachers", fr: "Personnel & enseignants", ar: "الموظفون والمعلمون" },
  { value: "payment", en: "Payments", fr: "Paiements", ar: "المدفوعات" },
  { value: "payroll", en: "Payroll", fr: "Salaires", ar: "الرواتب" },
  { value: "expense", en: "Expenses", fr: "Dépenses", ar: "المصروفات" },
  { value: "other_income", en: "Other income", fr: "Autres recettes", ar: "إيرادات أخرى" },
  { value: "teacher_attendance", en: "Teacher attendance", fr: "Présence des enseignants", ar: "حضور المعلمين" },
  { value: "attendance", en: "Student attendance", fr: "Présence des élèves", ar: "حضور الطلاب" },
  { value: "teacher_replacement", en: "Replacements", fr: "Remplacements", ar: "الإنابة" },
  { value: "aq_student", en: "AQ students", fr: "Élèves AQ", ar: "طلاب القرآن" },
  { value: "aq_teacher", en: "AQ teachers", fr: "Enseignants AQ", ar: "معلمو القرآن" },
  { value: "aq_attendance", en: "AQ attendance", fr: "Présence AQ", ar: "حضور القرآن" },
];

const PAGE_SIZE = 100;

/**
 * V5-2 audit history.
 * Read-only by design: rows are written server-side inside the same transaction
 * as the change they describe (or right after it), so the log cannot drift from
 * the data. Management only.
 *
 * React purity: no Date.now()/new Date() in render or state initialisers, and no
 * setState before the first await inside the effect (react-hooks 7 rules).
 */
export function AuditPanel({ school, lang, admin }: { school: School; lang: Lang; admin: boolean }) {
  const tr = (en: string, fr: string, ar: string) => (lang === "ar" ? ar : lang === "fr" ? fr : en);
  const send = useCallback(
    (url: string, init?: RequestInit) => (school === "otrojah" ? authFetch(url, init) : aqFetch(url, init)),
    [school],
  );

  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [entityType, setEntityType] = useState("");
  const [action, setAction] = useState("");
  const [actorUserId, setActorUserId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [error, setError] = useState("");

  const buildQuery = useCallback(
    (format?: string, offset = 0) => {
      const params = new URLSearchParams({ school, limit: String(PAGE_SIZE), offset: String(offset) });
      if (entityType) params.set("entityType", entityType);
      if (action) params.set("action", action);
      if (actorUserId.trim()) params.set("actorUserId", actorUserId.trim());
      if (from) params.set("from", new Date(`${from}T00:00:00`).toISOString());
      if (to) params.set("to", new Date(`${to}T23:59:59`).toISOString());
      if (format) params.set("format", format);
      return `/api/audit?${params.toString()}`;
    },
    [school, entityType, action, actorUserId, from, to],
  );

  const fetchPage = useCallback(
    async (offset: number) => {
      const response = await send(buildQuery(undefined, offset));
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? `HTTP ${response.status}`);
      return {
        rows: (data.audit ?? []) as AuditRow[],
        hasMore: Boolean(data.hasMore),
      };
    },
    [buildQuery, send],
  );

  useEffect(() => {
    if (!admin) return;
    let active = true;
    (async () => {
      try {
        const page = await fetchPage(0);
        if (active) {
          setRows(page.rows);
          setHasMore(page.hasMore);
        }
      } catch (e) {
        if (active) setError(String((e as Error).message));
      }
    })();
    return () => {
      active = false;
    };
  }, [admin, fetchPage]);

  async function reload() {
    setError("");
    try {
      const page = await fetchPage(0);
      setRows(page.rows);
      setHasMore(page.hasMore);
      setExpanded(null);
    } catch (e) {
      setError(String((e as Error).message));
    }
  }

  async function loadMore() {
    if (!rows) return;
    setLoadingMore(true);
    setError("");
    try {
      const page = await fetchPage(rows.length);
      setRows([...rows, ...page.rows]);
      setHasMore(page.hasMore);
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setLoadingMore(false);
    }
  }

  async function download() {
    const response = await send(buildQuery("csv"));
    if (!response.ok) {
      setError(tr("Export failed.", "Échec de l'export.", "فشل التصدير."));
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-${school}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!admin) {
    return (
      <section className="rounded-xl border bg-white p-5 text-gray-900">
        <p>{tr("Management only.", "Réservé à la direction.", "للإدارة فقط.")}</p>
      </section>
    );
  }

  const json = (value: unknown) => {
    if (value == null) return "—";
    const text = typeof value === "string" ? value : JSON.stringify(value, null, 1);
    return text.length > 600 ? `${text.slice(0, 600)}…` : text;
  };
  const loading = rows === null;

  return (
    <section className="space-y-4 rounded-xl border bg-white p-5 text-gray-900" dir={lang === "ar" ? "rtl" : "ltr"}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{tr("Audit history", "Historique d'audit", "سجل التدقيق")}</h2>
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500">
            {rows ? `${rows.length}${hasMore ? "+" : ""}` : "…"} {tr("entries", "entrées", "سجلات")}
          </span>
          <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => void download()}>
            {tr("Export CSV", "Exporter CSV", "تصدير CSV")}
          </button>
        </div>
      </header>

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void reload();
        }}
      >
        <label className="text-sm">
          {tr("Entity", "Entité", "الكيان")}
          <select className="block rounded border p-2" value={entityType} onChange={(e) => setEntityType(e.target.value)}>
            <option value="">{tr("All", "Toutes", "الكل")}</option>
            {ENTITY_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {tr(type.en, type.fr, type.ar)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tr("Action", "Action", "الإجراء")}
          <select className="block rounded border p-2" value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">{tr("All", "Toutes", "الكل")}</option>
            {["create", "update", "delete", "settle", "create_override", "cancel", "approve", "reject", "revoke", "extend"].map((verb) => (
              <option key={verb} value={verb}>
                {verb}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tr("User id", "N° utilisateur", "معرف المستخدم")}
          <input
            className="block w-28 rounded border p-2"
            inputMode="numeric"
            value={actorUserId}
            onChange={(e) => setActorUserId(e.target.value.replace(/[^0-9]/g, ""))}
          />
        </label>
        <label className="text-sm">
          {tr("From", "Du", "من")}
          <input type="date" className="block rounded border p-2" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">
          {tr("To", "Au", "إلى")}
          <input type="date" className="block rounded border p-2" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button className="rounded bg-emerald-800 px-4 py-2 text-white">{tr("Refresh", "Actualiser", "تحديث")}</button>
      </form>

      {action && (
        <p className="text-xs text-gray-500">
          {tr(
            "A bare verb such as \"create\" lists every *.create entry; \"payment.settle\" is exact.",
            "Un verbe seul comme « create » liste toutes les entrées *.create ; « payment.settle » est exact.",
            "الفعل المجرد مثل create يعرض كل الإدخالات .create ، و payment.settle مطابقة تامة.",
          )}
        </p>
      )}

      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              {[
                tr("When", "Quand", "الوقت"),
                tr("Actor", "Auteur", "المستخدم"),
                tr("Action", "Action", "الإجراء"),
                tr("Entity", "Entité", "الكيان"),
                tr("What changed", "Ce qui a changé", "ما تغيّر"),
                tr("Reason", "Motif", "السبب"),
              ].map((label, index) => (
                <th key={index} className="p-2 text-start">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((row) => (
              <tr key={row.id} className="border-t align-top">
                <td className="whitespace-nowrap p-2">{new Date(row.createdAt).toLocaleString()}</td>
                <td className="p-2">
                  {row.actorUserId ?? "—"}
                  <span className="block text-xs text-gray-500">{row.actorRole ?? ""}</span>
                </td>
                <td className="p-2 font-mono text-xs">{row.action}</td>
                <td className="p-2 text-xs">
                  {row.entityType}
                  {row.entityId ? ` #${row.entityId}` : ""}
                  {row.groupId ? <span className="block text-gray-500">group #{row.groupId}</span> : null}
                </td>
                <td className="p-2">
                  <button
                    type="button"
                    className="text-start text-xs underline decoration-dotted"
                    onClick={() => setExpanded(expanded === row.id ? null : row.id)}
                  >
                    {row.before == null && row.after == null
                      ? tr("no payload", "aucune donnée", "لا توجد بيانات")
                      : expanded === row.id
                        ? tr("hide details", "masquer le détail", "إخفاء التفاصيل")
                        : tr("show details", "voir le détail", "عرض التفاصيل")}
                  </button>
                  {expanded === row.id && (
                    <div className="mt-1 grid gap-2 md:grid-cols-2">
                      <pre className="max-h-56 overflow-auto rounded bg-gray-50 p-2 text-[10px] leading-4">
                        {tr("Before", "Avant", "قبل")}: {json(row.before)}
                      </pre>
                      <pre className="max-h-56 overflow-auto rounded bg-gray-50 p-2 text-[10px] leading-4">
                        {tr("After", "Après", "بعد")}: {json(row.after)}
                      </pre>
                    </div>
                  )}
                </td>
                <td className="p-2 text-xs">{row.reason ?? "—"}</td>
              </tr>
            ))}
            {!rows?.length && !loading && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-gray-500">
                  {tr("No audit entry for this filter.", "Aucune entrée pour ce filtre.", "لا توجد سجلات لهذه التصفية.")}
                </td>
              </tr>
            )}
            {loading && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-gray-500">
                  {tr("Loading…", "Chargement…", "جار التحميل…")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {hasMore && (
        <button
          type="button"
          disabled={loadingMore}
          className="rounded border px-4 py-2 text-sm"
          onClick={() => void loadMore()}
        >
          {loadingMore ? tr("Loading…", "Chargement…", "جار التحميل…") : tr("Load more", "Charger la suite", "تحميل المزيد")}
        </button>
      )}
    </section>
  );
}
