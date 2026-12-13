import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { centsToInput, formatMoney } from "@/lib/money";
import { fmtDateTime, todayYmd } from "@/lib/time";
import AppShell from "@/components/AppShell";
import ConfirmButton from "@/app/menu/ConfirmButton";
import PurchaseForm from "./PurchaseForm";
import ExpenseForm from "./ExpenseForm";
import { deleteExpense, payPurchaseBalance } from "./actions";

const METHOD = { CASH: "نقدي", DIGITAL: "إلكتروني", DEBT: "دين" } as const;

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const user = await requirePermission("purchases:manage");
  const { e } = await searchParams;
  const today = todayYmd();
  const [suppliers, tracked, purchases, expenses, totalsAgg] = await Promise.all([
    db.supplier.findMany({ where: { branchId: user.branchId }, orderBy: { name: "asc" } }),
    db.product.findMany({ where: { branchId: user.branchId, deleted: false, tracksStock: true }, orderBy: { name: "asc" } }),
    db.purchase.findMany({ where: { branchId: user.branchId }, orderBy: { purchasedAt: "desc" }, take: 30, include: { items: true, supplier: true } }),
    db.expense.findMany({ where: { branchId: user.branchId }, orderBy: { spentAt: "desc" }, take: 30 }),
    db.purchase.aggregate({ where: { branchId: user.branchId }, _sum: { totalCents: true, paidCents: true } }),
  ]);
  const totalPayables = Math.max(0, (totalsAgg._sum.totalCents ?? 0) - (totalsAgg._sum.paidCents ?? 0));
  return (
    <AppShell user={user} title="المشتريات والمصروفات">
      {e && <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-sm font-bold text-[#d64545]">{e}</p>}

      {totalPayables > 0 && (
        <div className="ck-card border-[#ffc7ad] bg-[#fff0ea] flex items-center justify-between text-[#c95224]">
          <b className="text-sm">إجمالي المتبقي للموردين</b>
          <b className="ck-num text-lg">{formatMoney(totalPayables, user.currency)}</b>
        </div>
      )}

      <PurchaseForm suppliers={suppliers.map((s) => s.name)} products={tracked.map((p) => ({ id: p.id, name: p.name }))} today={today} currency={user.currency} />

      <ExpenseForm today={today} />

      <h2 className="font-extrabold text-[#1b1f3b]">المخزون</h2>
      {tracked.length === 0 && <p className="ck-card text-sm text-[#646b8c]">لا توجد أصناف بتتبّع مخزون. فعّله من «الأصناف» عند الصنف، ثم اربط به المشتريات.</p>}
      {tracked.map((p) => (
        <div key={p.id} className="ck-card flex items-center justify-between">
          <b className="text-sm">{p.name}</b>
          <span className={`ck-num text-sm ${Number(p.stockQty) <= 0 ? "font-bold text-[#d64545]" : ""}`}>{Number(p.stockQty)} · تكلفة {formatMoney(p.costCents)}</span>
        </div>
      ))}

      <h2 className="font-extrabold text-[#1b1f3b]">آخر المشتريات</h2>
      {purchases.length === 0 && <p className="text-sm text-[#646b8c]">لا مشتريات بعد</p>}
      {purchases.map((p) => {
        const remaining = Math.max(0, p.totalCents - p.paidCents);
        return (
          <div key={p.id} className="ck-card flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <b className="text-sm">{p.supplier?.name ?? "بدون مورد"}</b>
              <b className="ck-num text-sm text-[#4d56a7]">{formatMoney(p.totalCents, user.currency)}</b>
            </div>
            <div className="text-xs text-[#646b8c]"><span dir="ltr">{fmtDateTime(p.purchasedAt)}</span> · {METHOD[p.method]}</div>
            <div className="text-xs">{p.items.map((i) => `${i.name} × ${Number(i.qty)}`).join("، ")}</div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e3e6f2] pt-1.5 text-xs">
              <span>المدفوع: <b className="ck-num text-[#1c8a5f]">{formatMoney(p.paidCents, user.currency)}</b></span>
              <span className={`font-bold ${remaining > 0 ? "text-[#c95224]" : "text-[#1c8a5f]"}`}>
                {remaining > 0 ? `المتبقي: ${formatMoney(remaining, user.currency)}` : "مدفوعة بالكامل ✓"}
              </span>
            </div>
            {remaining > 0 && (
              <form action={payPurchaseBalance} className="flex gap-2 pt-1">
                <input type="hidden" name="id" value={p.id} />
                <input
                  name="amount"
                  inputMode="decimal"
                  dir="ltr"
                  defaultValue={centsToInput(remaining)}
                  aria-label="مبلغ السداد"
                  className="min-h-9 min-w-0 flex-1 rounded-xl border border-[#e3e6f2] bg-[#f5f6fb] px-2.5 text-left text-xs"
                />
                <button className="min-h-9 rounded-xl bg-[#4d56a7] px-3 text-xs font-bold text-white">
                  سداد دفعة
                </button>
              </form>
            )}
          </div>
        );
      })}

      <h2 className="font-extrabold text-[#1b1f3b]">آخر المصروفات</h2>
      {expenses.length === 0 && <p className="text-sm text-[#646b8c]">لا مصروفات بعد</p>}
      {expenses.map((x) => (
        <div key={x.id} className="ck-card flex items-center justify-between gap-2">
          <div><b className="text-sm">{x.title}</b><div className="text-xs text-[#646b8c]"><span dir="ltr">{fmtDateTime(x.spentAt)}</span></div></div>
          <div className="flex items-center gap-2">
            <b className="ck-num text-sm">{formatMoney(x.amountCents)}</b>
            <form action={deleteExpense}>
              <input type="hidden" name="id" value={x.id} />
              <ConfirmButton message={`حذف المصروف «${x.title}»؟ سيُسجَّل الحذف في سجل العمليات.`} className="min-h-9 rounded-xl border border-[#f5c6cf] bg-[#fde8ec] px-3 text-xs font-bold text-[#c0334d]">حذف</ConfirmButton>
            </form>
          </div>
        </div>
      ))}
    </AppShell>
  );
}
