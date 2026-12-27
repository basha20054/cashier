"use client";
import { useState } from "react";
import CreditWarning from "@/components/CreditWarning";
import { confirmOverLimit } from "@/lib/debtor";
import { parseMoneyToCents } from "@/lib/money";
import { addDebtAction } from "../actions";

const field = "min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm";

export default function AddDebtForm({ debtorId, name, left, currency }: { debtorId: string; name: string; left: number | null; currency: string }) {
  const [amount, setAmount] = useState("");
  const cents = parseMoneyToCents(amount);
  return (
    <form
      action={addDebtAction}
      onSubmit={(e) => {
        if (!confirmOverLimit(name, left, cents, currency)) e.preventDefault();
      }}
      className="ck-card flex flex-col gap-2"
    >
      <b className="text-sm text-[#0b2a2e]">+ تسجيل دين جديد (يرفع بفاتورة)</b>
      <input type="hidden" name="debtorId" value={debtorId} />
      <input type="hidden" name="redirectTo" value={`/invoices/debts/${debtorId}`} />
      <div className="flex gap-2">
        <input
          name="amount"
          required
          inputMode="decimal"
          dir="ltr"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="قيمة الدين"
          className={`${field} min-w-0 flex-1 text-left`}
        />
        <input name="note" maxLength={120} placeholder="بيان / تفاصيل (اختياري)" className={`${field} min-w-0 flex-1`} />
      </div>
      <CreditWarning left={left} amountCents={cents} currency={currency} />
      <button className="min-h-11 rounded-xl bg-[#c95224] text-sm font-bold text-white">تسجيل الدين ورفع الفاتورة</button>
    </form>
  );
}
