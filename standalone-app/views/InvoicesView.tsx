import React, { useState } from "react";
import {
  PAYMENT_PROVIDERS,
  type BusinessType,
  type CurrencyCode,
  type Expense,
  type Invoice,
  type Purchase,
} from "../types";
import { addDaysYmd, fmtDateTime, fmtTime, formatMoney, parseMoneyToCents, todayYmd } from "../store";

const METHOD_AR = { CASH: "نقدي", DIGITAL: "إلكتروني", DEBT: "دين" } as const;

export default function InvoicesView({
  businessType,
  shopName,
  invoices,
  expenses,
  purchases,
  currency,
  onAddExpense,
}: {
  businessType: BusinessType;
  shopName: string;
  invoices: Invoice[];
  expenses: Expense[];
  purchases: Purchase[];
  currency: CurrencyCode;
  onAddExpense: (title: string, amountCents: number) => void;
}) {
  const today = todayYmd();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [query, setQuery] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  const [costTitle, setCostTitle] = useState("إيجار");
  const [costAmount, setCostAmount] = useState("");

  const isCharging = businessType === "CHARGING_POINT";
  const isLedgerOnly = businessType === "DEBT_BOOK" || isCharging;

  const inRange = (iso: string) => {
    const d = iso.slice(0, 10);
    return d >= from && d <= to;
  };

  const rangeInvoices = invoices.filter((i) => {
    if (!inRange(i.createdAt)) return false;
    if (!isLedgerOnly && i.method === "DEBT" && !methodFilter) return false;
    if (methodFilter && i.method !== methodFilter) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      const numMatch = String(i.number).includes(q);
      const tableMatch = i.tableName.toLowerCase().includes(q);
      const itemMatch = i.items.some((it) => it.name.toLowerCase().includes(q));
      if (!numMatch && !tableMatch && !itemMatch) return false;
    }
    return true;
  });

  const paidInvoices = invoices.filter((i) => inRange(i.createdAt) && i.status === "PAID" && i.method !== "DEBT");
  const totalSales = paidInvoices.reduce((s, i) => s + i.totalCents, 0);
  const totalCogs = paidInvoices.reduce((s, i) => s + i.cogsCents, 0);
  const rangeExpenses = expenses.filter((e) => inRange(e.spentAt));
  const totalExp = rangeExpenses.reduce((s, e) => s + e.amountCents, 0);
  const rangePurchases = purchases.filter((p) => inRange(p.purchasedAt));
  const totalBuy = rangePurchases.reduce((s, p) => s + p.totalCents, 0);
  const cashSum = paidInvoices.filter((i) => i.method === "CASH").reduce((s, i) => s + i.totalCents, 0);
  const digitalSum = paidInvoices.filter((i) => i.method === "DIGITAL").reduce((s, i) => s + i.totalCents, 0);
  const profit = totalSales - totalCogs - totalExp;

  const quickInvoices = paidInvoices.filter((i) =>
    isCharging ? i.tableName === "شحن جديد" : i.tableName === "بيع حر",
  );
  const quickTotal = quickInvoices.reduce((s, i) => s + i.totalCents, 0);
  const quickCash = quickInvoices.filter((i) => i.method === "CASH").reduce((s, i) => s + i.totalCents, 0);
  const quickDigital = quickInvoices.filter((i) => i.method === "DIGITAL").reduce((s, i) => s + i.totalCents, 0);

  // Monthly stats when range > 31 days
  const showMonthly = from !== to && addDaysYmd(from, 31) < to;
  const monthlyRows: [string, { count: number; sales: number; cost: number; exp: number }][] = [];
  if (showMonthly) {
    const map = new Map<string, { count: number; sales: number; cost: number; exp: number }>();
    for (const inv of paidInvoices) {
      const ym = inv.createdAt.slice(0, 7);
      const cur = map.get(ym) ?? { count: 0, sales: 0, cost: 0, exp: 0 };
      cur.count += 1;
      cur.sales += inv.totalCents;
      cur.cost += inv.cogsCents;
      map.set(ym, cur);
    }
    for (const ex of rangeExpenses) {
      const ym = ex.spentAt.slice(0, 7);
      const cur = map.get(ym) ?? { count: 0, sales: 0, cost: 0, exp: 0 };
      cur.exp += ex.amountCents;
      map.set(ym, cur);
    }
    monthlyRows.push(...[...map.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  }

  if (selectedInvoice) {
    const prov = PAYMENT_PROVIDERS.find((p) => p.id === selectedInvoice.provider);
    return (
      <div className="ck-stack">
        <button
          type="button"
          onClick={() => setSelectedInvoice(null)}
          style={{ alignSelf: "flex-start", border: 0, background: "none", color: "var(--ck-emerald-700)", fontWeight: 800, fontSize: 13 }}
        >
          ‹ العودة للفواتير
        </button>
        <div className="ck-card ck-stack ck-stack-sm">
          <div style={{ textAlign: "center" }}>
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>{shopName}</h2>
            <div style={{ fontSize: 13, color: "var(--ck-text-muted)" }}>
              فاتورة #{String(selectedInvoice.number).padStart(4, "0")}
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--ck-text-muted)" }}>
            <span>{selectedInvoice.tableName}</span>
            <span>{fmtDateTime(selectedInvoice.createdAt)}</span>
          </div>
          {selectedInvoice.customerPhone && (
            <div style={{ fontSize: 12, fontWeight: 700 }}>
              رقم الزبون: <span dir="ltr">{selectedInvoice.customerPhone}</span>
            </div>
          )}
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--ck-border)", color: "var(--ck-text-muted)", textAlign: "right" }}>
                <th style={{ padding: "6px 0" }}>الصنف</th>
                <th>الكمية</th>
                <th>السعر</th>
                <th>المجموع</th>
              </tr>
            </thead>
            <tbody>
              {selectedInvoice.items.map((it, idx) => (
                <tr key={idx} style={{ borderBottom: "1px solid var(--ck-border)" }}>
                  <td style={{ padding: "6px 0" }}>{it.name}</td>
                  <td className="ck-num">{it.qty}</td>
                  <td className="ck-num">{formatMoney(it.unitPriceCents, currency)}</td>
                  <td className="ck-num" style={{ fontWeight: 700 }}>{formatMoney(Math.round(it.qty * it.unitPriceCents), currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 19, fontWeight: 800 }}>
            <span>الإجمالي</span>
            <span className="ck-num" style={{ color: "var(--ck-emerald-700)" }}>
              {formatMoney(selectedInvoice.totalCents, currency)}
            </span>
          </div>
          <div style={{ fontSize: 12, color: "var(--ck-text-muted)" }}>
            طريقة الدفع: {METHOD_AR[selectedInvoice.method]} {prov ? `(${prov.label})` : ""}
          </div>
        </div>
      </div>
    );
  }

  const presets = [
    { label: "اليوم", f: today, t: today },
    { label: "آخر 7 أيام", f: addDaysYmd(today, -6), t: today },
    { label: "هذا الشهر", f: today.slice(0, 8) + "01", t: today },
    { label: "سنة كاملة", f: addDaysYmd(today, -364), t: today },
  ];

  return (
    <div className="ck-stack">
      <div style={{ display: "flex", gap: 6, overflowX: "auto" }}>
        {presets.map((p) => {
          const active = p.f === from && p.t === to;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setFrom(p.f);
                setTo(p.t);
              }}
              style={{
                minHeight: 38,
                padding: "0 14px",
                borderRadius: 999,
                border: "1px solid var(--ck-border)",
                background: active ? "var(--ck-emerald-700)" : "var(--ck-surface)",
                color: active ? "#fff" : "var(--ck-text)",
                fontWeight: 700,
                fontSize: 12,
                whiteSpace: "nowrap",
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {isLedgerOnly ? (
        <>
          <div
            style={{
              padding: 16,
              borderRadius: 18,
              background: "linear-gradient(270deg, var(--ck-emerald-700), var(--ck-emerald-600))",
              color: "#fff",
            }}
          >
            <div style={{ fontSize: 12, opacity: 0.9 }}>
              {isCharging ? "إجمالي الشحن اليومي (شحن جديد)" : "إجمالي البيع اليومي (البيع الحر)"}
            </div>
            <b className="ck-num" style={{ fontSize: 28 }}>{formatMoney(quickTotal, currency)}</b>
            <div style={{ display: "flex", gap: 16, fontSize: 12, marginTop: 6 }}>
              <span>نقدي: <b className="ck-num">{formatMoney(quickCash, currency)}</b></span>
              <span>إلكتروني: <b className="ck-num">{formatMoney(quickDigital, currency)}</b></span>
            </div>
          </div>

          <div className="ck-card ck-stack ck-stack-sm">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b style={{ fontSize: 14 }}>تكلفة المحل (إيجارات، كهرباء، عمال)</b>
              <b className="ck-num" style={{ color: "var(--ck-payable-text)" }}>{formatMoney(totalExp, currency)}</b>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {["إيجار", "كهرباء", "عمال"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCostTitle(preset)}
                  style={{
                    minHeight: 32,
                    padding: "0 12px",
                    borderRadius: 999,
                    border: "1px solid var(--ck-border)",
                    background: costTitle === preset ? "var(--ck-emerald-700)" : "var(--ck-surface)",
                    color: costTitle === preset ? "#fff" : "var(--ck-text)",
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cents = parseMoneyToCents(costAmount);
                if (!costTitle.trim() || !cents || cents <= 0) return;
                onAddExpense(costTitle.trim(), cents);
                setCostAmount("");
              }}
              style={{ display: "flex", gap: 8 }}
            >
              <input
                required
                value={costTitle}
                onChange={(e) => setCostTitle(e.target.value)}
                placeholder="البند"
                style={{ flex: 1, minWidth: 0, minHeight: 40, borderRadius: 10, border: "1px solid var(--ck-border)", padding: "0 10px" }}
              />
              <input
                required
                inputMode="decimal"
                dir="ltr"
                value={costAmount}
                onChange={(e) => setCostAmount(e.target.value)}
                placeholder="المبلغ"
                style={{ width: 92, minHeight: 40, borderRadius: 10, border: "1px solid var(--ck-border)", padding: "0 10px", textAlign: "left" }}
              />
              <button
                type="submit"
                style={{ minHeight: 40, padding: "0 14px", borderRadius: 10, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800, fontSize: 12 }}
              >
                حفظ
              </button>
            </form>
            {rangeExpenses.map((ex) => (
              <div key={ex.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, borderTop: "1px solid var(--ck-border)", paddingTop: 6 }}>
                <span><b>{ex.title}</b> · {fmtTime(ex.spentAt)}</span>
                <b className="ck-num" style={{ color: "var(--ck-payable-text)" }}>{formatMoney(ex.amountCents, currency)}</b>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div
            style={{
              padding: 16,
              borderRadius: 18,
              background: profit >= 0 ? "linear-gradient(270deg, var(--ck-emerald-700), var(--ck-emerald-600))" : "#d64545",
              color: "#fff",
            }}
          >
            <div style={{ fontSize: 12, opacity: 0.9 }}>صافي الربح التقديري</div>
            <b className="ck-num" style={{ fontSize: 28 }}>{formatMoney(profit, currency)}</b>
          </div>
          <div className="ck-grid ck-grid-2">
            <div className="ck-card"><div className="ck-card__label">المبيعات</div><b className="ck-num">{formatMoney(totalSales, currency)}</b></div>
            <div className="ck-card"><div className="ck-card__label">الفواتير</div><b className="ck-num">{paidInvoices.length}</b></div>
            <div className="ck-card"><div className="ck-card__label">نقدي</div><b className="ck-num">{formatMoney(cashSum, currency)}</b></div>
            <div className="ck-card"><div className="ck-card__label">إلكتروني</div><b className="ck-num">{formatMoney(digitalSum, currency)}</b></div>
            <div className="ck-card"><div className="ck-card__label">المصاريف</div><b className="ck-num">{formatMoney(totalExp, currency)}</b></div>
            <div className="ck-card"><div className="ck-card__label">المشتريات</div><b className="ck-num">{formatMoney(totalBuy, currency)}</b></div>
          </div>
        </>
      )}

      {showMonthly && monthlyRows.length > 0 && (
        <div className="ck-card ck-stack ck-stack-sm">
          <b style={{ fontSize: 13 }}>إحصائية الجداول السنوية ({monthlyRows.length} شهر)</b>
          <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--ck-border)", color: "var(--ck-text-muted)", textAlign: "right" }}>
                <th style={{ padding: "4px 0" }}>الشهر</th>
                <th>العدد</th>
                <th>المبيعات</th>
                <th>التكاليف</th>
              </tr>
            </thead>
            <tbody>
              {monthlyRows.map(([ym, s]) => (
                <tr key={ym} style={{ borderBottom: "1px solid var(--ck-border)" }}>
                  <td style={{ padding: "4px 0", fontWeight: 700 }}>{ym}</td>
                  <td className="ck-num">{s.count}</td>
                  <td className="ck-num" style={{ fontWeight: 700, color: "var(--ck-emerald-700)" }}>{formatMoney(s.sales, currency)}</td>
                  <td className="ck-num">{formatMoney(s.cost + s.exp, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Search & filter */}
      <div style={{ display: "flex", gap: 8 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="بحث برقم الفاتورة أو الصنف..."
          style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
        />
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          style={{ minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 8px" }}
        >
          <option value="">الكل</option>
          <option value="CASH">نقدي</option>
          <option value="DIGITAL">إلكتروني</option>
          {isLedgerOnly && <option value="DEBT">دين</option>}
        </select>
      </div>

      {rangeInvoices.length === 0 ? (
        <div className="ck-card" style={{ fontSize: 13, color: "var(--ck-text-muted)" }}>لا توجد فواتير في هذه الفترة</div>
      ) : (
        <div className="ck-stack ck-stack-sm">
          {rangeInvoices.map((inv) => {
            const prov = PAYMENT_PROVIDERS.find((p) => p.id === inv.provider);
            return (
              <button
                key={inv.id}
                type="button"
                onClick={() => setSelectedInvoice(inv)}
                className="ck-card ck-card--interactive"
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", textAlign: "start", width: "100%" }}
              >
                <div style={{ minWidth: 0 }}>
                  <div>
                    <b className="ck-num">#{String(inv.number).padStart(4, "0")}</b>{" "}
                    <span style={{ fontSize: 13, color: "var(--ck-text-muted)" }}>· {inv.tableName} · {fmtTime(inv.createdAt)}</span>
                  </div>
                  {inv.customerPhone && (
                    <div style={{ fontSize: 11, fontWeight: 700 }}>رقم الزبون: <span dir="ltr">{inv.customerPhone}</span></div>
                  )}
                  <div style={{ fontSize: 11, color: "var(--ck-text-muted)" }}>
                    {METHOD_AR[inv.method]} {prov ? `(${prov.label})` : ""}
                  </div>
                </div>
                <b className="ck-num" style={{ color: "var(--ck-emerald-700)", fontSize: 15 }}>
                  {formatMoney(inv.totalCents, currency)}
                </b>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
