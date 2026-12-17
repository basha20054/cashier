import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { userCan } from "@/lib/permissions";
import { formatMoney } from "@/lib/money";
import { formatQty, getBusinessConfig } from "@/lib/business";
import { getPaymentProvider } from "@/lib/payment-providers";
import { fmtDayDateTime } from "@/lib/time";
import AppShell from "@/components/AppShell";
import PrintButton from "./PrintButton";

const METHOD = { CASH: "نقدي", DIGITAL: "إلكتروني", DEBT: "دين" } as const;

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const biz = getBusinessConfig(user.businessType);
  const { id } = await params;
  const inv = await db.invoice.findFirst({
    where: { id, branchId: user.branchId },
    include: { items: true, payments: true, createdBy: true, branch: true },
  });
  if (!inv) notFound();
  if (!userCan(user, "invoices:read_all") && inv.createdById !== user.id) redirect("/?denied=1");

  const debtEntry = await db.debtEntry.findFirst({
    where: { invoiceId: inv.id, branchId: user.branchId },
    include: { debtor: { select: { name: true, phone: true } } },
  });

  const when = fmtDayDateTime(inv.createdAt);
  const isDebtBook = user.businessType === "DEBT_BOOK" || user.businessType === "CHARGING_POINT";
  return (
    <AppShell user={user} title={`فاتورة #${String(inv.number).padStart(4, "0")}`}>
      <article className="ck-card flex flex-col gap-3 print:border-0 print:shadow-none">
        <header className="text-center">
          <h2 className="text-xl font-extrabold">{inv.branch.name}</h2>
          <p className="text-sm text-[#547276]">فاتورة رقم {String(inv.number).padStart(4, "0")}</p>
          {inv.status === "VOID" && <p className="font-bold text-[#d64545]">ملغاة</p>}
        </header>
        <div className="flex justify-between text-xs text-[#547276]">
          <span>{inv.tableName}</span>
          <span dir="ltr">{when}</span>
        </div>
        <div className="text-xs text-[#547276]">الكاشير: {inv.createdBy.name}</div>
        {debtEntry?.debtor.phone && (
          <div className="text-xs font-semibold text-[#0b2a2e]">
            رقم الزبون: <span dir="ltr">{debtEntry.debtor.phone}</span>
          </div>
        )}
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#d7ece7] text-right text-[#547276]">
              <th className="py-1.5">الصنف</th>
              <th>الكمية</th>
              <th>السعر</th>
              <th>المجموع</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((i) => {
              const q = Number(i.qty);
              return (
                <tr key={i.id} className="border-b border-[#f2fbf8]">
                  <td className="py-1.5">{i.productName}</td>
                  <td className="ck-num">{formatQty(q)}</td>
                  <td className="ck-num">{formatMoney(i.unitPriceCents, inv.branch.currency)}</td>
                  <td className="ck-num font-bold">{formatMoney(Math.round(q * i.unitPriceCents), inv.branch.currency)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex justify-between text-xl font-extrabold">
          <span>الإجمالي</span>
          <span className="ck-num text-[#0b888f]">{formatMoney(inv.totalCents, inv.branch.currency)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#547276]">
          <span>طريقة الدفع:</span>
          {inv.payments.map((p) => {
            const prov = getPaymentProvider(p.provider);
            return (
              <span key={p.id} className="inline-flex items-center gap-1.5 font-bold text-[#0b2a2e]">
                {METHOD[p.method]}
                {prov && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#e8faf5] px-2 py-0.5 text-[11px] font-bold text-[#0a6c78]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={prov.logo} alt={prov.label} className="size-4 rounded object-cover" />
                    {prov.label}
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </article>
      <div className="flex flex-wrap gap-2 print:hidden">
        <PrintButton />
        {!biz.hasTables && !isDebtBook && (
          <Link href="/sell" className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-[#e87744] px-3 font-bold text-white">
            بيع جديد
          </Link>
        )}
        {isDebtBook && (
          <Link href="/" className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-[#0b888f] px-3 font-bold text-white">
            دفتر الديون
          </Link>
        )}
        {biz.hasTables && (
          <Link href="/" className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-[#d7ece7] bg-white px-3 font-bold">
            الطاولات
          </Link>
        )}
        {userCan(user, "invoices:read_all") && (
          <Link href="/invoices" className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-[#d7ece7] bg-white px-3 font-bold">
            كل الفواتير
          </Link>
        )}
      </div>
    </AppShell>
  );
}
