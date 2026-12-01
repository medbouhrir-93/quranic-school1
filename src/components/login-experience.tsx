"use client";

import { useRouter } from "next/navigation";

import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowUpRight, BookOpen, Check, Eye, EyeOff, LockKeyhole, ShieldCheck, Sparkles, Users } from "lucide-react";
import { Brand } from "@/components/brand";
import { LanguageSwitcher } from "@/i18n/switcher";
import { useI18n } from "@/i18n/provider";
import type { MessageKey } from "@/i18n";
import { clearSession } from "@/lib/client-session";
import { authFetch } from "@/lib/client-session";
import { cn } from "@/lib/utils";

const demos = [
  { role: "auth.demo.admin.role", detail: "auth.demo.admin.detail", email: "admin@noorschool.org", icon: ShieldCheck },
  { role: "auth.demo.teacher.role", detail: "auth.demo.teacher.detail", email: "teacher@noorschool.org", icon: Users },
  { role: "auth.demo.parent.role", detail: "auth.demo.parent.detail", email: "parent@noorschool.org", icon: BookOpen },
  { role: "auth.demo.student.role", detail: "auth.demo.student.detail", email: "student@noorschool.org", icon: Sparkles },
] as const;

/** Maps a server response to a message the user can understand in their language. */
function errorKey(status: number): MessageKey {
  if (status === 400) return "auth.error.required";
  if (status === 401) return "auth.error.invalid";
  if (status >= 500) return "auth.error.unavailable";
  return "auth.error.generic";
}

export function LoginExperience() {
  const router = useRouter();
  const { t, syncLocale, isRtl } = useI18n();
  const reduceMotion = useReducedMotion();
  const [email, setEmail] = useState("admin@noorschool.org");
  const [password, setPassword] = useState("demo123");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [restoring, setRestoring] = useState(true);
  const sessionExpired = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("expired") === "1",
    () => false,
  );
  const visibleError = error || (sessionExpired && !loading ? t("auth.expired") : "");

  // If an embedded preview blocks cookies, a stored token restores the session after a refresh.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("expired") === "1") {
      clearSession();
    }

    let cancelled = false;
    fetch("/api/auth/session")
      .then(async (response) => {
        if (cancelled) return;
        if (response.ok) { window.location.replace("/dashboard"); return; }
        clearSession();
        setRestoring(false);
      })
      .catch(() => { if (!cancelled) setRestoring(false); });
    return () => { cancelled = true; };
  }, []);

  async function signIn(loginEmail: string, loginPassword: string, key = "form") {
    setLoading(key);
    setError("");
    try {
      const response = await authFetch("/api/auth/login", { method: "POST", body: JSON.stringify({ email: loginEmail, password: loginPassword }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(errorKey(response.status));
      if (!result.user) throw new Error("auth.error.noSession");
      // The signed-in user's saved language takes effect before the dashboard opens.
      if (result.user?.language) syncLocale(result.user.language);
      router.push("/dashboard");
      router.refresh();
    } catch (reason) {
      const key = reason instanceof Error && reason.message.startsWith("auth.") ? (reason.message as MessageKey) : "auth.error.generic";
      setError(t(key));
      setLoading(null);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void signIn(email, password);
  }

  const enter = (delay: number) => ({
    initial: reduceMotion ? false : { opacity: 0, y: 22 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: .7, delay, ease: [0.22, 1, 0.36, 1] as const },
  });

  const features = [t("auth.hero.feature.hifz"), t("auth.hero.feature.morajaa"), t("auth.hero.feature.family")];
  const input = "input h-12";

  return <main className="grid min-h-screen bg-cream-50 lg:grid-cols-[1.12fr_.88fr]">
    <section className="relative hidden min-h-screen overflow-hidden bg-forest-950 px-12 py-10 text-white lg:flex lg:flex-col xl:px-20 xl:py-14">
      <div className="login-grid absolute inset-0" />
      <div className="absolute -end-40 -top-40 h-[580px] w-[580px] rounded-full bg-[#35634b]/35 blur-[100px]" />
      <div className="absolute -bottom-40 -start-40 h-[500px] w-[500px] rounded-full bg-[#b5833e]/15 blur-[100px]" />
      <motion.div {...enter(0)} className="relative z-10"><Brand light /></motion.div>
      <div className="relative z-10 my-auto grid grid-cols-[1fr_280px] items-center gap-8 xl:grid-cols-[1fr_340px]">
        <div>
          <motion.div {...enter(.12)} className="mb-7 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[.22em] text-[#dfc994]">
            <span className="h-px w-8 bg-[#dfc994]" /> {t("auth.hero.kicker")}
          </motion.div>
          <div className="overflow-hidden"><motion.h1 {...enter(.2)} className="max-w-[620px] font-display text-[clamp(48px,5vw,76px)] leading-[1.02] tracking-[-.04em] text-balance">{t("auth.hero.line1")} <em className="font-normal text-[#e5cd99]">{t("auth.hero.emphasis")}</em></motion.h1></div>
          <motion.p {...enter(.32)} className="mt-7 max-w-[500px] text-[16px] leading-7 text-white/62">{t("auth.hero.body")}</motion.p>
          <motion.div {...enter(.42)} className="mt-9 flex flex-wrap gap-x-7 gap-y-3 text-[12px] text-white/72">
            {features.map((item) => <span key={item} className="flex items-center gap-2"><span className="grid h-5 w-5 place-items-center rounded-full bg-white/10 text-[#e5cd99]"><Check size={11} /></span>{item}</span>)}
          </motion.div>
        </div>
        <motion.div initial={reduceMotion ? false : { opacity: 0, scale: .88, rotate: -8 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 1.2, delay: .2 }} className="relative mx-auto aspect-square w-full max-w-[340px]">
          <svg viewBox="0 0 340 340" className="absolute inset-0 h-full w-full overflow-visible">
            <circle cx="170" cy="170" r="137" stroke="rgba(255,255,255,.09)" fill="none" />
            <circle cx="170" cy="170" r="101" stroke="rgba(229,205,153,.18)" fill="none" strokeDasharray="2 8" />
            <g className="journey-orbit"><circle cx="170" cy="33" r="4" fill="#e5cd99" /><circle cx="307" cy="170" r="3" fill="#e5cd99" /><circle cx="73" cy="270" r="3" fill="#e5cd99" /></g>
            <path d="M77 238C52 180 88 89 153 76c70-14 131 38 119 105-11 61-74 101-126 82-42-15-56-55-38-85 18-29 63-33 81-9 15 20 3 46-18 48" fill="none" stroke="rgba(229,205,153,.55)" strokeWidth="1.4" strokeDasharray="4 7" />
            {[[77,238],[102,127],[195,69],[272,181],[188,255],[108,178],[170,151],[171,217]].map(([x,y],i) => <g key={i}><circle cx={x} cy={y} r={i === 7 ? 16 : 10} fill={i < 6 ? "#e5cd99" : "#214b3a"} stroke={i < 6 ? "#e5cd99" : "rgba(229,205,153,.6)"} /><circle cx={x} cy={y} r="3" fill={i < 6 ? "#173c2e" : "#e5cd99"} /></g>)}
          </svg>
          <div className="journey-pulse absolute start-1/2 top-1/2 grid h-24 w-24 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-[#e5cd99]/20 bg-[#e5cd99]/5 text-center"><span className="font-display text-lg text-[#e5cd99]">Juz<br />Amma</span></div>
        </motion.div>
      </div>
      <motion.div {...enter(.55)} className="relative z-10 border-t border-white/10 pt-6 text-[11px] text-white/40">
        <p className="nr-ar text-end text-[17px] leading-[2] text-[#e5cd99]" dir="rtl" lang="ar">﴿وَلَقَدْ يَسَّرْنَا الْقُرْآنَ لِلذِّكْرِ فَهَلْ مِن مُّدَّكِرٍ﴾</p>
        <div className="mt-3 flex items-center justify-between"><span>{t("auth.hero.footer")}</span><span>{t("auth.hero.ages")}</span></div>
        <p className="mt-1 text-[10px] text-white/35">{t("auth.hero.quote")} — {t("auth.hero.quoteRef")}</p>
      </motion.div>
    </section>

    <section className="flex min-h-screen flex-col items-center justify-center px-5 py-8 sm:px-10 lg:px-12">
      <div className="mb-6 flex w-full max-w-[450px] flex-wrap items-center justify-between gap-2">
        <Link
          href="/ahl-alquran"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#d6e0d5] bg-white px-3 py-1.5 text-xs font-semibold text-forest-900 shadow-sm transition hover:border-forest-700 hover:bg-[#f1f6f1]"
        >
          <span>{t("auth.ahlPortal")}</span>
          <ArrowUpRight size={13} />
        </Link>
        <LanguageSwitcher />
      </div>
      <motion.div {...enter(.18)} className="w-full max-w-[450px]">
        <div className="mb-10 lg:hidden"><Brand /></div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[.18em] text-forest-600">{t("auth.welcome")}</p>
        <h2 className="font-display text-[38px] tracking-[-.03em] text-forest-950">{t("auth.title")}</h2>
        <p className="mt-2 text-sm leading-6 text-[#758078]">{t("auth.subtitle")}</p>
        <form onSubmit={submit} className="mt-8 space-y-4">
          <div>
            <label className="label" htmlFor="email">{t("auth.email")}</label>
            <input id="email" className={input} type="email" autoComplete="email" dir="ltr" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </div>
          <div>
            <div className="flex items-center justify-between"><label className="label" htmlFor="password">{t("auth.password")}</label><span className="mb-1.5 text-[11px] text-[#8a948d]">{t("auth.demoPassword")}</span></div>
            <div className="relative">
              <LockKeyhole className={cn("absolute top-3.5 text-[#84948a]", isRtl ? "end-3.5" : "start-3.5")} size={17} />
              <input id="password" className={cn(input, isRtl ? "pe-11 ps-11" : "ps-11 pe-11")} type={showPassword ? "text" : "password"} autoComplete="current-password" dir="ltr" value={password} onChange={(event) => setPassword(event.target.value)} required />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className={cn("absolute top-3 rounded-md p-1 text-[#84948a] hover:bg-cream-100", isRtl ? "start-3" : "end-3")} aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
          {visibleError && <motion.p initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} role="alert" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{visibleError}</motion.p>}
          <button disabled={!!loading || restoring} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-forest-900 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(21,59,46,.18)] transition hover:bg-forest-800 disabled:opacity-60">
            {loading === "form" || restoring
              ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />{restoring ? t("auth.restoring") : t("auth.submitting")}</>
              : <>{t("auth.submit")} <ArrowRight size={17} className={cn(isRtl && "rotate-180")} /></>}
          </button>
        </form>
        <div className="my-7 flex items-center gap-3"><span className="h-px flex-1 bg-[#e3e6df]" /><span className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#98a098]">{t("auth.orDemo")}</span><span className="h-px flex-1 bg-[#e3e6df]" /></div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {demos.map((demo) => (
            <button
              key={demo.email}
              type="button"
              disabled={!!loading}
              onClick={() => { setEmail(demo.email); setPassword("demo123"); void signIn(demo.email, "demo123", demo.email); }}
              className="group rounded-xl border border-[#e2e6de] bg-white p-3 text-start transition hover:-translate-y-0.5 hover:border-[#bacbbd] hover:shadow-md disabled:opacity-50"
            >
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#edf3ed] text-forest-700">{loading === demo.email ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-forest-700/20 border-t-forest-700" /> : <demo.icon size={15} />}</span>
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-forest-950">{t(demo.role)}</span>
                  <span className="block truncate text-[10px] text-[#879189]">{t(demo.detail)}</span>
                </span>
              </div>
            </button>
          ))}
        </div>
        <p className="mt-7 text-center text-[11px] leading-5 text-[#9aa29b]">{t("auth.demoNote")}</p>
      </motion.div>
    </section>
  </main>;
}
