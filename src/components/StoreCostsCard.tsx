"use client";
import { useEffect, useState, useTransition } from "react";
import { formatMoney, parseMoneyToCents } from "@/lib/money";
import { newUuid } from "@/lib/uuid";
import { enqueueSyncItem, getSyncQueue, OFFLINE_EVENT } from "@/lib/offline-db";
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
  items: serverItems,
  totalCents: serverTotalCents,
  currency,
  errorMsg,
}: {
  items: StoreCostItem[];
  totalCents: number;
  currency: string;
  errorMsg?: string;
}) {
  const [title, setTitle] = useState<string>("إيجار");
  const [amount, setAmount] = useState("");
  const [localError, setLocalError] = useState("");
  const [localItems, setLocalItems] = useState<StoreCostItem[]>([]);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    const loadPending = () => {
      getSyncQueue().then((q) => {
        if (!active) return;
        const expenses: StoreCostItem[] = q
          .filter((item) => item.kind === "EXPENSE")
          .map((item) => {
            const p = item.payload as { title?: string; amountCents?: number };
            return {
              id: `local-${item.id}`,
              title: p.title ?? "تكلفة",
              amountCents: p.amountCents ?? 0,
              notes: null,
              timeLabel: "محفوظ محلياً (بانتظار المزامنة)",
            };
          });
        setLocalItems(expenses);
      });
    };
    loadPending();
    window.addEventListener(OFFLINE_EVENT, loadPending);
    return () => {
      active = false;
      window.removeEventListener(OFFLINE_EVENT, loadPending);
    };
  }, []);

  const items = [...localItems, ...serverItems];
  const totalCents = serverTotalCents + localItems.reduce((s, i) => s + i.amountCents, 0);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (navigator.onLine) return; // let normal server action run when online
    e.preventDefault();
    setLocalError("");
    const cents = parseMoneyToCents(amount);
    const trimmed = title.trim();
    if (trimmed.length < 2 || cents === null || cents <= 0) {
      setLocalError("أدخل بند التكلفة والمبلغ بشكل صحيح");
      return;
    }
    startTransition(async () => {
      const uuid = newUuid();
      const today = new Date().toISOString().slice(0, 10);
      await enqueueSyncItem({
        id: uuid,
        kind: "EXPENSE",
        label: `تكلفة محل: ${trimmed} · ${formatMoney(cents, currency)}`,
        payload: {
          clientUuid: uuid,
          title: trimmed,
          amountCents: cents,
          date: today,
        },
        createdAt: Date.now(),
      });
      setLocalItems((prev) => [
        {
          id: `local-${uuid}`,
          title: trimmed,
          amountCents: cents,
          notes: null,
          timeLabel: "محفوظ محلياً (بانتظار المزامنة)",
        },
        ...prev,
      ]);
      setAmount("");
    });
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="rounded-2xl bg-gradient-to-l from-[#0b888f] to-[#04c297] p-4 text-white shadow-sm">
        <div className="text-xs opacity-90">تكلفة المحل (الإيجارات، الكهرباء، العمال)</div>
        <b className="ck-num text-3xl">{formatMoney(totalCents, currency)}</b>
      </div>

      {(errorMsg || localError) && (
        <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">
          {localError || errorMsg}
        </p>
      )}

      <form action={addStoreCostAction} onSubmit={handleSubmit} className="ck-card flex flex-col gap-2.5">
        <b className="text-sm text-[#0b2a2e]">إضافة تكلفة محل</b>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setTitle(p)}
              className={`min-h-9 rounded-full border px-3.5 text-xs font-bold transition ${
                title === p
                  ? "border-[#0b888f] bg-[#0b888f] text-white"
                  : "border-[#d7ece7] bg-white text-[#0b2a2e]"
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
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm"
          />
          <input
            name="amount"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            dir="ltr"
            placeholder="المبلغ"
            className="min-h-11 w-28 rounded-xl border border-[#d7ece7] bg-white px-3 text-left text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-xl bg-[#0b888f] text-sm font-bold text-white disabled:opacity-50"
        >
          {pending ? "جارٍ الحفظ..." : "حفظ التكلفة"}
        </button>
      </form>

      {items.length > 0 && (
        <div className="ck-card flex flex-col gap-2">
          <b className="text-xs text-[#547276]">تفاصيل تكاليف المحل ({items.length})</b>
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between border-b border-[#f2fbf8] pb-1.5 last:border-0 last:pb-0"
            >
              <div>
                <b className="text-sm text-[#0b2a2e]">{item.title}</b>
                <span className="mr-2 text-xs text-[#547276]">{item.timeLabel}</span>
              </div>
              <b className="ck-num text-sm text-[#c95224]">{formatMoney(item.amountCents, currency)}</b>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
