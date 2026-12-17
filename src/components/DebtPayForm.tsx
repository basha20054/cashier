"use client";
import { useState, useTransition } from "react";
import { formatMoney, parseMoneyToCents } from "@/lib/money";
import { newUuid } from "@/lib/uuid";
import { enqueueSyncItem, saveOfflineInvoice } from "@/lib/offline-db";
import { getPaymentProvider, PAYMENT_PROVIDERS, type PaymentProviderId } from "@/lib/payment-providers";
import { payDebtor } from "@/app/invoices/debts/actions";

export default function DebtPayForm({
  debtorId,
  debtorName = "زبون",
  branchName = "دفتر الديون",
  cashierName = "المسؤول",
  redirectTo,
  defaultAmount,
  onOfflineSaved,
}: {
  debtorId: string;
  debtorName?: string;
  branchName?: string;
  cashierName?: string;
  redirectTo: string;
  defaultAmount?: string;
  onOfflineSaved?: (amountCents: number) => void;
}) {
  const [method, setMethod] = useState<"CASH" | "DIGITAL">("CASH");
  const [provider, setProvider] = useState<PaymentProviderId>("BANK_OF_PALESTINE");
  const [amount, setAmount] = useState(defaultAmount ?? "");
  const [note, setNote] = useState("");
  const [localError, setLocalError] = useState("");
  const [localSuccess, setLocalSuccess] = useState("");
  const [pending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (navigator.onLine && !debtorId.startsWith("local-")) return;
    e.preventDefault();
    setLocalError("");
    setLocalSuccess("");
    const cents = parseMoneyToCents(amount);
    if (cents === null || cents <= 0) {
      setLocalError("أدخل مبلغاً صالحاً");
      return;
    }
    startTransition(async () => {
      const uuid = newUuid();
      const provObj = method === "DIGITAL" ? getPaymentProvider(provider) : null;
      const label = note.trim() || (provObj ? `سداد دين - ${provObj.label}` : "سداد دين نقدي");
      await saveOfflineInvoice({
        uuid,
        branchName,
        cashierName,
        tableName: `سداد - ${debtorName}`,
        method,
        provider: provObj?.id,
        totalCents: cents,
        createdAt: new Date().toISOString(),
        items: [{ name: label, qty: 1, unitPriceCents: cents }],
      });
      await enqueueSyncItem({
        id: uuid,
        kind: "DEBT_PAY",
        label: `سداد ${debtorName} · ${formatMoney(cents)}`,
        payload: {
          clientUuid: uuid,
          debtorId,
          debtorName,
          amountCents: cents,
          method,
          provider: provObj?.id,
          note: label,
        },
        createdAt: Date.now(),
      });
      setAmount("");
      setNote("");
      setLocalSuccess("تم حفظ السداد والفاتورة محلياً ✓");
      onOfflineSaved?.(cents);
    });
  };

  return (
    <form action={payDebtor} onSubmit={handleSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="debtorId" value={debtorId} />
      <input type="hidden" name="redirectTo" value={redirectTo} />
      <input type="hidden" name="method" value={method} />
      <input type="hidden" name="provider" value={method === "DIGITAL" ? provider : ""} />

      {localError && (
        <p role="alert" className="rounded-xl bg-[#fdeaea] p-2.5 text-xs font-bold text-[#d64545]">
          {localError}
        </p>
      )}
      {localSuccess && (
        <p role="status" className="rounded-xl border border-[#c4e2d0] bg-[#e0f5ec] p-2.5 text-xs font-bold text-[#1c8a5f]">
          {localSuccess}
        </p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          name="amount"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          dir="ltr"
          placeholder="المبلغ المدفوع"
          className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-left text-sm text-[#0b2a2e]"
        />
        <input
          name="note"
          maxLength={120}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="ملاحظة (اختياري)"
          className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm text-[#0b2a2e]"
        />
      </div>

      {/* طريقة السداد: نقدي أو تطبيق */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setMethod("CASH")}
          className={`min-h-11 rounded-xl border text-sm font-extrabold transition ${
            method === "CASH"
              ? "border-[#0b888f] bg-[#0b888f] text-white shadow-sm"
              : "border-[#d7ece7] bg-white text-[#0b2a2e]"
          }`}
        >
          تم دفع نقدي
        </button>
        <button
          type="button"
          onClick={() => setMethod("DIGITAL")}
          className={`min-h-11 rounded-xl border text-sm font-extrabold transition ${
            method === "DIGITAL"
              ? "border-[#0b888f] bg-[#0b888f] text-white shadow-sm"
              : "border-[#d7ece7] bg-white text-[#0b2a2e]"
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
                    ? "border-[#0b888f] bg-[#e8faf5] ring-2 ring-[#0b888f]/30"
                    : "border-[#d7ece7] bg-white hover:border-[#04c297]"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.logo}
                  alt={p.label}
                  className="size-14 rounded-xl object-cover shadow-xs"
                />
                <span className="text-xs font-extrabold text-[#0b2a2e]">{p.label}</span>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="submit"
        disabled={pending}
        className="min-h-12 rounded-xl bg-[#0b888f] text-sm font-extrabold text-white shadow-sm transition hover:bg-[#0a6c78] disabled:opacity-50"
      >
        {pending ? "جارٍ الحفظ..." : "حفظ الفاتورة والسداد"}
      </button>
    </form>
  );
}
