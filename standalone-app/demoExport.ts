import { EXPORT_TYPES, type ExportType } from "../src/lib/export-types";
import { PAYMENT_PROVIDERS, type LocalDB } from "./types";

/** The calendar day (device time) of an ISO date, as YYYY-MM-DD */
function ymdOf(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const money = (cents: number) => (cents / 100).toFixed(2);

function methodLabel(method: string, provider?: string): string {
  if (method === "CASH") return "نقدي";
  if (method === "DEBT") return "دين";
  const p = PAYMENT_PROVIDERS.find((x) => x.id === provider);
  return p ? `إلكتروني - ${p.label}` : "إلكتروني";
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * The demo's report, built on the phone from the demo data shown on screen, so a field
 * marketer can show an export with no internet. A CSV with a BOM opens in Excel with Arabic intact.
 */
export function buildDemoReport(db: LocalDB, accountId: string, type: ExportType, from: string, to: string): Blob {
  const inRange = (iso: string) => {
    const day = ymdOf(iso);
    return day >= from && day <= to;
  };
  const invoices = db.invoices
    .filter((i) => i.accountId === accountId && i.status === "PAID" && inRange(i.createdAt))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const purchases = db.purchases.filter((p) => p.accountId === accountId && inRange(p.purchasedAt));
  const expenses = db.expenses.filter((e) => e.accountId === accountId && inRange(e.spentAt));

  const rows: (string | number)[][] = [[EXPORT_TYPES[type]], [`من ${from} إلى ${to}`], ["عرض تجريبي - بيانات وهمية"], []];

  const invoiceRows = () => {
    rows.push(["رقم الفاتورة", "التاريخ", "الوقت", "الطاولة / الزبون", "طريقة الدفع", "الإجمالي"]);
    for (const i of invoices) {
      rows.push([i.number, ymdOf(i.createdAt), hhmm(i.createdAt), i.tableName, methodLabel(i.method, i.provider), money(i.totalCents)]);
    }
  };

  if (type === "invoices") {
    invoiceRows();
  } else if (type === "sales") {
    rows.push(["التاريخ", "عدد الفواتير", "المبيعات", "التكلفة", "الربح"]);
    const byDay = new Map<string, { n: number; total: number; cogs: number }>();
    for (const i of invoices) {
      const k = ymdOf(i.createdAt);
      const cur = byDay.get(k) ?? { n: 0, total: 0, cogs: 0 };
      byDay.set(k, { n: cur.n + 1, total: cur.total + i.totalCents, cogs: cur.cogs + i.cogsCents });
    }
    for (const [day, v] of [...byDay.entries()].sort()) {
      rows.push([day, v.n, money(v.total), money(v.cogs), money(v.total - v.cogs)]);
    }
  } else if (type === "purchases") {
    rows.push(["التاريخ", "المورد", "الإجمالي", "المدفوع", "المتبقي"]);
    for (const p of purchases) {
      rows.push([ymdOf(p.purchasedAt), p.supplier, money(p.totalCents), money(p.paidCents), money(p.totalCents - p.paidCents)]);
    }
  } else if (type === "expenses") {
    rows.push(["التاريخ", "البند", "المبلغ"]);
    for (const e of expenses) rows.push([ymdOf(e.spentAt), e.title, money(e.amountCents)]);
  } else if (type === "payments") {
    rows.push(["طريقة الدفع", "عدد الفواتير", "المجموع"]);
    const byMethod = new Map<string, { n: number; total: number }>();
    for (const i of invoices) {
      const k = methodLabel(i.method, i.provider);
      const cur = byMethod.get(k) ?? { n: 0, total: 0 };
      byMethod.set(k, { n: cur.n + 1, total: cur.total + i.totalCents });
    }
    for (const [k, v] of byMethod) rows.push([k, v.n, money(v.total)]);
  } else {
    const sales = invoices.reduce((s, i) => s + i.totalCents, 0);
    const cogs = invoices.reduce((s, i) => s + i.cogsCents, 0);
    const exp = expenses.reduce((s, e) => s + e.amountCents, 0);
    const pur = purchases.reduce((s, p) => s + p.totalCents, 0);
    rows.push(["البند", "المبلغ"]);
    rows.push(["المبيعات", money(sales)]);
    rows.push(["تكلفة البضاعة المباعة", money(cogs)]);
    rows.push(["إجمالي الربح", money(sales - cogs)]);
    rows.push(["المصروفات", money(exp)]);
    rows.push(["صافي الربح", money(sales - cogs - exp)]);
    rows.push(["المشتريات", money(pur)]);
    rows.push([]);
    invoiceRows();
  }

  const csv = rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  return new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
}
