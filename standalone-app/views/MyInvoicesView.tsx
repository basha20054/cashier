import React, { useState } from "react";
import MethodIcon from "../../src/components/MethodIcon";
import InvoiceDetail from "../components/InvoiceDetail";
import { fmtTime, formatMoney } from "../store";
import type { CurrencyCode, Invoice } from "../types";

/** A seller's own invoices of today, each one printable. No totals of the shop, no profit. */
export default function MyInvoicesView({
  invoices,
  shopName,
  currency,
}: {
  invoices: Invoice[];
  shopName: string;
  currency: CurrencyCode;
}) {
  const [open, setOpen] = useState<Invoice | null>(null);
  if (open) {
    return <InvoiceDetail invoice={open} shopName={shopName} currency={currency} backLabel="رجوع" onBack={() => setOpen(null)} />;
  }
  if (invoices.length === 0) {
    return (
      <div className="ck-card" style={{ textAlign: "center", fontSize: 13, color: "var(--ck-text-muted)" }}>
        ما عملت فواتير اليوم
      </div>
    );
  }
  return (
    <div className="ck-stack ck-stack-sm">
      {invoices.map((inv) => (
        <button key={inv.id} type="button" onClick={() => setOpen(inv)} className="ck-card ck-card--interactive ck-glass__invoice">
          <MethodIcon method={inv.method} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <b style={{ fontSize: 13 }}>#{inv.number} · {inv.tableName}</b>
            <div style={{ fontSize: 11, color: "var(--ck-text-muted)" }}>{fmtTime(inv.createdAt)}</div>
          </div>
          <b className="ck-num" style={{ fontSize: 14 }}>{formatMoney(inv.totalCents, currency)}</b>
        </button>
      ))}
    </div>
  );
}
