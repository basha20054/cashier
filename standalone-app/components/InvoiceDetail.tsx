import React from "react";
import { PAYMENT_PROVIDERS, type CurrencyCode, type Invoice } from "../types";
import { printInvoice } from "../print";
import { fmtDateTime, formatMoney } from "../store";

const METHOD_AR = { CASH: "نقدي", DIGITAL: "إلكتروني", DEBT: "دين" } as const;

/** One invoice with its print button. Used by the invoices list and the debt history. */
export default function InvoiceDetail({
  invoice,
  shopName,
  currency,
  backLabel,
  onBack,
}: {
  invoice: Invoice;
  shopName: string;
  currency: CurrencyCode;
  backLabel: string;
  onBack: () => void;
}) {
  const prov = PAYMENT_PROVIDERS.find((p) => p.id === invoice.provider);
  return (
    <div className="ck-stack">
      <button
        type="button"
        onClick={onBack}
        className="ck-no-print"
        style={{ alignSelf: "flex-start", border: 0, background: "none", color: "var(--ck-accent)", fontWeight: 800, fontSize: 13 }}
      >
        ‹ {backLabel}
      </button>
      <div className="ck-card ck-stack ck-stack-sm ck-print">
        <div style={{ textAlign: "center" }}>
          <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>{shopName}</h2>
          <div style={{ fontSize: 13, color: "var(--ck-text-muted)" }}>
            فاتورة #{String(invoice.number).padStart(4, "0")}
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--ck-text-muted)" }}>
          <span>{invoice.tableName}</span>
          <span>{fmtDateTime(invoice.createdAt)}</span>
        </div>
        {invoice.customerPhone && (
          <div style={{ fontSize: 12, fontWeight: 700 }}>
            رقم الزبون: <span dir="ltr">{invoice.customerPhone}</span>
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
            {invoice.items.map((it, idx) => (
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
          <span className="ck-num" style={{ color: "var(--ck-accent)" }}>
            {formatMoney(invoice.totalCents, currency)}
          </span>
        </div>
        <div style={{ fontSize: 12, color: "var(--ck-text-muted)" }}>
          طريقة الدفع: {METHOD_AR[invoice.method]} {prov ? `(${prov.label})` : ""}
        </div>
      </div>
      <button
        type="button"
        onClick={() => printInvoice(`فاتورة ${String(invoice.number).padStart(4, "0")}`)}
        className="ck-btn ck-btn--primary ck-no-print"
      >
        طباعة
      </button>
    </div>
  );
}
