"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatMoney, parseMoneyToCents } from "@/lib/money";
import { formatPharmacyStock, formatQty, type BusinessType } from "@/lib/business";
import { newUuid } from "@/lib/uuid";
import { withNetworkTimeout } from "@/lib/net";
import { enqueueSyncItem, saveOfflineInvoice, setOfflineCache } from "@/lib/offline-db";
import BarcodeScanButton from "@/components/BarcodeScanButton";
import BankProviderPicker from "@/components/BankProviderPicker";
import CreditWarning from "@/components/CreditWarning";
import { confirmOverLimit } from "@/lib/debtor";
import type { PaymentProviderId } from "@/lib/payment-providers";
import { createQuickSale } from "./actions";

type Product = {
  id: string;
  name: string;
  unit: string;
  barcode?: string | null;
  activeIngredient?: string | null;
  stripsPerBox?: number;
  stripPriceCents?: number | null;
  expiryDate?: string | null;
  priceCents: number;
  tracksStock: boolean;
  stockQty: number;
};

type Category = {
  id: string;
  name: string;
  products: Product[];
};

type CartLine = {
  key: string;
  productId: string | null;
  saleMode: "BOX" | "STRIP";
  name: string;
  unit: string;
  qty: number;
  unitPriceCents: number;
};

const WEIGHT_UNITS = new Set(["كيلو", "كجم", "كغ"]);
const WEIGHT_PRESETS = [0.25, 0.5, 1, 1.5, 2, 3];

function expiryStatus(isoDate?: string | null): "expired" | "soon" | null {
  if (!isoDate) return null;
  const now = new Date();
  const exp = new Date(`${isoDate}T12:00:00Z`);
  const diffDays = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return "expired";
  if (diffDays <= 45) return "soon";
  return null;
}

export default function QuickSaleClient({
  categories,
  businessType,
  branchName,
  cashierName,
  currency = "ILS",
  debtors = [],
}: {
  categories: Category[];
  businessType: BusinessType;
  branchName: string;
  cashierName: string;
  currency?: string;
  debtors?: { id: string; name: string; creditLeftCents: number | null }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const isPharmacy = businessType === "PHARMACY";

  useEffect(() => {
    if (categories.length > 0) {
      setOfflineCache("sell_categories", categories);
    }
  }, [categories]);

  const [activeCat, setActiveCat] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [label, setLabel] = useState("");
  const [editingQtyKey, setEditingQtyKey] = useState<string | null>(null);
  const [customQtyText, setCustomQtyText] = useState("");

  // Quick freeform item ("صنف حر / مبلغ مباشر")
  const [showCustom, setShowCustom] = useState(categories.length === 0);
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [customQty, setCustomQty] = useState("1");

  const [confirm, setConfirm] = useState<"CASH" | "DIGITAL" | "DEBT" | null>(null);
  const [provider, setProvider] = useState<PaymentProviderId>("BANK_OF_PALESTINE");
  const [debtorId, setDebtorId] = useState(debtors[0]?.id ?? "");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const payId = useRef<string | null>(null);

  const allProducts = categories.flatMap((c) => c.products);
  const qLower = search.trim().toLowerCase();
  const visibleProducts = (activeCat === "ALL" ? allProducts : categories.find((c) => c.id === activeCat)?.products ?? []).filter(
    (p) =>
      !qLower ||
      p.name.toLowerCase().includes(qLower) ||
      (p.barcode && p.barcode.toLowerCase().includes(qLower)) ||
      (p.activeIngredient && p.activeIngredient.toLowerCase().includes(qLower)),
  );

  const totalCents = cart.reduce((s, l) => s + Math.round(l.qty * l.unitPriceCents), 0);

  const addProduct = (p: Product, mode: "BOX" | "STRIP" = "BOX") => {
    setError("");
    setConfirm(null);
    payId.current = null;
    const strips = p.stripsPerBox ?? 1;
    const isStrip = mode === "STRIP" && strips > 1;
    const lineKey = isStrip ? `${p.id}:STRIP` : `${p.id}:BOX`;
    const unitPrice = isStrip ? (p.stripPriceCents ?? Math.round(p.priceCents / strips)) : p.priceCents;
    const lineName = isStrip ? `${p.name} (شريط)` : strips > 1 ? `${p.name} (علبة)` : p.name;
    const lineUnit = isStrip ? "شريط" : p.unit;

    setCart((prev) => {
      const idx = prev.findIndex((x) => x.key === lineKey);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: Number((next[idx].qty + 1).toFixed(3)) };
        return next;
      }
      return [
        ...prev,
        {
          key: lineKey,
          productId: p.id,
          saleMode: isStrip ? "STRIP" : "BOX",
          name: lineName,
          unit: lineUnit,
          qty: 1,
          unitPriceCents: unitPrice,
        },
      ];
    });
  };

  const handleBarcodeMatch = (code: string) => {
    const clean = code.trim().toLowerCase();
    const match = allProducts.find((p) => p.barcode?.trim().toLowerCase() === clean);
    if (match) {
      addProduct(match, "BOX");
      setSearch("");
    } else {
      setSearch(code);
    }
  };

  const updateQty = (key: string, nextQty: number) => {
    setError("");
    setConfirm(null);
    payId.current = null;
    const rounded = Number(nextQty.toFixed(3));
    if (!Number.isFinite(rounded) || rounded <= 0) {
      setCart((prev) => prev.filter((x) => x.key !== key));
      if (editingQtyKey === key) setEditingQtyKey(null);
      return;
    }
    setCart((prev) => prev.map((x) => (x.key === key ? { ...x, qty: rounded } : x)));
  };

  const addCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const price = parseMoneyToCents(customPrice);
    const qty = Number(customQty.replace(",", "."));
    if (price === null || price <= 0) {
      setError("أدخل سعراً صالحاً للصنف الحر");
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("أدخل كمية أكبر من صفر");
      return;
    }
    const defaultName = businessType === "PRODUCE" ? "خضار / فواكه" : isPharmacy ? "مستحضر صيدلاني" : "بيع سريع";
    const name = customName.trim() || defaultName;
    payId.current = null;
    setCart((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: null,
        saleMode: "BOX",
        name,
        unit: businessType === "PRODUCE" ? "كيلو" : isPharmacy ? "علبة" : "قطعة",
        qty: Number(qty.toFixed(3)),
        unitPriceCents: price,
      },
    ]);
    setCustomName("");
    setCustomPrice("");
    setCustomQty("1");
    setShowCustom(false);
  };

  const checkout = (method: "CASH" | "DIGITAL" | "DEBT") =>
    startTransition(async () => {
      setError("");
      setSuccessMsg("");
      if (method === "DEBT" && !debtorId) {
        setError("اختر اسم الزبون من دفتر الديون");
        return;
      }
      const chosenDebtor = debtors.find((d) => d.id === debtorId);
      if (method === "DEBT" && !confirmOverLimit(chosenDebtor?.name ?? "", chosenDebtor?.creditLeftCents, totalCents, currency)) return;
      payId.current ??= newUuid();
      const uuid = payId.current;
      const payload = {
        clientUuid: uuid,
        method,
        provider: method === "DIGITAL" ? provider : undefined,
        debtorId: method === "DEBT" ? debtorId : undefined,
        label: label.trim() || undefined,
        items: cart.map((l) => ({
          productId: l.productId,
          name: l.name,
          qty: l.qty,
          unitPriceCents: l.unitPriceCents,
          saleMode: l.saleMode,
        })),
      };

      const saveOfflineAndOpen = async () => {
        await saveOfflineInvoice({
          uuid,
          branchName,
          cashierName,
          tableName: method === "DEBT" ? (chosenDebtor?.name ?? "دين") : (payload.label ?? (isPharmacy ? "صرف صيدلية" : "بيع مباشر")),
          method,
          provider: method === "DIGITAL" ? provider : undefined,
          totalCents,
          createdAt: new Date().toISOString(),
          items: cart.map((l) => ({ name: l.name, qty: l.qty, unitPriceCents: l.unitPriceCents })),
        });
        await enqueueSyncItem({
          id: uuid,
          kind: "QUICK_SALE",
          label: `${isPharmacy ? "صرف دواء" : "بيع سريع"} · ${formatMoney(totalCents, currency)}`,
          payload,
          createdAt: Date.now(),
        });
        setCart([]);
        setConfirm(null);
        setLabel("");
        payId.current = null;
        setSuccessMsg("تم حفظ الفاتورة محلياً وإضافتها لقائمة الفواتير ✓");
      };

      if (!navigator.onLine) {
        await saveOfflineAndOpen();
        return;
      }

      try {
        const res = await withNetworkTimeout(createQuickSale(payload));
        if (res.invoiceId) {
          setCart([]);
          setConfirm(null);
          setLabel("");
          payId.current = null;
          setSuccessMsg("تم الدفع وحفظ الفاتورة في خانة الفواتير ✓");
          router.refresh();
        } else {
          setError(res.error ?? "تعذّر إتمام البيع");
        }
      } catch {
        await saveOfflineAndOpen();
      }
    });

  return (
    <div className="ck-split ck-split--on">
      <div className="ck-stack">
      {successMsg && (
        <p role="status" className="rounded-xl border border-[#c4e2d0] bg-[#e0f5ec] p-3 text-center text-sm font-bold text-[#1c8a5f]">
          {successMsg}
        </p>
      )}
      {/* Search + Barcode + Custom item toggle */}
      <div className="flex gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && search.trim()) {
              e.preventDefault();
              handleBarcodeMatch(search);
            }
          }}
          placeholder={isPharmacy ? "ابحث باسم الدواء، المادة الفعالة، أو الباركود..." : "ابحث بالاسم أو امسح الباركود..."}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm"
        />
        <BarcodeScanButton onDetected={handleBarcodeMatch} />
        <button
          type="button"
          onClick={() => setShowCustom((v) => !v)}
          className={`min-h-11 shrink-0 rounded-xl border px-3 text-xs font-bold transition ${
            showCustom ? "border-[#0b888f] bg-[#0b888f] text-white" : "border-[#0b888f] bg-[#e8faf5] text-[#0b888f]"
          }`}
        >
          + مبلغ حر
        </button>
      </div>

      {/* Quick custom / freeform item form */}
      {showCustom && (
        <form onSubmit={addCustomItem} className="ck-card ck-stack-sm flex flex-col gap-2 border-[#a9e5d7] bg-[#e8faf5]">
          <div className="flex items-center justify-between">
            <b className="text-sm text-[#0a6c78]">{isPharmacy ? "إضافة مستحضر أو مبلغ سريع" : "إضافة صنف أو مبلغ سريع"}</b>
            {categories.length > 0 && (
              <button type="button" onClick={() => setShowCustom(false)} className="text-xs font-bold text-[#547276]">
                إغلاق
              </button>
            )}
          </div>
          <input
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder={
              businessType === "PRODUCE"
                ? "اسم الصنف (مثال: بندورة بلدية)"
                : isPharmacy
                  ? "اسم الدواء / المستحضر (اختياري)"
                  : "اسم الصنف (اختياري)"
            }
            className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm"
          />
          <div className="flex gap-2">
            <input
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              inputMode="decimal"
              dir="ltr"
              placeholder="السعر"
              required
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#d7ece7] bg-white px-3 text-left text-sm"
            />
            <input
              value={customQty}
              onChange={(e) => setCustomQty(e.target.value)}
              inputMode="decimal"
              dir="ltr"
              placeholder="الكمية"
              className="min-h-11 w-24 rounded-xl border border-[#d7ece7] bg-white px-3 text-left text-sm"
            />
            <button type="submit" className="min-h-11 rounded-xl bg-[#0b888f] px-4 text-sm font-bold text-white">
              إضافة
            </button>
          </div>
        </form>
      )}

      {/* Categories & Products */}
      {categories.length === 0 ? (
        <div className="ck-card text-sm text-[#547276]">
          لا توجد {isPharmacy ? "أدوية" : "أصناف"} مسجلة بعد. يمكنك استخدام <b>+ مبلغ حر</b> بالأعلى أو{" "}
          <Link href="/menu" className="font-bold text-[#0b888f] underline">
            إضافتها من هنا
          </Link>
          .
        </div>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCat("ALL")}
              className={`min-h-10 whitespace-nowrap rounded-full border px-4 text-sm font-bold ${
                activeCat === "ALL" ? "border-[#0b888f] bg-[#0b888f] text-white" : "border-[#d7ece7] bg-white text-[#0b2a2e]"
              }`}
            >
              الكل
            </button>
            {categories.map((c) => (
              <button
                type="button"
                key={c.id}
                onClick={() => setActiveCat(c.id)}
                className={`min-h-10 whitespace-nowrap rounded-full border px-4 text-sm font-bold ${
                  activeCat === c.id ? "border-[#0b888f] bg-[#0b888f] text-white" : "border-[#d7ece7] bg-white text-[#0b2a2e]"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {visibleProducts.map((p) => {
              const strips = p.stripsPerBox ?? 1;
              const hasStrips = isPharmacy && strips > 1;
              const stripPrice = p.stripPriceCents ?? Math.round(p.priceCents / strips);
              const exp = isPharmacy ? expiryStatus(p.expiryDate) : null;

              if (hasStrips) {
                return (
                  <div key={p.id} className="ck-card flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <b className="block truncate text-sm text-[#0b2a2e]">{p.name}</b>
                        {p.activeIngredient && (
                          <span className="block truncate text-[11px] text-[#547276]">{p.activeIngredient}</span>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-0.5">
                        {exp === "expired" && <span className="ck-badge ck-badge--unpaid text-[10px]">منتهي الصلاحية</span>}
                        {exp === "soon" && <span className="ck-badge ck-badge--awaiting text-[10px]">قريب الانتهاء</span>}
                        {p.tracksStock && (
                          <span className={`text-[11px] font-bold ${p.stockQty <= 2 ? "text-[#d64545]" : "text-[#547276]"}`}>
                            {formatPharmacyStock(p.stockQty, strips)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => addProduct(p, "BOX")}
                        className="min-h-10 flex-1 rounded-xl bg-[#0b888f] px-2 text-xs font-bold text-white active:scale-[0.98]"
                      >
                        + علبة (<span className="ck-num">{formatMoney(p.priceCents, currency)}</span>)
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => addProduct(p, "STRIP")}
                        className="min-h-10 flex-1 rounded-xl border border-[#0b888f] bg-[#e8faf5] px-2 text-xs font-bold text-[#0b888f] active:scale-[0.98]"
                      >
                        + شريط (<span className="ck-num">{formatMoney(stripPrice, currency)}</span>)
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <button
                  type="button"
                  key={p.id}
                  disabled={pending}
                  onClick={() => addProduct(p, "BOX")}
                  className="ck-card ck-card--interactive flex min-h-20 flex-col items-start justify-between gap-1.5 text-right active:scale-[0.98]"
                >
                  <div className="flex w-full items-start justify-between gap-1">
                    <div className="min-w-0">
                      <b className="line-clamp-2 text-sm leading-snug">{p.name}</b>
                      {p.activeIngredient && (
                        <span className="block truncate text-[11px] text-[#547276]">{p.activeIngredient}</span>
                      )}
                    </div>
                    <span className="shrink-0 rounded-full bg-[#e8faf5] px-2 py-0.5 text-[10px] font-bold text-[#0b888f]">
                      {p.unit}
                    </span>
                  </div>
                  <div className="flex w-full items-center justify-between text-xs">
                    <span className="ck-num font-extrabold text-[#0b888f]">{formatMoney(p.priceCents, currency)}</span>
                    <div className="flex items-center gap-1.5">
                      {exp === "expired" && <span className="ck-badge ck-badge--unpaid text-[10px]">منتهي</span>}
                      {exp === "soon" && <span className="ck-badge ck-badge--awaiting text-[10px]">قريب الانتهاء</span>}
                      {p.tracksStock && (
                        <span className={p.stockQty <= 5 ? "font-bold text-[#d64545]" : "text-[#547276]"}>
                          متوفر {formatQty(p.stockQty)}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      </div>

      {/* Current Cart / Bill */}
      <section className="ck-card ck-card--elevated ck-split__side flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#0b2a2e]">الفاتورة الحالية</h2>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => { setCart([]); setConfirm(null); setError(""); }}
              className="text-xs font-bold text-[#d64545]"
            >
              إفراغ
            </button>
          )}
        </div>

        {cart.length === 0 ? (
          <p className="text-sm text-[#547276]">
            {isPharmacy ? "اختر دواءً أو امسح الباركود لإضافته إلى الفاتورة." : "اضغط على أي صنف لإضافته إلى الفاتورة."}
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {cart.map((item) => {
              const step = WEIGHT_UNITS.has(item.unit) || businessType === "PRODUCE" ? 0.5 : 1;
              const isEditing = editingQtyKey === item.key;
              return (
                <div key={item.key} className="flex flex-col gap-2 rounded-xl border border-[#d7ece7] bg-[#f2fbf8]/70 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold text-sm">{item.name}</div>
                      <div className="text-xs text-[#547276]">
                        <span className="ck-num">{formatMoney(item.unitPriceCents, currency)}</span> / {item.unit} ·{" "}
                        <b className="ck-num text-[#0b888f]">{formatMoney(Math.round(item.qty * item.unitPriceCents), currency)}</b>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={pending}
                        aria-label="إنقاص"
                        onClick={() => updateQty(item.key, item.qty - step)}
                        className="size-10 rounded-xl border border-[#d7ece7] bg-white text-lg font-bold"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQtyKey(isEditing ? null : item.key);
                          setCustomQtyText(formatQty(item.qty));
                        }}
                        className="ck-num min-w-12 rounded-xl border border-[#d2f5ec] bg-[#e8faf5] px-2 py-2 text-center text-sm font-extrabold text-[#0b888f]"
                        title="تعديل الكمية"
                      >
                        {formatQty(item.qty)}
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        aria-label="زيادة"
                        onClick={() => updateQty(item.key, item.qty + step)}
                        className="size-10 rounded-xl bg-[#0b888f] text-lg font-bold text-white"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[#d7ece7] pt-2">
                      {(isPharmacy ? [1, 2, 3, 4, 5] : WEIGHT_PRESETS).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => { updateQty(item.key, w); setEditingQtyKey(null); }}
                          className="rounded-lg border border-[#d7ece7] bg-white px-2.5 py-1 text-xs font-bold text-[#0b888f]"
                        >
                          {w}
                        </button>
                      ))}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const val = Number(customQtyText.replace(",", "."));
                          if (Number.isFinite(val)) updateQty(item.key, val);
                          setEditingQtyKey(null);
                        }}
                        className="flex flex-1 items-center gap-1"
                      >
                        <input
                          value={customQtyText}
                          onChange={(e) => setCustomQtyText(e.target.value)}
                          inputMode="decimal"
                          dir="ltr"
                          className="h-8 w-20 rounded-lg border border-[#d7ece7] bg-white px-2 text-center text-xs"
                        />
                        <button type="submit" className="h-8 rounded-lg bg-[#0b888f] px-2.5 text-xs font-bold text-white">
                          تطبيق
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              );
            })}

            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={40}
              placeholder={isPharmacy ? "اسم المريض أو ملاحظة الوصفة (اختياري)" : "اسم الزبون أو ملاحظة (اختياري — الافتراضي: بيع مباشر)"}
              className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm"
            />
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[#d7ece7] pt-3 text-xl font-extrabold">
          <span>الإجمالي</span>
          <span className="ck-num text-[#0b888f]">{formatMoney(totalCents, currency)}</span>
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-sm font-bold text-[#d64545]">
            {error}
          </p>
        )}

        {cart.length > 0 && (
          confirm ? (
            <div className="flex flex-col gap-2 rounded-2xl border-2 border-[#0b888f] bg-[#e8faf5] p-3">
              <p className="text-center text-base font-extrabold text-[#074f59]">
                تأكيد {confirm === "DEBT" ? "تسجيل دين" : "تحصيل"}{" "}
                <span className="ck-num">{formatMoney(totalCents, currency)}</span>{" "}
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
                <CreditWarning left={debtors.find((d) => d.id === debtorId)?.creditLeftCents} amountCents={totalCents} currency={currency} />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => checkout(confirm)}
                  className="min-h-13 flex-1 rounded-xl bg-[#0b888f] font-bold text-white disabled:opacity-50"
                >
                  {pending ? "جارٍ الحفظ..." : "تأكيد وإصدار الفاتورة"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setConfirm(null)}
                  className="min-h-13 flex-1 rounded-xl border border-[#d7ece7] bg-white font-bold"
                >
                  إلغاء
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirm("CASH")}
                className="min-h-13 flex-1 rounded-xl bg-[#0b888f] font-bold text-white shadow-sm disabled:opacity-50"
              >
                دفع نقدي
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirm("DIGITAL")}
                className="min-h-13 flex-1 rounded-xl bg-[#e87744] font-bold text-white shadow-sm disabled:opacity-50"
              >
                دفع إلكتروني
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirm("DEBT")}
                className="min-h-13 flex-1 rounded-xl bg-[#d98236] font-bold text-white shadow-sm disabled:opacity-50"
              >
                دين
              </button>
            </div>
          )
        )}
      </section>
    </div>
  );
}
