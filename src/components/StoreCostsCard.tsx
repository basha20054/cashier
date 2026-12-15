"use client";
import { useState } from "react";
import { formatMoney } from "@/lib/money";
import { addStoreCostAction } from "@/app/invoices/debts/actions";

export type StoreCostItem = {
  id: string;
  title: string;
  amountCents: number;
  notes: string | null;
  timeLabel: string;
};

const PRESETS = ["إيجار", "كهرباء", "عمال"] as const;

export default function StoreCostsCard({
  items,
  totalCents,
  currency,
  errorMsg,
}: {
  items: StoreCostItem[];
  totalCents: number;
  currency: string;
  errorMsg?: string;
}) {
  const [title, setTitle] = useState<string>("إيجار");

  return (
    <section className="flex flex-col gap-3">
      <div className="rounded-2xl bg-gradient-to-l from-[#4d56a7] to-[#666dbf] p-4 text-white shadow-sm">
        <div className="text-xs opacity-90">تكلفة المحل (الإيجارات، الكهرباء، العمال)</div>
        <b className="ck-num text-3xl">{formatMoney(totalCents, currency)}</b>
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">
          {errorMsg}
        </p>
      )}

      <form action={addStoreCostAction} className="ck-card flex flex-col gap-2.5">
        <b className="text-sm text-[#1b1f3b]">إضافة تكلفة محل</b>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setTitle(p)}
              className={`min-h-9 rounded-full border px-3.5 text-xs font-bold transition ${
                title === p
                  ? "border-[#4d56a7] bg-[#4d56a7] text-white"
                  : "border-[#e3e6f2] bg-white text-[#1b1f3b]"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            name="title"
            required
            minLength={2}
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="البند (إيجار / كهرباء / عمال)"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm"
          />
          <input
            name="amount"
            required
            inputMode="decimal"
            dir="ltr"
            placeholder="المبلغ"
            className="min-h-11 w-28 rounded-xl border border-[#e3e6f2] bg-white px-3 text-left text-sm"
          />
        </div>
        <button
          type="submit"
          className="min-h-11 rounded-xl bg-[#4d56a7] text-sm font-bold text-white"
        >
          حفظ التكلفة
        </button>
      </form>

      {items.length > 0 && (
        <div className="ck-card flex flex-col gap-2">
          <b className="text-xs text-[#646b8c]">تفاصيل تكاليف المحل ({items.length})</b>
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between border-b border-[#f5f6fb] pb-1.5 last:border-0 last:pb-0"
            >
              <div>
                <b className="text-sm text-[#1b1f3b]">{item.title}</b>
                <span className="mr-2 text-xs text-[#646b8c]">{item.timeLabel}</span>
              </div>
              <b className="ck-num text-sm text-[#c95224]">{formatMoney(item.amountCents, currency)}</b>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
