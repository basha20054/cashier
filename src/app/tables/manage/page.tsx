import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getBusinessConfig } from "@/lib/business";
import AppShell from "@/components/AppShell";
import { createTable, deleteTable, renameTable } from "./actions";

const field = "min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm";

export default async function ManageTables({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const admin = await requirePermission("tables:manage");
  if (!getBusinessConfig(admin.businessType).hasTables) redirect("/");
  const { e } = await searchParams;
  const tables = await db.diningTable.findMany({ where: { branchId: admin.branchId, deleted: false } });
  tables.sort((a, b) => a.name.localeCompare(b.name, "ar", { numeric: true }));
  return (
    <AppShell user={admin} title="إدارة الطاولات">
      {e && <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-sm font-bold text-[#d64545]">{e}</p>}
      <form action={createTable} className="ck-card flex gap-2">
        <input name="name" placeholder="اسم أو رقم الطاولة" required className={`${field} min-w-0 flex-1`} />
        <button className="min-h-11 rounded-xl bg-[#0b888f] px-4 text-sm font-bold text-white">إضافة</button>
      </form>
      {tables.map((t) => (
        <div key={t.id} className="ck-card flex items-center gap-2">
          <form action={renameTable} className="flex min-w-0 flex-1 gap-2">
            <input type="hidden" name="id" value={t.id} />
            <input name="name" defaultValue={t.name} required className={`${field} min-w-0 flex-1`} />
            <button className="min-h-11 rounded-xl border border-[#d7ece7] px-3 text-sm font-bold">حفظ</button>
          </form>
          <form action={deleteTable}>
            <input type="hidden" name="id" value={t.id} />
            <button className="min-h-11 rounded-xl border border-[#ffc7ad] bg-[#fff0ea] px-3 text-sm font-bold text-[#c95224]">حذف</button>
          </form>
        </div>
      ))}
    </AppShell>
  );
}
