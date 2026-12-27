"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatMoney, parseMoneyToCents } from "@/lib/money";
import { newUuid } from "@/lib/uuid";
import { withNetworkTimeout } from "@/lib/net";
import { enqueueSyncItem, getOfflineCache, saveOfflineInvoice, setOfflineCache } from "@/lib/offline-db";
import { addDebtAction, createDebtor } from "@/app/invoices/debts/actions";
import { createQuickSale } from "@/app/sell/actions";
import {
  cancelChargingTicket,
  completeChargingTicket,
  createChargingTicket,
} from "@/app/charging/actions";
import type { PaymentProviderId } from "@/lib/payment-providers";
import BankProviderPicker from "./BankProviderPicker";
import DebtPayForm from "./DebtPayForm";
import CreditWarning, { LateBadge } from "./CreditWarning";
import { confirmOverLimit, creditLeft } from "@/lib/debtor";

export type DebtBookCustomer = {
  id: string;
  name: string;
  phone: string | null;
  balanceCents: number;
  entriesCount: number;
  creditLimitCents?: number | null;
  lateDays?: number | null;
};

export type ChargingTicketItem = {
  id: string;
  customerNote: string | null;
  items: { name: string; qty: number; unitPriceCents: number }[];
  totalCents: number;
  createdAt: string;
};

const CACHE_KEY = "debt_book_customers_v1";
const CHARGING_CACHE_KEY = "charging_tickets_v1";
const CHARGING_DEVICES = ["جوال", "لابتوب", "كشاف", "باور بانك", "ماكينة"] as const;

export default function DebtBookClient({
  customers: serverCustomers,
  initialChargingTickets = [],
  currency,
  mode = "DEBT_BOOK",
  branchName = "دفتر الديون",
  cashierName = "المسؤول",
  errorMsg,
}: {
  customers: DebtBookCustomer[];
  initialChargingTickets?: ChargingTicketItem[];
  currency: string;
  mode?: "DEBT_BOOK" | "CHARGING_POINT";
  branchName?: string;
  cashierName?: string;
  errorMsg?: string;
}) {
  const isCharging = mode === "CHARGING_POINT";
  const router = useRouter();
  const [localCustomers, setLocalCustomers] = useState<DebtBookCustomer[] | null>(null);
  const customers = localCustomers ?? serverCustomers;
  const setCustomers = (next: DebtBookCustomer[]) => setLocalCustomers(next);
  const [localTickets, setLocalTickets] = useState<ChargingTicketItem[] | null>(null);
  const tickets = localTickets ?? initialChargingTickets;
  const setTickets = (next: ChargingTicketItem[]) => setLocalTickets(next);
  const [doneTarget, setDoneTarget] = useState<ChargingTicketItem | null>(null);
  const [query, setQuery] = useState("");
  const [lateOnly, setLateOnly] = useState(false);
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [debtTarget, setDebtTarget] = useState<DebtBookCustomer | null>(null);
  const [debtAmount, setDebtAmount] = useState("");
  const [debtNote, setDebtNote] = useState("");
  const [payTarget, setPayTarget] = useState<DebtBookCustomer | null>(null);
  const [quickSaleOpen, setQuickSaleOpen] = useState(false);
  const [chargingCart, setChargingCart] = useState<{ device: string; qty: number; price: string }[]>([]);
  const [saleItemName, setSaleItemName] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [saleMethod, setSaleMethod] = useState<"CASH" | "DIGITAL" | "DEBT">("CASH");
  const [saleProvider, setSaleProvider] = useState<PaymentProviderId>("BANK_OF_PALESTINE");
  const [saleDebtorId, setSaleDebtorId] = useState(serverCustomers[0]?.id ?? "");
  const [localError, setLocalError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (serverCustomers.length > 0) {
      setOfflineCache(CACHE_KEY, serverCustomers).catch(() => {});
    } else {
      getOfflineCache<DebtBookCustomer[]>(CACHE_KEY).then((cached) => {
        if (cached && cached.length > 0) setLocalCustomers(cached);
      });
    }
  }, [serverCustomers]);

  useEffect(() => {
    if (!isCharging) return;
    if (initialChargingTickets.length > 0) {
      setOfflineCache(CHARGING_CACHE_KEY, initialChargingTickets).catch(() => {});
    } else {
      getOfflineCache<ChargingTicketItem[]>(CHARGING_CACHE_KEY).then((cached) => {
        if (cached && cached.length > 0) setLocalTickets(cached);
      });
    }
  }, [isCharging, initialChargingTickets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = lateOnly ? customers.filter((c) => c.lateDays) : customers;
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q),
    );
  }, [customers, query, lateOnly]);

  const lateCount = customers.filter((c) => c.lateDays).length;
  const leftOf = (c: DebtBookCustomer | null | undefined) => (c ? creditLeft(c.creditLimitCents, c.balanceCents) : null);
  const saleDebtor = customers.find((c) => c.id === saleDebtorId);

  const totalDebt = customers.reduce(
    (sum, c) => sum + (c.balanceCents < 0 ? c.balanceCents : 0),
    0,
  );

  const handleAddCustomer = (e: React.FormEvent<HTMLFormElement>) => {
    if (navigator.onLine) return;
    e.preventDefault();
    setLocalError("");
    const name = newName.trim().replace(/\s+/g, " ");
    const phone = newPhone.trim().slice(0, 30) || null;
    if (name.length < 2) {
      setLocalError("اكتب اسم الزبون (حرفين فأكثر)");
      return;
    }
    if (customers.some((c) => c.name === name)) {
      setLocalError("هذا الاسم موجود مسبقاً في دفتر الديون");
      return;
    }
    startTransition(async () => {
      const uuid = newUuid();
      await enqueueSyncItem({
        id: uuid,
        kind: "DEBTOR_CREATE",
        label: `إضافة زبون: ${name}`,
        payload: { name, phone },
        createdAt: Date.now(),
      });
      const created: DebtBookCustomer = {
        id: `local-${uuid}`,
        name,
        phone,
        balanceCents: 0,
        entriesCount: 0,
      };
      const next = [created, ...customers];
      setCustomers(next);
      await setOfflineCache(CACHE_KEY, next);
      setNewName("");
      setNewPhone("");
      setAddCustomerOpen(false);
    });
  };

  const handleAddDebt = (e: React.FormEvent<HTMLFormElement>) => {
    if (!debtTarget) return;
    if (!confirmOverLimit(debtTarget.name, leftOf(debtTarget), parseMoneyToCents(debtAmount), currency)) {
      e.preventDefault();
      return;
    }
    if (navigator.onLine && !debtTarget.id.startsWith("local-")) return;
    e.preventDefault();
    setLocalError("");
    const cents = parseMoneyToCents(debtAmount);
    if (cents === null || cents <= 0) {
      setLocalError("أدخل مبلغ دين صالحاً");
      return;
    }
    const target = debtTarget;
    const label = debtNote.trim().slice(0, 120) || "تسجيل دين";
    startTransition(async () => {
      const uuid = newUuid();
      await saveOfflineInvoice({
        uuid,
        branchName,
        cashierName,
        tableName: `دين - ${target.name}`,
        method: "DEBT",
        totalCents: cents,
        createdAt: new Date().toISOString(),
        items: [{ name: label, qty: 1, unitPriceCents: cents }],
      });
      await enqueueSyncItem({
        id: uuid,
        kind: "DEBT_ADD",
        label: `دين ${target.name} · ${formatMoney(cents, currency)}`,
        payload: {
          clientUuid: uuid,
          debtorId: target.id,
          debtorName: target.name,
          amountCents: cents,
          note: label,
        },
        createdAt: Date.now(),
      });
      const next = customers.map((c) =>
        c.id === target.id
          ? { ...c, balanceCents: c.balanceCents - cents, entriesCount: c.entriesCount + 1 }
          : c,
      );
      setCustomers(next);
      await setOfflineCache(CACHE_KEY, next);
      setDebtAmount("");
      setDebtNote("");
      setDebtTarget(null);
      setSuccessMsg(`تم تسجيل الدين لـ «${target.name}» وحفظ الفاتورة في خانة الفواتير ✓`);
    });
  };

  const addChargingDevice = (dev: string) => {
    setLocalError("");
    setChargingCart((prev) => {
      const idx = prev.findIndex((x) => x.device === dev);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x));
      }
      return [...prev, { device: dev, qty: 1, price: "" }];
    });
  };

  const updateChargingQty = (dev: string, delta: number) => {
    setChargingCart((prev) =>
      prev
        .map((x) => (x.device === dev ? { ...x, qty: x.qty + delta } : x))
        .filter((x) => x.qty > 0),
    );
  };

  const updateChargingPrice = (dev: string, price: string) => {
    setChargingCart((prev) => prev.map((x) => (x.device === dev ? { ...x, price } : x)));
  };

  const chargingTotalCents = chargingCart.reduce((sum, item) => {
    const p = parseMoneyToCents(item.price);
    return sum + (p && p > 0 ? p * item.qty : 0);
  }, 0);

  const handleQuickSale = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLocalError("");
    const noteExtra = saleItemName.trim();
    let saleItems: { productId: null; name: string; qty: number; unitPriceCents: number; saleMode: "BOX" }[] = [];
    let totalCents = 0;

    if (isCharging) {
      if (chargingCart.length === 0) {
        setLocalError("اضغط على نوع جهاز واحد على الأقل لإضافته");
        return;
      }
      for (const c of chargingCart) {
        const unitCents = parseMoneyToCents(c.price);
        if (unitCents === null || unitCents <= 0) {
          setLocalError(`أدخل سعر الشحن لجهاز «${c.device}»`);
          return;
        }
        const itemName = noteExtra ? `شحن ${c.device} (${noteExtra})` : `شحن ${c.device}`;
        saleItems.push({ productId: null, name: itemName, qty: c.qty, unitPriceCents: unitCents, saleMode: "BOX" });
        totalCents += unitCents * c.qty;
      }

      const uuid = newUuid();
      const ticketPayload = {
        clientUuid: uuid,
        customerNote: noteExtra || undefined,
        items: saleItems.map((i) => ({ name: i.name, qty: i.qty, unitPriceCents: i.unitPriceCents })),
      };

      startTransition(async () => {
        const saveLocalTicket = async () => {
          await enqueueSyncItem({
            id: uuid,
            kind: "CHARGING_CREATE",
            label: `جاري الشحن: ${saleItems.map((i) => `${i.name} ×${i.qty}`).join("، ")}`,
            payload: ticketPayload,
            createdAt: Date.now(),
          });
          const localTicket: ChargingTicketItem = {
            id: `local-${uuid}`,
            customerNote: noteExtra || null,
            items: ticketPayload.items,
            totalCents,
            createdAt: new Date().toISOString(),
          };
          const next = [localTicket, ...tickets];
          setTickets(next);
          await setOfflineCache(CHARGING_CACHE_KEY, next);
          setChargingCart([]);
          setSaleItemName("");
          setQuickSaleOpen(false);
          setSuccessMsg("تمت الإضافة إلى خانة «جاري الشحن» محلياً ⚡");
        };

        if (!navigator.onLine) {
          await saveLocalTicket();
          return;
        }

        try {
          const r = await withNetworkTimeout(createChargingTicket(ticketPayload));
          if (r.id) {
            const newTicket: ChargingTicketItem = {
              id: r.id,
              customerNote: noteExtra || null,
              items: ticketPayload.items,
              totalCents,
              createdAt: new Date().toISOString(),
            };
            const next = [newTicket, ...tickets];
            setTickets(next);
            await setOfflineCache(CHARGING_CACHE_KEY, next);
            setChargingCart([]);
            setSaleItemName("");
            setQuickSaleOpen(false);
            setSuccessMsg("تمت الإضافة إلى خانة «جاري الشحن» ⚡");
            router.refresh();
          } else {
            setLocalError(r.error ?? "تعذّر بدء الشحن");
          }
        } catch {
          await saveLocalTicket();
        }
      });
      return;
    }

    const cents = parseMoneyToCents(salePrice);
    if (!noteExtra) {
      setLocalError("أدخل اسم الصنف");
      return;
    }
    if (cents === null || cents <= 0) {
      setLocalError("أدخل سعراً صالحاً");
      return;
    }
    saleItems = [{ productId: null, name: noteExtra, qty: 1, unitPriceCents: cents, saleMode: "BOX" }];
    totalCents = cents;

    if (saleMethod === "DEBT" && !saleDebtorId) {
      setLocalError(isCharging ? "اختر اسم المدين" : "اختر اسم الزبون من دفتر الديون");
      return;
    }
    const chosenDebtor = customers.find((c) => c.id === saleDebtorId);
    if (saleMethod === "DEBT" && !confirmOverLimit(chosenDebtor?.name ?? "", leftOf(chosenDebtor), totalCents, currency)) return;
    const uuid = newUuid();
    const saleLabel = isCharging ? "شحن جديد" : "بيع حر";
    const summaryName = saleItems.map((i) => (i.qty > 1 ? `${i.name} ×${i.qty}` : i.name)).join("، ");
    const payload = {
      clientUuid: uuid,
      method: saleMethod,
      provider: saleMethod === "DIGITAL" ? saleProvider : undefined,
      debtorId: saleMethod === "DEBT" ? saleDebtorId : undefined,
      debtorName: saleMethod === "DEBT" ? chosenDebtor?.name : undefined,
      label: saleLabel,
      items: saleItems,
    };

    startTransition(async () => {
      const saveLocal = async () => {
        await saveOfflineInvoice({
          uuid,
          branchName,
          cashierName,
          tableName: saleMethod === "DEBT" ? (chosenDebtor?.name ?? "دين") : saleLabel,
          method: saleMethod,
          provider: saleMethod === "DIGITAL" ? saleProvider : undefined,
          totalCents,
          createdAt: new Date().toISOString(),
          items: saleItems.map((i) => ({ name: i.name, qty: i.qty, unitPriceCents: i.unitPriceCents })),
        });
        await enqueueSyncItem({
          id: uuid,
          kind: "QUICK_SALE",
          label: `${saleLabel}: ${summaryName} · ${formatMoney(totalCents, currency)}`,
          payload,
          createdAt: Date.now(),
        });
        if (saleMethod === "DEBT" && saleDebtorId) {
          const next = customers.map((c) =>
            c.id === saleDebtorId
              ? { ...c, balanceCents: c.balanceCents - totalCents, entriesCount: c.entriesCount + 1 }
              : c,
          );
          setCustomers(next);
          await setOfflineCache(CACHE_KEY, next);
        }
        setChargingCart([]);
        setSaleItemName("");
        setSalePrice("");
        setQuickSaleOpen(false);
        setSuccessMsg("تم الحفظ وإضافة الفاتورة في خانة الفواتير ✓");
      };

      if (!navigator.onLine || (saleMethod === "DEBT" && saleDebtorId.startsWith("local-"))) {
        await saveLocal();
        return;
      }

      try {
        const r = await withNetworkTimeout(createQuickSale(payload));
        if (r.invoiceId) {
          setChargingCart([]);
          setSaleItemName("");
          setSalePrice("");
          setQuickSaleOpen(false);
          setSuccessMsg("تم الدفع وحفظ الفاتورة في خانة الفواتير ✓");
          router.refresh();
        } else {
          setLocalError(r.error ?? "تعذّر إتمام البيع");
        }
      } catch {
        await saveLocal();
      }
    });
  };

  const handleCompleteCharging = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!doneTarget) return;
    setLocalError("");
    if (saleMethod === "DEBT" && !saleDebtorId) {
      setLocalError("اختر اسم المدين");
      return;
    }
    const target = doneTarget;
    const chosenDebtor = customers.find((c) => c.id === saleDebtorId);
    if (saleMethod === "DEBT" && !confirmOverLimit(chosenDebtor?.name ?? "", leftOf(chosenDebtor), target.totalCents, currency)) return;
    const uuid = newUuid();
    const payload = {
      ticketId: target.id,
      clientUuid: uuid,
      method: saleMethod,
      provider: saleMethod === "DIGITAL" ? saleProvider : undefined,
      debtorId: saleMethod === "DEBT" ? saleDebtorId : undefined,
      debtorName: saleMethod === "DEBT" ? chosenDebtor?.name : undefined,
    };

    startTransition(async () => {
      const saveLocalComplete = async () => {
        await saveOfflineInvoice({
          uuid,
          branchName,
          cashierName,
          tableName: saleMethod === "DEBT" ? (chosenDebtor?.name ?? "دين") : "شحن جديد",
          method: saleMethod,
          provider: saleMethod === "DIGITAL" ? saleProvider : undefined,
          totalCents: target.totalCents,
          createdAt: new Date().toISOString(),
          items: target.items,
        });
        await enqueueSyncItem({
          id: uuid,
          kind: "CHARGING_COMPLETE",
          label: `تم الشحن: ${target.items.map((i) => i.name).join("، ")} · ${formatMoney(target.totalCents, currency)}`,
          payload,
          createdAt: Date.now(),
        });
        if (saleMethod === "DEBT" && saleDebtorId) {
          const nextC = customers.map((c) =>
            c.id === saleDebtorId
              ? { ...c, balanceCents: c.balanceCents - target.totalCents, entriesCount: c.entriesCount + 1 }
              : c,
          );
          setCustomers(nextC);
          await setOfflineCache(CACHE_KEY, nextC);
        }
        const nextT = tickets.filter((t) => t.id !== target.id);
        setTickets(nextT);
        await setOfflineCache(CHARGING_CACHE_KEY, nextT);
        setDoneTarget(null);
        setSuccessMsg("تم الشحن وحفظ الفاتورة محلياً ✓");
      };

      if (
        !navigator.onLine ||
        target.id.startsWith("local-") ||
        (saleMethod === "DEBT" && saleDebtorId.startsWith("local-"))
      ) {
        await saveLocalComplete();
        return;
      }

      try {
        const r = await withNetworkTimeout(completeChargingTicket(payload));
        if (r.invoiceId) {
          const nextT = tickets.filter((t) => t.id !== target.id);
          setTickets(nextT);
          await setOfflineCache(CHARGING_CACHE_KEY, nextT);
          setDoneTarget(null);
          setSuccessMsg("تم الشحن وحفظ الفاتورة في خانة الفواتير ✓");
          router.refresh();
        } else {
          setLocalError(r.error ?? "تعذّر إتمام الدفع");
        }
      } catch {
        await saveLocalComplete();
      }
    });
  };

  const handleCancelCharging = (ticketId: string) => {
    startTransition(async () => {
      const nextT = tickets.filter((t) => t.id !== ticketId);
      setTickets(nextT);
      await setOfflineCache(CHARGING_CACHE_KEY, nextT);
      if (navigator.onLine && !ticketId.startsWith("local-")) {
        await cancelChargingTicket(ticketId).catch(() => {});
        router.refresh();
      }
    });
  };

  return (
    <div className="flex flex-col gap-3 pb-6">
      {/* زر عائم دائري في أسفل يسار الشاشة لإضافة زبون / مدين */}
      <button
        type="button"
        onClick={() => setAddCustomerOpen(true)}
        aria-label={isCharging ? "إضافة مدين" : "إضافة زبون"}
        className="fixed left-4 bottom-24 z-30 flex size-16 flex-col items-center justify-center gap-0.5 rounded-full bg-gradient-to-br from-[#0b888f] to-[#074f59] text-white shadow-lg ring-4 ring-white/50 transition active:scale-95 dark:ring-[#061c21]/80"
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
        <span className="text-[10px] font-extrabold leading-none">
          {isCharging ? "إضافة مدين" : "إضافة زبون"}
        </span>
      </button>

      {/* بطاقة إجمالي الديون */}
      <div className="ck-banner ck-banner--orange">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs opacity-90">إجمالي الديون المستحقة على الزبائن</div>
            <b className="ck-num text-3xl">{formatMoney(totalDebt, currency)}</b>
          </div>
          <div className="rounded-xl bg-white/15 px-3 py-1.5 text-center">
            <div className="text-[10px] opacity-90">{isCharging ? "المدينين" : "الزبائن"}</div>
            <b className="ck-num text-base">{customers.length}</b>
          </div>
        </div>
      </div>

      {/* زر البيع الحر / شحن جديد */}
      <button
        type="button"
        onClick={() => {
          setLocalError("");
          if (!saleDebtorId && customers[0]) setSaleDebtorId(customers[0].id);
          setQuickSaleOpen(true);
        }}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#0b888f] to-[#04c297] px-4 text-sm font-extrabold text-white shadow-sm transition active:scale-[0.99]"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        {isCharging ? "شحن جديد" : "بيع حر / بيع سريع"}
      </button>

      {/* قسم جاري الشحن في نقطة الشحن */}
      {isCharging && tickets.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-extrabold text-[#0b2a2e]">⚡ جاري الشحن ({tickets.length})</h2>
          </div>
          {tickets.map((tk) => (
            <div
              key={tk.id}
              className="ck-card flex items-center justify-between gap-3 border-[#ffd5a8] bg-[#fff3e4]/70"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="ck-badge ck-badge--awaiting">جاري الشحن</span>
                  {tk.customerNote && (
                    <b className="truncate text-xs text-[#0b2a2e]">{tk.customerNote}</b>
                  )}
                </div>
                <div className="mt-1 text-xs font-bold text-[#0b2a2e]">
                  {tk.items.map((it) => (it.qty > 1 ? `${it.name} ×${it.qty}` : it.name)).join("، ")}
                </div>
                <b className="ck-num mt-0.5 block text-sm text-[#0b888f]">
                  {formatMoney(tk.totalCents, currency)}
                </b>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setLocalError("");
                    if (!saleDebtorId && customers[0]) setSaleDebtorId(customers[0].id);
                    setDoneTarget(tk);
                  }}
                  className="min-h-10 rounded-xl bg-[#1c8a5f] px-3 text-xs font-extrabold text-white shadow-xs"
                >
                  تم الشحن
                </button>
                <button
                  type="button"
                  onClick={() => handleCancelCharging(tk.id)}
                  aria-label="إلغاء"
                  className="grid size-10 place-items-center rounded-xl border border-[#f5c6cf] bg-[#fde8ec] text-xs font-extrabold text-[#c0334d]"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {(errorMsg || localError) && (
        <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">
          {localError || errorMsg}
        </p>
      )}
      {successMsg && (
        <p role="status" className="rounded-xl border border-[#c4e2d0] bg-[#e0f5ec] p-3 text-center text-xs font-bold text-[#1c8a5f]">
          {successMsg}
        </p>
      )}

      {/* بحث بالاسم أو الجوال */}
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث باسم الزبون أو رقم الجوال..."
        className="min-h-11 w-full rounded-xl border border-[#d7ece7] bg-white px-3 text-sm text-[#0b2a2e]"
      />

      {lateCount > 0 && (
        <button type="button" aria-pressed={lateOnly} onClick={() => setLateOnly((v) => !v)} className={`ck-late-filter ${lateOnly ? "is-on" : ""}`}>
          <span>زبائن متأخرون ({lateCount})</span>
          <span>{lateOnly ? "عرض الكل" : "عرضهم"} ‹</span>
        </button>
      )}

      {/* قائمة الزبائن */}
      {filtered.length === 0 ? (
        <div className="ck-card text-center text-sm text-[#547276]">
          {customers.length === 0
            ? "لا يوجد زبائن بعد. اضغط على زر «إضافة زبون» الدائري في أسفل يسار الشاشة."
            : "لا توجد نتائج مطابقة للبحث."}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filtered.map((c) => {
            const hasDebt = c.balanceCents < 0;
            const isLocal = c.id.startsWith("local-");
            return (
              <div key={c.id} className={`ck-card flex flex-col gap-3 ${c.lateDays ? "is-late" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  {isLocal ? (
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-base text-[#0b2a2e]">{c.name}</b>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#547276]">
                        {c.phone && <span dir="ltr" className="font-semibold">{c.phone}</span>}
                        <span>· محفوظ محلياً (بانتظار المزامنة)</span>
                      </div>
                    </div>
                  ) : (
                    <Link href={`/invoices/debts/${c.id}`} className="min-w-0 flex-1">
                      <b className="block truncate text-base text-[#0b2a2e]">{c.name}</b>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#547276]">
                        {c.phone && (
                          <span dir="ltr" className="font-semibold">
                            {c.phone}
                          </span>
                        )}
                        <span>· {c.entriesCount} فاتورة وحركة</span>
                        <LateBadge days={c.lateDays} />
                      </div>
                    </Link>
                  )}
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

                <div className={`grid gap-2 ${isCharging ? (isLocal ? "grid-cols-1" : "grid-cols-2") : (isLocal ? "grid-cols-2" : "grid-cols-3")}`}>
                  {!isCharging && (
                    <button
                      type="button"
                      onClick={() => setDebtTarget(c)}
                      className="min-h-10 rounded-xl bg-[#fff0ea] px-2 text-xs font-extrabold text-[#c95224] transition hover:opacity-90"
                    >
                      + تسجيل دين
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPayTarget(c)}
                    className="min-h-10 rounded-xl bg-[#e0f5ec] px-2 text-xs font-extrabold text-[#1c8a5f] transition hover:opacity-90"
                  >
                    سداد
                  </button>
                  {!isLocal && (
                    <Link
                      href={`/invoices/debts/${c.id}`}
                      className="grid min-h-10 place-items-center rounded-xl bg-[#e8faf5] px-2 text-xs font-extrabold text-[#0a6c78] transition hover:opacity-90"
                    >
                      السجل والفواتير
                    </Link>
                  )}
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
              <h2 className="text-base font-extrabold text-[#0b2a2e]">
                {isCharging ? "إضافة مدين جديد" : "إضافة زبون جديد"}
              </h2>
              <button
                type="button"
                onClick={() => setAddCustomerOpen(false)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[#547276]"
              >
                إغلاق
              </button>
            </div>
            <form action={createDebtor} onSubmit={handleAddCustomer} className="flex flex-col gap-3">
              <input type="hidden" name="redirectTo" value="/" />
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#547276]">اسم الزبون</span>
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={60}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                  placeholder="مثال: أحمد محمد"
                  className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm text-[#0b2a2e]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#547276]">رقم الجوال</span>
                <input
                  name="phone"
                  type="tel"
                  dir="ltr"
                  maxLength={30}
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="059xxxxxxx"
                  className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-left text-sm text-[#0b2a2e]"
                />
              </label>
              <button
                type="submit"
                disabled={pending}
                className="min-h-11 rounded-xl bg-[#0b888f] text-sm font-extrabold text-white disabled:opacity-50"
              >
                {pending ? "جارٍ الحفظ..." : isCharging ? "حفظ المدين" : "حفظ الزبون"}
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
                <h2 className="text-base font-extrabold text-[#0b2a2e]">
                  تسجيل دين — {debtTarget.name}
                </h2>
                <p className="text-[11px] text-[#547276]">
                  سيتم رفع فاتورة رسمية باليوم والتاريخ تلقائياً
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDebtTarget(null)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[#547276]"
              >
                إغلاق
              </button>
            </div>
            <form action={addDebtAction} onSubmit={handleAddDebt} className="flex flex-col gap-3">
              <input type="hidden" name="debtorId" value={debtTarget.id} />
              <input type="hidden" name="redirectTo" value="/" />
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#547276]">قيمة الدين</span>
                <input
                  name="amount"
                  required
                  autoFocus
                  value={debtAmount}
                  onChange={(e) => setDebtAmount(e.target.value)}
                  inputMode="decimal"
                  dir="ltr"
                  placeholder="0.00"
                  className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-left text-base font-bold text-[#0b2a2e]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#547276]">بيان / تفاصيل الدين (اختياري)</span>
                <input
                  name="note"
                  maxLength={120}
                  value={debtNote}
                  onChange={(e) => setDebtNote(e.target.value)}
                  placeholder="مثال: بضاعة / طلب بتاريخ اليوم"
                  className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm text-[#0b2a2e]"
                />
              </label>
              <CreditWarning left={leftOf(debtTarget)} amountCents={parseMoneyToCents(debtAmount)} currency={currency} />
              <button
                type="submit"
                disabled={pending}
                className="min-h-11 rounded-xl bg-[#c95224] text-sm font-extrabold text-white disabled:opacity-50"
              >
                {pending ? "جارٍ الحفظ..." : "تسجيل الدين ورفع الفاتورة"}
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
                <h2 className="text-base font-extrabold text-[#0b2a2e]">
                  سداد دين — {payTarget.name}
                </h2>
                <p className="text-xs text-[#547276]">
                  الرصيد الحالي:{" "}
                  <b className="ck-num text-[#c95224]">
                    {formatMoney(payTarget.balanceCents, currency)}
                  </b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[#547276]"
              >
                إغلاق
              </button>
            </div>
            <DebtPayForm
              debtorId={payTarget.id}
              debtorName={payTarget.name}
              branchName={branchName}
              cashierName={cashierName}
              redirectTo="/"
              onOfflineSaved={async (cents) => {
                const next = customers.map((c) =>
                  c.id === payTarget.id
                    ? { ...c, balanceCents: c.balanceCents + cents, entriesCount: c.entriesCount + 1 }
                    : c,
                );
                setCustomers(next);
                await setOfflineCache(CACHE_KEY, next);
                setPayTarget(null);
                setSuccessMsg(`تم حفظ السداد لـ «${payTarget.name}» وإضافته للفواتير ✓`);
              }}
            />
          </div>
        </div>
      )}

      {/* نافذة البيع الحر / السريع */}
      {quickSaleOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4">
          <div className="ck-card w-full max-w-md rounded-3xl p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-[#0b2a2e]">
                  {isCharging ? "شحن جديد" : "بيع حر / بيع سريع"}
                </h2>
                <p className="text-[11px] text-[#547276]">
                  {isCharging ? "اختر الجهاز والمبلغ ويُرفع مباشرة إلى الفواتير" : "يُضاف إلى إجمالي البيع اليومي في الفواتير"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickSaleOpen(false)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[#547276]"
              >
                إغلاق
              </button>
            </div>

            {localError && (
              <p role="alert" className="mb-2 rounded-xl bg-[#fdeaea] p-2.5 text-xs font-bold text-[#d64545]">
                {localError}
              </p>
            )}

            <form onSubmit={handleQuickSale} className="flex flex-col gap-3">
              {isCharging ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-[#547276]">
                      اضغط على الأجهزة لإضافتها (الضغط مرتين يضيف 2 وهكذا)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {CHARGING_DEVICES.map((dev) => {
                        const inCart = chargingCart.find((x) => x.device === dev);
                        return (
                          <button
                            key={dev}
                            type="button"
                            onClick={() => addChargingDevice(dev)}
                            className={`flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition ${
                              inCart
                                ? "border-[#0b888f] bg-[#0b888f] text-white shadow-xs"
                                : "border-[#d7ece7] bg-white text-[#0b2a2e]"
                            }`}
                          >
                            <span>+ {dev}</span>
                            {inCart && (
                              <span className="rounded-full bg-white/25 px-1.5 py-0.5 text-[10px]">
                                {inCart.qty}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {chargingCart.length > 0 && (
                    <div className="flex flex-col gap-2 rounded-2xl border border-[#d7ece7] bg-[#f2fbf8]/70 p-2.5">
                      {chargingCart.map((c) => (
                        <div key={c.device} className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateChargingQty(c.device, -1)}
                              aria-label={`إنقاص ${c.device}`}
                              className="grid size-7 place-items-center rounded-lg border border-[#d7ece7] bg-white text-xs font-bold text-[#0b2a2e]"
                            >
                              -
                            </button>
                            <b className="ck-num min-w-5 text-center text-xs">{c.qty}</b>
                            <button
                              type="button"
                              onClick={() => updateChargingQty(c.device, 1)}
                              aria-label={`زيادة ${c.device}`}
                              className="grid size-7 place-items-center rounded-lg border border-[#d7ece7] bg-white text-xs font-bold text-[#0b2a2e]"
                            >
                              +
                            </button>
                            <span className="text-xs font-extrabold text-[#0b2a2e]">{c.device}</span>
                          </div>
                          <input
                            required
                            inputMode="decimal"
                            dir="ltr"
                            value={c.price}
                            onChange={(e) => updateChargingPrice(c.device, e.target.value)}
                            placeholder="سعر القطعة"
                            className="min-h-9 w-24 rounded-lg border border-[#d7ece7] bg-white px-2 text-left text-xs font-bold text-[#0b2a2e]"
                          />
                        </div>
                      ))}
                      <div className="flex items-center justify-between border-t border-[#d7ece7] pt-1.5 text-xs font-extrabold">
                        <span className="text-[#547276]">الإجمالي</span>
                        <span className="ck-num text-sm text-[#0b888f]">
                          {formatMoney(chargingTotalCents, currency)}
                        </span>
                      </div>
                    </div>
                  )}

                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-[#547276]">اسم الزبون / ملاحظة (اختياري)</span>
                    <input
                      maxLength={80}
                      value={saleItemName}
                      onChange={(e) => setSaleItemName(e.target.value)}
                      placeholder="مثال: أبو محمد / شحن سريع"
                      className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm text-[#0b2a2e]"
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-[#547276]">اسم الصنف</span>
                    <input
                      required
                      autoFocus
                      maxLength={80}
                      value={saleItemName}
                      onChange={(e) => setSaleItemName(e.target.value)}
                      placeholder="مثال: بضاعة / قطعة / خدمة"
                      className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm text-[#0b2a2e]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-[#547276]">السعر</span>
                    <input
                      required
                      inputMode="decimal"
                      dir="ltr"
                      value={salePrice}
                      onChange={(e) => setSalePrice(e.target.value)}
                      placeholder="0.00"
                      className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-left text-base font-bold text-[#0b2a2e]"
                    />
                  </label>
                </>
              )}

              {!isCharging && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-[#547276]">طريقة الدفع</span>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setSaleMethod("CASH")}
                        className={`min-h-10 rounded-xl border text-xs font-extrabold transition ${
                          saleMethod === "CASH"
                            ? "border-[#0b888f] bg-[#0b888f] text-white"
                            : "border-[#d7ece7] bg-white text-[#0b2a2e]"
                        }`}
                      >
                        دفع نقدي
                      </button>
                      <button
                        type="button"
                        onClick={() => setSaleMethod("DIGITAL")}
                        className={`min-h-10 rounded-xl border text-xs font-extrabold transition ${
                          saleMethod === "DIGITAL"
                            ? "border-[#e87744] bg-[#e87744] text-white"
                            : "border-[#d7ece7] bg-white text-[#0b2a2e]"
                        }`}
                      >
                        دفع إلكتروني
                      </button>
                      <button
                        type="button"
                        onClick={() => setSaleMethod("DEBT")}
                        className={`min-h-10 rounded-xl border text-xs font-extrabold transition ${
                          saleMethod === "DEBT"
                            ? "border-[#d98236] bg-[#d98236] text-white"
                            : "border-[#d7ece7] bg-white text-[#0b2a2e]"
                        }`}
                      >
                        دين
                      </button>
                    </div>
                  </div>

                  {saleMethod === "DIGITAL" && (
                    <BankProviderPicker value={saleProvider} onChange={setSaleProvider} />
                  )}

                  {saleMethod === "DEBT" && (
                    customers.length === 0 ? (
                      <p className="rounded-xl bg-[#fff3e4] p-2.5 text-center text-xs font-bold text-[#7a4212]">
                        أضف زبوناً أولاً من زر «إضافة زبون»
                      </p>
                    ) : (
                      <select
                        value={saleDebtorId}
                        onChange={(e) => setSaleDebtorId(e.target.value)}
                        aria-label="اسم الزبون"
                        className="min-h-11 rounded-xl border border-[#a9e5d7] bg-white px-3 text-sm font-bold text-[#0b2a2e]"
                      >
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    )
                  )}
                  {saleMethod === "DEBT" && (
                    <CreditWarning left={leftOf(saleDebtor)} amountCents={parseMoneyToCents(salePrice)} currency={currency} />
                  )}
                </>
              )}

              <button
                type="submit"
                disabled={pending}
                className="min-h-12 rounded-xl bg-[#0b888f] text-sm font-extrabold text-white shadow-sm disabled:opacity-50"
              >
                {pending ? "جارٍ الحفظ..." : isCharging ? "بدء الشحن (جاري الشحن)" : "تأكيد وإصدار الفاتورة"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* نافذة الدفع عند الضغط على «تم الشحن» */}
      {doneTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4">
          <div className="ck-card w-full max-w-md rounded-3xl p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-[#0b2a2e]">تم الشحن — اختيار طريقة الدفع</h2>
                <p className="text-xs text-[#547276]">
                  {doneTarget.items.map((it) => (it.qty > 1 ? `${it.name} ×${it.qty}` : it.name)).join("، ")} ·{" "}
                  <b className="ck-num text-[#0b888f]">{formatMoney(doneTarget.totalCents, currency)}</b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDoneTarget(null)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[#547276]"
              >
                إغلاق
              </button>
            </div>

            {localError && (
              <p role="alert" className="mb-2 rounded-xl bg-[#fdeaea] p-2.5 text-xs font-bold text-[#d64545]">
                {localError}
              </p>
            )}

            <form onSubmit={handleCompleteCharging} className="flex flex-col gap-3">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setSaleMethod("CASH")}
                  className={`min-h-11 rounded-xl border text-xs font-extrabold transition ${
                    saleMethod === "CASH"
                      ? "border-[#0b888f] bg-[#0b888f] text-white"
                      : "border-[#d7ece7] bg-white text-[#0b2a2e]"
                  }`}
                >
                  نقدي
                </button>
                <button
                  type="button"
                  onClick={() => setSaleMethod("DIGITAL")}
                  className={`min-h-11 rounded-xl border text-xs font-extrabold transition ${
                    saleMethod === "DIGITAL"
                      ? "border-[#e87744] bg-[#e87744] text-white"
                      : "border-[#d7ece7] bg-white text-[#0b2a2e]"
                  }`}
                >
                  تطبيق
                </button>
                <button
                  type="button"
                  onClick={() => setSaleMethod("DEBT")}
                  className={`min-h-11 rounded-xl border text-xs font-extrabold transition ${
                    saleMethod === "DEBT"
                      ? "border-[#d98236] bg-[#d98236] text-white"
                      : "border-[#d7ece7] bg-white text-[#0b2a2e]"
                  }`}
                >
                  دين
                </button>
              </div>

              {saleMethod === "DIGITAL" && (
                <BankProviderPicker value={saleProvider} onChange={setSaleProvider} />
              )}

              {saleMethod === "DEBT" && (
                customers.length === 0 ? (
                  <p className="rounded-xl bg-[#fff3e4] p-2.5 text-center text-xs font-bold text-[#7a4212]">
                    أضف مديناً أولاً من زر «إضافة مدين»
                  </p>
                ) : (
                  <select
                    value={saleDebtorId}
                    onChange={(e) => setSaleDebtorId(e.target.value)}
                    aria-label="اسم المدين"
                    className="min-h-11 rounded-xl border border-[#a9e5d7] bg-white px-3 text-sm font-bold text-[#0b2a2e]"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                )
              )}

              {saleMethod === "DEBT" && (
                <CreditWarning left={leftOf(saleDebtor)} amountCents={doneTarget.totalCents} currency={currency} />
              )}
              <button
                type="submit"
                disabled={pending}
                className="min-h-12 rounded-xl bg-[#1c8a5f] text-sm font-extrabold text-white shadow-sm disabled:opacity-50"
              >
                {pending ? "جارٍ الحفظ..." : "تأكيد الدفع وإصدار الفاتورة"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
