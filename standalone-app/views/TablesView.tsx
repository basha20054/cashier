import React, { useState } from "react";
import type {
  Category,
  CurrencyCode,
  Debtor,
  DiningTable,
  PaymentMethod,
  PaymentProviderId,
  Product,
} from "../types";
import { formatMoney } from "../store";
import CreditWarning from "../../src/components/CreditWarning";
import { confirmOverLimit, creditLeft } from "../../src/lib/debtor";
import { BankProviderPicker } from "../components/SharedUI";

export default function TablesView({
  tables,
  categories,
  products,
  debtors,
  currency,
  canDelete,
  onAddTable,
  onDeleteTable,
  onUpdateTableItems,
  onSetTableStatus,
  onPayTable,
}: {
  tables: DiningTable[];
  categories: Category[];
  products: Product[];
  debtors: Debtor[];
  currency: CurrencyCode;
  canDelete: boolean;
  onAddTable: (name: string) => void;
  onDeleteTable: (tableId: string) => void;
  onUpdateTableItems: (tableId: string, items: DiningTable["items"]) => void;
  onSetTableStatus: (tableId: string, status: DiningTable["status"]) => void;
  onPayTable: (
    tableId: string,
    method: PaymentMethod,
    provider?: PaymentProviderId,
    debtorId?: string,
  ) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [newTableName, setNewTableName] = useState("");
  const [activeCat, setActiveCat] = useState<string>(categories[0]?.id ?? "ALL");
  const [confirmMethod, setConfirmMethod] = useState<PaymentMethod | null>(null);
  const [provider, setProvider] = useState<PaymentProviderId>("BANK_OF_PALESTINE");
  const [debtorId, setDebtorId] = useState<string>(debtors[0]?.id ?? "");
  const debtor = debtors.find((d) => d.id === debtorId);
  const debtLeft = debtor ? creditLeft(debtor.creditLimitCents, debtor.balanceCents) : null;

  const selected = tables.find((t) => t.id === selectedId) ?? null;

  if (selected) {
    const total = selected.items.reduce((s, i) => s + Math.round(i.qty * i.unitPriceCents), 0);
    const visibleProducts = products.filter(
      (p) => p.available && (activeCat === "ALL" || p.categoryId === activeCat),
    );

    const addProd = (p: Product) => {
      const idx = selected.items.findIndex((i) => i.productId === p.id);
      const next =
        idx >= 0
          ? selected.items.map((i, k) => (k === idx ? { ...i, qty: i.qty + 1 } : i))
          : [...selected.items, { productId: p.id, name: p.name, qty: 1, unitPriceCents: p.priceCents }];
      onUpdateTableItems(selected.id, next);
    };

    const changeQty = (pid: string, delta: number) => {
      const next = selected.items
        .map((i) => (i.productId === pid ? { ...i, qty: i.qty + delta } : i))
        .filter((i) => i.qty > 0);
      onUpdateTableItems(selected.id, next);
    };

    return (
      <div className="ck-stack">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{selected.name}</h2>
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setConfirmMethod(null);
            }}
            style={{ border: 0, background: "none", color: "var(--ck-accent)", fontWeight: 800, fontSize: 13 }}
          >
            ‹ كل الطاولات
          </button>
        </div>

        <div className="ck-split ck-split--on">
        <div className="ck-stack">
        {/* Category tabs */}
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
          <button
            type="button"
            onClick={() => setActiveCat("ALL")}
            style={{
              minHeight: 36,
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
                minHeight: 36,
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

        {/* Products */}
        {visibleProducts.length === 0 ? (
          <div className="ck-card" style={{ fontSize: 13, color: "var(--ck-text-muted)" }}>
            لا توجد أصناف في المنيو بعد. أضف أصنافاً من تبويب «المنيو».
          </div>
        ) : (
          <div className="ck-grid ck-grid-2 ck-products">
            {visibleProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addProd(p)}
                className="ck-card ck-card--interactive"
                style={{ textAlign: "start", display: "flex", alignItems: "center", gap: 8 }}
              >
                {p.imageUrl && (
                  <img
                    src={p.imageUrl}
                    alt={p.name}
                    style={{ width: 42, height: 42, borderRadius: 10, objectFit: "cover", flexShrink: 0 }}
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: 13 }}>{p.name}</div>
                  <div className="ck-num" style={{ fontSize: 12, color: "var(--ck-accent)", fontWeight: 700 }}>
                    {formatMoney(p.priceCents, currency)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        </div>

        <div className="ck-stack ck-split__side">
        {/* Current order items */}
        <div className="ck-card ck-stack ck-stack-sm">
          <div style={{ fontWeight: 800, fontSize: 14 }}>الطلب الحالي</div>
          {selected.items.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--ck-text-muted)" }}>اضغط على الأصناف بالأعلى لإضافتها للطاولة</div>
          ) : (
            selected.items.map((it) => (
              <div key={it.productId} className="ck-line" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{it.name}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => changeQty(it.productId, -1)}
                    style={{ width: 30, height: 30, borderRadius: 8, border: "1px solid var(--ck-border)", background: "var(--ck-surface)" }}
                  >
                    -
                  </button>
                  <b className="ck-num" style={{ minWidth: 20, textAlign: "center" }}>{it.qty}</b>
                  <button
                    type="button"
                    onClick={() => changeQty(it.productId, 1)}
                    style={{ width: 30, height: 30, borderRadius: 8, border: "1px solid var(--ck-border)", background: "var(--ck-surface)" }}
                  >
                    +
                  </button>
                  <b className="ck-num" style={{ minWidth: 64, textAlign: "end", fontSize: 13 }}>
                    {formatMoney(it.qty * it.unitPriceCents, currency)}
                  </b>
                </div>
              </div>
            ))
          )}
          <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--ck-border)", paddingTop: 8, fontWeight: 800, fontSize: 17 }}>
            <span>الإجمالي</span>
            <span className="ck-num" style={{ color: "var(--ck-accent)" }}>{formatMoney(total, currency)}</span>
          </div>
        </div>

        {/* Actions */}
        {selected.items.length > 0 && (
          <div className="ck-stack ck-stack-sm">
            {selected.status !== "AWAITING_PAYMENT" && (
              <button
                type="button"
                onClick={() => onSetTableStatus(selected.id, "AWAITING_PAYMENT")}
                style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", background: "var(--ck-surface)", fontWeight: 700 }}
              >
                طلب الحساب
              </button>
            )}

            {confirmMethod ? (
              <div className="ck-card ck-stack" style={{ border: "2px solid var(--ck-emerald-700)", background: "var(--ck-emerald-50)" }}>
                <div style={{ textAlign: "center", fontWeight: 800 }}>
                  تأكيد {confirmMethod === "DEBT" ? "تسجيل دين" : "دفع"} {formatMoney(total, currency)}؟
                </div>
                {confirmMethod === "DIGITAL" && (
                  <BankProviderPicker value={provider} onChange={setProvider} />
                )}
                {confirmMethod === "DEBT" && (
                  debtors.length === 0 ? (
                    <div style={{ fontSize: 12, color: "var(--ck-danger)", fontWeight: 700, textAlign: "center" }}>
                      أضف زبوناً في دفتر الديون أولاً من خانة الفواتير
                    </div>
                  ) : (
                    <select
                      value={debtorId}
                      onChange={(e) => setDebtorId(e.target.value)}
                      style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 10px" }}
                    >
                      {debtors.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  )
                )}
                {confirmMethod === "DEBT" && <CreditWarning left={debtLeft} amountCents={total} currency={currency} />}
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    disabled={confirmMethod === "DEBT" && !debtorId}
                    onClick={() => {
                      if (confirmMethod === "DEBT" && !confirmOverLimit(debtor?.name ?? "", debtLeft, total, currency)) return;
                      onPayTable(
                        selected.id,
                        confirmMethod,
                        confirmMethod === "DIGITAL" ? provider : undefined,
                        confirmMethod === "DEBT" ? debtorId : undefined,
                      );
                      setConfirmMethod(null);
                      setSelectedId(null);
                    }}
                    style={{ flex: 1, minHeight: 46, borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}
                  >
                    تأكيد
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmMethod(null)}
                    style={{ flex: 1, minHeight: 46, borderRadius: 12, border: "1px solid var(--ck-border)", background: "var(--ck-surface)", fontWeight: 700 }}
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
                  style={{ minHeight: 48, borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}
                >
                  نقدي
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmMethod("DIGITAL")}
                  style={{ minHeight: 48, borderRadius: 12, border: 0, background: "#e87744", color: "#fff", fontWeight: 800 }}
                >
                  تطبيق
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!debtorId && debtors[0]) setDebtorId(debtors[0].id);
                    setConfirmMethod("DEBT");
                  }}
                  style={{ minHeight: 48, borderRadius: 12, border: 0, background: "#d98236", color: "#fff", fontWeight: 800 }}
                >
                  دين
                </button>
              </div>
            )}
          </div>
        )}
        </div>
        </div>
      </div>
    );
  }

  const STATUS_MAP = {
    AVAILABLE: { label: "متاحة", cls: "ck-table--available" },
    OCCUPIED: { label: "مشغولة", cls: "ck-table--occupied" },
    AWAITING_PAYMENT: { label: "بانتظار الدفع", cls: "ck-table--awaiting" },
  } as const;

  return (
    <div className="ck-stack">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div className="ck-legend">
          <span className="ck-legend__item"><span className="ck-dot ck-dot--available" /> متاحة</span>
          <span className="ck-legend__item"><span className="ck-dot ck-dot--occupied" /> مشغولة</span>
          <span className="ck-legend__item"><span className="ck-dot ck-dot--awaiting" /> بانتظار الدفع</span>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen((v) => !v)}
          style={{
            minHeight: 36,
            padding: "0 12px",
            borderRadius: 10,
            border: 0,
            background: "var(--ck-emerald-700)",
            color: "#fff",
            fontWeight: 800,
            fontSize: 12,
          }}
        >
          + إضافة طاولة
        </button>
      </div>

      {addOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newTableName.trim()) return;
            onAddTable(newTableName.trim());
            setNewTableName("");
            setAddOpen(false);
          }}
          className="ck-card"
          style={{ display: "flex", gap: 8 }}
        >
          <input
            required
            autoFocus
            value={newTableName}
            onChange={(e) => setNewTableName(e.target.value)}
            placeholder="اسم الطاولة (مثال: طاولة 5)"
            style={{ flex: 1, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
          />
          <button
            type="submit"
            style={{ minHeight: 42, padding: "0 16px", borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}
          >
            حفظ
          </button>
        </form>
      )}

      {tables.length === 0 ? (
        <div className="ck-card" style={{ fontSize: 13, color: "var(--ck-text-muted)" }}>
          لا توجد طاولات بعد. اضغط «+ إضافة طاولة» بالأعلى.
        </div>
      ) : (
        <div className="ck-tables">
          {tables.map((t) => {
            const total = t.items.reduce((s, i) => s + Math.round(i.qty * i.unitPriceCents), 0);
            const st = STATUS_MAP[t.status];
            return (
              <div key={t.id} style={{ position: "relative" }}>
                <button
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`ck-table ${st.cls}`}
                  style={{ width: "100%", textAlign: "start" }}
                >
                  <h3 className="ck-table__name">{t.name}</h3>
                  <p className="ck-table__meta">{st.label}</p>
                  <span className="ck-table__amount ck-num">{total > 0 ? formatMoney(total, currency) : "—"}</span>
                </button>
                {canDelete && t.items.length === 0 && (
                  <button
                    type="button"
                    onClick={() => onDeleteTable(t.id)}
                    aria-label="حذف الطاولة"
                    style={{
                      position: "absolute",
                      top: 6,
                      left: 6,
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      border: 0,
                      background: "var(--ck-danger-bg)",
                      color: "var(--ck-danger)",
                      fontSize: 11,
                      fontWeight: 800,
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
