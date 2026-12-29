import React, { useState } from "react";
import type {
  BusinessType,
  Category,
  CurrencyCode,
  Debtor,
  PaymentMethod,
  PaymentProviderId,
  Product,
} from "../types";
import { formatMoney, parseMoneyToCents } from "../store";
import CreditWarning from "../../src/components/CreditWarning";
import { confirmOverLimit, creditLeft } from "../../src/lib/debtor";
import { BankProviderPicker } from "../components/SharedUI";
import { BarcodeScanButton } from "../components/BarcodeScanner";

type CartLine = {
  key: string;
  productId: string | null;
  name: string;
  qty: number;
  unitPriceCents: number;
  unitCostCents: number;
};

export default function SellView({
  businessType,
  categories,
  products,
  debtors,
  currency,
  onCompleteSale,
}: {
  businessType: BusinessType;
  categories: Category[];
  products: Product[];
  debtors: Debtor[];
  currency: CurrencyCode;
  onCompleteSale: (input: {
    items: { productId: string | null; name: string; qty: number; unitPriceCents: number; unitCostCents: number }[];
    method: PaymentMethod;
    provider?: PaymentProviderId;
    debtorId?: string;
    label?: string;
  }) => void;
}) {
  const isPharmacy = businessType === "PHARMACY";
  const [search, setSearch] = useState("");
  const [activeCat, setActiveCat] = useState<string>("ALL");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [showCustom, setShowCustom] = useState(products.length === 0);
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [customQty, setCustomQty] = useState("1");
  const [confirmMethod, setConfirmMethod] = useState<PaymentMethod | null>(null);
  const [provider, setProvider] = useState<PaymentProviderId>("BANK_OF_PALESTINE");
  const [debtorId, setDebtorId] = useState<string>(debtors[0]?.id ?? "");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const q = search.trim().toLowerCase();
  const visible = products.filter(
    (p) =>
      p.available &&
      (activeCat === "ALL" || p.categoryId === activeCat) &&
      (!q ||
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.activeIngredient && p.activeIngredient.toLowerCase().includes(q))),
  );

  const addProduct = (p: Product, strip = false) => {
    setErr("");
    setMsg("");
    const unitPrice = strip && p.stripsPerBox && p.stripsPerBox > 1
      ? (p.stripPriceCents ?? Math.round(p.priceCents / p.stripsPerBox))
      : p.priceCents;
    const unitCost = strip && p.stripsPerBox && p.stripsPerBox > 1
      ? Math.round(p.costCents / p.stripsPerBox)
      : p.costCents;
    const label = strip ? `${p.name} (شريط)` : p.name;
    const key = `${p.id}:${strip ? "STRIP" : "BOX"}`;

    setCart((prev) => {
      const idx = prev.findIndex((x) => x.key === key);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, qty: Number((x.qty + 1).toFixed(3)) } : x));
      }
      return [...prev, { key, productId: p.id, name: label, qty: 1, unitPriceCents: unitPrice, unitCostCents: unitCost }];
    });
  };

  const addCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    const cents = parseMoneyToCents(customPrice);
    const qty = Number(customQty.replace(",", "."));
    if (!cents || cents <= 0 || !Number.isFinite(qty) || qty <= 0) {
      setErr("أدخل السعر والكمية بشكل صحيح");
      return;
    }
    const name = customName.trim() || (businessType === "PRODUCE" ? "خضار / فواكه" : isPharmacy ? "دواء" : "بيع سريع");
    setCart((prev) => [
      ...prev,
      { key: `c-${Date.now()}-${Math.random()}`, productId: null, name, qty: Number(qty.toFixed(3)), unitPriceCents: cents, unitCostCents: 0 },
    ]);
    setCustomName("");
    setCustomPrice("");
    setCustomQty("1");
  };

  const totalCents = cart.reduce((s, i) => s + Math.round(i.qty * i.unitPriceCents), 0);

  const debtor = debtors.find((d) => d.id === debtorId);
  const debtLeft = debtor ? creditLeft(debtor.creditLimitCents, debtor.balanceCents) : null;

  const handleCheckout = () => {
    if (!confirmMethod || cart.length === 0) return;
    if (confirmMethod === "DEBT" && !debtorId) {
      setErr("اختر اسم الزبون من دفتر الديون");
      return;
    }
    if (confirmMethod === "DEBT" && !confirmOverLimit(debtor?.name ?? "", debtLeft, totalCents, currency)) return;
    onCompleteSale({
      items: cart.map((c) => ({
        productId: c.productId,
        name: c.name,
        qty: c.qty,
        unitPriceCents: c.unitPriceCents,
        unitCostCents: c.unitCostCents,
      })),
      method: confirmMethod,
      provider: confirmMethod === "DIGITAL" ? provider : undefined,
      debtorId: confirmMethod === "DEBT" ? debtorId : undefined,
    });
    setCart([]);
    setConfirmMethod(null);
    setMsg("تم حفظ الفاتورة في خانة الفواتير ✓");
  };

  return (
    <div className={`ck-split ${cart.length > 0 ? "ck-split--on" : ""}`}>
      <div className="ck-stack">
      <div style={{ display: "flex", gap: 8 }}>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && search.trim()) {
              const found = products.find((p) => p.barcode && p.barcode.toLowerCase() === search.trim().toLowerCase());
              if (found) {
                e.preventDefault();
                addProduct(found);
                setSearch("");
              }
            }
          }}
          placeholder="ابحث بالاسم أو امسح الباركود..."
          style={{ flex: 1, minWidth: 0, minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
        />
        {businessType !== "RESTAURANT" && (
          <BarcodeScanButton
            continuous
            label=""
            title="مسح الباركود (متواصل)"
            onDetected={(code) => {
              const found = products.find(
                (p) => p.available && p.barcode && p.barcode.toLowerCase() === code.toLowerCase(),
              );
              if (found) {
                addProduct(found);
                return {
                  ok: true,
                  text: `تمت إضافة: ${found.name}`,
                  itemName: found.name,
                  code: found.barcode || code,
                  onIncrement: () => addProduct(found),
                };
              }
              return { ok: false, text: `لا يوجد صنف للباركود: ${code}` };
            }}
          />
        )}
        <button
          type="button"
          onClick={() => setShowCustom((v) => !v)}
          style={{
            minHeight: 44,
            padding: "0 12px",
            borderRadius: 12,
            border: "1px solid var(--ck-border)",
            background: showCustom ? "var(--ck-emerald-700)" : "var(--ck-surface)",
            color: showCustom ? "#fff" : "var(--ck-text)",
            fontWeight: 800,
            fontSize: 12,
          }}
        >
          صنف حر
        </button>
      </div>

      {msg && (
        <div style={{ padding: 10, borderRadius: 12, background: "var(--ck-success-bg)", color: "var(--ck-success)", fontWeight: 800, fontSize: 13, textAlign: "center" }}>
          {msg}
        </div>
      )}
      {err && (
        <div style={{ padding: 10, borderRadius: 12, background: "var(--ck-danger-bg)", color: "var(--ck-danger)", fontWeight: 800, fontSize: 13, textAlign: "center" }}>
          {err}
        </div>
      )}

      {showCustom && (
        <form onSubmit={addCustomItem} className="ck-card ck-stack ck-stack-sm">
          <b style={{ fontSize: 13 }}>إضافة صنف حر / مبلغ مباشر</b>
          <input
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="اسم الصنف (اختياري)"
            style={{ minHeight: 42, borderRadius: 10, border: "1px solid var(--ck-border)", padding: "0 10px" }}
          />
          <div style={{ display: "flex", gap: 8 }}>
            <input
              required
              inputMode="decimal"
              dir="ltr"
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              placeholder="السعر"
              style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 10, border: "1px solid var(--ck-border)", padding: "0 10px", textAlign: "left" }}
            />
            <input
              required
              inputMode="decimal"
              dir="ltr"
              value={customQty}
              onChange={(e) => setCustomQty(e.target.value)}
              placeholder="الكمية"
              style={{ width: 84, minHeight: 42, borderRadius: 10, border: "1px solid var(--ck-border)", padding: "0 10px", textAlign: "center" }}
            />
            <button
              type="submit"
              style={{ minHeight: 42, padding: "0 14px", borderRadius: 10, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}
            >
              إضافة
            </button>
          </div>
        </form>
      )}

      {categories.length > 0 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
          <button
            type="button"
            onClick={() => setActiveCat("ALL")}
            style={{
              minHeight: 34,
              padding: "0 12px",
              borderRadius: 999,
              border: "1px solid var(--ck-border)",
              background: activeCat === "ALL" ? "var(--ck-emerald-700)" : "var(--ck-surface)",
              color: activeCat === "ALL" ? "#fff" : "var(--ck-text)",
              fontWeight: 700,
              fontSize: 12,
              whiteSpace: "nowrap",
            }}
          >
            الكل
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveCat(c.id)}
              style={{
                minHeight: 34,
                padding: "0 12px",
                borderRadius: 999,
                border: "1px solid var(--ck-border)",
                background: activeCat === c.id ? "var(--ck-emerald-700)" : "var(--ck-surface)",
                color: activeCat === c.id ? "#fff" : "var(--ck-text)",
                fontWeight: 700,
                fontSize: 12,
                whiteSpace: "nowrap",
              }}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {visible.length > 0 && (
        <div className="ck-grid ck-grid-2 ck-products">
          {visible.map((p) => (
            <div key={p.id} className="ck-card ck-stack ck-stack-sm">
              <button
                type="button"
                onClick={() => addProduct(p, false)}
                style={{ textAlign: "start", border: 0, background: "none", padding: 0 }}
              >
                <div style={{ fontWeight: 800, fontSize: 13 }}>{p.name}</div>
                <div className="ck-num" style={{ fontSize: 12, color: "var(--ck-accent)", fontWeight: 700 }}>
                  {formatMoney(p.priceCents, currency)} / {p.unit}
                </div>
              </button>
              {isPharmacy && p.stripsPerBox && p.stripsPerBox > 1 && (
                <button
                  type="button"
                  onClick={() => addProduct(p, true)}
                  style={{
                    minHeight: 30,
                    borderRadius: 8,
                    border: "1px solid var(--ck-border)",
                    background: "var(--ck-emerald-50)",
                    color: "var(--ck-accent-strong)",
                    fontWeight: 700,
                    fontSize: 11,
                  }}
                >
                  + شريط ({formatMoney(p.stripPriceCents ?? Math.round(p.priceCents / p.stripsPerBox), currency)})
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      </div>

      {cart.length > 0 && (
        <div className="ck-card ck-stack ck-stack-sm ck-split__side" style={{ borderColor: "var(--ck-emerald-600)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800 }}>
            <span>السلة ({cart.length})</span>
            <button
              type="button"
              onClick={() => setCart([])}
              style={{ border: 0, background: "none", color: "var(--ck-danger)", fontSize: 12, fontWeight: 700 }}
            >
              تفريغ
            </button>
          </div>
          {cart.map((c) => (
            <div key={c.key} className="ck-line" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{c.name}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  onClick={() =>
                    setCart((prev) =>
                      prev.map((x) => (x.key === c.key ? { ...x, qty: Number((x.qty - 1).toFixed(3)) } : x)).filter((x) => x.qty > 0),
                    )
                  }
                  style={{ width: 28, height: 28, borderRadius: 8, border: "1px solid var(--ck-border)", background: "var(--ck-surface)" }}
                >
                  -
                </button>
                <b className="ck-num">{c.qty}</b>
                <button
                  type="button"
                  onClick={() =>
                    setCart((prev) =>
                      prev.map((x) => (x.key === c.key ? { ...x, qty: Number((x.qty + 1).toFixed(3)) } : x)),
                    )
                  }
                  style={{ width: 28, height: 28, borderRadius: 8, border: "1px solid var(--ck-border)", background: "var(--ck-surface)" }}
                >
                  +
                </button>
                <b className="ck-num" style={{ minWidth: 62, textAlign: "end", fontSize: 13 }}>
                  {formatMoney(Math.round(c.qty * c.unitPriceCents), currency)}
                </b>
              </div>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--ck-border)", paddingTop: 8, fontWeight: 800, fontSize: 18 }}>
            <span>الإجمالي</span>
            <span className="ck-num" style={{ color: "var(--ck-accent)" }}>{formatMoney(totalCents, currency)}</span>
          </div>

          {confirmMethod ? (
            <div className="ck-stack ck-stack-sm" style={{ padding: 10, borderRadius: 14, background: "var(--ck-emerald-50)" }}>
              {confirmMethod === "DIGITAL" && <BankProviderPicker value={provider} onChange={setProvider} />}
              {confirmMethod === "DEBT" && (
                debtors.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--ck-danger)", fontWeight: 700, textAlign: "center" }}>
                    أضف زبوناً في دفتر الديون أولاً
                  </div>
                ) : (
                  <select
                    value={debtorId}
                    onChange={(e) => setDebtorId(e.target.value)}
                    style={{ minHeight: 42, borderRadius: 10, border: "1px solid var(--ck-border)", padding: "0 10px" }}
                  >
                    {debtors.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                )
              )}
              {confirmMethod === "DEBT" && <CreditWarning left={debtLeft} amountCents={totalCents} currency={currency} />}
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={handleCheckout}
                  style={{ flex: 1, minHeight: 44, borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}
                >
                  تأكيد وحفظ
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmMethod(null)}
                  style={{ flex: 1, minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", background: "var(--ck-surface)", fontWeight: 700 }}
                >
                  إلغاء
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              <button
                type="button"
                onClick={() => setConfirmMethod("CASH")}
                style={{ minHeight: 46, borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}
              >
                نقدي
              </button>
              <button
                type="button"
                onClick={() => setConfirmMethod("DIGITAL")}
                style={{ minHeight: 46, borderRadius: 12, border: 0, background: "#e87744", color: "#fff", fontWeight: 800 }}
              >
                إلكتروني
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!debtorId && debtors[0]) setDebtorId(debtors[0].id);
                  setConfirmMethod("DEBT");
                }}
                style={{ minHeight: 46, borderRadius: 12, border: 0, background: "#d98236", color: "#fff", fontWeight: 800 }}
              >
                دين
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
