"use client";
import { useState } from "react";
import { PAYMENT_PROVIDERS, type PaymentProviderId } from "@/lib/payment-providers";
import { payDebtor } from "@/app/invoices/debts/actions";

export default function DebtPayForm({
  debtorId,
  redirectTo,
  defaultAmount,
}: {
  debtorId: string;
  redirectTo: string;
  defaultAmount?: string;
}) {
  const [method, setMethod] = useState<"CASH" | "DIGITAL">("CASH");
  const [provider, setProvider] = useState<PaymentProviderId>("BANK_OF_PALESTINE");

  return (
    <form action={payDebtor} className="flex flex-col gap-3">
      <input type="hidden" name="debtorId" value={debtorId} />
      <input type="hidden" name="redirectTo" value={redirectTo} />
      <input type="hidden" name="method" value={method} />
      <input type="hidden" name="provider" value={method === "DIGITAL" ? provider : ""} />

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          name="amount"
          required
          defaultValue={defaultAmount}
          inputMode="decimal"
          dir="ltr"
          placeholder="المبلغ المدفوع"
          className="min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-left text-sm text-[#1b1f3b]"
        />
        <input
          name="note"
          maxLength={120}
          placeholder="ملاحظة (اختياري)"
          className="min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm text-[#1b1f3b]"
        />
      </div>

      {/* طريقة السداد: نقدي أو تطبيق */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setMethod("CASH")}
          className={`min-h-11 rounded-xl border text-sm font-extrabold transition ${
            method === "CASH"
              ? "border-[#4d56a7] bg-[#4d56a7] text-white shadow-sm"
              : "border-[#e3e6f2] bg-white text-[#1b1f3b]"
          }`}
        >
          تم دفع نقدي
        </button>
        <button
          type="button"
          onClick={() => setMethod("DIGITAL")}
          className={`min-h-11 rounded-xl border text-sm font-extrabold transition ${
            method === "DIGITAL"
              ? "border-[#4d56a7] bg-[#4d56a7] text-white shadow-sm"
              : "border-[#e3e6f2] bg-white text-[#1b1f3b]"
          }`}
        >
          تطبيق (دفع إلكتروني)
        </button>
      </div>

      {/* خيارات التطبيقات بشعار كل بنك/محفظة */}
      {method === "DIGITAL" && (
        <div className="grid grid-cols-3 gap-2">
          {PAYMENT_PROVIDERS.map((p) => {
            const selected = provider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setProvider(p.id)}
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border p-2.5 text-center transition ${
                  selected
                    ? "border-[#4d56a7] bg-[#eef0fa] ring-2 ring-[#4d56a7]/30"
                    : "border-[#e3e6f2] bg-white hover:border-[#666dbf]"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.logo}
                  alt={p.label}
                  className="size-14 rounded-xl object-cover shadow-xs"
                />
                <span className="text-xs font-extrabold text-[#1b1f3b]">{p.label}</span>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="submit"
        className="min-h-12 rounded-xl bg-[#4d56a7] text-sm font-extrabold text-white shadow-sm transition hover:bg-[#3d4592]"
      >
        حفظ الفاتورة والسداد
      </button>
    </form>
  );
}
