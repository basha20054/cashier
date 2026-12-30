import Link from "next/link";
import { userCan } from "@/lib/permissions";
import { getBusinessConfig } from "@/lib/business";
import { getLang } from "@/lib/i18n-server";
import { tDict } from "@/lib/i18n";
import type { SessionUser } from "@/lib/session";
import BottomNav, { type NavItem } from "./BottomNav";
import OfflineProvider from "./OfflineProvider";
import UserAccountMenu from "./UserAccountMenu";
import HeaderBackButton from "./HeaderBackButton";
import MarketerSwitcherBar from "./MarketerSwitcherBar";
import { AdminBellButton, AdminDrawerTrigger } from "@/app/admin/users/AdminTopBarControls";

export default async function AppShell({
  user,
  title,
  hero,
  children,
}: {
  user: SessionUser;
  title?: string;
  hero?: React.ReactNode;
  children: React.ReactNode;
}) {
  const lang = await getLang();
  const t = tDict(lang);

  // Platform owner (SUPER_ADMIN) only sees the subscriber management workspace — no cashier nav or screens.
  if (user.role === "SUPER_ADMIN") {
    return (
      <div className="ck-glass flex min-h-dvh flex-col print:block" style={{ paddingBlockEnd: "32px" }}>
        <div className="ck-glass__glow print:hidden" aria-hidden="true"><i /><i /></div>
        <header className="ck-header print:hidden">
          <div className="ck-container">
            <div className="ck-header__top">
              <div className="flex items-center gap-2.5 min-w-0">
                <AdminDrawerTrigger />
                <div className="size-10 shrink-0 overflow-hidden rounded-xl shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo.png?v=4" alt="كاشير" className="size-full object-cover dark:hidden" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo-dark.png?v=4" alt="كاشير" className="hidden size-full object-cover dark:block" />
                </div>
                <div className="ck-header__shop">
                  <h1 className="ck-header__title truncate" style={{ fontSize: "1.2rem" }}>
                    {t.superAdminTitle}
                  </h1>
                  <p className="ck-header__subtitle truncate">{t.superAdminSub} · {user.name}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <AdminBellButton />
                <UserAccountMenu
                  user={{
                    name: user.name,
                    username: user.username,
                    phone: user.phone,
                    branchName: user.branchName,
                    businessLabel: "الإدارة العامة",
                    role: user.role,
                    createdAt: user.createdAt,
                  }}
                />
              </div>
            </div>
          </div>
        </header>

        <main className="ck-container flex flex-1 flex-col gap-4 pt-4 print:max-w-none print:p-0">
          {children}
        </main>
      </div>
    );
  }

  const biz = getBusinessConfig(user.businessType);
  const isDebtBook = user.businessType === "DEBT_BOOK";
  const isChargingPoint = user.businessType === "CHARGING_POINT";
  const isLedgerOnly = isDebtBook || isChargingPoint;
  const canMenu = !isLedgerOnly && (userCan(user, "menu:manage") || userCan(user, "menu:edit"));
  const canInvoices = userCan(user, "invoices:read_all");

  // RTL order: rightItems appear on the right, fab in center, leftItems on the left.
  // For RESTAURANT mode, the first tab is "الطاولات" (/) instead of "الرئيسية".
  // For DEBT_BOOK / CHARGING_POINT mode, the interface is standalone Ledger + Invoices + More (no sell FAB, no menu).
  const rightItems: NavItem[] = isLedgerOnly
    ? [{ href: "/", label: isChargingPoint ? "نقطة الشحن" : "دفتر الديون", icon: "invoices", match: ["/", "/invoices/debts"] }]
    : [
        biz.hasTables
          ? { href: "/", label: t.navTables, icon: "tables", match: ["/", "/tables"] }
          : { href: "/", label: t.navHome, icon: "home", match: ["/"] },
        ...(canMenu
          ? [{ href: "/menu", label: biz.hasTables ? t.navMenu : user.businessType === "PHARMACY" ? t.navDrugs : t.navItems, icon: "items" as const, match: ["/menu"] }]
          : []),
      ];

  const leftItems: NavItem[] = [
    ...(canInvoices ? [{ href: "/invoices", label: t.navInvoices, icon: "invoices" as const, match: ["/invoices"] }] : []),
    { href: "/more", label: t.navMore, icon: "more", match: ["/more", "/purchases", "/reports", ...(biz.hasTables ? [] : ["/tables"])] },
  ];

  const warmRoutes = [
    "/",
    ...(biz.hasTables || isLedgerOnly ? [] : ["/sell"]),
    ...(canMenu ? ["/menu"] : []),
    ...(canInvoices ? ["/invoices"] : []),
    ...(!isLedgerOnly && userCan(user, "purchases:manage") ? ["/purchases"] : []),
    "/more",
    "/offline-invoice",
  ];

  const nowMs = new Date().getTime();
  const trialDaysLeft = user.isTrial && user.trialExpiresAt
    ? Math.max(1, Math.ceil((new Date(user.trialExpiresAt).getTime() - nowMs) / 86_400_000))
    : null;

  return (
    <div className="ck-glass flex min-h-dvh flex-col print:block">
      <div className="ck-glass__glow print:hidden" aria-hidden="true"><i /><i /></div>
      {user.isMarketerSession && (
        <MarketerSwitcherBar
          branchName={user.branchName}
          currentRole={user.role === "ADMIN" ? "ADMIN" : "WAITER"}
          canAdmin={Boolean(user.marketerCanAdmin)}
          canStaff={Boolean(user.marketerCanStaff)}
        />
      )}
      {user.isTrial && (
        <div className="bg-gradient-to-l from-[#d98236] to-[#e87744] px-3 py-1.5 text-center text-xs font-extrabold text-white shadow-xs print:hidden">
          حساب تجريبي · متبقي {trialDaysLeft ?? 30} {trialDaysLeft === 1 ? "يوم" : "أيام"} من الشهر المجاني
        </div>
      )}
      <header className="ck-header print:hidden">
        <div className="ck-container">
          <div className="ck-header__top">
            <div className="flex items-center gap-2.5 min-w-0">
              <HeaderBackButton />
              <Link href="/more" aria-label="القائمة والمزيد" className="ck-header__icon-btn shrink-0">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </Link>
              <Link href="/" className="size-10 shrink-0 overflow-hidden rounded-xl shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png?v=4" alt="كاشير" className="size-full object-cover dark:hidden" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo-dark.png?v=4" alt="كاشير" className="hidden size-full object-cover dark:block" />
              </Link>
              <div className="ck-header__shop">
                <h1 className="ck-header__title truncate" style={hero ? undefined : { fontSize: "1.2rem" }}>
                  {title ?? user.branchName}
                </h1>
                <p className="ck-header__subtitle truncate">
                  {title ? `${user.branchName} · ${biz.shortLabel}` : biz.shortLabel}
                </p>
              </div>
            </div>
            <UserAccountMenu
              user={{
                name: user.name,
                username: user.username,
                phone: user.phone,
                branchName: user.branchName,
                businessLabel: biz.shortLabel,
                role: user.role,
                createdAt: user.createdAt,
              }}
            />
          </div>
          {hero}
        </div>
      </header>

      <OfflineProvider warmRoutes={warmRoutes} lang={lang} />

      <main className={`ck-container flex flex-1 flex-col gap-4 ${hero ? "" : "pt-4"} print:max-w-none print:p-0`}>
        {children}
      </main>

      <BottomNav rightItems={rightItems} leftItems={leftItems} fab={biz.hasTables || isLedgerOnly ? undefined : { href: "/sell", label: t.navSell }} />
    </div>
  );
}
