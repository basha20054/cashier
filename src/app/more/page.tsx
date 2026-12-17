import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { userCan } from "@/lib/permissions";
import { getBusinessConfig } from "@/lib/business";
import { getLang } from "@/lib/i18n-server";
import { tDict } from "@/lib/i18n";
import { logout } from "@/app/login/actions";
import AppShell from "@/components/AppShell";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import WhatsAppSupportCard from "@/components/WhatsAppSupportCard";
import ChangePasswordForm from "./ChangePasswordForm";
import { setBranchCurrency } from "./currency-actions";

export default async function MorePage() {
  const user = await requireUser();
  if (user.role === "SUPER_ADMIN") redirect("/admin/users");

  const lang = await getLang();
  const t = tDict(lang);
  const biz = getBusinessConfig(user.businessType);

  const isLedgerOnly = user.businessType === "DEBT_BOOK" || user.businessType === "CHARGING_POINT";
  const links = isLedgerOnly
    ? []
    : [
        ...(biz.hasTables
          ? [
              { href: "/tables/manage", label: "إدارة الطاولات", sub: "إضافة أو تعديل أو حذف الطاولات", show: userCan(user, "tables:manage") },
            ]
          : []),
        { href: "/purchases", label: t.purchases, sub: "فواتير الموردين والمخزون والمصاريف", show: userCan(user, "purchases:manage") },
        { href: "/reports", label: t.reports, sub: "Excel", show: userCan(user, "reports:export") },
      ].filter((l) => l.show);

  const row = "ck-card ck-card--interactive flex min-h-14 items-center justify-between gap-3";

  return (
    <AppShell user={user} title={t.moreTitle}>
      <div className="ck-card flex items-center justify-between gap-3">
        <div>
          <b className="text-base">{user.name}</b>
          <div className="text-xs text-[#547276]">
            {user.username} · {user.branchName}
          </div>
        </div>
        <span className="ck-badge ck-badge--brand">{biz.shortLabel}</span>
      </div>

      {/* Language selector */}
      <section className="ck-card flex flex-col gap-2">
        <b className="text-sm text-[#0b2a2e]">{t.languageLabel}</b>
        <LanguageSwitcher lang={lang} />
      </section>

      {/* Currency selector (ILS / EUR) */}
      {user.role === "ADMIN" && (
        <section className="ck-card flex flex-col gap-2">
          <b className="text-sm text-[#0b2a2e]">{t.currencyLabel}</b>
          <div className="flex gap-2">
            {(
              [
                { value: "ILS", label: t.currencyIls },
                { value: "EUR", label: t.currencyEur },
              ] as const
            ).map((c) => {
              const active = user.currency === c.value;
              return (
                <form key={c.value} action={setBranchCurrency} className="flex-1">
                  <input type="hidden" name="currency" value={c.value} />
                  <button
                    type="submit"
                    className={`min-h-10 w-full rounded-xl border text-xs font-bold transition ${
                      active
                        ? "border-[#0b888f] bg-[#0b888f] text-white"
                        : "border-[#d7ece7] bg-white text-[#0b2a2e] hover:border-[#04c297]"
                    }`}
                  >
                    {c.label}
                  </button>
                </form>
              );
            })}
          </div>
        </section>
      )}

      {links.length > 0 && (
        <section className="flex flex-col gap-2">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={row}>
              <div>
                <div className="font-bold text-sm">{l.label}</div>
                <div className="text-xs text-[#547276]">{l.sub}</div>
              </div>
              <span aria-hidden="true" className="text-lg font-bold text-[#547276]">‹</span>
            </Link>
          ))}
        </section>
      )}

      {!user.isTrial && <ChangePasswordForm />}

      <form action={logout}>
        <button className={`${row} w-full border-[#f5c6cf] bg-[#fde8ec] text-[#c0334d]`}>
          <span className="font-bold text-sm">{t.logout}</span>
          <span aria-hidden="true" className="text-lg font-bold">‹</span>
        </button>
      </form>

      <WhatsAppSupportCard lang={lang} variant="subscriber" />
    </AppShell>
  );
}
