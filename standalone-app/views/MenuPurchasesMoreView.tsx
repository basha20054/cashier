import React, { useState } from "react";
import {
  BUSINESS_OPTIONS,
  type BusinessType,
  type Category,
  type CurrencyCode,
  type Expense,
  type LocalAccount,
  type PaymentMethod,
  type Product,
  type Purchase,
} from "../types";
import { fmtDateTime, formatMoney, parseMoneyToCents } from "../store";
import { WhatsAppSupportCard } from "../components/SharedUI";

export function MenuView({
  businessType,
  categories,
  products,
  currency,
  onAddCategory,
  onAddProduct,
  onDeleteProduct,
}: {
  businessType: BusinessType;
  categories: Category[];
  products: Product[];
  currency: CurrencyCode;
  onAddCategory: (name: string) => string;
  onAddProduct: (input: Omit<Product, "id" | "accountId">) => void;
  onDeleteProduct: (id: string) => void;
}) {
  const isPharmacy = businessType === "PHARMACY";
  const biz = BUSINESS_OPTIONS.find((b) => b.value === businessType);
  const [catName, setCatName] = useState("");
  const [name, setName] = useState("");
  const [catId, setCatId] = useState(categories[0]?.id ?? "");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("0");
  const [barcode, setBarcode] = useState("");
  const [strips, setStrips] = useState("1");

  return (
    <div className="ck-stack">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!catName.trim()) return;
          const id = onAddCategory(catName.trim());
          setCatId(id);
          setCatName("");
        }}
        className="ck-card"
        style={{ display: "flex", gap: 8 }}
      >
        <input
          required
          value={catName}
          onChange={(e) => setCatName(e.target.value)}
          placeholder="إضافة قسم / فئة جديدة..."
          style={{ flex: 1, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
        />
        <button type="submit" style={{ minHeight: 42, padding: "0 16px", borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}>
          إضافة قسم
        </button>
      </form>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const pCents = parseMoneyToCents(price);
          const cCents = parseMoneyToCents(cost) ?? 0;
          if (!name.trim() || !pCents || pCents <= 0) return;
          const finalCat = catId || categories[0]?.id || onAddCategory("عام");
          onAddProduct({
            categoryId: finalCat,
            name: name.trim(),
            unit: biz?.defaultUnit ?? "قطعة",
            priceCents: pCents,
            costCents: cCents,
            stockQty: 0,
            tracksStock: false,
            barcode: barcode.trim() || undefined,
            stripsPerBox: isPharmacy ? Math.max(1, Number(strips) || 1) : 1,
            available: true,
          });
          setName("");
          setPrice("");
          setBarcode("");
        }}
        className="ck-card ck-stack ck-stack-sm"
      >
        <b style={{ fontSize: 14 }}>إضافة صنف جديد</b>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="اسم الصنف"
          style={{ minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
        />
        <div style={{ display: "flex", gap: 8 }}>
          <input
            required
            inputMode="decimal"
            dir="ltr"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="سعر البيع"
            style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
          />
          <input
            inputMode="decimal"
            dir="ltr"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            placeholder="التكلفة"
            style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
          />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {categories.length > 0 && (
            <select
              value={catId || categories[0]?.id}
              onChange={(e) => setCatId(e.target.value)}
              style={{ flex: 1, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 8px" }}
            >
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          <input
            dir="ltr"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            placeholder="باركود (اختياري)"
            style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
          />
        </div>
        {isPharmacy && (
          <input
            type="number"
            min={1}
            value={strips}
            onChange={(e) => setStrips(e.target.value)}
            placeholder="عدد الأشرطة في العلبة"
            style={{ minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
          />
        )}
        <button type="submit" style={{ minHeight: 44, borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}>
          حفظ الصنف
        </button>
      </form>

      <div className="ck-stack ck-stack-sm">
        {products.map((p) => (
          <div key={p.id} className="ck-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <b style={{ fontSize: 14 }}>{p.name}</b>
              <div className="ck-num" style={{ fontSize: 12, color: "var(--ck-emerald-700)" }}>{formatMoney(p.priceCents, currency)}</div>
            </div>
            <button
              type="button"
              onClick={() => onDeleteProduct(p.id)}
              style={{ minHeight: 34, padding: "0 10px", borderRadius: 8, border: 0, background: "var(--ck-danger-bg)", color: "var(--ck-danger)", fontWeight: 700, fontSize: 12 }}
            >
              حذف
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PurchasesView({
  purchases,
  expenses,
  currency,
  onAddPurchase,
  onAddExpense,
}: {
  purchases: Purchase[];
  expenses: Expense[];
  currency: CurrencyCode;
  onAddPurchase: (input: { supplier: string; method: PaymentMethod; totalCents: number; paidCents: number; note?: string }) => void;
  onAddExpense: (title: string, amountCents: number) => void;
}) {
  const [supplier, setSupplier] = useState("");
  const [total, setTotal] = useState("");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");

  return (
    <div className="ck-stack">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const tCents = parseMoneyToCents(total);
          const pCents = parseMoneyToCents(paid) ?? tCents;
          if (!supplier.trim() || !tCents || tCents <= 0) return;
          onAddPurchase({ supplier: supplier.trim(), method, totalCents: tCents, paidCents: pCents ?? tCents });
          setSupplier("");
          setTotal("");
          setPaid("");
        }}
        className="ck-card ck-stack ck-stack-sm"
      >
        <b style={{ fontSize: 14 }}>تسجيل فاتورة مشتريات</b>
        <input required value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="اسم المورد" style={{ minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }} />
        <div style={{ display: "flex", gap: 8 }}>
          <input required inputMode="decimal" dir="ltr" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="الإجمالي" style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }} />
          <input inputMode="decimal" dir="ltr" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="الدفعة الأولى" style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }} />
        </div>
        <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} style={{ minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 8px" }}>
          <option value="CASH">نقدي</option>
          <option value="DIGITAL">إلكتروني</option>
          <option value="DEBT">ذمة / آجل</option>
        </select>
        <button type="submit" style={{ minHeight: 44, borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}>حفظ المشتريات</button>
      </form>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const c = parseMoneyToCents(expAmount);
          if (!expTitle.trim() || !c || c <= 0) return;
          onAddExpense(expTitle.trim(), c);
          setExpTitle("");
          setExpAmount("");
        }}
        className="ck-card ck-stack ck-stack-sm"
      >
        <b style={{ fontSize: 14 }}>تسجيل مصروف تشغيلي</b>
        <div style={{ display: "flex", gap: 8 }}>
          <input required value={expTitle} onChange={(e) => setExpTitle(e.target.value)} placeholder="البند (إيجار، كهرباء...)" style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }} />
          <input required inputMode="decimal" dir="ltr" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} placeholder="المبلغ" style={{ width: 96, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }} />
        </div>
        <button type="submit" style={{ minHeight: 42, borderRadius: 12, border: 0, background: "#e87744", color: "#fff", fontWeight: 800 }}>حفظ المصروف</button>
      </form>

      {purchases.slice(0, 10).map((p) => (
        <div key={p.id} className="ck-card" style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
          <div><b>{p.supplier}</b><div style={{ fontSize: 11, color: "var(--ck-text-muted)" }}>{fmtDateTime(p.purchasedAt)}</div></div>
          <div style={{ textAlign: "end" }}>
            <b className="ck-num">{formatMoney(p.totalCents, currency)}</b>
            {p.paidCents < p.totalCents && (
              <div style={{ fontSize: 11, color: "var(--ck-payable-text)" }}>متبقي: {formatMoney(p.totalCents - p.paidCents, currency)}</div>
            )}
          </div>
        </div>
      ))}
      {expenses.slice(0, 10).map((ex) => (
        <div key={ex.id} className="ck-card" style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
          <span>{ex.title}</span>
          <b className="ck-num" style={{ color: "var(--ck-payable-text)" }}>{formatMoney(ex.amountCents, currency)}</b>
        </div>
      ))}
    </div>
  );
}

export function MoreView({
  account,
  pendingSyncCount = 0,
  statusNotice,
  onClearNotice,
  onChangeCurrency,
  onSwitchAccount,
  onOpenPurchases,
  onOpenDebts,
  onOpenSubscription,
  onExportBackup,
  onImportBackup,
}: {
  account: LocalAccount;
  pendingSyncCount?: number;
  statusNotice?: { type: "success" | "error"; text: string } | null;
  onClearNotice?: () => void;
  onChangeCurrency: (c: CurrencyCode) => void;
  onSwitchAccount: () => void;
  onOpenPurchases?: () => void;
  onOpenDebts?: () => void;
  onOpenSubscription?: () => void;
  onExportBackup: () => void;
  onImportBackup: (rawJson: string) => void;
}) {
  const biz = BUSINESS_OPTIONS.find((b) => b.value === account.businessType);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
  return (
    <div className="ck-stack">
      {statusNotice && (
        <div
          className="ck-card"
          style={{
            background: statusNotice.type === "success" ? "var(--ck-success-bg)" : "var(--ck-danger-bg)",
            borderColor: statusNotice.type === "success" ? "var(--ck-success)" : "var(--ck-danger)",
            color: statusNotice.type === "success" ? "var(--ck-success)" : "var(--ck-danger)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            fontWeight: 800,
            fontSize: 13,
          }}
        >
          <span>{statusNotice.text}</span>
          {onClearNotice && (
            <button
              type="button"
              onClick={onClearNotice}
              style={{ border: 0, background: "transparent", color: "inherit", fontWeight: 900, fontSize: 16, cursor: "pointer" }}
            >
              ×
            </button>
          )}
        </div>
      )}

      <div className="ck-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div>
          <b style={{ fontSize: 16 }}>{account.shopName}</b>
          <div style={{ fontSize: 12, color: "var(--ck-text-muted)" }}>
            {account.ownerName} ·{" "}
            {pendingSyncCount > 0
              ? `في انتظار المزامنة (${pendingSyncCount})`
              : isOnline
                ? "متزامن تلقائياً مع حسابك"
                : "محفوظ محلياً (بدون إنترنت)"}
          </div>
        </div>
        <span className="ck-badge ck-badge--info">{biz?.shortLabel}</span>
      </div>

      <div className="ck-card ck-stack ck-stack-sm">
        <b style={{ fontSize: 13 }}>العملة</b>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {(
            [
              { v: "ILS", l: "₪ شيكل" },
              { v: "EUR", l: "€ يورو" },
            ] as const
          ).map((c) => (
            <button
              key={c.v}
              type="button"
              onClick={() => onChangeCurrency(c.v)}
              style={{
                minHeight: 42,
                borderRadius: 12,
                border: "1px solid var(--ck-border)",
                background: account.currency === c.v ? "var(--ck-emerald-700)" : "var(--ck-surface)",
                color: account.currency === c.v ? "#fff" : "var(--ck-text)",
                fontWeight: 800,
              }}
            >
              {c.l}
            </button>
          ))}
        </div>
      </div>

      {onOpenSubscription && (
        <button
          type="button"
          onClick={onOpenSubscription}
          className="ck-card ck-card--interactive"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
            textAlign: "start",
            fontWeight: 800,
            background: "var(--ck-emerald-50)",
            borderColor: "var(--ck-emerald-600)",
            color: "var(--ck-emerald-900)",
          }}
        >
          <span>الاشتراك والتجديد (كود تفعيل / إيصال)</span>
          <span>‹</span>
        </button>
      )}

      {onOpenDebts && (
        <button
          type="button"
          onClick={onOpenDebts}
          className="ck-card ck-card--interactive"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", textAlign: "start", fontWeight: 800 }}
        >
          <span>دفتر الديون</span>
          <span>‹</span>
        </button>
      )}

      {onOpenPurchases && (
        <button
          type="button"
          onClick={onOpenPurchases}
          className="ck-card ck-card--interactive"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", textAlign: "start", fontWeight: 800 }}
        >
          <span>المشتريات والمصاريف</span>
          <span>‹</span>
        </button>
      )}

      <button
        type="button"
        onClick={onExportBackup}
        className="ck-card ck-card--interactive"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", textAlign: "start", fontWeight: 800 }}
      >
        <span>نسخ احتياطي للبيانات (JSON)</span>
        <span>⬇</span>
      </button>

      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        style={{ display: "none" }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            const text = await file.text();
            onImportBackup(text);
          } catch {
            window.alert("تعذر قراءة الملف المختار.");
          }
        }}
      />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className="ck-card ck-card--interactive"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", textAlign: "start", fontWeight: 800 }}
      >
        <span>استرجاع نسخة احتياطية (JSON)</span>
        <span>⬆</span>
      </button>

      <button
        type="button"
        onClick={onSwitchAccount}
        className="ck-card ck-card--interactive"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          width: "100%",
          textAlign: "start",
          fontWeight: 800,
          background: "var(--ck-danger-bg)",
          color: "var(--ck-danger)",
        }}
      >
        <span>تبديل الحساب / تسجيل الخروج</span>
        <span>‹</span>
      </button>

      <WhatsAppSupportCard />
    </div>
  );
}
