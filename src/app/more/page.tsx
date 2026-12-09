import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { userCan } from "@/lib/permissions";
import { getBusinessConfig } from "@/lib/business";
import { logout } from "@/app/login/actions";
import AppShell from "@/components/AppShell";

export default async function MorePage() {
  const user = await requireUser();
  if (user.role === "SUPER_ADMIN") redirect("/admin/users");

  const biz = getBusinessConfig(user.businessType);

  const links = [
    ...(biz.hasTables
      ? [
          { href: "/tables/manage", label: "إدارة الطاولات", sub: "إضافة أو تعديل أو حذف الطاولات", show: userCan(user, "tables:manage") },
        ]
      : []),
    { href: "/purchases", label: "المشتريات والمصروفات", sub: "فواتير الموردين والمخزون والمصاريف", show: userCan(user, "purchases:manage") },
    { href: "/reports", label: "تصدير التقارير (Excel)", sub: "تقارير المبيعات والمشتريات والأرباح", show: userCan(user, "reports:export") },
  ].filter((l) => l.show);

  const row = "ck-card ck-card--interactive flex min-h-14 items-center justify-between gap-3";

  return (
    <AppShell user={user} title="المزيد والخيارات">
      <div className="ck-card flex items-center justify-between gap-3">
        <div>
          <b className="text-base">{user.name}</b>
          <div className="text-xs text-[#646b8c]">
            {user.username} · {user.branchName}
          </div>
        </div>
        <span className="ck-badge ck-badge--brand">{biz.shortLabel}</span>
      </div>

      {links.length > 0 && (
        <section className="flex flex-col gap-2">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={row}>
              <div>
                <div className="font-bold text-sm">{l.label}</div>
                <div className="text-xs text-[#646b8c]">{l.sub}</div>
              </div>
              <span aria-hidden="true" className="text-lg font-bold text-[#646b8c]">‹</span>
            </Link>
          ))}
        </section>
      )}

      <form action={logout}>
        <button className={`${row} w-full border-[#f5c6cf] bg-[#fde8ec] text-[#c0334d]`}>
          <span className="font-bold text-sm">تسجيل الخروج</span>
          <span aria-hidden="true" className="text-lg font-bold">‹</span>
        </button>
      </form>
    </AppShell>
  );
}
