"use client";

import { useRouter } from "next/navigation";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, BookOpen, Eye, EyeOff, GraduationCap, LoaderCircle, ShieldCheck } from "lucide-react";
import { AQ_LANGS, aqt } from "@/lib/ahl-alquran/i18n";
import type { AqLang } from "@/lib/ahl-alquran/types";
import { cn } from "@/lib/utils";
import { AqBrandMark } from "./modals";

const DEMO_ACCOUNTS = [
  { email: "admin@ahlalquran.org", roleKey: "role.admin", descKey: "login.demoAdmin", icon: ShieldCheck },
  { email: "ahmed@ahlalquran.org", roleKey: "role.teacher", descKey: "login.demoTeacher1", icon: GraduationCap },
  { email: "maryam@ahlalquran.org", roleKey: "role.teacher", descKey: "login.demoTeacher2", icon: GraduationCap },
  { email: "student@ahlalquran.org", roleKey: "role.student", descKey: "login.demoStudent", icon: BookOpen },
] as const;

export function AqLogin() {
  const router = useRouter();
  const [lang, setLang] = useState<AqLang>("ar");
  const [email, setEmail] = useState("admin@ahlalquran.org");
  const [password, setPassword] = useState("demo123");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState("");

  const isRtl = lang === "ar";
  const t = (k: string) => aqt(lang, k);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl ? "rtl" : "ltr";
    document.body.classList.toggle("lang-ar", isRtl);
  }, [lang, isRtl]);

  async function signIn(targetEmail: string, targetPw: string, key = "form") {
    setLoading(key);
    setError("");
    try {
      const res = await fetch("/api/ahl-alquran/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", email: targetEmail, password: targetPw }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.user) {
        setError(t("login.invalid"));
        setLoading(null);
        return;
      }
      router.push("/ahl-alquran");
      router.refresh();
    } catch {
      setError(t("login.invalid"));
      setLoading(null);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void signIn(email, password);
  }

  return (
    <main
      dir={isRtl ? "rtl" : "ltr"}
      className={cn("grid min-h-screen bg-[#f6f5ef] lg:grid-cols-[1.08fr_.92fr]", isRtl && "lang-ar")}
    >
      {/* Left / Start Hero Panel */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#11352a] p-12 text-white lg:flex xl:p-16">
        <div className="absolute -end-32 -top-32 h-96 w-96 rounded-full bg-[#2b624d]/30 blur-3xl" />
        <div className="absolute -bottom-32 -start-32 h-96 w-96 rounded-full bg-[#b88b44]/15 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3.5">
          <AqBrandMark light />
          <div>
            <p className="font-display text-2xl font-semibold leading-none">{t("brand.name")}</p>
            <p className="mt-1 text-xs text-[#e7d3a0]/80">{t("brand.subtitle")}</p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl">
          <p className="text-xs font-bold tracking-wide text-[#e7d3a0]">{t("login.kicker")}</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.2] xl:text-5xl">
            {t("login.heroTitle")}
          </h1>
          <p className="mt-5 text-sm leading-7 text-white/70">{t("login.heroBody")}</p>

          <div className="mt-8 grid grid-cols-2 gap-3 text-xs">
            {[
              { name: "الحلقة الأولى", meta: "السبت والثلاثاء · 10:00" },
              { name: "الحلقة الثانية", meta: "الأحد والأربعاء · 6:30" },
              { name: "الحلقة الثالثة", meta: "الإثنين والخميس · 8:00" },
              { name: "الحلقة الرابعة", meta: "الجمعة · 9:00" },
            ].map((sample) => (
              <div key={sample.name} className="rounded-xl border border-white/10 bg-white/[.05] px-4 py-3">
                <p className="font-display text-base font-semibold text-[#f3e3bb]">{sample.name}</p>
                <p className="mt-1 text-[11px] text-white/60">{sample.meta}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-5 text-xs text-white/55">
          <span>{t("login.separateNote")}</span>
          <Link href="/login" className="inline-flex items-center gap-1 font-semibold text-[#e7d3a0] hover:underline">
            {t("switch.otrojah")} <ArrowUpRight size={13} />
          </Link>
        </div>
      </section>

      {/* Form Panel */}
      <section className="flex min-h-screen flex-col items-center justify-center px-5 py-8 sm:px-10">
        <div className="mb-6 flex w-full max-w-[440px] items-center justify-between gap-2">
          <div className="inline-flex overflow-hidden rounded-xl border border-[#dce3da] bg-white p-0.5">
            {AQ_LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLang(l.code)}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-[11px] font-semibold transition",
                  lang === l.code ? "bg-[#11352a] text-white" : "text-[#637268] hover:bg-[#f1f4ef]",
                )}
              >
                {l.short}
              </button>
            ))}
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-1 rounded-xl border border-[#dce3da] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#11352a] hover:bg-[#f1f4ef]"
          >
            {t("switch.otrojah")} <ArrowUpRight size={12} />
          </Link>
        </div>

        <div className="w-full max-w-[440px]">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <AqBrandMark />
            <div>
              <p className="font-display text-xl font-semibold text-[#11352a]">{t("brand.name")}</p>
              <p className="text-[11px] text-[#707e74]">{t("brand.subtitle")}</p>
            </div>
          </div>

          <h2 className="font-display text-3xl font-semibold text-[#11352a]">{t("login.welcome")}</h2>
          <p className="mt-2 text-xs leading-6 text-[#6e7b72]">{t("login.subtitle")}</p>

          <form onSubmit={onSubmit} className="mt-7 space-y-4">
            <div>
              <label className="label" htmlFor="aq-email">{t("login.email")}</label>
              <input
                id="aq-email"
                type="email"
                dir="ltr"
                className="input h-11"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="label" htmlFor="aq-password">{t("login.password")}</label>
                <span className="mb-1.5 text-[11px] text-[#838f86]">{t("login.demoHint")}</span>
              </div>
              <div className="relative">
                <input
                  id="aq-password"
                  type={showPw ? "text" : "password"}
                  dir="ltr"
                  className="input h-11 pe-11"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute end-3 top-2.5 rounded-md p-1 text-[#7f8c83] hover:bg-[#f1f4ef]"
                >
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={!!loading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#11352a] text-sm font-semibold text-white shadow-md transition hover:bg-[#194a3b] disabled:opacity-60"
            >
              {loading === "form" ? (
                <>
                  <LoaderCircle size={16} className="animate-spin" />
                  {t("login.submitting")}
                </>
              ) : (
                <>
                  {t("login.submit")}
                  <ArrowLeft size={16} className={cn(!isRtl && "rotate-180")} />
                </>
              )}
            </button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <span className="h-px flex-1 bg-[#e1e6de]" />
            <span className="text-[11px] font-semibold text-[#87938a]">{t("login.orDemo")}</span>
            <span className="h-px flex-1 bg-[#e1e6de]" />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {DEMO_ACCOUNTS.map((demo) => (
              <button
                key={demo.email}
                type="button"
                disabled={!!loading}
                onClick={() => {
                  setEmail(demo.email);
                  setPassword("demo123");
                  void signIn(demo.email, "demo123", demo.email);
                }}
                className="flex items-center gap-2.5 rounded-xl border border-[#dfe5dd] bg-white p-3 text-start transition hover:-translate-y-0.5 hover:border-[#b8c8ba] hover:shadow-sm disabled:opacity-50"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#eaf1ea] text-[#11352a]">
                  {loading === demo.email ? <LoaderCircle size={14} className="animate-spin" /> : <demo.icon size={15} />}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-[#11352a]">{t(demo.roleKey)}</span>
                  <span className="block truncate text-[10px] text-[#7c887f]">{t(demo.descKey)}</span>
                </span>
              </button>
            ))}
          </div>

          <p className="mt-6 text-center text-[11px] text-[#87938a]">{t("login.separateNote")}</p>
        </div>
      </section>
    </main>
  );
}
