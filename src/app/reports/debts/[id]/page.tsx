import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { fmtDateTime } from "@/lib/time";
import AppShell from "@/components/AppShell";
import { payDebtor } from "../actions";

const field = "min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm";

export default async function DebtorDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ e?: string }>;
}) {
  const user = await requirePermission("reports:read");
  const { id } = await params;
  const { e } = await searchParams;

  const debtor = await db.debtor.findFirst({
    where: { id, branchId: user.branchId },
    include: { entries: { orderBy: { createdAt: "desc" } } },
  });
  if (!debtor) notFound();

  return (
    <AppShell user={user} title={debtor.name}>
      <div className="flex items-center justify-between">
        <Link href="/reports/debts" className="text-xs font-bold text-[#4d56a7] underline">
          ‹ كل الديون
        </Link>
        <span className="text-xs text-[#646b8c]">{debtor.entries.length} حركة</span>
      </div>

      <div className="rounded-2xl bg-gradient-to-l from-[#4d56a7] to-[#666dbf] p-4 text-white shadow-sm">
        <div className="text-xs opacity-90">الرصيد المتبقي على {debtor.name}</div>
        <b className="ck-num text-3xl">{formatMoney(debtor.balanceCents, user.currency)}</b>
      </div>

      {e && <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">{e}</p>}

      <form action={payDebtor} className="ck-card flex flex-col gap-2">
        <b className="text-sm text-[#1b1f3b]">تسجيل دفعة / سداد</b>
        <input type="hidden" name="debtorId" value={debtor.id} />
        <div className="flex gap-2">
          <input
            name="amount"
            required
            inputMode="decimal"
            dir="ltr"
            placeholder="المبلغ المدفوع"
            className={`${field} min-w-0 flex-1 text-left`}
          />
          <input
            name="note"
            maxLength={120}
            placeholder="ملاحظة (اختياري)"
            className={`${field} min-w-0 flex-1`}
          />
        </div>
        <button className="min-h-11 rounded-xl bg-[#4d56a7] text-sm font-bold text-white">
          حفظ الدفعة
        </button>
      </form>

      <h2 className="font-extrabold text-[#1b1f3b]">سجل الحركات</h2>
      <div className="flex flex-col gap-2">
        {debtor.entries.map((entry) => {
          const isCharge = entry.amountCents > 0;
          return (
            <div key={entry.id} className="ck-card flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`ck-badge ${isCharge ? "ck-badge--unpaid" : "ck-badge--paid"}`}>
                    {isCharge ? "سحب دين" : "سداد"}
                  </span>
                  {entry.note && <span className="truncate text-xs font-semibold text-[#1b1f3b]">{entry.note}</span>}
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs text-[#646b8c]">
                  <span dir="ltr">{fmtDateTime(entry.createdAt)}</span>
                  {entry.invoiceId && (
                    <Link href={`/invoices/${entry.invoiceId}`} className="font-bold text-[#4d56a7] underline">
                      عرض الفاتورة
                    </Link>
                  )}
                </div>
              </div>
              <b className={`ck-num text-sm ${isCharge ? "text-[#c95224]" : "text-[#1c8a5f]"}`}>
                {isCharge ? "+" : "−"}{formatMoney(Math.abs(entry.amountCents), user.currency)}
              </b>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
