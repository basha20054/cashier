import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { addDays, fmtDateTime, fmtTime, startOfDay, TZ, todayYmd } from "@/lib/time";
import { getPaymentProvider } from "@/lib/payment-providers";
import AppShell from "@/components/AppShell";
import StoreCostsCard from "@/components/StoreCostsCard";

const METHOD = { CASH: "نقدي", DIGITAL: "إلكتروني", DEBT: "دين" } as const;
const field = "min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm";
const ymd = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

type SP = { from?: string; to?: string; q?: string; method?: string; e?: string };

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePermission("invoices:read_all"); // admin only, enforced on the server
  const isDebtBook = user.businessType === "DEBT_BOOK";
  const sp = await searchParams;
  const today = todayYmd();
  const from = ymd(sp.from) ?? today;
  let to = ymd(sp.to) ?? from;
  if (to < from) to = from;
  const method =
    sp.method === "CASH" || sp.method === "DIGITAL" || (isDebtBook && sp.method === "DEBT")
      ? sp.method
      : undefined;
  const q = (sp.q ?? "").trim().slice(0, 60);
  const gte = startOfDay(from);
  const lt = startOfDay(addDays(to, 1));

  // Exclude DEBT invoices from main Invoices list, Sales, and Profit for regular shops; DEBT_BOOK includes all debt & settlement invoices.
  const period: Prisma.InvoiceWhereInput = { branchId: user.branchId, createdAt: { gte, lt }, status: "PAID", payments: { none: { method: "DEBT" } } };
  const where: Prisma.InvoiceWhereInput = {
    branchId: user.branchId,
    createdAt: { gte, lt },
    ...(isDebtBook
      ? method
        ? { payments: { some: { method } } }
        : {}
      : { payments: method ? { some: { method } } : { none: { method: "DEBT" } } }),
    ...(q
      ? {
          OR: [
            ...(/^\d{1,9}$/.test(q) ? [{ number: Number(q) }] : []),
            { tableName: { contains: q, mode: "insensitive" as const } },
            { items: { some: { productName: { contains: q, mode: "insensitive" as const } } } },
          ],
        }
      : {}),
  };

  const [invoices, sales, byMethod, expenses, purchases, daily, expenseList] = await Promise.all([
    db.invoice.findMany({ where, orderBy: { number: "desc" }, take: 200, include: { payments: true } }),
    db.invoice.aggregate({ where: period, _count: true, _sum: { totalCents: true, cogsCents: true } }),
    db.payment.groupBy({ by: ["method"], where: { invoice: period }, _sum: { amountCents: true } }),
    db.expense.aggregate({ where: { branchId: user.branchId, spentAt: { gte, lt } }, _sum: { amountCents: true } }),
    db.purchase.aggregate({ where: { branchId: user.branchId, purchasedAt: { gte, lt } }, _sum: { totalCents: true, paidCents: true } }),
    db.invoice.findMany({ where: period, select: { createdAt: true, totalCents: true }, take: 50000 }),
    isDebtBook
      ? db.expense.findMany({
          where: { branchId: user.branchId, spentAt: { gte, lt } },
          orderBy: { spentAt: "desc" },
          take: 100,
        })
      : Promise.resolve([]),
  ]);

  const debtEntriesForInvoices =
    invoices.length > 0
      ? await db.debtEntry.findMany({
          where: { branchId: user.branchId, invoiceId: { in: invoices.map((i) => i.id) } },
          include: { debtor: { select: { name: true, phone: true } } },
        })
      : [];
  const debtorByInvoice = new Map(
    debtEntriesForInvoices
      .filter((d) => d.invoiceId)
      .map((d) => [d.invoiceId!, { name: d.debtor.name, phone: d.debtor.phone }]),
  );

  const total = sales._sum.totalCents ?? 0;
  const cogs = sales._sum.cogsCents ?? 0;
  const exp = expenses._sum.amountCents ?? 0;
  const buy = purchases._sum.totalCents ?? 0;
  const paidBuy = purchases._sum.paidCents ?? 0;
  const byM = (m: "CASH" | "DIGITAL") => byMethod.find((x) => x.method === m)?._sum.amountCents ?? 0;
  const profit = total - cogs - exp; // net profit = sales - cost of goods sold - operating expenses
  const cashflow = total - paidBuy - exp; // cash view: only paid portion counts as cash outflow

  const cur = user.currency;
  const cards = [
    { label: "إجمالي المبيعات", value: formatMoney(total, cur) },
    { label: "عدد الفواتير", value: String(sales._count) },
    { label: "نقدي", value: formatMoney(byM("CASH"), cur) },
    { label: "إلكتروني", value: formatMoney(byM("DIGITAL"), cur) },
    { label: "تكلفة البضاعة المباعة", value: formatMoney(cogs, cur) },
    { label: "المصروفات التشغيلية", value: formatMoney(exp, cur) },
    { label: "المشتريات", value: formatMoney(buy, cur) },
    { label: "صافي الدفق النقدي", value: formatMoney(cashflow, cur) },
  ];

  // Sales per day for the chart (only when the range is 2-31 days).
  const dayList: string[] = [];
  for (let d = from; d <= to && dayList.length < 32; d = addDays(d, 1)) dayList.push(d);
  const perDay = new Map<string, number>();
  for (const i of daily) perDay.set(dayKey(i.createdAt), (perDay.get(dayKey(i.createdAt)) ?? 0) + i.totalCents);
  const showChart = dayList.length >= 2 && dayList.length <= 31;
  const max = Math.max(1, ...dayList.map((d) => perDay.get(d) ?? 0));

  const presets = [
    { label: "اليوم", from: today, to: today },
    { label: "آخر 7 أيام", from: addDays(today, -6), to: today },
    { label: "هذا الشهر", from: today.slice(0, 8) + "01", to: today },
  ];

  return (
    <AppShell user={user} title="الفواتير والحسابات">
      {user.businessType !== "DEBT_BOOK" && (
        <Link href="/invoices/debts" className="ck-card ck-card--interactive flex min-h-14 items-center justify-between border-[#ffd5a8] bg-[#fff3e4] text-[#7a4212]">
          <div>
            <b className="text-sm">دفتر الديون</b>
            <div className="text-xs opacity-85">إضافة أسماء الزبائن ومتابعة الديون والسداد</div>
          </div>
          <span aria-hidden="true" className="text-lg font-bold">‹</span>
        </Link>
      )}
      <div className="flex gap-2 overflow-x-auto">
        {presets.map((p) => (
          <Link key={p.label} href={`/invoices?from=${p.from}&to=${p.to}`} className={`min-h-10 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold ${p.from === from && p.to === to ? "border-[#4d56a7] bg-[#4d56a7] text-white" : "border-[#e3e6f2] bg-white"}`}>{p.label}</Link>
        ))}
      </div>

      {isDebtBook ? (
        <StoreCostsCard
          items={expenseList.map((ex) => ({
            id: ex.id,
            title: ex.title,
            amountCents: ex.amountCents,
            notes: ex.notes,
            timeLabel: fmtDateTime(ex.spentAt),
          }))}
          totalCents={exp}
          currency={cur}
          errorMsg={sp.e}
        />
      ) : (
        <>
          <div className={`rounded-2xl p-4 text-white ${profit >= 0 ? "bg-gradient-to-l from-[#4d56a7] to-[#666dbf]" : "bg-[#d64545]"}`}>
            <div className="text-sm opacity-90">صافي الربح التقديري ({from === to ? from : `${from} → ${to}`})</div>
            <b className="ck-num text-3xl">{formatMoney(profit, cur)}</b>
            <div className="mt-1 text-xs opacity-90">= المبيعات − تكلفة البضاعة المباعة − المصروفات التشغيلية</div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {cards.map((c) => (
              <div key={c.label} className="ck-card">
                <div className="ck-card__label">{c.label}</div>
                <b className="ck-num text-lg">{c.value}</b>
              </div>
            ))}
          </div>
          <p className="text-xs text-[#646b8c]">المشتريات لا تُخصم من الربح مباشرة لأنها تذهب إلى المخزون؛ تُحتسب تكلفتها عند البيع. وتظهر في «صافي الدفق النقدي».</p>

          {showChart && (
            <div className="ck-card">
              <div className="mb-1 text-sm font-bold text-[#646b8c]">المبيعات اليومية</div>
              <div className="overflow-x-auto">
                <svg viewBox={`0 0 ${dayList.length * 26} 100`} style={{ minWidth: dayList.length * 22 }} className="h-28 w-full" role="img" aria-label="رسم بياني للمبيعات اليومية">
                  {dayList.map((d, i) => {
                    const v = perDay.get(d) ?? 0;
                    const h = Math.round((v / max) * 70);
                    return (
                      <g key={d}>
                        <title>{`${d}: ${formatMoney(v)}`}</title>
                        <rect x={i * 26 + 3} y={80 - h} width="20" height={h} rx="3" fill="#4d56a7" />
                        <text x={i * 26 + 13} y="95" fontSize="9" textAnchor="middle" fill="#646b8c">{Number(d.slice(8))}</text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </>
      )}

      <form className="ck-card flex flex-col gap-2">
        <div className="flex gap-2">
          <label className="flex min-w-0 flex-1 flex-col text-xs text-[#646b8c]">من<input type="date" name="from" defaultValue={from} dir="ltr" className={field} /></label>
          <label className="flex min-w-0 flex-1 flex-col text-xs text-[#646b8c]">إلى<input type="date" name="to" defaultValue={to} dir="ltr" className={field} /></label>
        </div>
        <div className="flex gap-2">
          <input name="q" defaultValue={q} placeholder="رقم الفاتورة أو الصنف أو البيان" className={`${field} min-w-0 flex-1`} />
          <select name="method" defaultValue={method ?? ""} className={field} aria-label="طريقة الدفع">
            <option value="">الكل</option>
            <option value="CASH">نقدي</option>
            <option value="DIGITAL">إلكتروني</option>
            {isDebtBook && <option value="DEBT">دين</option>}
          </select>
        </div>
        <button className="min-h-11 rounded-xl bg-[#4d56a7] text-sm font-bold text-white">بحث</button>
        <Link href={`/api/export?type=full&from=${from}&to=${to}`} className="flex min-h-11 items-center justify-center rounded-xl border border-[#e3e6f2] text-sm font-bold">تصدير هذه الفترة إلى Excel</Link>
      </form>

      {invoices.length === 0 && <p className="ck-card text-sm text-[#646b8c]">لا توجد فواتير في هذه الفترة</p>}
      {invoices.map((inv) => {
        const debtorInfo = debtorByInvoice.get(inv.id);
        return (
          <Link key={inv.id} href={`/invoices/${inv.id}`} className="ck-card ck-card--interactive flex items-center justify-between gap-2">
            <div className="min-w-0">
              <b className="ck-num">#{String(inv.number).padStart(4, "0")}</b>
              <span className="text-sm text-[#646b8c]"> · {inv.tableName} · <span dir="ltr">{fmtTime(inv.createdAt)}</span></span>
              {debtorInfo?.phone && (
                <div className="text-xs font-semibold text-[#1b1f3b]">
                  رقم الزبون: <span dir="ltr">{debtorInfo.phone}</span>
                </div>
              )}
              <div className="text-xs text-[#646b8c]">
                {inv.payments
                  .map((p) => {
                    const prov = getPaymentProvider(p.provider);
                    return prov ? `${METHOD[p.method]} (${prov.label})` : METHOD[p.method];
                  })
                  .join("، ")}
                {inv.status === "VOID" && <b className="text-[#d64545]"> · ملغاة</b>}
              </div>
            </div>
            <b className={`ck-num shrink-0 ${inv.status === "VOID" ? "text-[#646b8c] line-through" : "text-[#4d56a7]"}`}>{formatMoney(inv.totalCents, cur)}</b>
          </Link>
        );
      })}
      {invoices.length === 200 && <p className="text-center text-xs text-[#646b8c]">يُعرض آخر 200 فاتورة. ضيّق الفترة لعرض الباقي.</p>}
    </AppShell>
  );
}
