"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { parseMoneyToCents, formatMoney } from "@/lib/money";
import { newUuid } from "@/lib/uuid";
import { enqueueSyncItem } from "@/lib/offline-db";
import { createPurchase } from "./actions";

type Row = { key: number; name: string; qty: string; unitCost: string; productId: string };
const field = "min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm";
const blank = (key: number): Row => ({ key, name: "", qty: "1", unitCost: "", productId: "" });

export default function PurchaseForm({
  suppliers,
  products,
  today,
  currency = "ILS",
}: {
  suppliers: string[];
  products: { id: string; name: string }[];
  today: string;
  currency?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [uuid, setUuid] = useState(() => newUuid()); // same id on a retry: a double tap stores the purchase once
  const [supplier, setSupplier] = useState("");
  const [method, setMethod] = useState<"CASH" | "DIGITAL">("CASH");
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  const [rows, setRows] = useState<Row[]>([blank(1)]);
  const [next, setNext] = useState(2);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  const total = rows.reduce((s, r) => {
    const unit = parseMoneyToCents(r.unitCost);
    const qty = Number(r.qty.replace(",", "."));
    return unit !== null && qty > 0 ? s + Math.round(qty * unit) : s;
  }, 0);
  const set = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const parsedPaid = paidAmount.trim() === "" ? total : (parseMoneyToCents(paidAmount) ?? 0);
  const remaining = Math.max(0, total - parsedPaid);

  const submit = () =>
    startTransition(async () => {
      setError(""); setSavedMsg("");
      const payload = {
        clientUuid: uuid, supplier, method, date, notes, paidAmount,
        items: rows.map((x) => ({ name: x.name, qty: Number(x.qty.replace(",", ".")), unitCost: x.unitCost, productId: x.productId || null })),
      };

      const saveOffline = async () => {
        if (!payload.items.every((i) => i.name.trim() && Number.isFinite(i.qty) && i.qty > 0 && parseMoneyToCents(i.unitCost) !== null)) {
          setError("تحقق من البيانات: لكل مادة اسم وكمية وسعر صالح");
          return;
        }
        await enqueueSyncItem({
          id: uuid,
          kind: "PURCHASE",
          label: `مشتريات · ${formatMoney(total, currency)}`,
          payload,
          createdAt: Date.now(),
        });
        setSavedMsg("تم حفظ المشتريات محلياً — ستتم المزامنة عند عودة الإنترنت ✓");
        setUuid(newUuid()); setSupplier(""); setNotes(""); setPaidAmount(""); setRows([blank(next)]); setNext(next + 1);
      };

      if (!navigator.onLine) {
        await saveOffline();
        return;
      }

      try {
        const r = await createPurchase(payload);
        if (r.error) { setError(r.error); return; }
        setSavedMsg("تم حفظ فاتورة المشتريات");
        setUuid(newUuid()); setSupplier(""); setNotes(""); setPaidAmount(""); setRows([blank(next)]); setNext(next + 1);
        router.refresh();
      } catch {
        await saveOffline();
      }
    });

  return (
    <div className="ck-card flex flex-col gap-3">
      <b className="text-sm">فاتورة مشتريات جديدة</b>
      <input value={supplier} onChange={(e) => setSupplier(e.target.value)} list="suppliers" placeholder="اسم المورد (اختياري)" className={field} />
      <datalist id="suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
      <div className="flex gap-2">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} dir="ltr" aria-label="تاريخ الشراء" className={`${field} min-w-0 flex-1`} />
        <select value={method} onChange={(e) => setMethod(e.target.value as "CASH" | "DIGITAL")} aria-label="طريقة الدفع" className={`${field} min-w-0 flex-1`}>
          <option value="CASH">نقدي</option>
          <option value="DIGITAL">إلكتروني</option>
        </select>
      </div>
      {rows.map((r) => (
        <div key={r.key} className="flex flex-col gap-2 rounded-xl border border-[#d7ece7] bg-[#f2fbf8]/60 p-2">
          <input value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} placeholder="المادة (بندورة، قهوة، سكر، أكواب...)" className={field} />
          <div className="flex gap-2">
            <input value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value })} inputMode="decimal" dir="ltr" placeholder="الكمية" aria-label="الكمية" className={`${field} min-w-0 flex-1 text-left`} />
            <input value={r.unitCost} onChange={(e) => set(r.key, { unitCost: e.target.value })} inputMode="decimal" dir="ltr" placeholder="سعر الوحدة ₪" aria-label="سعر الوحدة" className={`${field} min-w-0 flex-1 text-left`} />
          </div>
          {products.length > 0 && (
            <select value={r.productId} onChange={(e) => { const p = products.find((x) => x.id === e.target.value); set(r.key, { productId: e.target.value, name: r.name || p?.name || "" }); }} aria-label="ربط بصنف في المخزون" className={field}>
              <option value="">بدون ربط بالمخزون</option>
              {products.map((p) => <option key={p.id} value={p.id}>مخزون: {p.name}</option>)}
            </select>
          )}
          {rows.length > 1 && <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="min-h-10 rounded-xl border border-[#f5c6cf] bg-[#fde8ec] text-xs font-bold text-[#c0334d]">حذف المادة</button>}
        </div>
      ))}
      <button type="button" onClick={() => { setRows((rs) => [...rs, blank(next)]); setNext(next + 1); }} className="min-h-11 rounded-xl border border-dashed border-[#0b888f] text-sm font-bold text-[#0b888f]">+ مادة أخرى</button>
      <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات (اختياري)" className={field} />
      <div className="flex items-center justify-between text-lg"><b>الإجمالي</b><b className="ck-num text-[#0b888f]">{formatMoney(total, currency)}</b></div>
      <div className="flex flex-col gap-1.5 rounded-xl border border-[#d7ece7] bg-[#f2fbf8]/70 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-bold text-[#0b2a2e]" htmlFor="purchase-paid">الدفعة الأولى (اتركه فارغاً للدفع الكامل)</label>
          <input
            id="purchase-paid"
            value={paidAmount}
            onChange={(e) => setPaidAmount(e.target.value)}
            inputMode="decimal"
            dir="ltr"
            placeholder={total > 0 ? (total / 100).toFixed(2) : "0.00"}
            className={`${field} w-32 text-left`}
          />
        </div>
        {total > 0 && (
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-[#547276]">المتبقي للمورد</span>
            <span className={`ck-num ${remaining > 0 ? "text-[#c95224]" : "text-[#1c8a5f]"}`}>
              {remaining > 0 ? formatMoney(remaining, currency) : "مدفوعة بالكامل"}
            </span>
          </div>
        )}
      </div>
      {error && <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-sm font-bold text-[#d64545]">{error}</p>}
      {savedMsg && <p role="status" className="rounded-xl bg-[#e8faf5] p-3 text-sm font-bold text-[#0b888f]">{savedMsg}</p>}
      <button type="button" disabled={pending} onClick={submit} className="min-h-11 rounded-xl bg-[#0b888f] text-sm font-bold text-white disabled:opacity-60">{pending ? "جارٍ الحفظ..." : "حفظ المشتريات"}</button>
    </div>
  );
}
