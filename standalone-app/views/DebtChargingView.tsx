import React, { useMemo, useState } from "react";
import InvoiceDetail from "../components/InvoiceDetail";
import {
  PAYMENT_PROVIDERS,
  type ChargingTicket,
  type CurrencyCode,
  type DebtEntry,
  type Debtor,
  type Invoice,
  type PaymentMethod,
  type PaymentProviderId,
} from "../types";
import { fmtDateTime, formatMoney, parseMoneyToCents } from "../store";
import CreditWarning, { LateBadge } from "../../src/components/CreditWarning";
import DebtorPanel from "../../src/components/DebtorPanel";
import { confirmOverLimit, creditLeft, lateDays } from "../../src/lib/debtor";
import { BankProviderPicker } from "../components/SharedUI";

const CHARGING_DEVICES = ["جوال", "لابتوب", "كشاف", "باور بانك", "ماكينة"] as const;

export default function DebtChargingView({
  mode,
  seller = false,
  debtors,
  entries,
  tickets,
  shopName,
  invoices,
  currency,
  onAddDebtor,
  onAddDebt,
  onUpdateDebtor,
  onPayDebtor,
  onQuickSale,
  onStartCharging,
  onCompleteCharging,
  onCancelCharging,
}: {
  mode: "DEBT_BOOK" | "CHARGING_POINT";
  /** Sellers charge and sell. Debtors, balances and payments are the manager's. */
  seller?: boolean;
  debtors: Debtor[];
  entries: DebtEntry[];
  tickets: ChargingTicket[];
  shopName: string;
  invoices: Invoice[];
  currency: CurrencyCode;
  onAddDebtor: (name: string, phone?: string) => string | null;
  onAddDebt: (debtorId: string, amountCents: number, note?: string) => void;
  onUpdateDebtor: (debtorId: string, details: { phone: string | null; creditLimitCents: number | null }) => void;
  onPayDebtor: (
    debtorId: string,
    amountCents: number,
    method: "CASH" | "DIGITAL",
    provider?: PaymentProviderId,
    note?: string,
  ) => void;
  onQuickSale: (input: {
    items: { productId: null; name: string; qty: number; unitPriceCents: number; unitCostCents: number }[];
    method: PaymentMethod;
    provider?: PaymentProviderId;
    debtorId?: string;
    label: string;
  }) => void;
  onStartCharging: (items: { name: string; qty: number; unitPriceCents: number }[], note?: string) => void;
  onCompleteCharging: (
    ticketId: string,
    method: PaymentMethod,
    provider?: PaymentProviderId,
    debtorId?: string,
  ) => void;
  onCancelCharging: (ticketId: string) => void;
}) {
  const isCharging = mode === "CHARGING_POINT";
  const [openInvoice, setOpenInvoice] = useState<Invoice | null>(null);
  const [query, setQuery] = useState("");
  const [lateOnly, setLateOnly] = useState(false);
  const [nowMs] = useState(() => Date.now());
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const [addDebtorOpen, setAddDebtorOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");

  const [debtTarget, setDebtTarget] = useState<Debtor | null>(null);
  const [debtAmount, setDebtAmount] = useState("");
  const [debtNote, setDebtNote] = useState("");

  const [payTarget, setPayTarget] = useState<Debtor | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payNote, setPayNote] = useState("");
  const [payMethod, setPayMethod] = useState<"CASH" | "DIGITAL">("CASH");
  const [payProvider, setPayProvider] = useState<PaymentProviderId>("BANK_OF_PALESTINE");

  const [historyTargetId, setHistoryTargetId] = useState<string | null>(null);

  const [quickOpen, setQuickOpen] = useState(false);
  const [chargingCart, setChargingCart] = useState<{ device: string; qty: number; price: string }[]>([]);
  const [saleName, setSaleName] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [saleMethod, setSaleMethod] = useState<PaymentMethod>("CASH");
  const [saleProvider, setSaleProvider] = useState<PaymentProviderId>("BANK_OF_PALESTINE");
  const [saleDebtorId, setSaleDebtorId] = useState(debtors[0]?.id ?? "");

  const [doneTarget, setDoneTarget] = useState<ChargingTicket | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = lateOnly ? debtors.filter((d) => lateDays(d.owingSince, nowMs)) : debtors;
    if (!q) return list;
    return list.filter((d) => d.name.toLowerCase().includes(q) || (d.phone ?? "").toLowerCase().includes(q));
  }, [debtors, query, lateOnly, nowMs]);

  const lateCount = debtors.filter((d) => lateDays(d.owingSince, nowMs)).length;
  const leftOf = (d: Debtor | null | undefined) => (d ? creditLeft(d.creditLimitCents, d.balanceCents) : null);
  const saleDebtor = debtors.find((d) => d.id === saleDebtorId);

  const totalDebt = debtors.reduce((s, d) => s + (d.balanceCents < 0 ? d.balanceCents : 0), 0);
  const historyTarget = debtors.find((d) => d.id === historyTargetId) ?? null;

  if (openInvoice) {
    return (
      <InvoiceDetail
        invoice={openInvoice}
        shopName={shopName}
        currency={currency}
        backLabel="رجوع"
        onBack={() => setOpenInvoice(null)}
      />
    );
  }

  if (historyTarget) {
    const targetEntries = entries.filter((e) => e.debtorId === historyTarget.id);
    return (
      <div className="ck-stack">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <button
            type="button"
            onClick={() => setHistoryTargetId(null)}
            style={{ border: 0, background: "none", color: "var(--ck-accent)", fontWeight: 800, fontSize: 13 }}
          >
            ‹ العودة
          </button>
          <span style={{ fontSize: 12, color: "var(--ck-text-muted)" }}>{targetEntries.length} حركة</span>
        </div>

        <div
            className="ck-banner"
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
        >
          <div>
            <div style={{ fontSize: 12, opacity: 0.9 }}>الرصيد الحالي لـ {historyTarget.name} <LateBadge days={lateDays(historyTarget.owingSince, nowMs)} /></div>
            <b className="ck-num" style={{ fontSize: 28 }}>{formatMoney(historyTarget.balanceCents, currency)}</b>
          </div>
          {historyTarget.phone && (
            <span dir="ltr" style={{ padding: "4px 10px", borderRadius: 999, background: "rgba(var(--c), 0.16)", fontSize: 12, fontWeight: 700 }}>
              {historyTarget.phone}
            </span>
          )}
        </div>

        <DebtorPanel
          key={historyTarget.id}
          name={historyTarget.name}
          phone={historyTarget.phone}
          creditLimitCents={historyTarget.creditLimitCents}
          balanceCents={historyTarget.balanceCents}
          currency={currency}
          shopName={shopName}
          movements={targetEntries.map((en) => {
            const inv = en.invoiceId ? invoices.find((i) => i.id === en.invoiceId) : undefined;
            return {
              amountCents: en.amountCents,
              createdAt: en.createdAt,
              note: en.note,
              invoiceNumber: inv?.number,
              items: en.amountCents < 0 ? inv?.items.map((it) => ({ name: it.name, qty: it.qty })) : undefined,
            };
          })}
          onSave={(details) => {
            onUpdateDebtor(historyTarget.id, details);
            return null;
          }}
        />

        <div className="ck-stack ck-stack-sm">
          {targetEntries.length === 0 ? (
            <div className="ck-card" style={{ fontSize: 13, color: "var(--ck-text-muted)" }}>لا توجد حركات بعد</div>
          ) : (
            targetEntries.map((en) => {
              const isD = en.amountCents < 0;
              const prov = PAYMENT_PROVIDERS.find((p) => p.id === en.provider);
              const inv = en.invoiceId ? invoices.find((i) => i.id === en.invoiceId) : null;
              return (
                <div key={en.id} className="ck-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className={`ck-badge ${isD ? "ck-badge--unpaid" : "ck-badge--paid"}`}>
                        {isD ? "دين" : "سداد"}
                      </span>
                      {prov && (
                        <span className="ck-badge ck-badge--info">{prov.label}</span>
                      )}
                      {inv && (
                        <button
                          type="button"
                          onClick={() => setOpenInvoice(inv)}
                          className="ck-num"
                          style={{ border: 0, background: "none", padding: "4px 6px", fontSize: 11, fontWeight: 700, color: "var(--ck-accent)", textDecoration: "underline" }}
                        >
                          فاتورة #{String(inv.number).padStart(4, "0")}
                        </button>
                      )}
                    </div>
                    {en.note && <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>{en.note}</div>}
                    <div style={{ fontSize: 11, color: "var(--ck-text-muted)", marginTop: 2 }}>{fmtDateTime(en.createdAt)}</div>
                  </div>
                  <b className="ck-num" style={{ color: isD ? "var(--ck-payable-text)" : "var(--ck-success)", fontSize: 15 }}>
                    {formatMoney(en.amountCents, currency)}
                  </b>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  const addDevice = (dev: string) => {
    setErr("");
    setChargingCart((prev) => {
      const idx = prev.findIndex((x) => x.device === dev);
      if (idx >= 0) return prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x));
      return [...prev, { device: dev, qty: 1, price: "" }];
    });
  };

  const chargingTotal = chargingCart.reduce((s, c) => {
    const p = parseMoneyToCents(c.price);
    return s + (p && p > 0 ? p * c.qty : 0);
  }, 0);

  return (
    <div className="ck-stack" style={{ paddingBottom: 40 }}>
      {!seller && (
        <>
          {/* زر عائم في أسفل يسار الشاشة */}
          <button
            type="button"
            onClick={() => {
              setErr("");
              setAddDebtorOpen(true);
            }}
            style={{
              position: "fixed",
              left: 16,
              bottom: "calc(var(--ck-nav-height) + var(--ck-safe-bottom) + 18px)",
              zIndex: 40,
              width: 64,
              height: 64,
              borderRadius: 999,
              border: "3px solid var(--ck-surface)",
              background: "linear-gradient(135deg, var(--ck-emerald-700), var(--ck-emerald-900))",
              color: "#fff",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 2,
              boxShadow: "0 10px 24px rgba(0,0,0,0.22)",
            }}
          >
            <span style={{ fontSize: 20, lineHeight: 1, fontWeight: 800 }}>+</span>
            <span style={{ fontSize: 10, fontWeight: 800, lineHeight: 1 }}>
              {isCharging ? "إضافة مدين" : "إضافة زبون"}
            </span>
          </button>

          {/* إجمالي الديون */}
          <div
                className="ck-banner ck-banner--orange"
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
          >
            <div>
              <div style={{ fontSize: 12, opacity: 0.9 }}>إجمالي الديون المستحقة</div>
              <b className="ck-num" style={{ fontSize: 28 }}>{formatMoney(totalDebt, currency)}</b>
            </div>
            <div style={{ padding: "6px 12px", borderRadius: 12, background: "rgba(var(--c), 0.16)", textAlign: "center" }}>
              <div style={{ fontSize: 10 }}>{isCharging ? "المدينين" : "الزبائن"}</div>
              <b className="ck-num" style={{ fontSize: 16 }}>{debtors.length}</b>
            </div>
          </div>
        </>
      )}

      {/* زر شحن جديد / بيع حر */}
      <button
        type="button"
        onClick={() => {
          setErr("");
          if (!saleDebtorId && debtors[0]) setSaleDebtorId(debtors[0].id);
          setQuickOpen(true);
        }}
        style={{
          minHeight: 48,
          borderRadius: 16,
          border: 0,
          background: "linear-gradient(270deg, var(--ck-emerald-700), var(--ck-emerald-600))",
          color: "#fff",
          fontWeight: 800,
          fontSize: 14,
        }}
      >
        + {isCharging ? "شحن جديد" : "بيع حر / بيع سريع"}
      </button>

      {msg && (
        <div style={{ padding: 10, borderRadius: 12, background: "var(--ck-success-bg)", color: "var(--ck-success)", fontWeight: 800, fontSize: 12, textAlign: "center" }}>
          {msg}
        </div>
      )}

      {/* قسم جاري الشحن */}
      {isCharging && tickets.length > 0 && (
        <div className="ck-list">
          <div className="ck-list__full" style={{ fontWeight: 800, fontSize: 14 }}>⚡ جاري الشحن ({tickets.length})</div>
          {tickets.map((tk) => (
            <div
              key={tk.id}
              className="ck-card"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                background: "var(--ck-cream)",
                borderColor: "var(--ck-cream-border)",
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span className="ck-badge ck-badge--awaiting">جاري الشحن</span>
                  {tk.customerNote && <b style={{ fontSize: 12 }}>{tk.customerNote}</b>}
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>
                  {tk.items.map((it) => (it.qty > 1 ? `${it.name} ×${it.qty}` : it.name)).join("، ")}
                </div>
                <b className="ck-num" style={{ fontSize: 14, color: "var(--ck-accent)" }}>
                  {formatMoney(tk.totalCents, currency)}
                </b>
              </div>
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => {
                    setErr("");
                    if (!saleDebtorId && debtors[0]) setSaleDebtorId(debtors[0].id);
                    setDoneTarget(tk);
                  }}
                  style={{ minHeight: 40, padding: "0 12px", borderRadius: 12, border: 0, background: "#1c8a5f", color: "#fff", fontWeight: 800, fontSize: 12 }}
                >
                  تم الشحن
                </button>
                <button
                  type="button"
                  onClick={() => onCancelCharging(tk.id)}
                  style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: "var(--ck-danger-bg)", color: "var(--ck-danger)", fontWeight: 800 }}
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {!seller && (
        <>
          {/* بحث */}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isCharging ? "ابحث باسم المدين أو الجوال..." : "ابحث باسم الزبون أو رقم الجوال..."}
            style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
          />

          {lateCount > 0 && (
            <button type="button" aria-pressed={lateOnly} onClick={() => setLateOnly((v) => !v)} className={`ck-late-filter ${lateOnly ? "is-on" : ""}`}>
              <span>زبائن متأخرون ({lateCount})</span>
              <span>{lateOnly ? "عرض الكل" : "عرضهم"} ‹</span>
            </button>
          )}

          {/* قائمة الزبائن / المدينين */}
          {filtered.length === 0 ? (
            <div className="ck-card" style={{ textAlign: "center", fontSize: 13, color: "var(--ck-text-muted)" }}>
              {debtors.length === 0 ? "اضغط على الزر الدائري بالأسفل لإضافة أول اسم." : "لا توجد نتائج."}
            </div>
          ) : (
            <div className="ck-list">
              {filtered.map((d) => {
                const count = entries.filter((e) => e.debtorId === d.id).length;
                return (
                  <div key={d.id} className={`ck-card ck-stack ck-stack-sm ${lateDays(d.owingSince, nowMs) ? "is-late" : ""}`}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <div onClick={() => setHistoryTargetId(d.id)} style={{ flex: 1, minWidth: 0, cursor: "pointer" }}>
                        <b style={{ fontSize: 15, display: "block" }}>{d.name}</b>
                        <span style={{ fontSize: 12, color: "var(--ck-text-muted)" }}>
                          {d.phone ? <span dir="ltr">{d.phone} · </span> : null}
                          {count} حركة <LateBadge days={lateDays(d.owingSince, nowMs)} />
                        </span>
                      </div>
                      <b className="ck-num" style={{ fontSize: 17, color: d.balanceCents < 0 ? "var(--ck-payable-text)" : "var(--ck-success)" }}>
                        {formatMoney(d.balanceCents, currency)}
                      </b>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: isCharging ? "1fr 1fr" : "1fr 1fr 1fr", gap: 6 }}>
                      {!isCharging && (
                        <button
                          type="button"
                          onClick={() => {
                            setErr("");
                            setDebtTarget(d);
                          }}
                          style={{ minHeight: 38, borderRadius: 10, border: 0, background: "var(--ck-payable-bg)", color: "var(--ck-payable-text)", fontWeight: 800, fontSize: 12 }}
                        >
                          + تسجيل دين
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setErr("");
                          setPayAmount("");
                          setPayNote("");
                          setPayTarget(d);
                        }}
                        style={{ minHeight: 38, borderRadius: 10, border: 0, background: "var(--ck-success-bg)", color: "var(--ck-success)", fontWeight: 800, fontSize: 12 }}
                      >
                        سداد
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryTargetId(d.id)}
                        style={{ minHeight: 38, borderRadius: 10, border: 0, background: "var(--ck-emerald-50)", color: "var(--ck-accent-strong)", fontWeight: 800, fontSize: 12 }}
                      >
                        السجل والفواتير
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Modal: إضافة زبون / مدين */}
      {addDebtorOpen && (
        <div className="ck-modal" style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.55)", display: "grid", placeItems: "center", padding: 16 }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setErr("");
              const error = onAddDebtor(newName, newPhone);
              if (error) {
                setErr(error);
                return;
              }
              setNewName("");
              setNewPhone("");
              setAddDebtorOpen(false);
            }}
            className="ck-card ck-stack"
            style={{ width: "100%", maxWidth: 400, borderRadius: 24, padding: 20 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b style={{ fontSize: 16 }}>{isCharging ? "إضافة مدين جديد" : "إضافة زبون جديد"}</b>
              <button type="button" onClick={() => setAddDebtorOpen(false)} style={{ border: 0, background: "none", fontWeight: 700 }}>إغلاق</button>
            </div>
            {err && <div style={{ color: "var(--ck-danger)", fontSize: 12, fontWeight: 700 }}>{err}</div>}
            <input
              required
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="الاسم"
              style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
            />
            <input
              type="tel"
              dir="ltr"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="رقم الجوال (اختياري)"
              style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
            />
            <button type="submit" style={{ minHeight: 46, borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}>
              حفظ
            </button>
          </form>
        </div>
      )}

      {/* Modal: تسجيل دين */}
      {debtTarget && (
        <div className="ck-modal" style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.55)", display: "grid", placeItems: "center", padding: 16 }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cents = parseMoneyToCents(debtAmount);
              if (!cents || cents <= 0) {
                setErr("أدخل مبلغاً صالحاً");
                return;
              }
              if (!confirmOverLimit(debtTarget.name, leftOf(debtTarget), cents, currency)) return;
              onAddDebt(debtTarget.id, cents, debtNote.trim() || undefined);
              setDebtAmount("");
              setDebtNote("");
              setDebtTarget(null);
              setMsg(`تم تسجيل الدين لـ «${debtTarget.name}» وحفظ الفاتورة ✓`);
            }}
            className="ck-card ck-stack"
            style={{ width: "100%", maxWidth: 400, borderRadius: 24, padding: 20 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b style={{ fontSize: 15 }}>تسجيل دين — {debtTarget.name}</b>
              <button type="button" onClick={() => setDebtTarget(null)} style={{ border: 0, background: "none", fontWeight: 700 }}>إغلاق</button>
            </div>
            {err && <div style={{ color: "var(--ck-danger)", fontSize: 12, fontWeight: 700 }}>{err}</div>}
            <input
              required
              autoFocus
              inputMode="decimal"
              dir="ltr"
              value={debtAmount}
              onChange={(e) => setDebtAmount(e.target.value)}
              placeholder="قيمة الدين"
              style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
            />
            <input
              value={debtNote}
              onChange={(e) => setDebtNote(e.target.value)}
              placeholder="بيان / تفاصيل (اختياري)"
              style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
            />
            <CreditWarning left={leftOf(debtTarget)} amountCents={parseMoneyToCents(debtAmount)} currency={currency} />
            <button type="submit" style={{ minHeight: 46, borderRadius: 12, border: 0, background: "#c95224", color: "#fff", fontWeight: 800 }}>
              تسجيل الدين ورفع الفاتورة
            </button>
          </form>
        </div>
      )}

      {/* Modal: سداد */}
      {payTarget && (
        <div className="ck-modal" style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.55)", display: "grid", placeItems: "center", padding: 16 }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cents = parseMoneyToCents(payAmount);
              if (!cents || cents <= 0) {
                setErr("أدخل مبلغاً صالحاً");
                return;
              }
              onPayDebtor(
                payTarget.id,
                cents,
                payMethod,
                payMethod === "DIGITAL" ? payProvider : undefined,
                payNote.trim() || undefined,
              );
              setPayTarget(null);
              setMsg(`تم حفظ السداد لـ «${payTarget.name}» وإضافته للفواتير ✓`);
            }}
            className="ck-card ck-stack"
            style={{ width: "100%", maxWidth: 400, borderRadius: 24, padding: 20 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <b style={{ fontSize: 15 }}>سداد — {payTarget.name}</b>
                <div style={{ fontSize: 12, color: "var(--ck-text-muted)" }}>
                  الرصيد: <b className="ck-num">{formatMoney(payTarget.balanceCents, currency)}</b>
                </div>
              </div>
              <button type="button" onClick={() => setPayTarget(null)} style={{ border: 0, background: "none", fontWeight: 700 }}>إغلاق</button>
            </div>
            {err && <div style={{ color: "var(--ck-danger)", fontSize: 12, fontWeight: 700 }}>{err}</div>}
            <input
              required
              autoFocus
              inputMode="decimal"
              dir="ltr"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="المبلغ المدفوع"
              style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
            />
            <input
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              placeholder="ملاحظة (اختياري)"
              style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
            />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button
                type="button"
                onClick={() => setPayMethod("CASH")}
                style={{
                  minHeight: 42,
                  borderRadius: 12,
                  border: "1px solid var(--ck-border)",
                  background: payMethod === "CASH" ? "var(--ck-emerald-700)" : "var(--ck-surface)",
                  color: payMethod === "CASH" ? "#fff" : "var(--ck-text)",
                  fontWeight: 800,
                }}
              >
                تم دفع نقدي
              </button>
              <button
                type="button"
                onClick={() => setPayMethod("DIGITAL")}
                style={{
                  minHeight: 42,
                  borderRadius: 12,
                  border: "1px solid var(--ck-border)",
                  background: payMethod === "DIGITAL" ? "var(--ck-emerald-700)" : "var(--ck-surface)",
                  color: payMethod === "DIGITAL" ? "#fff" : "var(--ck-text)",
                  fontWeight: 800,
                }}
              >
                تطبيق
              </button>
            </div>
            {payMethod === "DIGITAL" && <BankProviderPicker value={payProvider} onChange={setPayProvider} />}
            <button type="submit" style={{ minHeight: 46, borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}>
              حفظ الفاتورة والسداد
            </button>
          </form>
        </div>
      )}

      {/* Modal: شحن جديد / بيع حر */}
      {quickOpen && (
        <div className="ck-modal" style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.55)", display: "grid", placeItems: "center", padding: 16 }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setErr("");
              if (isCharging) {
                if (chargingCart.length === 0) {
                  setErr("اختر جهازاً واحداً على الأقل");
                  return;
                }
                const items: { name: string; qty: number; unitPriceCents: number }[] = [];
                for (const c of chargingCart) {
                  const p = parseMoneyToCents(c.price);
                  if (!p || p <= 0) {
                    setErr(`أدخل سعر «${c.device}»`);
                    return;
                  }
                  const n = saleName.trim() ? `شحن ${c.device} (${saleName.trim()})` : `شحن ${c.device}`;
                  items.push({ name: n, qty: c.qty, unitPriceCents: p });
                }
                onStartCharging(items, saleName.trim() || undefined);
                setChargingCart([]);
                setSaleName("");
                setQuickOpen(false);
                setMsg("تمت الإضافة إلى خانة «جاري الشحن» ⚡");
                return;
              }
              const p = parseMoneyToCents(salePrice);
              if (!saleName.trim() || !p || p <= 0) {
                setErr("أدخل اسم الصنف والسعر");
                return;
              }
              if (saleMethod === "DEBT" && !saleDebtorId) {
                setErr("اختر اسم الزبون");
                return;
              }
              if (saleMethod === "DEBT" && !confirmOverLimit(saleDebtor?.name ?? "", leftOf(saleDebtor), p, currency)) return;
              onQuickSale({
                items: [{ productId: null, name: saleName.trim(), qty: 1, unitPriceCents: p, unitCostCents: 0 }],
                method: saleMethod,
                provider: saleMethod === "DIGITAL" ? saleProvider : undefined,
                debtorId: saleMethod === "DEBT" ? saleDebtorId : undefined,
                label: "بيع حر",
              });
              setSaleName("");
              setSalePrice("");
              setQuickOpen(false);
              setMsg("تم حفظ الفاتورة في خانة الفواتير ✓");
            }}
            className="ck-card ck-stack"
            style={{ width: "100%", maxWidth: 420, borderRadius: 24, padding: 20, maxHeight: "90dvh", overflowY: "auto" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b style={{ fontSize: 16 }}>{isCharging ? "شحن جديد" : "بيع حر / بيع سريع"}</b>
              <button type="button" onClick={() => setQuickOpen(false)} style={{ border: 0, background: "none", fontWeight: 700 }}>إغلاق</button>
            </div>
            {err && <div style={{ color: "var(--ck-danger)", fontSize: 12, fontWeight: 700 }}>{err}</div>}

            {isCharging ? (
              <>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {CHARGING_DEVICES.map((dev) => {
                    const inCart = chargingCart.find((x) => x.device === dev);
                    return (
                      <button
                        key={dev}
                        type="button"
                        onClick={() => addDevice(dev)}
                        style={{
                          minHeight: 38,
                          padding: "0 12px",
                          borderRadius: 12,
                          border: "1px solid var(--ck-border)",
                          background: inCart ? "var(--ck-emerald-700)" : "var(--ck-surface)",
                          color: inCart ? "#fff" : "var(--ck-text)",
                          fontWeight: 800,
                          fontSize: 12,
                        }}
                      >
                        + {dev} {inCart ? `(${inCart.qty})` : ""}
                      </button>
                    );
                  })}
                </div>
                {chargingCart.length > 0 && (
                  <div className="ck-stack ck-stack-sm" style={{ padding: 10, borderRadius: 14, background: "var(--ck-emerald-50)" }}>
                    {chargingCart.map((c) => (
                      <div key={c.device} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            onClick={() =>
                              setChargingCart((prev) =>
                                prev.map((x) => (x.device === c.device ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0),
                              )
                            }
                            style={{ width: 26, height: 26, borderRadius: 6, border: "1px solid var(--ck-border)", background: "var(--ck-surface)" }}
                          >
                            -
                          </button>
                          <b className="ck-num">{c.qty}</b>
                          <button
                            type="button"
                            onClick={() => addDevice(c.device)}
                            style={{ width: 26, height: 26, borderRadius: 6, border: "1px solid var(--ck-border)", background: "var(--ck-surface)" }}
                          >
                            +
                          </button>
                          <b style={{ fontSize: 12 }}>{c.device}</b>
                        </div>
                        <input
                          required
                          inputMode="decimal"
                          dir="ltr"
                          value={c.price}
                          onChange={(e) =>
                            setChargingCart((prev) =>
                              prev.map((x) => (x.device === c.device ? { ...x, price: e.target.value } : x)),
                            )
                          }
                          placeholder="السعر"
                          style={{ width: 88, minHeight: 36, borderRadius: 8, border: "1px solid var(--ck-border)", padding: "0 8px", textAlign: "left" }}
                        />
                      </div>
                    ))}
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: 13 }}>
                      <span>الإجمالي</span>
                      <span className="ck-num" style={{ color: "var(--ck-accent)" }}>{formatMoney(chargingTotal, currency)}</span>
                    </div>
                  </div>
                )}
                <input
                  value={saleName}
                  onChange={(e) => setSaleName(e.target.value)}
                  placeholder="اسم الزبون / ملاحظة (اختياري)"
                  style={{ minHeight: 42, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
                />
                <button type="submit" style={{ minHeight: 46, borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}>
                  بدء الشحن (جاري الشحن)
                </button>
              </>
            ) : (
              <>
                <input
                  required
                  autoFocus
                  value={saleName}
                  onChange={(e) => setSaleName(e.target.value)}
                  placeholder="اسم الصنف"
                  style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
                />
                <input
                  required
                  inputMode="decimal"
                  dir="ltr"
                  value={salePrice}
                  onChange={(e) => setSalePrice(e.target.value)}
                  placeholder="السعر"
                  style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
                />
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  <button type="button" onClick={() => setSaleMethod("CASH")} style={{ minHeight: 40, borderRadius: 10, border: "1px solid var(--ck-border)", background: saleMethod === "CASH" ? "var(--ck-emerald-700)" : "var(--ck-surface)", color: saleMethod === "CASH" ? "#fff" : "var(--ck-text)", fontWeight: 800, fontSize: 12 }}>نقدي</button>
                  <button type="button" onClick={() => setSaleMethod("DIGITAL")} style={{ minHeight: 40, borderRadius: 10, border: "1px solid var(--ck-border)", background: saleMethod === "DIGITAL" ? "#e87744" : "var(--ck-surface)", color: saleMethod === "DIGITAL" ? "#fff" : "var(--ck-text)", fontWeight: 800, fontSize: 12 }}>إلكتروني</button>
                  <button type="button" onClick={() => setSaleMethod("DEBT")} style={{ minHeight: 40, borderRadius: 10, border: "1px solid var(--ck-border)", background: saleMethod === "DEBT" ? "#d98236" : "var(--ck-surface)", color: saleMethod === "DEBT" ? "#fff" : "var(--ck-text)", fontWeight: 800, fontSize: 12 }}>دين</button>
                </div>
                {saleMethod === "DIGITAL" && <BankProviderPicker value={saleProvider} onChange={setSaleProvider} />}
                {saleMethod === "DEBT" && debtors.length > 0 && (
                  <>
                    <select value={saleDebtorId} onChange={(e) => setSaleDebtorId(e.target.value)} style={{ minHeight: 42, borderRadius: 10, border: "1px solid var(--ck-border)", padding: "0 10px" }}>
                      {debtors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                    <CreditWarning left={leftOf(saleDebtor)} amountCents={parseMoneyToCents(salePrice)} currency={currency} />
                  </>
                )}
                <button type="submit" style={{ minHeight: 46, borderRadius: 12, border: 0, background: "var(--ck-emerald-700)", color: "#fff", fontWeight: 800 }}>
                  تأكيد وحفظ الفاتورة
                </button>
              </>
            )}
          </form>
        </div>
      )}

      {/* Modal: تم الشحن -> اختيار الدفع */}
      {doneTarget && (
        <div className="ck-modal" style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.55)", display: "grid", placeItems: "center", padding: 16 }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setErr("");
              if (saleMethod === "DEBT" && !saleDebtorId) {
                setErr("اختر اسم المدين");
                return;
              }
              if (saleMethod === "DEBT" && !confirmOverLimit(saleDebtor?.name ?? "", leftOf(saleDebtor), doneTarget.totalCents, currency)) return;
              onCompleteCharging(
                doneTarget.id,
                saleMethod,
                saleMethod === "DIGITAL" ? saleProvider : undefined,
                saleMethod === "DEBT" ? saleDebtorId : undefined,
              );
              setDoneTarget(null);
              setMsg("تم الشحن وحفظ الفاتورة في خانة الفواتير ✓");
            }}
            className="ck-card ck-stack"
            style={{ width: "100%", maxWidth: 400, borderRadius: 24, padding: 20 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <b style={{ fontSize: 15 }}>تم الشحن — اختيار الدفع</b>
                <div style={{ fontSize: 12, color: "var(--ck-text-muted)" }}>
                  <b className="ck-num" style={{ color: "var(--ck-accent)" }}>{formatMoney(doneTarget.totalCents, currency)}</b>
                </div>
              </div>
              <button type="button" onClick={() => setDoneTarget(null)} style={{ border: 0, background: "none", fontWeight: 700 }}>إغلاق</button>
            </div>
            {err && <div style={{ color: "var(--ck-danger)", fontSize: 12, fontWeight: 700 }}>{err}</div>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
              <button type="button" onClick={() => setSaleMethod("CASH")} style={{ minHeight: 42, borderRadius: 10, border: "1px solid var(--ck-border)", background: saleMethod === "CASH" ? "var(--ck-emerald-700)" : "var(--ck-surface)", color: saleMethod === "CASH" ? "#fff" : "var(--ck-text)", fontWeight: 800, fontSize: 12 }}>نقدي</button>
              <button type="button" onClick={() => setSaleMethod("DIGITAL")} style={{ minHeight: 42, borderRadius: 10, border: "1px solid var(--ck-border)", background: saleMethod === "DIGITAL" ? "#e87744" : "var(--ck-surface)", color: saleMethod === "DIGITAL" ? "#fff" : "var(--ck-text)", fontWeight: 800, fontSize: 12 }}>تطبيق</button>
              <button type="button" onClick={() => setSaleMethod("DEBT")} style={{ minHeight: 42, borderRadius: 10, border: "1px solid var(--ck-border)", background: saleMethod === "DEBT" ? "#d98236" : "var(--ck-surface)", color: saleMethod === "DEBT" ? "#fff" : "var(--ck-text)", fontWeight: 800, fontSize: 12 }}>دين</button>
            </div>
            {saleMethod === "DIGITAL" && <BankProviderPicker value={saleProvider} onChange={setSaleProvider} />}
            {saleMethod === "DEBT" && (
              debtors.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--ck-danger)", fontWeight: 700 }}>أضف مديناً أولاً من زر «إضافة مدين»</div>
              ) : (
                <>
                  <select value={saleDebtorId} onChange={(e) => setSaleDebtorId(e.target.value)} style={{ minHeight: 42, borderRadius: 10, border: "1px solid var(--ck-border)", padding: "0 10px" }}>
                    {debtors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <CreditWarning left={leftOf(saleDebtor)} amountCents={doneTarget.totalCents} currency={currency} />
                </>
              )
            )}
            <button type="submit" style={{ minHeight: 46, borderRadius: 12, border: 0, background: "#1c8a5f", color: "#fff", fontWeight: 800 }}>
              تأكيد الدفع وإصدار الفاتورة
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
