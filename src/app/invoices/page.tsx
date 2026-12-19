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
const field = "min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm";
const ymd = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const monthKey = (d: Date) => dayKey(d).slice(0, 7);
const formatMonthAr = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Intl.DateTimeFormat("ar-EG", { year: "numeric", month: "short" }).format(new Date(Date.UTC(y, m - 1, 15)));
};

type SP = { from?: string; to?: string; q?: string; method?: string; e?: string };

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requirePermission("invoices:read_all"); // admin only, enforced on the server
  const isChargingPoint = user.businessType === "CHARGING_POINT";
  const isDebtBook = user.businessType === "DEBT_BOOK" || isChargingPoint;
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

  const quickSalePeriod: Prisma.InvoiceWhereInput = {
    branchId: user.branchId,
    createdAt: { gte, lt },
    status: "PAID",
    tableName: isChargingPoint ? "شحن جديد" : "بيع حر",
    payments: { none: { method: "DEBT" } },
  };

  const [invoices, sales, byMethod, expenses, purchases, daily, expenseList, quickSalesAgg, quickByMethod] = await Promise.all([
    db.invoice.findMany({ where, orderBy: { number: "desc" }, take: 200, include: { payments: true } }),
    db.invoice.aggregate({ where: period, _count: true, _sum: { totalCents: true, cogsCents: true } }),
    db.payment.groupBy({ by: ["method"], where: { invoice: period }, _sum: { amountCents: true } }),
    db.expense.aggregate({ where: { branchId: user.branchId, spentAt: { gte, lt } }, _sum: { amountCents: true } }),
    db.purchase.aggregate({ where: { branchId: user.branchId, purchasedAt: { gte, lt } }, _sum: { totalCents: true, paidCents: true } }),
    from === to
      ? Promise.resolve([] as { createdAt: Date; totalCents: number; cogsCents: number }[])
      : db.invoice.findMany({ where: period, select: { createdAt: true, totalCents: true, cogsCents: true }, take: 50000 }),
    isDebtBook
      ? db.expense.findMany({
          where: { branchId: user.branchId, spentAt: { gte, lt } },
          orderBy: { spentAt: "desc" },
          take: 100,
        })
      : Promise.resolve([]),
    isDebtBook
      ? db.invoice.aggregate({ where: quickSalePeriod, _count: true, _sum: { totalCents: true } })
      : Promise.resolve(null),
    isDebtBook
      ? db.payment.groupBy({ by: ["method"], where: { invoice: quickSalePeriod }, _sum: { amountCents: true } })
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
  const quickTotal = quickSalesAgg?._sum.totalCents ?? 0;
  const quickCount = quickSalesAgg?._count ?? 0;
  const quickByM = (m: "CASH" | "DIGITAL") => quickByMethod.find((x) => x.method === m)?._sum.amountCents ?? 0;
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

  // Sales per day for the chart (2-31 days) or per month for longer ranges (up to 1 year).
  const dayList: string[] = [];
  for (let d = from; d <= to && dayList.length < 32; d = addDays(d, 1)) dayList.push(d);
  const perDay = new Map<string, number>();
  for (const i of daily) perDay.set(dayKey(i.createdAt), (perDay.get(dayKey(i.createdAt)) ?? 0) + i.totalCents);
  const showChart = dayList.length >= 2 && dayList.length <= 31;
  const max = Math.max(1, ...dayList.map((d) => perDay.get(d) ?? 0));

  const showMonthly = dayList.length > 31;
  const monthList: string[] = [];
  if (showMonthly) {
    let curYm = from.slice(0, 7);
    const endYm = to.slice(0, 7);
    while (curYm <= endYm && monthList.length < 13) {
      monthList.push(curYm);
      const [yy, mm] = curYm.split("-").map(Number);
      const nextY = mm === 12 ? yy + 1 : yy;
      const nextM = mm === 12 ? 1 : mm + 1;
      curYm = `${nextY}-${String(nextM).padStart(2, "0")}`;
    }
  }
  const monthStats = new Map<string, { count: number; totalCents: number; cogsCents: number; expCents: number }>();
  for (const ym of monthList) monthStats.set(ym, { count: 0, totalCents: 0, cogsCents: 0, expCents: 0 });
  if (showMonthly) {
    for (const i of daily) {
      const s = monthStats.get(monthKey(i.createdAt));
      if (s) {
        s.count += 1;
        s.totalCents += i.totalCents;
        s.cogsCents += i.cogsCents;
      }
    }
    for (const ex of expenseList) {
      const s = monthStats.get(monthKey(ex.spentAt));
      if (s) s.expCents += ex.amountCents;
    }
  }
  const monthMax = Math.max(1, ...monthList.map((m) => monthStats.get(m)?.totalCents ?? 0));

  const presets = [
    { label: "اليوم", from: today, to: today },
    { label: "آخر 7 أيام", from: addDays(today, -6), to: today },
    { label: "هذا الشهر", from: today.slice(0, 8) + "01", to: today },
    { label: "سنة كاملة", from: addDays(today, -364), to: today },
  ];

  return (
    <AppShell user={user} title="الفواتير والحسابات">
      {!isDebtBook && (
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
          <Link key={p.label} href={`/invoices?from=${p.from}&to=${p.to}`} className={`min-h-10 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold ${p.from === from && p.to === to ? "border-[#0b888f] bg-[#0b888f] text-white" : "border-[#d7ece7] bg-white"}`}>{p.label}</Link>
        ))}
      </div>

      {isDebtBook ? (
        <>
          <div className="rounded-2xl bg-gradient-to-l from-[#0b888f] to-[#04c297] p-4 text-white shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs opacity-90">
                  {isChargingPoint ? "إجمالي الشحن اليومي (شحن جديد)" : "إجمالي البيع اليومي (البيع الحر)"}
                </div>
                <b className="ck-num text-3xl">{formatMoney(quickTotal, cur)}</b>
              </div>
              <div className="rounded-xl bg-white/15 px-3 py-1.5 text-center">
                <div className="text-[10px] opacity-90">الفواتير</div>
                <b className="ck-num text-base">{quickCount}</b>
              </div>
            </div>
            <div className="mt-2 flex gap-4 text-xs opacity-95">
              <span>نقدي: <b className="ck-num">{formatMoney(quickByM("CASH"), cur)}</b></span>
              <span>إلكتروني: <b className="ck-num">{formatMoney(quickByM("DIGITAL"), cur)}</b></span>
            </div>
          </div>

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
          {showMonthly && monthList.length > 0 && (
            <div className="ck-card flex flex-col gap-2">
              <div className="text-sm font-bold text-[#0b2a2e]">جدول الإحصائيات الشهرية ({monthList.length} شهر)</div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#d7ece7] text-right text-[#547276]">
                      <th className="py-1.5">الشهر</th>
                      <th className="py-1.5">عدد الحركات</th>
                      <th className="py-1.5">السداد المحصّل</th>
                      <th className="py-1.5">تكلفة المحل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthList.map((ym) => {
                      const s = monthStats.get(ym)!;
                      return (
                        <tr key={ym} className="border-b border-[#f2fbf8] last:border-0">
                          <td className="py-1.5 font-bold text-[#0b2a2e]">{formatMonthAr(ym)}</td>
                          <td className="ck-num py-1.5">{s.count}</td>
                          <td className="ck-num py-1.5 font-bold text-[#1c8a5f]">{formatMoney(s.totalCents, cur)}</td>
                          <td className="ck-num py-1.5 font-bold text-[#c95224]">{formatMoney(s.expCents, cur)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className={`rounded-2xl p-4 text-white ${profit >= 0 ? "bg-gradient-to-l from-[#0b888f] to-[#04c297]" : "bg-[#d64545]"}`}>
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
          <p className="text-xs text-[#547276]">المشتريات لا تُخصم من الربح مباشرة لأنها تذهب إلى المخزون؛ تُحتسب تكلفتها عند البيع. وتظهر في «صافي الدفق النقدي».</p>

          {showChart && (
            <div className="ck-card">
              <div className="mb-1 text-sm font-bold text-[#547276]">المبيعات اليومية</div>
              <div className="overflow-x-auto">
                <svg viewBox={`0 0 ${dayList.length * 26} 100`} style={{ minWidth: dayList.length * 22 }} className="h-28 w-full" role="img" aria-label="رسم بياني للمبيعات اليومية">
                  {dayList.map((d, i) => {
                    const v = perDay.get(d) ?? 0;
                    const h = Math.round((v / max) * 70);
                    return (
                      <g key={d}>
                        <title>{`${d}: ${formatMoney(v)}`}</title>
                        <rect x={i * 26 + 3} y={80 - h} width="20" height={h} rx="3" fill="#0b888f" />
                        <text x={i * 26 + 13} y="95" fontSize="9" textAnchor="middle" fill="#547276">{Number(d.slice(8))}</text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
          {showMonthly && monthList.length > 0 && (
            <div className="ck-card flex flex-col gap-3">
              <div className="text-sm font-bold text-[#0b2a2e]">إحصائية الجداول السنوية ({monthList.length} شهر)</div>
              <div className="overflow-x-auto">
                <svg viewBox={`0 0 ${monthList.length * 36} 105`} style={{ minWidth: monthList.length * 32 }} className="h-32 w-full" role="img" aria-label="رسم بياني للمبيعات الشهرية لمدة سنة">
                  {monthList.map((ym, i) => {
                    const v = monthStats.get(ym)?.totalCents ?? 0;
                    const h = Math.round((v / monthMax) * 72);
                    return (
                      <g key={ym}>
                        <title>{`${formatMonthAr(ym)}: ${formatMoney(v, cur)}`}</title>
                        <rect x={i * 36 + 5} y={82 - h} width="26" height={h} rx="4" fill="#0b888f" />
                        <text x={i * 36 + 18} y="97" fontSize="9" textAnchor="middle" fill="#547276">{ym.slice(5)}/{ym.slice(2, 4)}</text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#d7ece7] text-right text-[#547276]">
                      <th className="py-1.5">الشهر</th>
                      <th className="py-1.5">الفواتير</th>
                      <th className="py-1.5">المبيعات</th>
                      <th className="py-1.5">التكلفة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthList.map((ym) => {
                      const s = monthStats.get(ym)!;
                      return (
                        <tr key={ym} className="border-b border-[#f2fbf8] last:border-0">
                          <td className="py-1.5 font-bold text-[#0b2a2e]">{formatMonthAr(ym)}</td>
                          <td className="ck-num py-1.5">{s.count}</td>
                          <td className="ck-num py-1.5 font-bold text-[#0b888f]">{formatMoney(s.totalCents, cur)}</td>
                          <td className="ck-num py-1.5 text-[#547276]">{formatMoney(s.cogsCents, cur)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <form className="ck-card flex flex-col gap-2">
        <div className="flex gap-2">
          <label className="flex min-w-0 flex-1 flex-col text-xs text-[#547276]">من<input type="date" name="from" defaultValue={from} dir="ltr" className={field} /></label>
          <label className="flex min-w-0 flex-1 flex-col text-xs text-[#547276]">إلى<input type="date" name="to" defaultValue={to} dir="ltr" className={field} /></label>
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
        <button className="min-h-11 rounded-xl bg-[#0b888f] text-sm font-bold text-white">بحث</button>
        <Link href={`/api/export?type=full&from=${from}&to=${to}`} className="flex min-h-11 items-center justify-center rounded-xl border border-[#d7ece7] text-sm font-bold">تصدير هذه الفترة إلى Excel</Link>
      </form>

      {invoices.length === 0 && <p className="ck-card text-sm text-[#547276]">لا توجد فواتير في هذه الفترة</p>}
      {invoices.map((inv) => {
        const debtorInfo = debtorByInvoice.get(inv.id);
        return (
          <Link key={inv.id} href={`/invoices/${inv.id}`} className="ck-card ck-card--interactive flex items-center justify-between gap-2">
            <div className="min-w-0">
              <b className="ck-num">#{String(inv.number).padStart(4, "0")}</b>
              <span className="text-sm text-[#547276]"> · {inv.tableName} · <span dir="ltr">{fmtTime(inv.createdAt)}</span></span>
              {debtorInfo?.phone && (
                <div className="text-xs font-semibold text-[#0b2a2e]">
                  رقم الزبون: <span dir="ltr">{debtorInfo.phone}</span>
                </div>
              )}
              <div className="text-xs text-[#547276]">
                {inv.payments
                  .map((p) => {
                    const prov = getPaymentProvider(p.provider);
                    return prov ? `${METHOD[p.method]} (${prov.label})` : METHOD[p.method];
                  })
                  .join("، ")}
                {inv.status === "VOID" && <b className="text-[#d64545]"> · ملغاة</b>}
              </div>
            </div>
            <b className={`ck-num shrink-0 ${inv.status === "VOID" ? "text-[#547276] line-through" : "text-[#0b888f]"}`}>{formatMoney(inv.totalCents, cur)}</b>
          </Link>
        );
      })}
      {invoices.length === 200 && <p className="text-center text-xs text-[#547276]">يُعرض آخر 200 فاتورة. ضيّق الفترة لعرض الباقي.</p>}
    </AppShell>
  );
}
