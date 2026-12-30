import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { marketerCanAccessBranch } from "@/lib/session";
import UserAccountMenu from "@/components/UserAccountMenu";
import MarketerPortalClient from "./MarketerPortalClient";

export default async function MarketerPage({
  searchParams,
}: {
  searchParams: Promise<{ e?: string }>;
}) {
  const user = await requireUser();
  if (user.baseRole !== "FIELD_MARKETER") {
    redirect(user.baseRole === "SUPER_ADMIN" ? "/admin/users" : "/");
  }

  const { e } = await searchParams;

  // Load fresh grants from DB so admin updates apply immediately.
  const marketer = await db.user.findUnique({
    where: { id: user.id },
    select: { name: true, username: true, phone: true, grants: true, createdAt: true },
  });
  if (!marketer) redirect("/login");

  const allBranches = await db.branch.findMany({
    where: {
      isActive: true,
      users: { some: { role: { in: ["ADMIN", "WAITER"] }, deleted: false } },
    },
    include: {
      users: {
        where: { role: { in: ["ADMIN", "WAITER"] }, deleted: false },
        orderBy: { createdAt: "asc" },
        take: 1,
        select: { name: true },
      },
      _count: { select: { invoices: true } },
    },
    orderBy: { name: "asc" },
  });

  const allowedBranches = allBranches
    .filter((b) => marketerCanAccessBranch(marketer.grants, b.id))
    .map((b) => ({
      id: b.id,
      name: b.name,
      businessType: b.businessType,
      currency: b.currency,
      isTrial: b.isTrial,
      isActive: b.isActive,
      ownerName: b.users[0]?.name ?? "—",
      invoiceCount: b._count.invoices,
    }));

  const canAdmin = marketer.grants.includes("marketer:view_admin");
  const canStaff = marketer.grants.includes("marketer:view_staff");

  return (
    <div className="ck-glass flex min-h-dvh flex-col" style={{ paddingBlockEnd: "32px" }}>
      <div className="ck-glass__glow" aria-hidden="true"><i /><i /></div>
      <header className="ck-header">
        <div className="ck-container">
          <div className="ck-header__top">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="size-10 shrink-0 overflow-hidden rounded-xl shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png?v=4" alt="كاشير" className="size-full object-cover dark:hidden" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo-dark.png?v=4" alt="كاشير" className="hidden size-full object-cover dark:block" />
              </div>
              <div className="ck-header__shop">
                <h1 className="ck-header__title truncate" style={{ fontSize: "1.15rem" }}>
                  بوابة المسوق الميداني
                </h1>
                <p className="ck-header__subtitle truncate">
                  اختر حساب العميل والواجهة المطلوبة · {marketer.name}
                </p>
              </div>
            </div>
            <UserAccountMenu
              user={{
                name: marketer.name,
                username: marketer.username,
                phone: marketer.phone,
                branchName: "المسوقين الميدانيين",
                businessLabel: "مسوق ميداني",
                role: "FIELD_MARKETER",
                createdAt: marketer.createdAt.toISOString(),
              }}
            />
          </div>
        </div>
      </header>

      <main className="ck-container flex flex-1 flex-col gap-4 pt-4">
        <MarketerPortalClient
          branches={allowedBranches}
          canAdmin={canAdmin}
          canStaff={canStaff}
          error={e}
        />
      </main>
    </div>
  );
}
