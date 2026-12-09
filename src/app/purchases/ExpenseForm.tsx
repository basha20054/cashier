"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { parseMoneyToCents } from "@/lib/money";
import { newUuid } from "@/lib/uuid";
import { enqueueSyncItem } from "@/lib/offline-db";

const field = "min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm";

export default function ExpenseForm({ today }: { today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [uuid, setUuid] = useState(() => newUuid());
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      setError("");
      setSavedMsg("");
      const cents = parseMoneyToCents(amount);
      if (!title.trim() || cents === null || cents <= 0) {
        setError("تحقق من البند والمبلغ");
        return;
      }

      const payload = {
        clientUuid: uuid,
        title: title.trim(),
        amountCents: cents,
        date,
        notes: notes.trim(),
      };

      const saveOffline = async () => {
        await enqueueSyncItem({
          id: uuid,
          kind: "EXPENSE",
          label: `مصروف · ${payload.title}`,
          payload,
          createdAt: Date.now(),
        });
        setSavedMsg("تم حفظ المصروف محلياً — ستتم المزامنة عند عودة الإنترنت ✓");
        setUuid(newUuid());
        setTitle("");
        setAmount("");
        setNotes("");
      };

      if (!navigator.onLine) {
        await saveOffline();
        return;
      }

      try {
        const res = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: uuid, kind: "EXPENSE", payload }),
        });
        const json = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !json.ok) {
          setError(json.error ?? "تعذّر حفظ المصروف");
          return;
        }
        setSavedMsg("تم حفظ المصروف");
        setUuid(newUuid());
        setTitle("");
        setAmount("");
        setNotes("");
        router.refresh();
      } catch {
        await saveOffline();
      }
    });
  };

  return (
    <form onSubmit={submit} className="ck-card flex flex-col gap-2">
      <b className="text-sm">مصروف تشغيلي (إيجار، رواتب، كهرباء...)</b>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
        maxLength={80}
        placeholder="البند"
        className={field}
      />
      <div className="flex gap-2">
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
          inputMode="decimal"
          dir="ltr"
          placeholder="المبلغ ₪"
          className={`${field} min-w-0 flex-1 text-left`}
        />
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          dir="ltr"
          aria-label="التاريخ"
          className={`${field} min-w-0 flex-1`}
        />
      </div>
      <input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        maxLength={300}
        placeholder="ملاحظات (اختياري)"
        className={field}
      />
      {error && <p role="alert" className="rounded-xl bg-[#fdeaea] p-2.5 text-xs font-bold text-[#d64545]">{error}</p>}
      {savedMsg && <p role="status" className="rounded-xl bg-[#eef0fa] p-2.5 text-xs font-bold text-[#4d56a7]">{savedMsg}</p>}
      <button disabled={pending} className="min-h-11 rounded-xl bg-[#38408b] text-sm font-bold text-white disabled:opacity-60">
        {pending ? "جارٍ الحفظ..." : "حفظ المصروف"}
      </button>
    </form>
  );
}
