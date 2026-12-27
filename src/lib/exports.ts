import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { EXPORT_TYPES, type ExportType } from "@/lib/export-types";
import { addDays, fmtDateTime, startOfDay, todayYmd, TZ } from "@/lib/time";

export { EXPORT_TYPES, type ExportType };

export type InvoiceRow = { number: number; createdAt: Date; tableName: string; cashier: string; methods: string; status: "PAID" | "VOID"; totalCents: number; cogsCents: number; cashCents: number; digitalCents: number };
export type PurchaseRow = { purchasedAt: Date; supplier: string; method: "CASH" | "DIGITAL" | "DEBT"; notes: string; items: { name: string; qty: number; unitCostCents: number; totalCents: number }[] };
export type ExpenseRow = { spentAt: Date; title: string; amountCents: number; notes: string };
export type ExportData = { from: string; to: string; invoices: InvoiceRow[]; purchases: PurchaseRow[]; expenses: ExpenseRow[] };

const METHOD_AR = { CASH: "نقدي", DIGITAL: "إلكتروني", DEBT: "دين" } as const;
const PAID_AR = "مدفوعة";
const MONEY = "#,##0.00";
const m = (cents: number) => cents / 100; // display only; every stored amount stays in integer agorot
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

type Col = { header: string; key: string; width: number; fmt?: string };

function addSheet(wb: ExcelJS.Workbook, name: string, cols: Col[]) {
  const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.fmt ? { numFmt: c.fmt } : {} }));
  const h = ws.getRow(1);
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4D56A7" } };
  h.alignment = { horizontal: "center", vertical: "middle" };
  return ws;
}

function totalRow(ws: ExcelJS.Worksheet, row: number, label: string, cells: Record<string, { formula: string; result: number }>) {
  const r = ws.getRow(row);
  r.getCell(1).value = label;
  for (const [col, v] of Object.entries(cells)) {
    const c = r.getCell(col);
    c.value = { formula: v.formula, result: v.result };
    c.numFmt = MONEY;
  }
  r.font = { bold: true };
  r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF0FA" } };
}

function days(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

const SHEET = { invoices: "الفواتير", sales: "المبيعات اليومية", purchases: "المشتريات", expenses: "المصروفات", payments: "طرق الدفع", summary: "الملخص" };

function invoicesSheet(wb: ExcelJS.Workbook, rows: InvoiceRow[]) {
  const ws = addSheet(wb, SHEET.invoices, [
    { header: "رقم الفاتورة", key: "n", width: 14 }, { header: "التاريخ والوقت", key: "d", width: 22 }, { header: "الطاولة", key: "t", width: 14 },
    { header: "الكاشير", key: "c", width: 16 }, { header: "طريقة الدفع", key: "m", width: 14 }, { header: "الحالة", key: "s", width: 12 },
    { header: "الإجمالي (₪)", key: "tot", width: 16, fmt: MONEY }, { header: "تكلفة البضاعة (₪)", key: "cogs", width: 18, fmt: MONEY },
  ]);
  for (const r of rows) ws.addRow({ n: r.number, d: fmtDateTime(r.createdAt), t: r.tableName, c: r.cashier, m: r.methods, s: r.status === "PAID" ? PAID_AR : "ملغاة", tot: m(r.totalCents), cogs: m(r.cogsCents) });
  const last = Math.max(rows.length + 1, 2);
  const paid = rows.filter((r) => r.status === "PAID");
  totalRow(ws, rows.length + 3, "الإجمالي (الفواتير المدفوعة فقط)", {
    G: { formula: `SUMIF(F2:F${last},"${PAID_AR}",G2:G${last})`, result: m(sum(paid.map((r) => r.totalCents))) },
    H: { formula: `SUMIF(F2:F${last},"${PAID_AR}",H2:H${last})`, result: m(sum(paid.map((r) => r.cogsCents))) },
  });
  return { last };
}

function salesSheet(wb: ExcelJS.Workbook, d: ExportData) {
  const ws = addSheet(wb, SHEET.sales, [
    { header: "التاريخ", key: "d", width: 14 }, { header: "عدد الفواتير", key: "n", width: 14 },
    { header: "نقدي (₪)", key: "c", width: 16, fmt: MONEY }, { header: "إلكتروني (₪)", key: "e", width: 16, fmt: MONEY }, { header: "الإجمالي (₪)", key: "t", width: 16, fmt: MONEY },
  ]);
  const byDay = new Map<string, { n: number; c: number; e: number }>();
  for (const i of d.invoices.filter((x) => x.status === "PAID")) {
    const k = dayKey(i.createdAt);
    const v = byDay.get(k) ?? { n: 0, c: 0, e: 0 };
    v.n += 1; v.c += i.cashCents; v.e += i.digitalCents;
    byDay.set(k, v);
  }
  const list = days(d.from, d.to);
  list.forEach((day, idx) => {
    const v = byDay.get(day) ?? { n: 0, c: 0, e: 0 };
    const r = idx + 2;
    ws.addRow({ d: day, n: v.n, c: m(v.c), e: m(v.e) });
    const cell = ws.getCell(`E${r}`);
    cell.value = { formula: `C${r}+D${r}`, result: m(v.c + v.e) };
    cell.numFmt = MONEY;
  });
  const last = Math.max(list.length + 1, 2);
  const all = [...byDay.values()];
  totalRow(ws, list.length + 3, "الإجمالي", {
    B: { formula: `SUM(B2:B${last})`, result: sum(all.map((v) => v.n)) },
    C: { formula: `SUM(C2:C${last})`, result: m(sum(all.map((v) => v.c))) },
    D: { formula: `SUM(D2:D${last})`, result: m(sum(all.map((v) => v.e))) },
    E: { formula: `SUM(E2:E${last})`, result: m(sum(all.map((v) => v.c + v.e))) },
  });
  ws.getCell(`B${list.length + 3}`).numFmt = "0";
}

function purchasesSheet(wb: ExcelJS.Workbook, rows: PurchaseRow[]) {
  const ws = addSheet(wb, SHEET.purchases, [
    { header: "التاريخ", key: "d", width: 20 }, { header: "المورد", key: "s", width: 18 }, { header: "المادة", key: "i", width: 22 },
    { header: "الكمية", key: "q", width: 10, fmt: "0.###" }, { header: "سعر الوحدة (₪)", key: "u", width: 16, fmt: MONEY },
    { header: "الإجمالي (₪)", key: "t", width: 16, fmt: MONEY }, { header: "طريقة الدفع", key: "m", width: 14 }, { header: "ملاحظات", key: "n", width: 24 },
  ]);
  let count = 0;
  for (const p of rows) for (const it of p.items) {
    ws.addRow({ d: fmtDateTime(p.purchasedAt), s: p.supplier, i: it.name, q: it.qty, u: m(it.unitCostCents), t: m(it.totalCents), m: METHOD_AR[p.method], n: p.notes });
    count++;
  }
  const last = Math.max(count + 1, 2);
  totalRow(ws, count + 3, "إجمالي المشتريات", { F: { formula: `SUM(F2:F${last})`, result: m(sum(rows.flatMap((p) => p.items.map((i) => i.totalCents)))) } });
  return { last };
}

function expensesSheet(wb: ExcelJS.Workbook, rows: ExpenseRow[]) {
  const ws = addSheet(wb, SHEET.expenses, [
    { header: "التاريخ", key: "d", width: 20 }, { header: "البند", key: "t", width: 26 }, { header: "المبلغ (₪)", key: "a", width: 16, fmt: MONEY }, { header: "ملاحظات", key: "n", width: 26 },
  ]);
  for (const e of rows) ws.addRow({ d: fmtDateTime(e.spentAt), t: e.title, a: m(e.amountCents), n: e.notes });
  const last = Math.max(rows.length + 1, 2);
  totalRow(ws, rows.length + 3, "إجمالي المصروفات", { C: { formula: `SUM(C2:C${last})`, result: m(sum(rows.map((e) => e.amountCents))) } });
  return { last };
}

function paymentsSheet(wb: ExcelJS.Workbook, d: ExportData) {
  const ws = addSheet(wb, SHEET.payments, [{ header: "البند", key: "a", width: 30 }, { header: "المبلغ (₪)", key: "b", width: 18, fmt: MONEY }]);
  const paid = d.invoices.filter((i) => i.status === "PAID");
  const salesCash = sum(paid.map((i) => i.cashCents));
  const salesDigital = sum(paid.map((i) => i.digitalCents));
  const buy = (method: "CASH" | "DIGITAL" | "DEBT") => sum(d.purchases.filter((p) => p.method === method).flatMap((p) => p.items.map((i) => i.totalCents)));
  ws.addRow({ a: "المبيعات النقدية", b: m(salesCash) });
  ws.addRow({ a: "المبيعات الإلكترونية", b: m(salesDigital) });
  ws.addRow({ a: "إجمالي المبيعات" });
  ws.getCell("B4").value = { formula: "B2+B3", result: m(salesCash + salesDigital) };
  ws.addRow({});
  ws.addRow({ a: "مشتريات مدفوعة نقداً", b: m(buy("CASH")) });
  ws.addRow({ a: "مشتريات مدفوعة إلكترونياً", b: m(buy("DIGITAL")) });
  ws.addRow({ a: "إجمالي المشتريات" });
  ws.getCell("B8").value = { formula: "B6+B7", result: m(buy("CASH") + buy("DIGITAL")) };
  for (const r of [4, 8]) { ws.getRow(r).font = { bold: true }; ws.getCell(`B${r}`).numFmt = MONEY; }
}

function summarySheet(wb: ExcelJS.Workbook, d: ExportData, inv: { last: number }, pur: { last: number }, exp: { last: number }) {
  const ws = addSheet(wb, SHEET.summary, [{ header: "البند", key: "a", width: 40 }, { header: "المبلغ (₪)", key: "b", width: 20, fmt: MONEY }]);
  const paid = d.invoices.filter((i) => i.status === "PAID");
  const sales = sum(paid.map((i) => i.totalCents));
  const cogs = sum(paid.map((i) => i.cogsCents));
  const expenses = sum(d.expenses.map((e) => e.amountCents));
  const purchases = sum(d.purchases.flatMap((p) => p.items.map((i) => i.totalCents)));
  const q = (s: string) => `'${s}'`;
  const rows: [string, string, number][] = [
    ["إجمالي المبيعات", `SUMIF(${q(SHEET.invoices)}!F2:F${inv.last},"${PAID_AR}",${q(SHEET.invoices)}!G2:G${inv.last})`, sales],
    ["تكلفة البضاعة المباعة", `SUMIF(${q(SHEET.invoices)}!F2:F${inv.last},"${PAID_AR}",${q(SHEET.invoices)}!H2:H${inv.last})`, cogs],
    ["الربح الإجمالي", "B2-B3", sales - cogs],
    ["المصروفات التشغيلية", `SUM(${q(SHEET.expenses)}!C2:C${exp.last})`, expenses],
    ["صافي الربح التقديري", "B4-B5", sales - cogs - expenses],
    ["", "", 0],
    ["إجمالي المشتريات (لا تُخصم من الربح مباشرة: تذهب للمخزون)", `SUM(${q(SHEET.purchases)}!F2:F${pur.last})`, purchases],
    ["صافي الدفق النقدي (مبيعات − مشتريات − مصروفات)", "B2-B8-B5", sales - purchases - expenses],
  ];
  rows.forEach(([label, formula, result], i) => {
    const r = i + 2;
    ws.getCell(`A${r}`).value = label;
    if (formula) { ws.getCell(`B${r}`).value = { formula, result: m(result) }; ws.getCell(`B${r}`).numFmt = MONEY; }
  });
  for (const r of [4, 6, 9]) ws.getRow(r).font = { bold: true };
  ws.getCell("A11").value = `الفترة: ${d.from} إلى ${d.to}`;
  ws.getCell("A12").value = "ملاحظة: صافي الربح = المبيعات − تكلفة البضاعة المباعة (مجمّدة وقت البيع) − المصروفات التشغيلية.";
}

export async function buildWorkbook(type: ExportType, d: ExportData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Cashier";
  if (type === "invoices") invoicesSheet(wb, d.invoices);
  else if (type === "sales") salesSheet(wb, d);
  else if (type === "purchases") purchasesSheet(wb, d.purchases);
  else if (type === "expenses") expensesSheet(wb, d.expenses);
  else if (type === "payments") paymentsSheet(wb, d);
  else {
    // Full report: the summary sheet is created first but needs row counts of the others.
    const inv = { last: Math.max(d.invoices.length + 1, 2) };
    const pur = { last: Math.max(d.purchases.reduce((n, p) => n + p.items.length, 0) + 1, 2) };
    const exp = { last: Math.max(d.expenses.length + 1, 2) };
    summarySheet(wb, d, inv, pur, exp);
    invoicesSheet(wb, d.invoices);
    salesSheet(wb, d);
    purchasesSheet(wb, d.purchases);
    expensesSheet(wb, d.expenses);
    paymentsSheet(wb, d);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function loadExportData(branchId: string, type: ExportType, from: string, to: string): Promise<ExportData> {
  const gte = startOfDay(from);
  const lt = startOfDay(addDays(to, 1));
  const needInvoices = type === "invoices" || type === "sales" || type === "payments" || type === "full";
  const needPurchases = type === "purchases" || type === "payments" || type === "full";
  const needExpenses = type === "expenses" || type === "full";
  const [invoices, purchases, expenses] = await Promise.all([
    needInvoices
      ? db.invoice.findMany({ where: { branchId, createdAt: { gte, lt }, payments: { none: { method: "DEBT" } } }, orderBy: { number: "asc" }, take: 50000, include: { payments: true, createdBy: { select: { name: true } } } })
      : [],
    needPurchases
      ? db.purchase.findMany({ where: { branchId, purchasedAt: { gte, lt } }, orderBy: { purchasedAt: "asc" }, take: 50000, include: { items: true, supplier: true } })
      : [],
    needExpenses ? db.expense.findMany({ where: { branchId, spentAt: { gte, lt } }, orderBy: { spentAt: "asc" }, take: 50000 }) : [],
  ]);
  return {
    from, to,
    invoices: invoices.map((i) => ({
      number: i.number, createdAt: i.createdAt, tableName: i.tableName, cashier: i.createdBy.name,
      methods: i.payments.map((p) => METHOD_AR[p.method]).join("، "), status: i.status, totalCents: i.totalCents, cogsCents: i.cogsCents,
      cashCents: sum(i.payments.filter((p) => p.method === "CASH").map((p) => p.amountCents)),
      digitalCents: sum(i.payments.filter((p) => p.method === "DIGITAL").map((p) => p.amountCents)),
    })),
    purchases: purchases.map((p) => ({
      purchasedAt: p.purchasedAt, supplier: p.supplier?.name ?? "", method: p.method, notes: p.notes ?? "",
      items: p.items.map((it) => ({ name: it.name, qty: Number(it.qty), unitCostCents: it.unitCostCents, totalCents: it.totalCents })),
    })),
    expenses: expenses.map((e) => ({ spentAt: e.spentAt, title: e.title, amountCents: e.amountCents, notes: e.notes ?? "" })),
  };
}

const ymd = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** The Excel download asked for by type, from and to. The caller checks who is asking. */
export async function exportResponse(branchId: string, sp: URLSearchParams, headers: Record<string, string> = {}): Promise<Response> {
  const type = sp.get("type") as ExportType;
  if (!(type in EXPORT_TYPES)) return Response.json({ error: "invalid type" }, { status: 400, headers });
  const from = ymd(sp.get("from")) ?? todayYmd();
  const to = ymd(sp.get("to")) ?? from;
  if (to < from) return Response.json({ error: "invalid range" }, { status: 400, headers });
  if (addDays(from, 366) < to) return Response.json({ error: "range too long (max one year)" }, { status: 400, headers });

  const file = await buildWorkbook(type, await loadExportData(branchId, type, from, to));
  return new Response(new Uint8Array(file), {
    headers: {
      ...headers,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="cashier-${type}-${from}_${to}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
