"use client";

import { useI18n } from "@/i18n/provider";
import { cn } from "@/lib/utils";

/** The school mark and name. The mark is the same in every language; the name follows the interface language. */
export function Brand({ light = false, compact = false, className }: { light?: boolean; compact?: boolean; className?: string }) {
  const { t, isRtl } = useI18n();
  return (
    <div className={cn("flex items-center gap-3", isRtl && "flex-row-reverse", className)}>
      <span className={cn("relative grid h-10 w-10 shrink-0 place-items-center rounded-[13px]", light ? "bg-[#e8d6aa] text-forest-950" : "bg-forest-900 text-[#f1dfb2]")}>
        <svg width="25" height="25" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <path d="M14 2.5 17.3 8 23.5 7.4 22 13.4 26 17.5 20.4 19.4 19.4 25.5 14 22.7 8.6 25.5 7.6 19.4 2 17.5 6 13.4 4.5 7.4 10.7 8 14 2.5Z" stroke="currentColor" strokeWidth="1.2" />
          <path d="M9 11.2c2.1-.6 3.8-.1 5 1.1 1.2-1.2 2.9-1.7 5-1.1v7.3c-2.1-.5-3.8 0-5 1.2-1.2-1.2-2.9-1.7-5-1.2v-7.3Z" fill="currentColor" />
          <path d="M14 12.4v7.2" stroke={light ? "#e8d6aa" : "#153b2e"} strokeWidth=".8" />
        </svg>
      </span>
      {!compact && (
        <span className={cn("min-w-0", isRtl ? "text-end" : "text-start")}>
          <span className={cn("block font-display text-[22px] leading-none tracking-[-.02em]", light ? "text-white" : "text-forest-950")}>{t("brand.name")}</span>
          <span className={cn("mt-1 block text-[9px] font-semibold uppercase tracking-[.19em]", light ? "text-white/50" : "text-forest-700/60")}>{t("brand.subtitle")}</span>
        </span>
      )}
    </div>
  );
}
