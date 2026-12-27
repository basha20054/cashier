import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { getPaymentProvider } from "@/lib/payment-providers";
import { fmtDayDateTime } from "@/lib/time";
import AppShell from "@/components/AppShell";
import DebtPayForm from "@/components/DebtPayForm";
import { LateBadge } from "@/components/CreditWarning";
import { creditLeft, lateDays, owingSince } from "@/lib/debtor";
import { loadCreditLimits } from "@/lib/debtor-insights";
import AddDebtForm from "./AddDebtForm";
import DebtorTools from "./DebtorTools";

export default async function DebtorDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ e?: string }>;
}) {
  const user = await requirePermission("invoices:read_all");
  const { id } = await params;
  const { e } = await searchParams;
  const isDebtBook = user.businessType === "DEBT_BOOK" || user.businessType === "CHARGING_POINT";

  const debtor = await db.debtor.findFirst({
    where: { id, branchId: user.branchId },
    include: { entries: { orderBy: { createdAt: "desc" } } },
  });
  if (!debtor) notFound();

  const invoiceIds = debtor.entries.flatMap((en) => (en.invoiceId ? [en.invoiceId] : []));
  const [limits, invoices] = await Promise.all([
    loadCreditLimits(user.branchId),
    db.invoice.findMany({
      where: { branchId: user.branchId, id: { in: invoiceIds } },
      select: { id: true, number: true, items: { select: { productName: true, qty: true } } },
    }),
  ]);
  const invoiceById = new Map(invoices.map((i) => [i.id, i]));
  const limit = limits.get(debtor.id) ?? null;
  const days = lateDays(owingSince(debtor.balanceCents, debtor.entries), new Date().getTime());

  return (
    <AppShell user={user} title={debtor.name}>
      <div className="flex items-center justify-between">
        <Link href={isDebtBook ? "/" : "/invoices/debts"} className="text-xs font-bold text-[#0b888f] underline">
          ‹ دفتر الديون
        </Link>
        <span className="text-xs text-[#547276]">{debtor.entries.length} حركة</span>
      </div>

      <div className="ck-banner">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs opacity-90">الرصيد الحالي لـ {debtor.name} <LateBadge days={days} /></div>
            <b className="ck-num text-3xl">{formatMoney(debtor.balanceCents, user.currency)}</b>
          </div>
          {debtor.phone && (
            <span dir="ltr" className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
              {debtor.phone}
            </span>
          )}
        </div>
      </div>

      {e && <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">{e}</p>}

      <DebtorTools
        debtorId={debtor.id}
        name={debtor.name}
        phone={debtor.phone}
        creditLimitCents={limit}
        balanceCents={debtor.balanceCents}
        currency={user.currency}
        shopName={user.branchName}
        movements={debtor.entries.map((en) => {
          const inv = en.invoiceId ? invoiceById.get(en.invoiceId) : undefined;
          return {
            amountCents: en.amountCents,
            createdAt: en.createdAt.toISOString(),
            note: en.note,
            invoiceNumber: inv?.number,
            items: en.amountCents < 0 ? inv?.items.map((it) => ({ name: it.productName, qty: Number(it.qty) })) : undefined,
          };
        })}
      />

      {/* تسجيل دين جديد بفاتورة (غير ظاهر في نقطة الشحن) */}
      {user.businessType !== "CHARGING_POINT" && (
        <AddDebtForm debtorId={debtor.id} name={debtor.name} left={creditLeft(limit, debtor.balanceCents)} currency={user.currency} />
      )}

      {/* تسجيل دفعة / سداد (نقدي أو تطبيق) */}
      <div className="ck-card flex flex-col gap-2">
        <b className="text-sm text-[#0b2a2e]">تسجيل دفعة / سداد</b>
        <DebtPayForm
          debtorId={debtor.id}
          debtorName={debtor.name}
          branchName={user.branchName}
          cashierName={user.name}
          redirectTo={`/invoices/debts/${debtor.id}`}
        />
      </div>

      <h2 className="font-extrabold text-[#0b2a2e]">سجل الحركات والفواتير</h2>
      <div className="flex flex-col gap-2">
        {debtor.entries.map((entry) => {
          const isDebt = entry.amountCents < 0;
          const providerObj = getPaymentProvider(entry.provider);
          return (
            <div key={entry.id} className="ck-card flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`ck-badge ${isDebt ? "ck-badge--unpaid" : "ck-badge--paid"}`}>
                    {isDebt ? "سحب دين" : "سداد"}
                  </span>
                  {providerObj && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#e8faf5] px-2 py-0.5 text-[11px] font-bold text-[#0a6c78]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={providerObj.logo} alt={providerObj.label} className="size-4 rounded object-cover" />
                      {providerObj.label}
                    </span>
                  )}
                  {entry.note && <span className="truncate text-xs font-semibold text-[#0b2a2e]">{entry.note}</span>}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#547276]">
                  <span>{fmtDayDateTime(entry.createdAt)}</span>
                  {entry.invoiceId && (
                    <Link href={`/invoices/${entry.invoiceId}`} className="font-bold text-[#0b888f] underline">
                      عرض الفاتورة
                    </Link>
                  )}
                </div>
              </div>
              <b className={`ck-num text-sm ${isDebt ? "text-[#c95224]" : "text-[#1c8a5f]"}`}>
                {formatMoney(entry.amountCents, user.currency)}
              </b>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
