"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/money";
import { addDebtAction, createDebtor } from "@/app/invoices/debts/actions";
import DebtPayForm from "./DebtPayForm";

export type DebtBookCustomer = {
  id: string;
  name: string;
  phone: string | null;
  balanceCents: number;
  entriesCount: number;
};

export default function DebtBookClient({
  customers,
  currency,
  errorMsg,
}: {
  customers: DebtBookCustomer[];
  currency: string;
  errorMsg?: string;
}) {
  const [query, setQuery] = useState("");
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [debtTarget, setDebtTarget] = useState<DebtBookCustomer | null>(null);
  const [payTarget, setPayTarget] = useState<DebtBookCustomer | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q),
    );
  }, [customers, query]);

  const totalDebt = customers.reduce(
    (sum, c) => sum + (c.balanceCents < 0 ? c.balanceCents : 0),
    0,
  );

  return (
    <div className="flex flex-col gap-3 pb-6">
      {/* زر عائم دائري في أسفل يسار الشاشة لإضافة زبون */}
      <button
        type="button"
        onClick={() => setAddCustomerOpen(true)}
        aria-label="إضافة زبون"
        className="fixed left-4 bottom-24 z-30 flex size-16 flex-col items-center justify-center gap-0.5 rounded-full bg-gradient-to-br from-[#4d56a7] to-[#38408b] text-white shadow-lg ring-4 ring-white/50 transition active:scale-95 dark:ring-[#0e1122]/80"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span className="text-[10px] font-extrabold leading-none">إضافة زبون</span>
      </button>

      {/* بطاقة إجمالي الديون */}
      <div className="rounded-2xl bg-gradient-to-l from-[#d98236] to-[#e87744] p-4 text-white shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs opacity-90">إجمالي الديون المستحقة على الزبائن</div>
            <b className="ck-num text-3xl">{formatMoney(totalDebt, currency)}</b>
          </div>
          <div className="rounded-xl bg-white/15 px-3 py-1.5 text-center">
            <div className="text-[10px] opacity-90">الزبائن</div>
            <b className="ck-num text-base">{customers.length}</b>
          </div>
        </div>
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">
          {errorMsg}
        </p>
      )}

      {/* بحث بالاسم أو الجوال */}
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث باسم الزبون أو رقم الجوال..."
        className="min-h-11 w-full rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm text-[#1b1f3b]"
      />

      {/* قائمة الزبائن */}
      {filtered.length === 0 ? (
        <div className="ck-card text-center text-sm text-[#646b8c]">
          {customers.length === 0
            ? "لا يوجد زبائن بعد. اضغط على زر «إضافة زبون» الدائري في أعلى يسار الشاشة."
            : "لا توجد نتائج مطابقة للبحث."}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filtered.map((c) => {
            const hasDebt = c.balanceCents < 0;
            return (
              <div key={c.id} className="ck-card flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/invoices/debts/${c.id}`} className="min-w-0 flex-1">
                    <b className="block truncate text-base text-[#1b1f3b]">{c.name}</b>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#646b8c]">
                      {c.phone && (
                        <span dir="ltr" className="font-semibold">
                          {c.phone}
                        </span>
                      )}
                      <span>· {c.entriesCount} فاتورة وحركة</span>
                    </div>
                  </Link>
                  <div className="text-left">
                    <b
                      className={`ck-num text-lg ${
                        hasDebt ? "text-[#c95224]" : "text-[#1c8a5f]"
                      }`}
                    >
                      {formatMoney(c.balanceCents, currency)}
                    </b>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setDebtTarget(c)}
                    className="min-h-10 rounded-xl bg-[#fff0ea] px-2 text-xs font-extrabold text-[#c95224] transition hover:opacity-90"
                  >
                    + تسجيل دين
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayTarget(c)}
                    className="min-h-10 rounded-xl bg-[#e0f5ec] px-2 text-xs font-extrabold text-[#1c8a5f] transition hover:opacity-90"
                  >
                    سداد
                  </button>
                  <Link
                    href={`/invoices/debts/${c.id}`}
                    className="grid min-h-10 place-items-center rounded-xl bg-[#eef0fa] px-2 text-xs font-extrabold text-[#3d4592] transition hover:opacity-90"
                  >
                    السجل والفواتير
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* نافذة إضافة زبون */}
      {addCustomerOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4">
          <div className="ck-card w-full max-w-md rounded-3xl p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#1b1f3b]">إضافة زبون جديد</h2>
              <button
                type="button"
                onClick={() => setAddCustomerOpen(false)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[#646b8c]"
              >
                إغلاق
              </button>
            </div>
            <form action={createDebtor} className="flex flex-col gap-3">
              <input type="hidden" name="redirectTo" value="/" />
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#646b8c]">اسم الزبون</span>
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={60}
                  autoFocus
                  placeholder="مثال: أحمد محمد"
                  className="min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm text-[#1b1f3b]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#646b8c]">رقم الجوال</span>
                <input
                  name="phone"
                  type="tel"
                  dir="ltr"
                  maxLength={30}
                  placeholder="059xxxxxxx"
                  className="min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-left text-sm text-[#1b1f3b]"
                />
              </label>
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-[#4d56a7] text-sm font-extrabold text-white"
              >
                حفظ الزبون
              </button>
            </form>
          </div>
        </div>
      )}

      {/* نافذة تسجيل دين بفاتورة */}
      {debtTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4">
          <div className="ck-card w-full max-w-md rounded-3xl p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-[#1b1f3b]">
                  تسجيل دين — {debtTarget.name}
                </h2>
                <p className="text-[11px] text-[#646b8c]">
                  سيتم رفع فاتورة رسمية باليوم والتاريخ تلقائياً
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDebtTarget(null)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[#646b8c]"
              >
                إغلاق
              </button>
            </div>
            <form action={addDebtAction} className="flex flex-col gap-3">
              <input type="hidden" name="debtorId" value={debtTarget.id} />
              <input type="hidden" name="redirectTo" value="/" />
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#646b8c]">قيمة الدين</span>
                <input
                  name="amount"
                  required
                  autoFocus
                  inputMode="decimal"
                  dir="ltr"
                  placeholder="0.00"
                  className="min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-left text-base font-bold text-[#1b1f3b]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#646b8c]">بيان / تفاصيل الدين (اختياري)</span>
                <input
                  name="note"
                  maxLength={120}
                  placeholder="مثال: بضاعة / طلب بتاريخ اليوم"
                  className="min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm text-[#1b1f3b]"
                />
              </label>
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-[#c95224] text-sm font-extrabold text-white"
              >
                تسجيل الدين ورفع الفاتورة
              </button>
            </form>
          </div>
        </div>
      )}

      {/* نافذة السداد (نقدي أو تطبيق) */}
      {payTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4">
          <div className="ck-card w-full max-w-md rounded-3xl p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-[#1b1f3b]">
                  سداد دين — {payTarget.name}
                </h2>
                <p className="text-xs text-[#646b8c]">
                  الرصيد الحالي:{" "}
                  <b className="ck-num text-[#c95224]">
                    {formatMoney(payTarget.balanceCents, currency)}
                  </b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[#646b8c]"
              >
                إغلاق
              </button>
            </div>
            <DebtPayForm
              debtorId={payTarget.id}
              redirectTo="/"
              defaultAmount={
                payTarget.balanceCents < 0
                  ? (Math.abs(payTarget.balanceCents) / 100).toString()
                  : undefined
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
