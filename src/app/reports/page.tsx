import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { addDays, todayYmd } from "@/lib/time";
import { EXPORT_TYPES } from "@/lib/exports";
import AppShell from "@/components/AppShell";

const field = "min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm";

export default async function ReportsPage() {
  const user = await requirePermission("reports:export");
  const today = todayYmd();
  const monthStart = today.slice(0, 8) + "01";
  const quick = [
    { label: "فواتير اليوم", href: `/api/export?type=invoices&from=${today}&to=${today}` },
    { label: "مبيعات هذا الشهر", href: `/api/export?type=sales&from=${monthStart}&to=${today}` },
    { label: "تقرير شامل لهذا الشهر", href: `/api/export?type=full&from=${monthStart}&to=${today}` },
  ];
  return (
    <AppShell user={user} title="تصدير التقارير (Excel)">
      <Link href="/reports/debts" className="ck-card ck-card--interactive flex min-h-14 items-center justify-between border-[#ffd5a8] bg-[#fff3e4] text-[#7a4212]">
        <div>
          <b className="text-sm">دفتر الديون</b>
          <div className="text-xs opacity-85">متابعة ديون الزبائن وتسجيل السداد</div>
        </div>
        <span aria-hidden="true" className="text-lg font-bold">‹</span>
      </Link>
      <div className="flex flex-col gap-2">
        {quick.map((q) => (
          <a key={q.label} href={q.href} className="ck-card ck-card--interactive flex min-h-14 items-center justify-between font-bold text-sm">
            {q.label}<span aria-hidden="true" className="text-[#4d56a7]">⬇</span>
          </a>
        ))}
      </div>
      <form action="/api/export" method="get" className="ck-card flex flex-col gap-3">
        <b className="text-sm">تقرير مخصص</b>
        <select name="type" defaultValue="full" className={field} aria-label="نوع التقرير">
          {Object.entries(EXPORT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <div className="flex gap-2">
          <label className="flex min-w-0 flex-1 flex-col text-xs text-[#646b8c]">من<input type="date" name="from" defaultValue={addDays(today, -6)} dir="ltr" className={field} /></label>
          <label className="flex min-w-0 flex-1 flex-col text-xs text-[#646b8c]">إلى<input type="date" name="to" defaultValue={today} dir="ltr" className={field} /></label>
        </div>
        <button className="min-h-11 rounded-xl bg-[#4d56a7] text-sm font-bold text-white">تنزيل ملف Excel</button>
      </form>
    </AppShell>
  );
}
