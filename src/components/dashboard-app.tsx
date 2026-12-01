"use client";

import { useRouter } from "next/navigation";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import {
  ArrowUpRight, AudioLines, Gamepad2, Bell, BookOpenCheck, Building2, CalendarDays, ChevronDown, ClipboardCheck,
  HeartHandshake, LayoutDashboard, LogOut, Map, Menu, PanelLeftClose, PanelLeftOpen,
  Search, Sparkles, Trophy, Users, WalletCards, X,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { SchoolContext, type LearningResult, type ToastMessage } from "@/components/school-context";
import { authFetch, clearSession, rememberSession } from "@/lib/client-session";
import { Avatar, Badge, EmptyState, IconButton, Modal, Toasts } from "@/components/ui";
import { cn, todayLabel } from "@/lib/utils";
import { useI18n } from "@/i18n/provider";
import { LanguageSwitcher } from "@/i18n/switcher";
import type { MessageKey } from "@/i18n";
import type { SchoolData, Student, User } from "@/lib/types";
import { OverviewView } from "@/components/views/overview";
import { LearningView } from "@/components/views/learning";
import { QuranStudio } from "@/components/views/quran-studio";
import { StudentsView } from "@/components/views/students";
import { TeachingView } from "@/components/views/teaching";
import { SchoolAdminView } from "@/components/views/school-admin";
import { FamilyView } from "@/components/views/family";
import { JourneyView } from "@/components/views/journey";
import { SchoolFinanceManagement } from "@/components/finance/school-finance-management";
import { CalendarView } from "@/components/views/calendar";
import { NouraniaView } from "@/components/views/nourania";
import { QuranGamesView } from "@/components/views/quran-games";

let nextOptimisticResourceId = -1;

const navItems = [
  { id: "overview", labelKey: "nav.overview", icon: LayoutDashboard, roles: ["admin", "teacher", "parent", "student"] },
  { id: "learning", labelKey: "nav.learning", icon: BookOpenCheck, roles: ["admin", "teacher", "parent", "student"] },
  { id: "quran", labelKey: "nav.studio", icon: AudioLines, roles: ["admin", "teacher", "parent", "student"] },
  { id: "quran-games", labelKey: "nav.games", icon: Trophy, roles: ["admin", "teacher", "parent", "student"] },
  { id: "nourania", labelKey: "nav.nourania", icon: Gamepad2, roles: ["admin", "teacher", "parent", "student"] },
  { id: "students", labelKey: "nav.students", icon: Users, roles: ["admin", "teacher"] },
  { id: "teaching", labelKey: "nav.teaching", icon: ClipboardCheck, roles: ["admin", "teacher"] },
  { id: "school", labelKey: "nav.school", icon: Building2, roles: ["admin", "teacher"] },
  { id: "family", labelKey: "nav.family", icon: HeartHandshake, roles: ["admin", "parent", "student"] },
  { id: "journey", labelKey: "nav.journey", icon: Map, roles: ["admin", "teacher", "parent", "student"] },
  { id: "finance", labelKey: "nav.finance", icon: WalletCards, roles: ["admin"] },
  { id: "calendar", labelKey: "nav.calendar", icon: CalendarDays, roles: ["admin", "teacher", "parent", "student"] },
];

export function DashboardApp({ user, initialData, sessionToken }: { user: User; initialData: SchoolData; sessionToken?: string | null }) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const { t, isRtl, locale, syncLocale } = useI18n();
  // The signed-in user's saved language is the source of truth on every device.
  useEffect(() => {
    if (user.language && user.language !== locale) syncLocale(user.language);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.language]);
  useEffect(() => {
    // The token stays in the URL on purpose: embedded previews may block both
    // cookies and storage, and stripping it would log the user out on refresh.
    if (sessionToken) rememberSession(sessionToken);
  }, [sessionToken]);
  const [view, setView] = useState("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const permitted = useMemo(() => navItems.filter((item) => item.roles.includes(user.role)), [user.role]);
  const availableStudents = useMemo(() => {
    if (user.role === "student") return data.students.filter((student) => student.userId === user.id);
    if (user.role === "parent") return data.students.filter((student) => student.parentId === user.id);
    // V5.1 : `data.students` est déjà réduit côté serveur au périmètre du rôle
    // (classes + remplacements actifs pour un enseignant). Refiltrer ici ferait
    // disparaître les élèves rattachés par la classe et non par `teacherId`.
    if (user.role === "teacher") return data.students;
    return data.students;
  }, [data.students, user]);
  const [activeStudentId, setActiveStudentId] = useState(availableStudents[0]?.id ?? data.students[0]?.id ?? 0);
  const effectiveStudentId = availableStudents.some((student) => student.id === activeStudentId) ? activeStudentId : (availableStudents[0]?.id ?? activeStudentId);
  const activeStudent = data.students.find((student) => student.id === effectiveStudentId) ?? availableStudents[0] ?? data.students[0] ?? ({
    id: 0, name: "No student", admissionNo: "", age: 0, level: "", memorizedPages: 0, points: 0, streak: 0,
  } as Student);

  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.slice(1);
      if (permitted.some((item) => item.id === hash)) setView(hash);
    };
    applyHash(); window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, [permitted]);

  const toast = useCallback((title: string, message?: string, tone: ToastMessage["tone"] = "success") => {
    const id = Date.now() + Math.random();
    setToasts((items) => [...items.slice(-2), { id, title, message, tone }]);
    window.setTimeout(() => setToasts((items) => items.filter((item) => item.id !== id)), 4500);
  }, []);
  const navigate = useCallback((next: string) => {
    setView(next); setSidebarOpen(false); window.history.replaceState(null, "", `#${next}`); window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  async function saveResource<K extends keyof SchoolData>(resource: K, values: Record<string, unknown>, id?: number): Promise<SchoolData[K][number] | null> {
    const tempId = nextOptimisticResourceId--;
    const optimistic = { ...values, id: id ?? tempId } as SchoolData[K][number];
    const previous = data[resource];
    setData((current) => ({ ...current, [resource]: id
      ? (current[resource] as { id: number }[]).map((row) => row.id === id ? { ...row, ...values } : row)
      : [optimistic, ...(current[resource] as unknown[])],
    } as SchoolData));
    try {
      const response = await authFetch(`/api/resources/${resource}`, { method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(id ? { ...values, id } : values) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Save failed");
      const saved = result.row as SchoolData[K][number];
      setData((current) => ({ ...current, [resource]: (current[resource] as { id: number }[]).map((row) => row.id === (id ?? tempId) ? saved : row) } as SchoolData));
      if (resource === "students" && (result.plan || result.goal || result.achievement)) {
        setData((current) => ({
          ...current,
          learningPlans: result.plan ? [...current.learningPlans.filter((item) => item.studentId !== result.plan.studentId), result.plan] : current.learningPlans,
          dailyGoals: result.goal ? [result.goal, ...current.dailyGoals] : current.dailyGoals,
          achievements: result.achievement ? [result.achievement, ...current.achievements] : current.achievements,
        }));
      }
      return saved;
    } catch (error) {
      setData((current) => ({ ...current, [resource]: previous } as SchoolData));
      toast(t("toast.saveFailed"), error instanceof Error ? error.message : t("toast.restored"), "error");
      return null;
    }
  }

  async function deleteResource(resource: keyof SchoolData, id: number) {
    const previous = data[resource];
    setData((current) => ({ ...current, [resource]: (current[resource] as { id: number }[]).filter((row) => row.id !== id) } as SchoolData));
    try {
      const response = await authFetch(`/api/resources/${resource}?id=${id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Delete failed");
      return true;
    } catch (error) {
      setData((current) => ({ ...current, [resource]: previous } as SchoolData));
      toast(t("toast.deleteFailed"), error instanceof Error ? error.message : t("toast.recordRestored"), "error");
      return false;
    }
  }

  async function learningAction(action: string, values: Record<string, unknown> = {}): Promise<LearningResult | null> {
    try {
      const response = await authFetch("/api/learning", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...values }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Learning update failed");
      setData((current) => ({
        ...current,
        revisions: result.revision ? current.revisions.map((row) => row.id === result.revision.id ? result.revision : row) : current.revisions,
        memorizations: result.memory ? (current.memorizations.some((row) => row.id === result.memory.id) ? current.memorizations.map((row) => row.id === result.memory.id ? result.memory : row) : [result.memory, ...current.memorizations]) : current.memorizations,
        dailyGoals: result.goal ? (current.dailyGoals.some((row) => row.id === result.goal.id) ? current.dailyGoals.map((row) => row.id === result.goal.id ? result.goal : row) : [result.goal, ...current.dailyGoals]) : current.dailyGoals,
        students: result.student ? current.students.map((row) => row.id === result.student.id ? result.student : row) : current.students,
        learningPlans: result.plan ? (current.learningPlans.some((row) => row.id === result.plan.id) ? current.learningPlans.map((row) => row.id === result.plan.id ? result.plan : row) : [result.plan, ...current.learningPlans]) : current.learningPlans,
        achievements: result.achievement ? [result.achievement, ...current.achievements] : current.achievements,
        challengeEntries: result.entry ? (current.challengeEntries.some((row) => row.id === result.entry.id) ? current.challengeEntries.map((row) => row.id === result.entry.id ? result.entry : row) : [result.entry, ...current.challengeEntries]) : current.challengeEntries,
      }));
      return result as LearningResult;
    } catch (error) {
      toast(t("toast.learningFailed"), error instanceof Error ? error.message : t("toast.retry"), "error");
      return null;
    }
  }

  async function logout() {
    await authFetch("/api/auth/logout", { method: "POST" });
    clearSession();
    router.push("/login");
    router.refresh();
  }
  const notifications = data.notifications.filter((item) => user.role === "admin" || item.userId === user.id || item.studentId === activeStudent.id);
  const unread = notifications.filter((item) => !item.read).length;
  const context = { user, data, setData, activeStudent, setActiveStudentId, navigate, saveResource, deleteResource, learningAction, toast };

  return <MotionConfig reducedMotion="user"><SchoolContext.Provider value={context}>
    <div className="min-h-screen bg-cream-50">
      <AnimatePresence>{sidebarOpen && <motion.button aria-label={t("nav.close")} onClick={() => setSidebarOpen(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 bg-forest-950/40 backdrop-blur-sm lg:hidden" />}</AnimatePresence>
      <aside className={cn("fixed inset-y-0 start-0 z-50 flex flex-col bg-forest-950 text-white transition-[width,transform] duration-300", collapsed ? "w-[82px]" : "w-[258px]", sidebarOpen ? "translate-x-0" : isRtl ? "translate-x-full lg:translate-x-0" : "-translate-x-full lg:translate-x-0")}>
        <div className={cn("flex h-[76px] items-center border-b border-white/[.07]", collapsed ? "justify-center px-3" : "justify-between px-5")}><Brand light compact={collapsed} /><IconButton label={t("nav.close")} onClick={() => setSidebarOpen(false)} className="text-white/60 hover:bg-white/10 hover:text-white lg:hidden"><X size={18} /></IconButton></div>
        <div className={cn("py-5", collapsed ? "px-3" : "px-4")}>
          {!collapsed && <p className="mb-2.5 px-3 text-[9px] font-bold uppercase tracking-[.18em] text-white/30">{t("nav.workspace")}</p>}
          <nav className="space-y-1">{permitted.map((item) => <button key={item.id} title={collapsed ? t(item.labelKey as MessageKey) : undefined} onClick={() => navigate(item.id)} className={cn("group relative flex h-11 w-full items-center rounded-xl text-[12px] font-medium transition-all", collapsed ? "justify-center px-0" : "gap-3 px-3", view === item.id ? "bg-white/[.11] text-[#f3e3bb]" : "text-white/55 hover:bg-white/[.06] hover:text-white")}><item.icon size={17} strokeWidth={view === item.id ? 2.2 : 1.7} />{!collapsed && <span>{item.id === "learning" && user.role === "parent" ? t("nav.learningParent") : t(item.labelKey as MessageKey)}</span>}{view === item.id && <motion.span layoutId="nav-active" className="absolute start-0 h-5 w-[3px] rounded-e-full bg-[#e2c88f]" />}</button>)}</nav>
        </div>
        <div className="mt-auto p-4">
          {!collapsed && <Link href="/ahl-alquran" className="mb-2.5 flex items-center justify-between rounded-xl border border-white/10 bg-white/[.05] px-3.5 py-2.5 text-[11px] font-semibold text-[#f3e3bb] transition hover:bg-white/10"><span>{t("nav.ahlAlQuran")}</span><ArrowUpRight size={14} /></Link>}
          {!collapsed && <div className="mb-4 overflow-hidden rounded-2xl border border-white/[.08] bg-white/[.045] p-4"><div className="mb-3 flex items-center justify-between"><span className="grid h-8 w-8 place-items-center rounded-xl bg-[#e1c88f]/10 text-[#e1c88f]"><Sparkles size={15} /></span><Badge className="bg-white/10 text-white/60">{t("nav.live")}</Badge></div><p className="font-display text-[17px] text-white/90">{t("nav.tagline")}</p><p className="mt-2 text-[10px] leading-4 text-white/38">{t("nav.taglineHint")}</p></div>}
          <button onClick={() => setCollapsed(!collapsed)} className="hidden h-10 w-full items-center justify-center gap-2 rounded-xl text-[11px] text-white/35 transition hover:bg-white/5 hover:text-white/70 lg:flex">{collapsed ? <PanelLeftOpen size={16} /> : <><PanelLeftClose size={16} />{t("nav.collapse")}</>}</button>
        </div>
      </aside>

      <div className={cn("min-h-screen transition-[padding] duration-300", collapsed ? "lg:ps-[82px]" : "lg:ps-[258px]")}>
        <header className="glass sticky top-0 z-30 flex h-[76px] items-center gap-3 border-b border-[#e1e6dd]/80 px-4 sm:px-6 lg:px-8">
          <IconButton label={t("nav.open")} onClick={() => setSidebarOpen(true)} className="lg:hidden"><Menu size={20} /></IconButton>
          <div className="min-w-0 flex-1"><h1 className="truncate font-display text-[23px] leading-tight tracking-[-.02em] text-forest-950">{t(`header.title.${view}` as MessageKey)}</h1><p className="hidden truncate text-[10px] text-[#879189] sm:block">{view === "overview" ? todayLabel() : t(`header.sub.${view}` as MessageKey)}</p></div>
          {availableStudents.length > 0 && ["learning", "quran", "quran-games", "journey", "family"].includes(view) && <div className="relative hidden md:block"><select aria-label={t("header.activeStudent")} value={activeStudent.id} onChange={(event) => setActiveStudentId(Number(event.target.value))} className="h-9 max-w-[175px] appearance-none rounded-xl border border-[#e0e5dc] bg-white ps-3 pe-8 text-[11px] font-semibold text-forest-900 outline-none">{availableStudents.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select><ChevronDown size={13} className="pointer-events-none absolute end-2.5 top-3 text-[#829087]" /></div>}
          <button onClick={() => setSearchOpen(true)} className="hidden h-9 items-center gap-2 rounded-xl border border-[#e0e5dc] bg-white px-3 text-[11px] text-[#879189] transition hover:border-[#becdc0] sm:flex"><Search size={14} /><span>{t("header.searchPlaceholder")}</span><kbd className="ms-2 rounded bg-[#f1f3ee] px-1.5 py-0.5 text-[9px]">/</kbd></button>
          <IconButton label={t("header.search")} onClick={() => setSearchOpen(true)} className="sm:hidden"><Search size={18} /></IconButton>
          <IconButton label={t("header.notifications")} onClick={() => setNotificationsOpen(true)} className="relative border border-[#e0e5dc] bg-white"><Bell size={17} />{unread > 0 && <span className="absolute end-1 top-1 h-2 w-2 rounded-full bg-[#c68a36] ring-2 ring-white" />}</IconButton>
          <div className="relative flex items-center gap-2"><LanguageSwitcher compact className="hidden sm:inline-flex" /><button onClick={() => setAccountOpen(!accountOpen)} className="flex items-center gap-2 rounded-xl p-1 transition hover:bg-[#edf1e9]"><Avatar name={user.name} size="sm" /><ChevronDown size={12} className="hidden text-[#879189] sm:block" /></button><AnimatePresence>{accountOpen && <><button className="fixed inset-0 z-40 cursor-default" aria-label={t("header.closeAccount")} onClick={() => setAccountOpen(false)} /><motion.div initial={{ opacity: 0, y: -5, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -5 }} className="absolute end-0 top-12 z-50 w-64 rounded-2xl border border-[#e1e5de] bg-white p-3 shadow-xl"><div className="border-b border-[#edf0ea] px-2 pb-3"><p className="truncate text-sm font-semibold text-forest-950">{user.name}</p><p className="truncate text-[11px] text-[#879189]">{user.email}</p><Badge tone="green" className="mt-2 capitalize">{t("header.demoBadge", { role: t(`role.${user.role}` as MessageKey) })}</Badge></div><button onClick={logout} className="mt-2 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-medium text-red-700 hover:bg-red-50"><LogOut size={15} />{t("header.signOut")}</button></motion.div></>}</AnimatePresence></div>
        </header>

        <main className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-8">
          <AnimatePresence mode="wait"><motion.div key={view} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: .22 }}>
            {view === "overview" && <OverviewView />}
            {view === "learning" && <LearningView />}
            {view === "quran-games" && <QuranGamesView />}
            {view === "nourania" && <NouraniaView />}
            {view === "quran" && <QuranStudio />}
            {view === "students" && <StudentsView />}
            {view === "teaching" && <TeachingView />}
            {view === "school" && <SchoolAdminView />}
            {view === "family" && <FamilyView />}
            {view === "journey" && <JourneyView />}
            {view === "finance" && user.role === "admin" && <SchoolFinanceManagement fixedSchool="otrojah" />}
            {view === "calendar" && <CalendarView />}
          </motion.div></AnimatePresence>
        </main>
      </div>

      <Modal open={searchOpen} onClose={() => setSearchOpen(false)} title={t("search.title")} description={t("search.description")} size="sm"><div className="relative"><Search size={17} className="absolute start-3.5 top-3.5 text-[#8b958d]" /><input autoFocus className="input h-12 ps-11" placeholder={t("search.placeholder")} value={search} onChange={(event) => setSearch(event.target.value)} /></div><div className="mt-4 max-h-80 space-y-1 overflow-y-auto">{availableStudents.filter((student) => `${student.name} ${student.admissionNo} ${student.level}`.toLowerCase().includes(search.toLowerCase())).map((student) => <button key={student.id} onClick={() => { setActiveStudentId(student.id); setSearchOpen(false); setSearch(""); navigate("learning"); }} className="flex w-full items-center gap-3 rounded-xl p-2.5 text-start hover:bg-[#edf2e9]"><Avatar name={student.name} size="sm" /><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{student.name}</span><span className="text-[10px] text-[#879189]">{student.admissionNo} · {student.level}</span></span><span className="text-[10px] font-semibold text-forest-700">{t("search.pages", { n: student.memorizedPages })}</span></button>)}{!availableStudents.some((student) => `${student.name} ${student.admissionNo} ${student.level}`.toLowerCase().includes(search.toLowerCase())) && <EmptyState title={t("search.empty")} description={t("search.emptyHint")} />}</div></Modal>

      <Modal open={notificationsOpen} onClose={() => setNotificationsOpen(false)} title={t("notify.title")} description={t("notify.unread", { n: unread })} size="drawer"><div className="space-y-3">{notifications.length ? notifications.sort((a,b) => b.id-a.id).map((notification) => <button key={notification.id} onClick={() => { if (!notification.read && (user.role === "admin" || user.role === "teacher")) void saveResource("notifications", { read: true }, notification.id); }} className={cn("block w-full rounded-2xl border p-4 text-start transition hover:border-[#bdccbe]", notification.read ? "border-[#e5e8e1] bg-white" : "border-[#d6e2d4] bg-[#f0f5ec]")}><div className="flex items-start gap-3"><span className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", notification.read ? "bg-[#d6dcd3]" : "bg-[#c18b3e]")} /><div><p className="text-xs font-semibold text-forest-950">{notification.title}</p><p className="mt-1.5 text-[11px] leading-5 text-[#758178]">{notification.body}</p><p className="mt-2 text-[9px] uppercase tracking-wide text-[#9ba39b]">{notification.type} · {notification.read ? t("notify.read") : t("notify.tapToRead")}</p></div></div></button>) : <EmptyState icon={Bell} title={t("notify.emptyTitle")} description={t("notify.emptyText")} />}</div></Modal>
      <Toasts items={toasts} dismiss={(id) => setToasts((items) => items.filter((item) => item.id !== id))} />
    </div>
  </SchoolContext.Provider></MotionConfig>;
}
