"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatMoney } from "@/lib/money";
import { formatQty } from "@/lib/business";
import { newUuid } from "@/lib/uuid";
import { withNetworkTimeout } from "@/lib/net";
import {
  enqueueSyncItem,
  getOfflineCache,
  removeSyncItem,
  saveOfflineInvoice,
  setOfflineCache,
} from "@/lib/offline-db";
import BankProviderPicker from "@/components/BankProviderPicker";
import CreditWarning from "@/components/CreditWarning";
import { confirmOverLimit } from "@/lib/debtor";
import type { PaymentProviderId } from "@/lib/payment-providers";
import { addItem, payOrder, requestBill, setItemQty } from "../actions";

type Item = { id: string; productId: string; name: string; qty: number; unitPriceCents: number };
type Category = { id: string; name: string; products: { id: string; name: string; priceCents: number; imageUrl?: string | null }[] };
type Method = "CASH" | "DIGITAL" | "DEBT";

export default function OrderScreen(props: {
  table: { id: string; name: string; status: string };
  branchName: string;
  cashierName: string;
  debtors?: { id: string; name: string; creditLeftCents: number | null }[];
  orderId: string | null;
  items: Item[];
  categories: Category[];
}) {
  const { table, branchName, cashierName, debtors = [], orderId, items: serverItems, categories } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [activeCat, setActiveCat] = useState(categories[0]?.id ?? "");
  const [items, setItems] = useState<Item[]>(serverItems);
  const [tableStatus, setTableStatus] = useState(table.status);
  const [offlineMode, setOfflineMode] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<Method | null>(null);
  const [provider, setProvider] = useState<PaymentProviderId>("BANK_OF_PALESTINE");
  const [debtorId, setDebtorId] = useState(debtors[0]?.id ?? "");
  const payId = useRef<string | null>(null);

  const draftKey = `table_order_${table.id}`;
  const saveQueueId = `table-save-${table.id}`;

  // Keep local state in sync with server props when online and no offline draft exists
  useEffect(() => {
    let active = true;
    getOfflineCache<{ items: Item[]; status: string }>(draftKey).then((draft) => {
      if (!active) return;
      if (draft) {
        setItems(draft.items);
        setTableStatus(draft.status);
        setOfflineMode(true);
      } else {
        setItems(serverItems);
        setTableStatus(table.status);
        setOfflineMode(false);
      }
    });
    return () => {
      active = false;
    };
  }, [draftKey, serverItems, table.status]);

  const total = items.reduce((s, i) => s + Math.round(i.qty * i.unitPriceCents), 0);
  const cat = categories.find((c) => c.id === activeCat) ?? categories[0];

  const persistOfflineDraft = async (nextItems: Item[], nextStatus: string) => {
    setItems(nextItems);
    setTableStatus(nextStatus);
    setOfflineMode(true);
    await setOfflineCache(draftKey, { items: nextItems, status: nextStatus });
    await enqueueSyncItem({
      id: saveQueueId,
      kind: "TABLE_ORDER_SAVE",
      label: `حفظ طلب ${table.name}`,
      payload: {
        tableId: table.id,
        status: nextStatus === "AWAITING_PAYMENT" ? "AWAITING_PAYMENT" : "OCCUPIED",
        items: nextItems.filter((i) => i.productId).map((i) => ({ productId: i.productId, qty: i.qty })),
      },
    });
  };

  const handleAddProduct = (p: { id: string; name: string; priceCents: number }) =>
    startTransition(async () => {
      setError("");
      setConfirm(null);
      const applyLocal = async () => {
        const idx = items.findIndex((i) => i.productId === p.id);
        const nextItems =
          idx >= 0
            ? items.map((i, k) => (k === idx ? { ...i, qty: i.qty + 1 } : i))
            : [...items, { id: `local-${p.id}`, productId: p.id, name: p.name, qty: 1, unitPriceCents: p.priceCents }];
        await persistOfflineDraft(nextItems, "OCCUPIED");
      };

      if (!navigator.onLine || offlineMode) {
        await applyLocal();
        return;
      }

      try {
        const r = await addItem(table.id, p.id);
        if (r.error) setError(r.error);
      } catch {
        await applyLocal();
      }
    });

  const handleSetQty = (item: Item, nextQty: number) =>
    startTransition(async () => {
      setError("");
      setConfirm(null);
      const applyLocal = async () => {
        const nextItems =
          nextQty <= 0
            ? items.filter((i) => i.id !== item.id && i.productId !== item.productId)
            : items.map((i) => (i.id === item.id ? { ...i, qty: nextQty } : i));
        await persistOfflineDraft(nextItems, nextItems.length === 0 ? "AVAILABLE" : tableStatus);
      };

      if (!navigator.onLine || offlineMode || item.id.startsWith("local-")) {
        await applyLocal();
        return;
      }

      try {
        const r = await setItemQty(item.id, nextQty);
        if (r.error) setError(r.error);
      } catch {
        await applyLocal();
      }
    });

  const handleRequestBill = () =>
    startTransition(async () => {
      setError("");
      setConfirm(null);
      if (!navigator.onLine || offlineMode) {
        await persistOfflineDraft(items, "AWAITING_PAYMENT");
        return;
      }
      try {
        const r = await requestBill(table.id);
        if (r.error) setError(r.error);
      } catch {
        await persistOfflineDraft(items, "AWAITING_PAYMENT");
      }
    });

  const pay = (method: Method) =>
    startTransition(async () => {
      setError("");
      if (method === "DEBT" && !debtorId) {
        setError("اختر اسم الزبون من دفتر الديون");
        return;
      }
      const chosenDebtor = debtors.find((d) => d.id === debtorId);
      if (method === "DEBT" && !confirmOverLimit(chosenDebtor?.name ?? "", chosenDebtor?.creditLeftCents, total, "ILS")) return;
      payId.current ??= newUuid();
      const uuid = payId.current;

      const payOfflineAndOpen = async () => {
        await saveOfflineInvoice({
          uuid,
          branchName,
          cashierName,
          tableName: method === "DEBT" ? (chosenDebtor?.name ?? "دين") : table.name,
          method,
          provider: method === "DIGITAL" ? provider : undefined,
          totalCents: total,
          createdAt: new Date().toISOString(),
          items: items.map((i) => ({ name: i.name, qty: i.qty, unitPriceCents: i.unitPriceCents })),
        });
        await removeSyncItem(saveQueueId).catch(() => {});
        await setOfflineCache(draftKey, null);
        await enqueueSyncItem({
          id: uuid,
          kind: "TABLE_ORDER_PAY",
          label: `فاتورة ${table.name} · ${formatMoney(total)}`,
          payload: {
            clientUuid: uuid,
            tableId: table.id,
            method,
            provider: method === "DIGITAL" ? provider : undefined,
            debtorId: method === "DEBT" ? debtorId : undefined,
            items: items.filter((i) => i.productId).map((i) => ({ productId: i.productId, qty: i.qty })),
          },
          createdAt: Date.now(),
        });
        router.push("/");
        router.refresh();
      };

      if (!navigator.onLine || offlineMode || !orderId) {
        await payOfflineAndOpen();
        return;
      }

      try {
        const r = await withNetworkTimeout(
          payOrder(
            orderId,
            method,
            uuid,
            method === "DEBT" ? debtorId : undefined,
            method === "DIGITAL" ? provider : undefined,
          ),
        );
        if (r.invoiceId) {
          router.push("/");
          router.refresh();
        } else {
          setError(r.error ?? "تعذّر إتمام الدفع");
        }
      } catch {
        await payOfflineAndOpen();
      }
    });

  const btn = "min-h-13 rounded-xl font-bold disabled:opacity-50";
  return (
    <div className="ck-split ck-split--on">
      <div className="ck-stack">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-extrabold text-[#0b2a2e]">{table.name}</h2>
          {offlineMode && <span className="ck-badge ck-badge--awaiting">محفوظ محلياً</span>}
        </div>
        <Link href="/" className="text-sm font-bold text-[#0b888f] underline">كل الطاولات</Link>
      </div>

      {categories.length === 0 ? (
        <p className="ck-card text-sm text-[#547276]">لا توجد أصناف في المنيو بعد. يضيفها المدير من صفحة «المنيو».</p>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {categories.map((c) => (
              <button
                key={c.id}
                onClick={() => setActiveCat(c.id)}
                className={`min-h-10 whitespace-nowrap rounded-full border px-4 text-sm font-bold ${
                  c.id === cat?.id ? "border-[#0b888f] bg-[#0b888f] text-white" : "border-[#d7ece7] bg-white"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {cat?.products.map((p) => (
              <button
                key={p.id}
                disabled={pending}
                onClick={() => handleAddProduct(p)}
                className="ck-card ck-card--interactive flex min-h-20 items-center gap-2.5 text-right active:bg-[#e8faf5] disabled:opacity-60"
              >
                {p.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.imageUrl} alt="" className="size-12 shrink-0 rounded-xl border border-[#d7ece7] object-cover" />
                )}
                <div className="flex min-w-0 flex-1 flex-col items-start justify-between gap-1">
                  <b className="line-clamp-2 text-sm leading-snug">{p.name}</b>
                  <span className="ck-num text-xs font-bold text-[#0b888f]">{formatMoney(p.priceCents)}</span>
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      </div>

      <div className="ck-stack ck-split__side">
      <section className="ck-card flex flex-col gap-2.5">
        <h3 className="font-extrabold">الطلب</h3>
        {items.length === 0 && <p className="text-sm text-[#547276]">لم تتم إضافة أصناف بعد</p>}
        {items.map((i) => (
          <div key={i.id} className="flex items-center justify-between gap-2 border-b border-[#d7ece7] pb-2 last:border-b-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{i.name}</div>
              <div className="ck-num text-xs text-[#547276]">{formatMoney(Math.round(i.qty * i.unitPriceCents))}</div>
            </div>
            <div className="flex items-center gap-1">
              <button disabled={pending} aria-label="إنقاص" onClick={() => handleSetQty(i, i.qty - 1)} className="size-10 rounded-xl border border-[#d7ece7] bg-[#f2fbf8] text-lg font-bold">−</button>
              <b className="ck-num w-9 text-center text-sm">{formatQty(i.qty)}</b>
              <button disabled={pending} aria-label="زيادة" onClick={() => handleSetQty(i, i.qty + 1)} className="size-10 rounded-xl bg-[#0b888f] text-lg font-bold text-white">+</button>
              <button disabled={pending} aria-label="حذف" onClick={() => handleSetQty(i, 0)} className="size-10 rounded-xl border border-[#d7ece7] text-[#d64545]">✕</button>
            </div>
          </div>
        ))}
        <div className="mt-1 flex items-center justify-between border-t border-[#d7ece7] pt-3 text-xl font-extrabold">
          <span>الإجمالي</span>
          <span className="ck-num text-[#0b888f]">{formatMoney(total)}</span>
        </div>
      </section>

      {error && <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-sm font-bold text-[#d64545]">{error}</p>}

      {items.length > 0 && (orderId || offlineMode) && (
        <section className="flex flex-col gap-2.5">
          {tableStatus !== "AWAITING_PAYMENT" && (
            <button disabled={pending} onClick={handleRequestBill} className={`${btn} border border-[#d7ece7] bg-white`}>طلب الحساب</button>
          )}
          {confirm ? (
            <div className="flex flex-col gap-2 rounded-2xl border-2 border-[#0b888f] bg-[#e8faf5] p-3">
              <p className="text-center text-base font-extrabold text-[#074f59]">
                تأكيد {confirm === "DEBT" ? "تسجيل دين" : "دفع"} {formatMoney(total)}{" "}
                {confirm === "CASH" ? "نقداً" : confirm === "DIGITAL" ? "إلكترونياً" : ""}؟
              </p>
              {confirm === "DIGITAL" && (
                <BankProviderPicker value={provider} onChange={setProvider} />
              )}
              {confirm === "DEBT" && (
                debtors.length === 0 ? (
                  <p className="rounded-xl bg-[#fff3e4] p-2.5 text-center text-xs font-bold text-[#7a4212]">
                    لا يوجد زبائن في دفتر الديون بعد.{" "}
                    <Link href="/invoices/debts" className="underline">أضف زبوناً من هنا</Link>
                  </p>
                ) : (
                  <select
                    value={debtorId}
                    onChange={(e) => setDebtorId(e.target.value)}
                    aria-label="اسم الزبون"
                    className="min-h-11 rounded-xl border border-[#a9e5d7] bg-white px-3 text-sm font-bold"
                  >
                    {debtors.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                )
              )}
              {confirm === "DEBT" && (
                <CreditWarning left={debtors.find((d) => d.id === debtorId)?.creditLeftCents} amountCents={total} currency={"ILS"} />
              )}
              <div className="flex gap-2">
                <button disabled={pending} onClick={() => pay(confirm)} className={`${btn} flex-1 bg-[#0b888f] text-white`}>{pending ? "جارٍ الحفظ..." : "تأكيد"}</button>
                <button disabled={pending} onClick={() => setConfirm(null)} className={`${btn} flex-1 border border-[#d7ece7] bg-white`}>إلغاء</button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button disabled={pending} onClick={() => setConfirm("CASH")} className={`${btn} flex-1 bg-[#0b888f] text-white`}>دفع نقدي</button>
              <button disabled={pending} onClick={() => setConfirm("DIGITAL")} className={`${btn} flex-1 bg-[#e87744] text-white`}>دفع إلكتروني</button>
              <button disabled={pending} onClick={() => setConfirm("DEBT")} className={`${btn} flex-1 bg-[#d98236] text-white`}>دين</button>
            </div>
          )}
        </section>
      )}
      </div>
    </div>
  );
}
