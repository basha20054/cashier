import Link from "next/link";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { lateDays } from "@/lib/debtor";
import { loadOwingSince } from "@/lib/debtor-insights";
import AppShell from "@/components/AppShell";
import { LateBadge } from "@/components/CreditWarning";
import { createDebtor } from "./actions";

export default async function DebtsPage({ searchParams }: { searchParams: Promise<{ e?: string; late?: string }> }) {
  const user = await requirePermission("invoices:read_all");
  const { e, late } = await searchParams;
  const nowMs = new Date().getTime();
  const [debtors, since] = await Promise.all([
    db.debtor.findMany({
    where: { branchId: user.branchId },
    orderBy: [{ balanceCents: "asc" }, { updatedAt: "desc" }],
    include: { _count: { select: { entries: true } } },
    }),
    loadOwingSince(user.branchId),
  ]);
  const daysLate = new Map(debtors.map((d) => [d.id, lateDays(since.get(d.id), nowMs)]));
  const lateCount = [...daysLate.values()].filter(Boolean).length;
  const shown = late ? debtors.filter((d) => daysLate.get(d.id)) : debtors;

  const totalDebt = debtors.reduce((s, d) => s + (d.balanceCents < 0 ? d.balanceCents : 0), 0);

  return (
    <AppShell user={user} title="دفتر الديون">
      <div className="flex items-center justify-between">
        <Link href="/invoices" className="text-xs font-bold text-[#0b888f] underline">
          ‹ العودة للفواتير
        </Link>
        <span className="text-xs text-[#547276]">{debtors.length} زبون</span>
      </div>

      <div className="ck-banner ck-banner--orange">
        <div className="text-xs opacity-90">إجمالي الديون على الزبائن</div>
        <b className="ck-num text-3xl">{formatMoney(totalDebt, user.currency)}</b>
      </div>

      {e && <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">{e}</p>}

      <form action={createDebtor} className="ck-card flex flex-wrap gap-2">
        <input
          name="name"
          required
          minLength={2}
          maxLength={60}
          placeholder="اسم الزبون الجديد..."
          className="min-h-11 min-w-[140px] flex-1 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm"
        />
        <input
          name="phone"
          type="tel"
          dir="ltr"
          maxLength={30}
          placeholder="رقم الجوال (اختياري)"
          className="min-h-11 w-36 rounded-xl border border-[#d7ece7] bg-white px-3 text-left text-sm"
        />
        <button className="min-h-11 rounded-xl bg-[#0b888f] px-4 text-sm font-bold text-white">
          إضافة
        </button>
      </form>

      {lateCount > 0 && (
        <Link href={late ? "/invoices/debts" : "/invoices/debts?late=1"} className={`ck-late-filter ${late ? "is-on" : ""}`}>
          <span>زبائن متأخرون ({lateCount})</span>
          <span>{late ? "عرض الكل" : "عرضهم"} ‹</span>
        </Link>
      )}

      {debtors.length === 0 ? (
        <div className="ck-card text-sm text-[#547276]">
          أضف أسماء الزبائن هنا أولاً لتتمكن من اختيارهم عند الدفع بـ «دين».
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {shown.map((d) => (
            <Link
              key={d.id}
              href={`/invoices/debts/${d.id}`}
              className={`ck-card ck-card--interactive flex items-center justify-between gap-3 ${daysLate.get(d.id) ? "is-late" : ""}`}
            >
              <div className="min-w-0">
                <b className="block truncate text-sm text-[#0b2a2e]">{d.name}</b>
                <span className="text-xs text-[#547276]">
                  {d.phone ? <span dir="ltr">{d.phone} · </span> : null}
                  {d._count.entries} حركة <LateBadge days={daysLate.get(d.id)} />
                </span>
              </div>
              <b className={`ck-num text-base ${d.balanceCents < 0 ? "text-[#c95224]" : "text-[#1c8a5f]"}`}>
                {formatMoney(d.balanceCents, user.currency)}
              </b>
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}
