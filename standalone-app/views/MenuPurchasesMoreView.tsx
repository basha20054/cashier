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
import { BarcodeScanButton } from "../components/BarcodeScanner";

export function MenuView({
  businessType,
  categories,
  products,
  currency,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
}: {
  businessType: BusinessType;
  categories: Category[];
  products: Product[];
  currency: CurrencyCode;
  onAddCategory: (name: string) => string;
  onUpdateCategory: (id: string, name: string) => void;
  onDeleteCategory: (id: string) => void;
  onAddProduct: (input: Omit<Product, "id" | "accountId">) => void;
  onUpdateProduct: (id: string, input: Omit<Product, "id" | "accountId">) => void;
  onDeleteProduct: (id: string) => void;
}) {
  const isPharmacy = businessType === "PHARMACY";
  const isRestaurant = businessType === "RESTAURANT";
  const biz = BUSINESS_OPTIONS.find((b) => b.value === businessType);
  const [catName, setCatName] = useState("");
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState("");
  const [catNotice, setCatNotice] = useState("");
  const [name, setName] = useState("");
  const [catId, setCatId] = useState(categories[0]?.id ?? "");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("0");
  const [barcode, setBarcode] = useState("");
  const [strips, setStrips] = useState("1");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCatId, setEditCatId] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editCost, setEditCost] = useState("");
  const [editBarcode, setEditBarcode] = useState("");
  const [editStrips, setEditStrips] = useState("1");
  const [saveNotice, setSaveNotice] = useState("");

  const startEdit = (p: Product) => {
    setSaveNotice("");
    setEditingId(p.id);
    setEditName(p.name);
    setEditCatId(p.categoryId);
    setEditPrice((p.priceCents / 100).toFixed(2));
    setEditCost((p.costCents / 100).toFixed(2));
    setEditBarcode(p.barcode ?? "");
    setEditStrips(String(p.stripsPerBox ?? 1));
  };

  return (
    <div className="ck-stack">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const clean = catName.trim();
          if (!clean) return;
          const id = onAddCategory(clean);
          setCatId(id);
          setCatName("");
          setCatNotice(`تم إضافة قسم "${clean}"`);
          window.setTimeout(() => setCatNotice(""), 2400);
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

      {catNotice && (
        <div style={{ padding: 10, borderRadius: 12, background: "var(--ck-success-bg)", color: "var(--ck-success)", fontWeight: 800, fontSize: 13, textAlign: "center" }}>
          {catNotice}
        </div>
      )}

      {categories.length > 0 && (
        <div className="ck-card ck-stack ck-stack-sm">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <b style={{ fontSize: 14 }}>الأقسام ({categories.length})</b>
          </div>
          <div className="ck-stack ck-stack-sm">
            {categories.map((c) => {
              const count = products.filter((p) => p.categoryId === c.id).length;
              const isEditingCat = editingCatId === c.id;
              if (isEditingCat) {
                return (
                  <form
                    key={c.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = editCatName.trim();
                      if (!clean) return;
                      onUpdateCategory(c.id, clean);
                      setEditingCatId(null);
                      setCatNotice("تم تعديل القسم بنجاح");
                      window.setTimeout(() => setCatNotice(""), 2400);
                    }}
                    style={{ display: "flex", gap: 6, alignItems: "center" }}
                  >
                    <input
                      required
                      autoFocus
                      value={editCatName}
                      onChange={(e) => setEditCatName(e.target.value)}
                      placeholder="اسم القسم"
                      style={{ flex: 1, minWidth: 0, minHeight: 38, borderRadius: 10, border: "1.5px solid var(--ck-emerald-600)", padding: "0 10px" }}
                    />
                    <button
                      type="submit"
                      style={{ minHeight: 38, padding: "0 12px", borderRadius: 10, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800, fontSize: 12 }}
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCatId(null)}
                      style={{ minHeight: 38, padding: "0 10px", borderRadius: 10, border: "1px solid var(--ck-border)", background: "var(--ck-surface)", color: "var(--ck-text)", fontWeight: 700, fontSize: 12 }}
                    >
                      إلغاء
                    </button>
                  </form>
                );
              }
              return (
                <div
                  key={c.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: 12,
                    background: "var(--ck-bg)",
                    border: "1px solid var(--ck-border)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <b style={{ fontSize: 13 }}>{c.name}</b>
                    <span style={{ marginInlineStart: 8, fontSize: 11, color: "var(--ck-text-muted)" }}>
                      ({count} صنف)
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => {
                        setCatNotice("");
                        setEditingCatId(c.id);
                        setEditCatName(c.name);
                      }}
                      style={{ minHeight: 32, padding: "0 10px", borderRadius: 8, border: 0, background: "var(--ck-emerald-50)", color: "var(--ck-accent)", fontWeight: 800, fontSize: 12 }}
                    >
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (count > 0 && !window.confirm(`هذا القسم يحتوي على ${count} صنف. هل تريد حذفه؟`)) return;
                        onDeleteCategory(c.id);
                        if (catId === c.id) setCatId("");
                        setCatNotice(`تم حذف قسم "${c.name}"`);
                        window.setTimeout(() => setCatNotice(""), 2400);
                      }}
                      style={{ minHeight: 32, padding: "0 10px", borderRadius: 8, border: 0, background: "var(--ck-danger-bg)", color: "var(--ck-danger)", fontWeight: 700, fontSize: 12 }}
                    >
                      حذف
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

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
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {categories.length > 0 && (
            <select
              value={catId || categories[0]?.id}
              onChange={(e) => setCatId(e.target.value)}
              style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 8px" }}
            >
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          {!isRestaurant && (
            <div style={{ flex: 1, minWidth: 0, display: "flex", gap: 6, alignItems: "center" }}>
              <input
                dir="ltr"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="باركود (اختياري)"
                style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 10px", textAlign: "left" }}
              />
              <BarcodeScanButton
                compact
                label=""
                title="مسح باركود الصنف"
                onDetected={(code) => setBarcode(code)}
              />
            </div>
          )}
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

      {saveNotice && (
        <div style={{ padding: 10, borderRadius: 12, background: "var(--ck-success-bg)", color: "var(--ck-success)", fontWeight: 800, fontSize: 13, textAlign: "center" }}>
          {saveNotice}
        </div>
      )}

      <div className="ck-list">
        {products.map((p) => {
          const isEditing = editingId === p.id;
          if (isEditing) {
            return (
              <form
                key={p.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  const pCents = parseMoneyToCents(editPrice);
                  const cCents = parseMoneyToCents(editCost) ?? 0;
                  if (!editName.trim() || !pCents || pCents <= 0) return;
                  onUpdateProduct(p.id, {
                    categoryId: editCatId || p.categoryId,
                    name: editName.trim(),
                    unit: p.unit,
                    priceCents: pCents,
                    costCents: cCents,
                    stockQty: p.stockQty,
                    tracksStock: p.tracksStock,
                    barcode: isRestaurant ? p.barcode : (editBarcode.trim() || undefined),
                    activeIngredient: p.activeIngredient,
                    stripsPerBox: isPharmacy ? Math.max(1, Number(editStrips) || 1) : p.stripsPerBox,
                    stripPriceCents: p.stripPriceCents,
                    expiryDate: p.expiryDate,
                    imageUrl: p.imageUrl,
                    available: p.available,
                  });
                  setEditingId(null);
                  setSaveNotice("تم تعديل الصنف بنجاح");
                  window.setTimeout(() => setSaveNotice(""), 2400);
                }}
                className="ck-card ck-stack ck-stack-sm"
                style={{ borderColor: "var(--ck-emerald-600)", borderWidth: 1.5 }}
              >
                <b style={{ fontSize: 13, color: "var(--ck-accent)" }}>تعديل الصنف</b>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="اسم الصنف"
                  style={{ minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
                />
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    required
                    inputMode="decimal"
                    dir="ltr"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    placeholder="سعر البيع"
                    style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
                  />
                  <input
                    inputMode="decimal"
                    dir="ltr"
                    value={editCost}
                    onChange={(e) => setEditCost(e.target.value)}
                    placeholder="التكلفة"
                    style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
                  />
                </div>
                {categories.length > 0 && (
                  <select
                    value={editCatId}
                    onChange={(e) => setEditCatId(e.target.value)}
                    style={{ minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 8px" }}
                  >
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
                {!isRestaurant && (
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input
                      dir="ltr"
                      value={editBarcode}
                      onChange={(e) => setEditBarcode(e.target.value)}
                      placeholder="باركود (اختياري)"
                      style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 10px", textAlign: "left" }}
                    />
                    <BarcodeScanButton
                      compact
                      label=""
                      title="مسح باركود الصنف"
                      onDetected={(code) => setEditBarcode(code)}
                    />
                  </div>
                )}
                {isPharmacy && (
                  <input
                    type="number"
                    min={1}
                    value={editStrips}
                    onChange={(e) => setEditStrips(e.target.value)}
                    placeholder="عدد الأشرطة في العلبة"
                    style={{ minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
                  />
                )}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button type="submit" style={{ minHeight: 40, borderRadius: 10, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800, fontSize: 13 }}>
                    حفظ التعديلات
                  </button>
                  <button type="button" onClick={() => setEditingId(null)} style={{ minHeight: 40, borderRadius: 10, border: "1px solid var(--ck-border)", background: "var(--ck-surface)", color: "var(--ck-text)", fontWeight: 800, fontSize: 13 }}>
                    إلغاء
                  </button>
                </div>
              </form>
            );
          }

          return (
            <div key={p.id} className="ck-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <b style={{ fontSize: 14 }}>{p.name}</b>
                <div className="ck-num" style={{ fontSize: 12, color: "var(--ck-accent)" }}>
                  {formatMoney(p.priceCents, currency)}
                </div>
                {p.barcode && !isRestaurant && (
                  <div dir="ltr" style={{ fontSize: 11, color: "var(--ck-text-muted)" }}>{p.barcode}</div>
                )}
              </div>
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => startEdit(p)}
                  style={{ minHeight: 34, padding: "0 12px", borderRadius: 8, border: 0, background: "var(--ck-emerald-50)", color: "var(--ck-accent)", fontWeight: 800, fontSize: 12 }}
                >
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteProduct(p.id)}
                  style={{ minHeight: 34, padding: "0 10px", borderRadius: 8, border: 0, background: "var(--ck-danger-bg)", color: "var(--ck-danger)", fontWeight: 700, fontSize: 12 }}
                >
                  حذف
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PurchasesView({
  purchases,
  expenses,
  currency,
  isManager = true,
  onAddPurchase,
  onUpdatePurchase,
  onAddExpense,
}: {
  purchases: Purchase[];
  expenses: Expense[];
  currency: CurrencyCode;
  isManager?: boolean;
  onAddPurchase: (input: { supplier: string; method: PaymentMethod; totalCents: number; paidCents: number; note?: string }) => void;
  onUpdatePurchase?: (id: string, input: { supplier: string; method: PaymentMethod; totalCents: number; paidCents: number; note?: string }) => void;
  onAddExpense: (title: string, amountCents: number) => void;
}) {
  const [supplier, setSupplier] = useState("");
  const [total, setTotal] = useState("");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [editSupplier, setEditSupplier] = useState("");
  const [editTotal, setEditTotal] = useState("");
  const [editPaid, setEditPaid] = useState("");
  const [editMethod, setEditMethod] = useState<PaymentMethod>("CASH");
  const [editError, setEditError] = useState("");

  const startEditPurchase = (p: Purchase) => {
    if (!isManager || p.paidCents >= p.totalCents) return;
    setEditingPurchaseId(p.id);
    setEditSupplier(p.supplier);
    setEditTotal((p.totalCents / 100).toFixed(2));
    setEditPaid((p.paidCents / 100).toFixed(2));
    setEditMethod(p.method);
    setEditError("");
  };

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

      <div className="ck-list">
      {purchases.slice(0, 10).map((p) => {
        const isPartial = p.paidCents < p.totalCents;
        const isEditing = editingPurchaseId === p.id;
        if (isEditing && isManager && isPartial) {
          return (
            <form
              key={p.id}
              className="ck-card ck-stack ck-stack-sm"
              onSubmit={(e) => {
                e.preventDefault();
                const tCents = parseMoneyToCents(editTotal);
                const pCents = parseMoneyToCents(editPaid);
                if (!editSupplier.trim() || !tCents || tCents <= 0 || pCents === null || pCents < 0) {
                  setEditError("تحقق من اسم المورد والمبالغ المدخلة");
                  return;
                }
                if (pCents > tCents) {
                  setEditError("المدفوع لا يمكن أن يتجاوز الإجمالي");
                  return;
                }
                onUpdatePurchase?.(p.id, {
                  supplier: editSupplier.trim(),
                  method: editMethod,
                  totalCents: tCents,
                  paidCents: pCents,
                });
                setEditingPurchaseId(null);
                setEditError("");
              }}
            >
              <b style={{ fontSize: 13 }}>تعديل فاتورة مشتريات (دفعة جزئية)</b>
              <input
                required
                value={editSupplier}
                onChange={(e) => setEditSupplier(e.target.value)}
                placeholder="اسم المورد"
                style={{ minHeight: 40, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  required
                  inputMode="decimal"
                  dir="ltr"
                  value={editTotal}
                  onChange={(e) => setEditTotal(e.target.value)}
                  placeholder="الإجمالي"
                  style={{ flex: 1, minWidth: 0, minHeight: 40, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
                />
                <input
                  required
                  inputMode="decimal"
                  dir="ltr"
                  value={editPaid}
                  onChange={(e) => setEditPaid(e.target.value)}
                  placeholder="المدفوع"
                  style={{ flex: 1, minWidth: 0, minHeight: 40, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
                />
              </div>
              <select
                value={editMethod}
                onChange={(e) => setEditMethod(e.target.value as PaymentMethod)}
                style={{ minHeight: 40, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 8px" }}
              >
                <option value="CASH">نقدي</option>
                <option value="DIGITAL">إلكتروني</option>
                <option value="DEBT">ذمة / آجل</option>
              </select>
              {editError && (
                <div style={{ fontSize: 12, color: "var(--ck-danger)", fontWeight: 700 }}>{editError}</div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button type="submit" style={{ minHeight: 38, borderRadius: 10, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800, fontSize: 13 }}>
                  حفظ التعديل
                </button>
                <button type="button" onClick={() => setEditingPurchaseId(null)} style={{ minHeight: 38, borderRadius: 10, border: "1px solid var(--ck-border)", background: "var(--ck-surface)", color: "var(--ck-text)", fontWeight: 800, fontSize: 13 }}>
                  إلغاء
                </button>
              </div>
            </form>
          );
        }
        return (
          <div key={p.id} className="ck-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13 }}>
            <div style={{ minWidth: 0 }}>
              <b>{p.supplier}</b>
              <div style={{ fontSize: 11, color: "var(--ck-text-muted)" }}>{fmtDateTime(p.purchasedAt)}</div>
              {isPartial && !isManager && (
                <div style={{ fontSize: 10, color: "var(--ck-text-muted)", marginTop: 2 }}>
                  تعديل الدفعة الجزئية للمدير فقط
                </div>
              )}
            </div>
            <div style={{ textAlign: "end", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
              <b className="ck-num">{formatMoney(p.totalCents, currency)}</b>
              {isPartial && (
                <div style={{ fontSize: 11, color: "var(--ck-payable-text)" }}>
                  متبقي: {formatMoney(p.totalCents - p.paidCents, currency)}
                </div>
              )}
              {isPartial && isManager && onUpdatePurchase && (
                <button
                  type="button"
                  onClick={() => startEditPurchase(p)}
                  style={{ minHeight: 30, padding: "0 10px", borderRadius: 8, border: 0, background: "var(--ck-emerald-50)", color: "var(--ck-accent)", fontWeight: 800, fontSize: 11 }}
                >
                  تعديل
                </button>
              )}
            </div>
          </div>
        );
      })}
      {expenses.slice(0, 10).map((ex) => (
        <div key={ex.id} className="ck-card" style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
          <span>{ex.title}</span>
          <b className="ck-num" style={{ color: "var(--ck-payable-text)" }}>{formatMoney(ex.amountCents, currency)}</b>
        </div>
      ))}
      </div>
    </div>
  );
}

export function MoreView({
  account,
  pendingSyncCount = 0,
  lastSyncAt,
  syncFailures = [],
  onClearSyncFailures,
  statusNotice,
  onClearNotice,
  onSwitchAccount,
  onOpenPurchases,
  onOpenReports,
  onOpenDebts,
  onOpenSubscription,
  onOpenMyInvoices,
  canBackup = true,
  onExportBackup,
  onImportBackup,
}: {
  account: LocalAccount;
  pendingSyncCount?: number;
  lastSyncAt?: string | null;
  syncFailures?: { id: string; kind: string; error: string; at: string }[];
  onClearSyncFailures?: () => void;
  statusNotice?: { type: "success" | "error"; text: string } | null;
  onClearNotice?: () => void;
  onSwitchAccount: () => void;
  onOpenPurchases?: () => void;
  onOpenReports?: () => void;
  onOpenDebts?: () => void;
  onOpenSubscription?: () => void;
  onOpenMyInvoices?: () => void;
  canBackup?: boolean;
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
          {lastSyncAt && (
            <div style={{ fontSize: 11, color: "var(--ck-text-muted)", marginTop: 2 }}>
              آخر مزامنة:{" "}
              <span dir="ltr">
                {new Date(lastSyncAt).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          )}
        </div>
        <span className="ck-badge ck-badge--info">{biz?.shortLabel}</span>
      </div>

      {syncFailures.length > 0 && (
        <div className="ck-card" style={{ borderColor: "var(--ck-danger)", display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <b style={{ fontSize: 13, color: "var(--ck-danger)" }}>حركات ما انحفظت على السيرفر ({syncFailures.length})</b>
            {onClearSyncFailures && (
              <button type="button" className="ck-btn ck-btn--ghost" style={{ minHeight: 32, fontSize: 12 }} onClick={onClearSyncFailures}>
                مسح
              </button>
            )}
          </div>
          <div style={{ fontSize: 12, color: "var(--ck-text-muted)" }}>
            السيرفر رفض هذه الحركات لأن بياناتها غير صالحة أو قديمة. أعد إدخالها إذا لزم.
          </div>
          {syncFailures.slice(0, 5).map((f) => (
            <div key={f.id} style={{ fontSize: 12, display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{f.error}</span>
              <span dir="ltr" style={{ color: "var(--ck-text-muted)", whiteSpace: "nowrap" }}>
                {new Date(f.at).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          ))}
        </div>
      )}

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
            color: "var(--ck-accent-strong)",
          }}
        >
          <span>تجديد الاشتراك (كود تفعيل / إيصال)</span>
          <span>‹</span>
        </button>
      )}

      {onOpenMyInvoices && (
        <button
          type="button"
          onClick={onOpenMyInvoices}
          className="ck-card ck-card--interactive"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", textAlign: "start", fontWeight: 800 }}
        >
          <span>فواتيري اليوم</span>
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

      {onOpenReports && (
        <button
          type="button"
          onClick={onOpenReports}
          className="ck-card ck-card--interactive"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", textAlign: "start", fontWeight: 800 }}
        >
          <span>تصدير التقارير (Excel)</span>
          <span>‹</span>
        </button>
      )}

      {canBackup && (
        <>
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
        </>
      )}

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
