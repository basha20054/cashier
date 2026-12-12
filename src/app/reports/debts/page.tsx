import Link from "next/link";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import AppShell from "@/components/AppShell";

export default async function DebtsPage() {
  const user = await requirePermission("reports:read");
  const debtors = await db.debtor.findMany({
    where: { branchId: user.branchId },
    orderBy: [{ balanceCents: "desc" }, { updatedAt: "desc" }],
    include: { _count: { select: { entries: true } } },
  });

  const totalDebt = debtors.reduce((s, d) => s + Math.max(0, d.balanceCents), 0);

  return (
    <AppShell user={user} title="دفتر الديون">
      <div className="flex items-center justify-between">
        <Link href="/reports" className="text-xs font-bold text-[#4d56a7] underline">
          ‹ العودة للتقارير
        </Link>
        <span className="text-xs text-[#646b8c]">{debtors.length} شخص</span>
      </div>

      <div className="rounded-2xl bg-gradient-to-l from-[#d98236] to-[#e87744] p-4 text-white shadow-sm">
        <div className="text-xs opacity-90">إجمالي الديون المستحقة</div>
        <b className="ck-num text-3xl">{formatMoney(totalDebt, user.currency)}</b>
      </div>

      {debtors.length === 0 ? (
        <div className="ck-card text-sm text-[#646b8c]">
          لا توجد ديون مسجلة بعد. عند اختيار «دين» أثناء الدفع، سيظهر كل شخص هنا بدون تكرار.
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {debtors.map((d) => (
            <Link
              key={d.id}
              href={`/reports/debts/${d.id}`}
              className="ck-card ck-card--interactive flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <b className="block truncate text-sm text-[#1b1f3b]">{d.name}</b>
                <span className="text-xs text-[#646b8c]">{d._count.entries} حركة</span>
              </div>
              <b className={`ck-num text-base ${d.balanceCents > 0 ? "text-[#c95224]" : "text-[#1c8a5f]"}`}>
                {formatMoney(d.balanceCents, user.currency)}
              </b>
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}
