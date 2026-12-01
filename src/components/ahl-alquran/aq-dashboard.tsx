"use client";

import { useRouter } from "next/navigation";
import { PersonFinance } from "@/components/finance/person-finance";
import { TeacherAttendancePanel } from "@/components/teacher-attendance-panel";
import { TeacherHoursBoard } from "@/components/teacher-hours-board";
import { ReplacementsPanel } from "@/components/school-admin/replacements-panel";
import { AuditPanel } from "@/components/school-admin/audit-panel";
import { SchoolFinanceManagement } from "@/components/finance/school-finance-management";

import { completionPercent } from "@/lib/school-progress";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArrowUpRight,
  AudioLines,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Edit3,
  GraduationCap,
  History,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
  Video,
  Wallet,
  X,
} from "lucide-react";
import { aqFetch, clearAqSession, rememberAqSession } from "@/lib/ahl-alquran/client";
import { AQ_LANGS, aqFormatDate, aqt } from "@/lib/ahl-alquran/i18n";
import type { AqData, AqHalaqa, AqLang, AqUser } from "@/lib/ahl-alquran/types";
import { cn, formatNumber, initials } from "@/lib/utils";
import { deliveryModeLabel, joinLinkLabel } from "@/lib/class-link";
import {
  AqBrandMark,
  HalaqaFormModal,
  ManageStudentsModal,
  ManageTeachersModal,
  StudentHistoryModal,
  UserFormModal,
} from "./modals";
import { HalaqaWorkspace } from "./halaqa-workspace";
import { RecitationStudio } from "@/components/studio/recitation-studio";
import { AqAbsenceJustifications, AqJustificationQueue } from "./aq-absence-justifications";

type MainSection = "school-management" | "finance" | "halaqas" | "studio" | "teachers" | "students" | "tasks" | "progress" | "attendance";

export function AqDashboard({
  user,
  initialData,
  sessionToken,
}: {
  user: AqUser;
  initialData: AqData;
  sessionToken: string | null;
}) {
  const router = useRouter();
  const [data, setData] = useState<AqData>(initialData);
  const [lang, setLang] = useState<AqLang>(user.language || "ar");
  const [section, setSection] = useState<MainSection>("halaqas");
  const [openHalaqaId, setOpenHalaqaId] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState<"active" | "archived" | "all">("active");
  const [search, setSearch] = useState("");
  const [peopleSearch, setPeopleSearch] = useState("");

  // Modals
  const [halaqaModal, setHalaqaModal] = useState<{ open: boolean; target: AqHalaqa | null }>({ open: false, target: null });
  const [teachersModalId, setTeachersModalId] = useState<number | null>(null);
  const [studentsModalId, setStudentsModalId] = useState<number | null>(null);
  const [userModal, setUserModal] = useState<{ open: boolean; role: "teacher" | "student"; person: AqUser | null }>({
    open: false,
    role: "student",
    person: null,
  });
  const [historyStudentId, setHistoryStudentId] = useState<number | null>(null);
  const [financePerson, setFinancePerson] = useState<{kind:"payroll"|"tuition";id:number;name:string}|null>(null);

  // Toast
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  function notify(text: string, error = false) {
    setToast({ text, error });
    window.setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3800);
  }

  useEffect(() => {
    if (sessionToken) rememberAqSession(sessionToken);
  }, [sessionToken]);

  const isRtl = lang === "ar";
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl ? "rtl" : "ltr";
    document.body.classList.toggle("lang-ar", isRtl);
  }, [lang, isRtl]);

  function changeLang(next: AqLang) {
    setLang(next);
    void aqFetch("/api/ahl-alquran/auth", {
      method: "POST",
      body: JSON.stringify({ action: "language", language: next }),
    }).catch(() => undefined);
  }

  async function signOut() {
    await aqFetch("/api/ahl-alquran/auth", {
      method: "POST",
      body: JSON.stringify({ action: "logout" }),
    }).catch(() => undefined);
    clearAqSession();
    router.push("/ahl-alquran/login");
    router.refresh();
  }

  const t = (k: string, v?: Record<string, string | number>) => aqt(lang, k, v);
  const isAdmin = user.role === "admin";
  const canManage = isAdmin || (user.role === "teacher" && user.canManageHalaqas);

  // Helpers for Halaqa relationships
  const teachersForHalaqa = (halaqaId: number) => {
    const ids = new Set(data.halaqaTeachers.filter((ht) => ht.halaqaId === halaqaId).map((ht) => ht.teacherId));
    return data.teachers.filter((tc) => ids.has(tc.id));
  };

  const studentsForHalaqa = (halaqaId: number) => {
    const ids = new Set(
      data.enrollments
        .filter((e) => e.halaqaId === halaqaId && e.status === "active")
        .map((e) => e.studentId),
    );
    return data.students.filter((s) => ids.has(s.id));
  };

  const activeHalaqasCount = data.halaqas.filter((h) => h.status === "active").length;
  const archivedHalaqasCount = data.halaqas.filter((h) => h.status === "archived").length;
  const activeEnrollments = data.enrollments.filter((e) => e.status === "active");
  const enrolledStudentIds = new Set(activeEnrollments.map((e) => e.studentId));
  const unassignedStudentsCount = data.students.filter((s) => !enrolledStudentIds.has(s.id)).length;

  const filteredHalaqas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.halaqas.filter((h) => {
      if (statusFilter !== "all" && h.status !== statusFilter) return false;
      if (!q) return true;
      const tNames = teachersForHalaqa(h.id).map((x) => x.name).join(" ");
      const sNames = studentsForHalaqa(h.id).map((x) => x.name).join(" ");
      return `${h.name} ${h.schedule} ${h.description ?? ""} ${tNames} ${sNames}`.toLowerCase().includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, statusFilter, search]);

  async function toggleArchive(halaqa: AqHalaqa) {
    const nextStatus = halaqa.status === "active" ? "archived" : "active";
    // Optimistic update
    setData((cur) => ({
      ...cur,
      halaqas: cur.halaqas.map((h) => (h.id === halaqa.id ? { ...h, status: nextStatus } : h)),
    }));
    try {
      const res = await aqFetch("/api/ahl-alquran/halaqas", {
        method: "PATCH",
        body: JSON.stringify({ action: "update", halaqaId: halaqa.id, status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      setData(json.data as AqData);
      notify(t("common.saved"));
    } catch (err) {
      setData((cur) => ({
        ...cur,
        halaqas: cur.halaqas.map((h) => (h.id === halaqa.id ? { ...h, status: halaqa.status } : h)),
      }));
      notify(err instanceof Error ? err.message : t("common.error"), true);
    }
  }

  async function deleteEmptyHalaqa(halaqa: AqHalaqa) {
    if (!window.confirm(t("halaqa.confirmDelete"))) return;
    try {
      const res = await aqFetch(`/api/ahl-alquran/halaqas?id=${halaqa.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      setData(json.data as AqData);
      if (openHalaqaId === halaqa.id) setOpenHalaqaId(null);
      notify(t("common.deleted"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    }
  }

  async function toggleTeacherPermission(teacher: AqUser) {
    const nextVal = !teacher.canManageHalaqas;
    setData((cur) => ({
      ...cur,
      teachers: cur.teachers.map((tc) => (tc.id === teacher.id ? { ...tc, canManageHalaqas: nextVal } : tc)),
    }));
    try {
      const res = await aqFetch("/api/ahl-alquran/users", {
        method: "PATCH",
        body: JSON.stringify({ id: teacher.id, canManageHalaqas: nextVal }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      setData(json.data as AqData);
      notify(t("common.saved"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    }
  }

  async function toggleStudentTask(taskId: number, currentStatus: string) {
    const nextStatus = currentStatus === "completed" ? "pending" : "completed";
    setData((cur) => ({
      ...cur,
      tasks: cur.tasks.map((tk) => (tk.id === taskId ? { ...tk, status: nextStatus } : tk)),
    }));
    try {
      const res = await aqFetch("/api/ahl-alquran/records", {
        method: "PATCH",
        body: JSON.stringify({ kind: "task", id: taskId, status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      setData(json.data as AqData);
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    }
  }

  // `href` : même liste, même rendu, même typographie. L'entrée « Questionnaires
  // de Tajwid » était rendue à part, avec ses propres classes, et paraissait plus
  // petite et plus terne que ses voisines. Une entrée ne peut plus « dériver »
  // puisqu'elle n'a plus de style propre.
  const navItems: { id: MainSection; label: string; icon: typeof LayoutGrid; show: boolean; href?: string }[] = [
    {
      id: "halaqas",
      label: isAdmin ? t("nav.halaqas") : t("nav.myHalaqas"),
      icon: LayoutGrid,
      show: true,
    },
    { id: "studio", label: t("nav.studio"), icon: AudioLines, show: true },
    { id: "teachers", label: t("nav.teachers"), icon: GraduationCap, show: isAdmin },
    { id: "students", label: t("nav.students"), icon: Users, show: isAdmin },
    { id: "school-management", label: lang === "ar" ? "الإدارة المدرسية" : lang === "fr" ? "Gestion scolaire" : "School management", icon: CalendarCheck, show: isAdmin || user.role === "teacher" },
    { id: "finance", label: lang === "ar" ? "المالية" : lang === "fr" ? "Finances" : "Finance", icon: Wallet, show: isAdmin },
    { id: "tasks", label: t("nav.tasks"), icon: ClipboardList, show: user.role === "student" },
    { id: "progress", label: t("nav.progress"), icon: BookOpen, show: user.role === "student" },
    { id: "attendance", label: t("nav.attendance"), icon: CalendarCheck, show: user.role === "student" },
    { id: "tajweed" as MainSection, label: t("nav.tajweed"), icon: ClipboardCheck, show: true, href: "/ahl-alquran/tajweed" },
  ];

  const openHalaqa = openHalaqaId ? data.halaqas.find((h) => h.id === openHalaqaId) ?? null : null;
  const teachersModalHalaqa = teachersModalId ? data.halaqas.find((h) => h.id === teachersModalId) ?? null : null;
  const studentsModalHalaqa = studentsModalId ? data.halaqas.find((h) => h.id === studentsModalId) ?? null : null;
  const historyStudent = historyStudentId ? data.students.find((s) => s.id === historyStudentId) ?? null : null;

  const myAttPresent = data.attendance.filter((a) => a.status === "present" || a.status === "late").length;
  const myAttRate = data.attendance.length ? completionPercent(myAttPresent, data.attendance.length) : 0;
  const pendingTasks = data.tasks.filter((tk) => tk.status === "pending");
  const completedTasks = data.tasks.filter((tk) => tk.status === "completed");

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className={cn("min-h-screen bg-[#f6f5ef] text-[#11352a]", isRtl && "lang-ar")}>
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-[#0b231b]/45 backdrop-blur-[2px] lg:hidden"
        />
      )}

      {/* Arabic-First RTL Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 start-0 z-50 flex w-[262px] flex-col bg-[#11352a] text-white transition-transform duration-200",
          sidebarOpen ? "translate-x-0" : isRtl ? "translate-x-full lg:translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
      >
        <div className="flex h-[74px] items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-3 min-w-0">
            <AqBrandMark light />
            <div className="min-w-0">
              <p className="truncate font-display text-xl font-semibold leading-none text-white">{t("brand.name")}</p>
              <p className="mt-1 truncate text-[10px] text-[#e7d3a0]/80">{t("role." + user.role)}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 lg:hidden"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-4">
          {navItems.filter((n) => n.show).map((item) => {
            const active = section === item.id;
            const className = cn(
              "flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-xs font-semibold leading-none transition",
              active ? "bg-white/12 text-[#f3e3bb]" : "text-white/65 hover:bg-white/[.06] hover:text-white",
            );
            const inner = (
              <>
                <item.icon size={17} className="shrink-0" />
                <span className="truncate text-xs font-semibold">{item.label}</span>
              </>
            );
            if (item.href) {
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={className}
                >
                  {inner}
                </Link>
              );
            }
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setOpenHalaqaId(null);
                  setSidebarOpen(false);
                  setPeopleSearch("");
                }}
                className={className}
              >
                {inner}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-white/10 p-4">
          <Link
            href="/login"
            className="flex items-center justify-between rounded-xl border border-white/12 bg-white/[.05] px-3.5 py-2.5 text-[11px] font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <span>{t("switch.otrojah")}</span>
            <ArrowUpRight size={14} className="text-[#e7d3a0]" />
          </Link>

          <div className="flex items-center justify-between rounded-xl bg-white/[.04] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{user.name}</p>
              <p className="truncate text-[10px] text-white/50" dir="ltr">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              title={t("nav.signOut")}
              className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-red-300"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="min-h-screen lg:ps-[262px]">
        <header className="sticky top-0 z-30 flex h-[74px] items-center justify-between gap-3 border-b border-[#e1e6de] bg-[#f6f5ef]/90 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label={t("nav.menu")}
              className="grid h-9 w-9 place-items-center rounded-xl border border-[#dce3da] bg-white text-[#11352a] lg:hidden"
            >
              <Menu size={18} />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-xl font-semibold text-[#11352a] sm:text-2xl">
                {t("brand.name")}
              </h1>
              <p className="hidden truncate text-[11px] text-[#707e74] sm:block">{t("brand.subtitle")}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Language Switcher (Arabic-first) */}
            <div className="inline-flex overflow-hidden rounded-xl border border-[#dce3da] bg-white p-0.5" role="group">
              {AQ_LANGS.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => changeLang(l.code)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-[11px] font-semibold transition",
                    lang === l.code ? "bg-[#11352a] text-white" : "text-[#637268] hover:bg-[#f1f4ef]",
                  )}
                >
                  {l.short}
                </button>
              ))}
            </div>

            {canManage && section === "halaqas" && !openHalaqa && (
              <button
                type="button"
                onClick={() => setHalaqaModal({ open: true, target: null })}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#11352a] px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-[#194a3b]"
              >
                <Plus size={15} />
                <span className="hidden sm:inline">{t("halaqa.create")}</span>
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8">
          {/* If inside a specific Halaqa workspace */}
          {openHalaqa ? (
            <HalaqaWorkspace
              halaqa={openHalaqa}
              user={user}
              data={data}
              lang={lang}
              canManage={canManage}
              onBack={() => setOpenHalaqaId(null)}
              onData={setData}
              notify={notify}
              onEditHalaqa={() => setHalaqaModal({ open: true, target: openHalaqa })}
              onManageStudents={() => setStudentsModalId(openHalaqa.id)}
              onManageTeachers={() => setTeachersModalId(openHalaqa.id)}
              onArchiveToggle={() => void toggleArchive(openHalaqa)}
              onInspectStudent={(s) => setHistoryStudentId(s.id)}
            />
          ) : (
            <>
              {/* ══════════════ SECTION 1: HALAQA DASHBOARD ══════════════ */}
              {section === "halaqas" && (
                <div className="space-y-6">
                  {/* KPI Summary Cards */}
                  {isAdmin ? (
                    <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                      <div className="rounded-2xl border border-[#e1e6de] bg-white p-5">
                        <p className="text-xs text-[#6f7c73]">{t("kpi.activeHalaqas")}</p>
                        <p className="mt-2 font-display text-3xl font-semibold text-[#11352a]">
                          {formatNumber(activeHalaqasCount)}
                        </p>
                        <p className="mt-1.5 text-[11px] text-[#849087]">
                          {t("kpi.archivedCount", { n: formatNumber(archivedHalaqasCount) })}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#e1e6de] bg-white p-5">
                        <p className="text-xs text-[#6f7c73]">{t("kpi.teachers")}</p>
                        <p className="mt-2 font-display text-3xl font-semibold text-[#11352a]">
                          {formatNumber(data.teachers.length)}
                        </p>
                        <p className="mt-1.5 text-[11px] text-[#849087]">{t("brand.name")}</p>
                      </div>
                      <div className="rounded-2xl border border-[#e1e6de] bg-white p-5">
                        <p className="text-xs text-[#6f7c73]">{t("kpi.students")}</p>
                        <p className="mt-2 font-display text-3xl font-semibold text-[#11352a]">
                          {formatNumber(data.students.length)}
                        </p>
                        <p className="mt-1.5 text-[11px] text-[#849087]">
                          {t("kpi.enrollments", { n: formatNumber(activeEnrollments.length) })} ·{" "}
                          {t("kpi.unassigned", { n: formatNumber(unassignedStudentsCount) })}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#e1e6de] bg-white p-5">
                        <p className="text-xs text-[#6f7c73]">{t("kpi.progressLogs")}</p>
                        <p className="mt-2 font-display text-3xl font-semibold text-[#11352a]">
                          {formatNumber(data.progress.length)}
                        </p>
                        <p className="mt-1.5 text-[11px] text-[#849087]">
                          {t("kpi.pendingTasks")}: {formatNumber(pendingTasks.length)}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                      <div className="rounded-2xl border border-[#e1e6de] bg-white p-5">
                        <p className="text-xs text-[#6f7c73]">{t("nav.myHalaqas")}</p>
                        <p className="mt-2 font-display text-3xl font-semibold text-[#11352a]">
                          {formatNumber(activeHalaqasCount)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#e1e6de] bg-white p-5">
                        <p className="text-xs text-[#6f7c73]">
                          {user.role === "teacher" ? t("halaqa.students") : t("kpi.attendanceRate")}
                        </p>
                        <p className="mt-2 font-display text-3xl font-semibold text-[#11352a]">
                          {user.role === "teacher"
                            ? formatNumber(data.students.length)
                            : data.attendance.length ? `${formatNumber(myAttRate)}%` : "—"}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#e1e6de] bg-white p-5">
                        <p className="text-xs text-[#6f7c73]">{t("kpi.pendingTasks")}</p>
                        <p className="mt-2 font-display text-3xl font-semibold text-[#11352a]">
                          {formatNumber(pendingTasks.length)}
                        </p>
                        <p className="mt-1 text-[11px] text-[#849087]">
                          {t("kpi.completedTasks", { n: formatNumber(completedTasks.length) })}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[#e1e6de] bg-white p-5">
                        <p className="text-xs text-[#6f7c73]">{t("kpi.progressLogs")}</p>
                        <p className="mt-2 font-display text-3xl font-semibold text-[#11352a]">
                          {formatNumber(data.progress.length)}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Toolbar: Filter + Search + Create Halaqa */}
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-[#11352a]">{t("dash.title")}</h2>
                      <p className="mt-0.5 text-xs text-[#6d7a71]">
                        {t(isAdmin ? "dash.adminSub" : user.role === "teacher" ? "dash.teacherSub" : "dash.studentSub")}
                      </p>
                    </div>

                    {user.role !== "student" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-xl border border-[#dce3da] bg-white p-0.5 text-xs">
                          {(["active", "archived", "all"] as const).map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => setStatusFilter(f)}
                              className={cn(
                                "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                                statusFilter === f ? "bg-[#11352a] text-white" : "text-[#637268] hover:bg-[#f2f5f0]",
                              )}
                            >
                              {t(f === "active" ? "halaqa.filterActive" : f === "archived" ? "halaqa.filterArchived" : "halaqa.filterAll")}
                            </button>
                          ))}
                        </div>
                        <div className="relative">
                          <Search size={14} className="absolute start-3 top-2.5 text-[#869289]" />
                          <input
                            className="input h-9 w-56 ps-9 text-xs"
                            placeholder={t("halaqa.searchPh")}
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Halaqa Cards Grid */}
                  {filteredHalaqas.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#d5ddd3] bg-white px-6 py-14 text-center">
                      <h3 className="font-display text-xl font-semibold text-[#11352a]">{t("halaqa.emptyTitle")}</h3>
                      <p className="mx-auto mt-2 max-w-md text-xs text-[#738077]">{t("halaqa.emptyDesc")}</p>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => setHalaqaModal({ open: true, target: null })}
                          className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#11352a] px-5 text-xs font-semibold text-white hover:bg-[#194a3b]"
                        >
                          <Plus size={15} /> {t("halaqa.create")}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-2">
                      {filteredHalaqas.map((halaqa) => {
                        const hTeachers = teachersForHalaqa(halaqa.id);
                        const hStudents = studentsForHalaqa(halaqa.id);
                        const isActive = halaqa.status === "active";

                        return (
                          <article
                            key={halaqa.id}
                            className={cn(
                              "flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-[0_2px_10px_rgba(17,53,42,.04)] transition hover:border-[#b9c9bc] hover:shadow-md sm:p-6",
                              isActive ? "border-[#dfe5dd]" : "border-[#e6decb] bg-[#fcfaf5]",
                            )}
                          >
                            <div>
                              {/* Card Top: Name + Status */}
                              <div className="flex items-start justify-between gap-3">
                                <button
                                  type="button"
                                  onClick={() => setOpenHalaqaId(halaqa.id)}
                                  className="text-start font-display text-2xl font-semibold text-[#11352a] hover:text-[#1f5d47]"
                                >
                                  {halaqa.name}
                                </button>
                                <span
                                  className={cn(
                                    "shrink-0 rounded-full px-3 py-1 text-[11px] font-bold",
                                    isActive ? "bg-[#e5f2e8] text-[#236341]" : "bg-[#f4e9d2] text-[#8f6829]",
                                  )}
                                >
                                  {isActive ? t("halaqa.active") : t("halaqa.archived")}
                                </span>
                              </div>

                              {halaqa.description && (
                                <p className="mt-1.5 text-xs text-[#6f7c73]">{halaqa.description}</p>
                              )}

                              {/* Core Halaqa Details: Teacher, Students, Schedule, Status */}
                              <dl className="mt-4 grid gap-2.5 rounded-xl bg-[#f8faf7] p-3.5 text-xs sm:grid-cols-2">
                                <div className="flex items-start gap-2">
                                  <UserCog size={15} className="mt-0.5 shrink-0 text-[#9e7430]" />
                                  <div className="min-w-0">
                                    <dt className="text-[10px] text-[#7a867d]">
                                      {hTeachers.length > 1 ? t("halaqa.teachers") : t("halaqa.teacher")}
                                    </dt>
                                    <dd className="mt-0.5 font-semibold text-[#11352a]">
                                      {hTeachers.length > 0
                                        ? hTeachers.map((tc) => tc.name).join(" ، ")
                                        : t("halaqa.noTeacher")}
                                    </dd>
                                  </div>
                                </div>

                                {user.role !== "student" && (
                                  <div className="flex items-start gap-2">
                                    <Users size={15} className="mt-0.5 shrink-0 text-[#9e7430]" />
                                    <div>
                                      <dt className="text-[10px] text-[#7a867d]">{t("halaqa.students")}</dt>
                                      <dd className="mt-0.5 font-semibold text-[#11352a]">
                                        {formatNumber(hStudents.length)}
                                      </dd>
                                    </div>
                                  </div>
                                )}

                                <div className="flex items-start gap-2">
                                  <Clock size={15} className="mt-0.5 shrink-0 text-[#9e7430]" />
                                  <div className="min-w-0">
                                    <dt className="text-[10px] text-[#7a867d]">{t("halaqa.schedule")}</dt>
                                    <dd className="mt-0.5 font-semibold text-[#11352a]">
                                      {halaqa.schedule || t("halaqa.noSchedule")}
                                    </dd>
                                  </div>
                                </div>

                                {/* V5-6.42 — le lien de la réunion, visible par les élèves et
                                    leurs parents : c'est la seule chose qu'ils viennent y chercher. */}
                                <div className="flex items-start gap-2 sm:col-span-2">
                                  <Video size={15} className="mt-0.5 shrink-0 text-[#9e7430]" />
                                  <div className="min-w-0">
                                    <dt className="text-[10px] text-[#7a867d]">
                                      {lang === "ar" ? "الاجتماع" : lang === "en" ? "Meeting" : "Réunion"}{" · "}
                                      {deliveryModeLabel(halaqa.deliveryMode, lang)}
                                    </dt>
                                    <dd className="mt-1">
                                      {halaqa.meetingUrl ? (
                                        <a href={halaqa.meetingUrl} target="_blank" rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#11352a] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#194a3b]">
                                          <Video size={12} />{joinLinkLabel(halaqa.meetingUrl, lang)}
                                        </a>
                                      ) : (
                                        <span className="text-[11px] text-[#98a29a]">
                                          {lang === "ar" ? "لا يوجد رابط" : lang === "en" ? "No link yet" : "Aucun lien pour l'instant"}
                                        </span>
                                      )}
                                    </dd>
                                  </div>
                                </div>

                                <div className="flex items-start gap-2">
                                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#9e7430]" />
                                  <div>
                                    <dt className="text-[10px] text-[#7a867d]">{t("halaqa.status")}</dt>
                                    <dd className="mt-0.5 font-semibold text-[#11352a]">
                                      {isActive ? t("halaqa.active") : t("halaqa.archived")}
                                    </dd>
                                  </div>
                                </div>
                              </dl>

                              {/* Member preview pills for Admin & Teacher */}
                              {user.role !== "student" && hStudents.length > 0 && (
                                <div className="mt-3 flex flex-wrap gap-1.5">
                                  {hStudents.slice(0, 6).map((st) => (
                                    <span
                                      key={st.id}
                                      className="rounded-lg border border-[#e6ebe4] bg-white px-2.5 py-1 text-[11px] text-[#3c5246]"
                                    >
                                      {st.name}
                                    </span>
                                  ))}
                                  {hStudents.length > 6 && (
                                    <span className="rounded-lg bg-[#eef2ec] px-2.5 py-1 text-[11px] font-semibold text-[#11352a]">
                                      +{formatNumber(hStudents.length - 6)}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Card Actions */}
                            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#eef2ec] pt-4">
                              <button
                                type="button"
                                onClick={() => setOpenHalaqaId(halaqa.id)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#11352a] px-4 text-xs font-semibold text-white hover:bg-[#194a3b]"
                              >
                                {t("halaqa.open")}
                              </button>

                              {canManage && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setStudentsModalId(halaqa.id)}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#d8e0d6] bg-white px-3 text-xs font-semibold text-[#11352a] hover:bg-[#f2f6f1]"
                                  >
                                    <Users size={13} />
                                    {t("halaqa.manageStudents")}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setTeachersModalId(halaqa.id)}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#d8e0d6] bg-white px-3 text-xs font-semibold text-[#11352a] hover:bg-[#f2f6f1]"
                                  >
                                    <UserCog size={13} />
                                    {t("halaqa.manageTeachers")}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setHalaqaModal({ open: true, target: halaqa })}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#d8e0d6] bg-white px-3 text-xs font-semibold text-[#11352a] hover:bg-[#f2f6f1]"
                                  >
                                    <Edit3 size={13} />
                                    {t("halaqa.edit")}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void toggleArchive(halaqa)}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#e7dcc7] bg-[#fcf8f0] px-3 text-xs font-semibold text-[#8c6423] hover:bg-[#f6edda]"
                                  >
                                    {isActive ? <Archive size={13} /> : <RotateCcw size={13} />}
                                    {isActive ? t("halaqa.archive") : t("halaqa.restore")}
                                  </button>
                                  {hStudents.length === 0 && (
                                    <button
                                      type="button"
                                      onClick={() => void deleteEmptyHalaqa(halaqa)}
                                      className="inline-flex h-9 items-center gap-1 rounded-xl bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
                                    >
                                      <Trash2 size={13} />
                                      {t("halaqa.deleteEmpty")}
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {canManage && (
                    <p className="text-center text-[11px] text-[#7c887f]">{t("halaqa.preserveNotice")}</p>
                  )}
                </div>
              )}

              {/* ══════════════ SECTION 1B: QURAN STUDIO (AHL AL-QURAN) ══════════════ */}
              {section === "studio" && (
                <RecitationStudio
                  school="ahl"
                  role={user.role}
                  lang={lang}
                  studentId={user.role === "student" ? user.id : (data.students[0]?.id ?? user.id)}
                  studentName={user.role === "student" ? user.name : (data.students[0]?.name ?? user.name)}
                  halaqaId={data.halaqas[0]?.id ?? null}
                  halaqaName={data.halaqas[0]?.name ?? null}
                  studentsLookup={data.students.map((s) => ({ id: s.id, name: s.name }))}
                  revisionTargets={data.tasks.slice(0, 5).map((tk) => ({
                    id: tk.id,
                    title: `${tk.title} · ${tk.passage}`,
                  }))}
                />
              )}

              {/* ══════════════ SECTION 2: TEACHERS (ADMIN) ══════════════ */}
              {section === "school-management" && (
                <div className="space-y-6">
                  <TeacherAttendancePanel school="ahl-alquran" admin={isAdmin} lang={lang} />
                  <TeacherHoursBoard school="ahl-alquran" lang={lang} admin={isAdmin} />
                  <ReplacementsPanel school="ahl-alquran" lang={lang} admin={isAdmin} />
                  <AuditPanel school="ahl-alquran" lang={lang} admin={isAdmin} />
                  <AqJustificationQueue lang={lang} />
                </div>
              )}
              {section === "finance" && isAdmin && <SchoolFinanceManagement fixedSchool="ahl-alquran" />}
              {section === "teachers" && isAdmin && (
                <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-[#11352a]">{t("nav.teachers")}</h2>
                      <p className="mt-0.5 text-xs text-[#707e74]">
                        {formatNumber(data.teachers.length)} {t("nav.teachers")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUserModal({ open: true, role: "teacher", person: null })}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#11352a] px-4 text-xs font-semibold text-white hover:bg-[#194a3b]"
                    >
                      <Plus size={15} /> {t("people.addTeacher")}
                    </button>
                  </div>

                  <div className="grid gap-3.5 md:grid-cols-2">
                    {data.teachers.map((tc) => {
                      const assigned = data.halaqas.filter((h) =>
                        data.halaqaTeachers.some((ht) => ht.halaqaId === h.id && ht.teacherId === tc.id),
                      );
                      return (
                        <div key={tc.id} className="flex flex-col justify-between rounded-xl border border-[#e4e9e2] p-4">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-3">
                                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e7efe7] text-xs font-bold text-[#11352a]">
                                  {initials(tc.name)}
                                </span>
                                <div>
                                  <p className="text-sm font-semibold text-[#11352a]">{tc.name}</p>
                                  <p className="text-[11px] text-[#7a867d]" dir="ltr">
                                    {tc.email}{tc.phone ? ` · ${tc.phone}` : ""}
                                  </p>
                                </div>
                              </div>
                              {tc.canManageHalaqas && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#f8efd9] px-2.5 py-0.5 text-[10px] font-bold text-[#8c6423]">
                                  <ShieldCheck size={11} /> {t("people.canManageBadge")}
                                </span>
                              )}
                            </div>

                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {assigned.length > 0 ? (
                                assigned.map((h) => (
                                  <button
                                    key={h.id}
                                    type="button"
                                    onClick={() => {
                                      setSection("halaqas");
                                      setOpenHalaqaId(h.id);
                                    }}
                                    className="rounded-lg bg-[#edf3ed] px-2.5 py-1 text-[11px] font-semibold text-[#11352a] hover:bg-[#dde8dd]"
                                  >
                                    {h.name}
                                  </button>
                                ))
                              ) : (
                                <span className="text-[11px] text-[#869289]">{t("ms.unassignedBadge")}</span>
                              )}
                            </div>
                          </div>

                          <button type="button" onClick={() => setFinancePerson({kind:"payroll",id:tc.id,name:tc.name})} className="mt-3 rounded-lg border border-[#d8e0d6] px-3 py-2 text-xs font-semibold text-[#11352a]">{lang==="ar"?"الراتب":lang==="fr"?"Salaire":"Payroll"}</button>
                          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#eef2ec] pt-3">
                            <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-[#4a5c51]">
                              <input
                                type="checkbox"
                                className="h-3.5 w-3.5 accent-[#11352a]"
                                checked={tc.canManageHalaqas}
                                onChange={() => void toggleTeacherPermission(tc)}
                              />
                              <span>{t("people.canManage")}</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => setUserModal({ open: true, role: "teacher", person: tc })}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#d8e0d6] px-3 text-xs font-semibold text-[#11352a] hover:bg-[#f2f5f0]"
                            >
                              <Edit3 size={12} /> {t("common.edit")}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* ══════════════ SECTION 3: ADULT STUDENTS (ADMIN) ══════════════ */}
              {section === "students" && isAdmin && (
                <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-[#11352a]">{t("nav.students")}</h2>
                      <p className="mt-0.5 text-xs text-[#707e74]">
                        {formatNumber(data.students.length)} {t("nav.students")} ·{" "}
                        {t("kpi.unassigned", { n: formatNumber(unassignedStudentsCount) })}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search size={14} className="absolute start-3 top-2.5 text-[#869289]" />
                        <input
                          className="input h-9 w-56 ps-9 text-xs"
                          placeholder={t("ms.searchPh")}
                          value={peopleSearch}
                          onChange={(e) => setPeopleSearch(e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setUserModal({ open: true, role: "student", person: null })}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#11352a] px-4 text-xs font-semibold text-white hover:bg-[#194a3b]"
                      >
                        <Plus size={14} /> {t("people.addStudent")}
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-start text-xs">
                      <thead>
                        <tr className="border-b border-[#e5eae3] text-[11px] text-[#7a867d]">
                          <th className="pb-3 pe-4 font-semibold">{t("people.name")}</th>
                          <th className="pb-3 pe-4 font-semibold">{t("people.assignedHalaqas")}</th>
                          <th className="pb-3 pe-4 font-semibold">{t("kpi.progressLogs")}</th>
                          <th className="pb-3 text-end font-semibold">{t("common.edit")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.students
                          .filter(
                            (st) =>
                              !peopleSearch.trim() ||
                              `${st.name} ${st.email} ${st.phone ?? ""}`
                                .toLowerCase()
                                .includes(peopleSearch.trim().toLowerCase()),
                          )
                          .map((st) => {
                            const myHalaqas = activeEnrollments
                              .filter((e) => e.studentId === st.id)
                              .map((e) => ({
                                id: e.halaqaId,
                                name: data.halaqas.find((h) => h.id === e.halaqaId)?.name ?? e.halaqaName,
                              }));
                            const logsCount = data.progress.filter((p) => p.studentId === st.id).length;

                            return (
                              <tr key={st.id} className="border-b border-[#eff2ed] last:border-0">
                                <td className="py-3.5 pe-4">
                                  <p className="font-semibold text-[#11352a]">{st.name}</p>
                                  <button type="button" onClick={() => setFinancePerson({kind:"tuition",id:st.id,name:st.name})} className="mt-1 rounded-lg border border-[#d8e0d6] px-2 py-1 text-xs text-[#11352a]">{lang==="ar"?"الرسوم":lang==="fr"?"Paiements":"Payments"}</button>
                                  <p className="mt-0.5 text-[11px] text-[#7b877e]" dir="ltr">
                                    {st.email}{st.phone ? ` · ${st.phone}` : ""}
                                  </p>
                                </td>
                                <td className="py-3.5 pe-4">
                                  {myHalaqas.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                      {myHalaqas.map((h, i) => (
                                        <span
                                          key={`${h.id}-${i}`}
                                          className="rounded-lg bg-[#eaf2ea] px-2.5 py-1 text-[11px] font-semibold text-[#174a38]"
                                        >
                                          {h.name}
                                        </span>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="rounded-lg bg-[#f4f1ea] px-2.5 py-1 text-[11px] text-[#8a6a34]">
                                      {t("ms.unassignedBadge")}
                                    </span>
                                  )}
                                </td>
                                <td className="py-3.5 pe-4 font-semibold text-[#2d4e40]">{formatNumber(logsCount)}</td>
                                <td className="py-3.5 text-end">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setHistoryStudentId(st.id)}
                                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#f1f4ef] px-2.5 text-[11px] font-semibold text-[#11352a] hover:bg-[#e3eae0]"
                                    >
                                      <History size={12} /> {t("people.viewHistory")}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setUserModal({ open: true, role: "student", person: st })}
                                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#d8e0d6] px-2.5 text-[11px] font-semibold text-[#11352a] hover:bg-[#f2f5f0]"
                                    >
                                      <Edit3 size={12} /> {t("common.edit")}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* ══════════════ STUDENT SECTIONS: TASKS / PROGRESS / ATTENDANCE & FEEDBACK ══════════════ */}
              {section === "tasks" && user.role === "student" && (
                <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
                  <h2 className="mb-4 font-display text-2xl font-semibold text-[#11352a]">{t("nav.tasks")}</h2>
                  {data.tasks.length === 0 ? (
                    <p className="py-10 text-center text-xs text-[#77847b]">{t("task.empty")}</p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.tasks.map((tk) => {
                        const done = tk.status === "completed";
                        return (
                          <div
                            key={tk.id}
                            className={cn(
                              "flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center",
                              done ? "border-[#d8e8dc] bg-[#f7fbf8]" : "border-[#e4e9e2]",
                            )}
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-[#11352a]">{tk.title}</span>
                                <span className="rounded-full bg-[#eef2ec] px-2.5 py-0.5 text-[10px] font-bold text-[#1f503e]">
                                  {t(`prog.${tk.type}`)}
                                </span>
                                <span className="text-[11px] text-[#856428]">{tk.halaqaName}</span>
                              </div>
                              <p className="mt-1 text-xs font-medium text-[#284a3c]">{tk.passage}</p>
                              {tk.instructions && <p className="mt-1 text-xs text-[#68766d]">{tk.instructions}</p>}
                              {tk.dueDate && (
                                <p className="mt-1.5 text-[11px] text-[#7c887f]">
                                  {t("task.dueDate")}: {aqFormatDate(lang, tk.dueDate)}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => void toggleStudentTask(tk.id, tk.status)}
                              className={cn(
                                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold",
                                done
                                  ? "border border-[#d8e0d6] bg-white text-[#4f6156]"
                                  : "bg-[#11352a] text-white hover:bg-[#194a3b]",
                              )}
                            >
                              <CheckCircle2 size={14} />
                              {done ? t("task.reopen") : t("task.markDone")}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {section === "progress" && user.role === "student" && (
                <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
                  <h2 className="mb-4 font-display text-2xl font-semibold text-[#11352a]">{t("nav.progress")}</h2>
                  {data.progress.length === 0 ? (
                    <p className="py-10 text-center text-xs text-[#77847b]">{t("prog.empty")}</p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.progress.map((p) => (
                        <div key={p.id} className="rounded-xl border border-[#e4e9e2] p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="rounded-full bg-[#e5f2e8] px-2.5 py-0.5 text-[10px] font-bold text-[#236341]">
                                {t(`prog.${p.type}`)}
                              </span>
                              <span className="text-sm font-semibold text-[#11352a]">
                                {p.surah} ({formatNumber(p.fromAyah)}–{formatNumber(p.toAyah)})
                              </span>
                              <span className="rounded-full bg-[#f1f4ef] px-2.5 py-0.5 text-[10px] font-semibold text-[#47594f]">
                                {t(`prog.${p.rating}`)}
                              </span>
                            </div>
                            <span className="text-[11px] text-[#7c887f]">
                              {p.halaqaName} · {aqFormatDate(lang, p.date)}
                            </span>
                          </div>
                          {p.notes && <p className="mt-2 text-xs text-[#617066]">{p.notes}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {section === "attendance" && user.role === "student" && (
                <div className="space-y-5">
                <div className="grid gap-5 lg:grid-cols-2">
                  <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
                    <h2 className="mb-4 font-display text-xl font-semibold text-[#11352a]">{t("ws.evaluations")}</h2>
                    {data.evaluations.length === 0 ? (
                      <p className="py-8 text-center text-xs text-[#77847b]">{t("eval.empty")}</p>
                    ) : (
                      <div className="space-y-3">
                        {data.evaluations.map((ev) => (
                          <article key={ev.id} className="rounded-xl border border-[#e4e9e2] p-4">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-semibold text-[#11352a]">{ev.passage}</span>
                              <span className="rounded-lg bg-[#eaf2ea] px-2.5 py-1 font-display text-base font-bold text-[#11352a]">
                                {formatNumber(ev.score)}/100
                              </span>
                            </div>
                            <p className="mt-2 text-xs leading-6 text-[#55655b]">{ev.feedback}</p>
                            <p className="mt-2 text-[11px] text-[#808c83]">
                              {ev.halaqaName} · {aqFormatDate(lang, ev.date)}
                            </p>
                          </article>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
                    <h2 className="mb-4 font-display text-xl font-semibold text-[#11352a]">{t("ws.attendance")}</h2>
                    {data.attendance.length === 0 ? (
                      <p className="py-8 text-center text-xs text-[#77847b]">{t("att.empty")}</p>
                    ) : (
                      <div className="space-y-2">
                        {data.attendance.map((a) => (
                          <div key={a.id} className="flex items-center justify-between rounded-xl border border-[#eaeee8] px-3.5 py-2.5 text-xs">
                            <div>
                              <span className="font-semibold text-[#11352a]">{a.halaqaName}</span>
                              <span className="ms-2 text-[11px] text-[#7c887f]">{aqFormatDate(lang, a.date)}</span>
                            </div>
                            <span
                              className={cn(
                                "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                                a.status === "present"
                                  ? "bg-[#e5f2e8] text-[#236341]"
                                  : a.status === "late"
                                    ? "bg-[#f8efd9] text-[#946822]"
                                    : a.status === "excused"
                                      ? "bg-[#e7f0f6] text-[#35637c]"
                                      : "bg-[#fbe9e5] text-[#a6483a]",
                              )}
                            >
                              {t(`att.${a.status}`)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
                {/* V5-6.38 — V5-6.38 : l'élève explique un jour manqué ; le registre
                    ne change qu'après décision de l'école. */}
                <AqAbsenceJustifications
                  lang={lang}
                  studentId={user.id}
                  absences={data.attendance.map((a) => ({ id: a.id, date: a.date, halaqaName: a.halaqaName, status: a.status }))}
                />
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <HalaqaFormModal
        open={halaqaModal.open}
        onClose={() => setHalaqaModal({ open: false, target: null })}
        halaqa={halaqaModal.target}
        data={data}
        lang={lang}
        onData={setData}
        notify={notify}
      />
      <ManageTeachersModal
        halaqa={teachersModalHalaqa}
        onClose={() => setTeachersModalId(null)}
        data={data}
        isAdmin={isAdmin}
        lang={lang}
        onData={setData}
        notify={notify}
      />
      <ManageStudentsModal
        halaqa={studentsModalHalaqa}
        onClose={() => setStudentsModalId(null)}
        data={data}
        lang={lang}
        onData={setData}
        notify={notify}
      />
      {financePerson && isAdmin && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setFinancePerson(null)}}><div role="dialog" aria-modal="true" aria-label={financePerson.name} className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5"><div className="flex items-center justify-between"><h2 className="font-semibold">{financePerson.name}</h2><button type="button" onClick={()=>setFinancePerson(null)} className="rounded-lg border px-3 py-1">×</button></div><PersonFinance school="ahl-alquran" kind={financePerson.kind} personId={financePerson.id} lang={lang}/></div></div>}
      <UserFormModal
        open={userModal.open}
        onClose={() => setUserModal({ open: false, role: "student", person: null })}
        role={userModal.role}
        person={userModal.person}
        lang={lang}
        onData={setData}
        notify={notify}
      />
      <StudentHistoryModal
        student={historyStudent}
        onClose={() => setHistoryStudentId(null)}
        data={data}
        lang={lang}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={cn(
            "fixed bottom-5 end-5 z-50 rounded-xl px-4 py-3 text-xs font-semibold text-white shadow-xl",
            toast.error ? "bg-red-700" : "bg-[#11352a]",
          )}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
