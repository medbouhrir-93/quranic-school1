"use client";

import { ArrowDownLeft, ArrowUpRight, Coins, TrendingUp } from "lucide-react";

type FinancialKpi = {
  label: string;
  amount: number;
  note?: string;
  kind: "received" | "outstanding" | "expense" | "net";
};

const appearance = {
  received: { Icon: ArrowDownLeft, tone: "bg-[#e7f0e4] text-forest-700" },
  outstanding: { Icon: Coins, tone: "bg-[#f7edda] text-[#a57831]" },
  expense: { Icon: ArrowUpRight, tone: "bg-[#f4e8e4] text-[#a45e4c]" },
  net: { Icon: TrendingUp, tone: "bg-[#e8edf2] text-[#4f7186]" },
};

export function FinanceKpiGrid({ items, formatAmount }: {
  items: FinancialKpi[];
  formatAmount: (amount: number) => string;
}) {
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {items.map((item) => {
      const { Icon, tone } = appearance[item.kind];
      return <div key={item.label} className="card p-5">
        <div className="flex items-start justify-between gap-3">
          <div><p className="text-[10px] text-[#879189]">{item.label}</p><p className="mt-2 font-display text-[27px]" dir="ltr">{formatAmount(item.amount)}</p></div>
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}><Icon size={17}/></span>
        </div>
        {item.note && <p className="mt-2 text-[9px] text-[#9aa29b]">{item.note}</p>}
      </div>;
    })}
  </div>;
}
