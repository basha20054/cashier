import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { userCan } from "@/lib/permissions";
import { formatPharmacyStock, formatQty, getBusinessConfig } from "@/lib/business";
import { getLang } from "@/lib/i18n-server";
import { tDict } from "@/lib/i18n";
import { addDays, fmtTime, startOfDay, todayYmd } from "@/lib/time";
import AppShell from "@/components/AppShell";
import AddTableFab from "@/components/AddTableFab";
import DebtBookClient from "@/components/DebtBookClient";

const METHOD = { CASH: "نقدي", DIGITAL: "إلكتروني", DEBT: "دين" } as const;
const TABLE_STATUS = {
  AVAILABLE: { label: "متاحة", cls: "ck-table--available" },
  OCCUPIED: { label: "مشغولة", cls: "ck-table--occupied" },
  AWAITING_PAYMENT: { label: "بانتظار الدفع", cls: "ck-table--awaiting" },
} as const;

export default async function Home({ searchParams }: { searchParams: Promise<{ denied?: string; e?: string }> }) {
  const user = await requireUser();
  if (user.role === "SUPER_ADMIN") redirect("/admin/users");
  const { denied, e } = await searchParams;
  const biz = getBusinessConfig(user.businessType);
  const lang = await getLang();
  const t = tDict(lang);
  const cur = user.currency;

  // Standalone Debt Book or Charging Point accounts land directly on the DebtBookClient ONLY.
  if (user.businessType === "DEBT_BOOK" || user.businessType === "CHARGING_POINT") {
    const mode = user.businessType;
    const [debtors, chargingTickets] = await Promise.all([
      db.debtor.findMany({
        where: { branchId: user.branchId },
        orderBy: [{ balanceCents: "asc" }, { updatedAt: "desc" }],
        include: { _count: { select: { entries: true } } },
      }),
      mode === "CHARGING_POINT"
        ? db.chargingTicket.findMany({
            where: { branchId: user.branchId, status: "CHARGING" },
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
    ]);
    return (
      <AppShell user={user} title={mode === "CHARGING_POINT" ? "دفتر نقطة شحن" : "دفتر الديون"}>
        <DebtBookClient
          customers={debtors.map((d) => ({
            id: d.id,
            name: d.name,
            phone: d.phone,
            balanceCents: d.balanceCents,
            entriesCount: d._count.entries,
          }))}
          initialChargingTickets={chargingTickets.map((ct) => ({
            id: ct.id,
            customerNote: ct.customerNote,
            items: Array.isArray(ct.items)
              ? (ct.items as { name: string; qty: number; unitPriceCents: number }[])
              : [],
            totalCents: ct.totalCents,
            createdAt: ct.createdAt.toISOString(),
          }))}
          currency={cur}
          mode={mode}
          branchName={user.branchName}
          cashierName={user.name}
          errorMsg={e}
        />
      </AppShell>
    );
  }

  // Restaurant / Cafe accounts land directly on the Tables view ONLY.
  if (biz.hasTables) {
    const tables = await db.diningTable.findMany({
      where: { branchId: user.branchId, deleted: false },
      include: { orders: { where: { status: "OPEN" }, include: { items: true } } },
    });
    tables.sort((a, b) => a.name.localeCompare(b.name, "ar", { numeric: true }));

    return (
      <AppShell user={user} title="الطاولات">
        {denied && (
          <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-sm font-bold text-[#d64545]">
            ليست لديك صلاحية لهذه الصفحة
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="ck-legend">
            <span className="ck-legend__item"><span className="ck-dot ck-dot--available" /> متاحة</span>
            <span className="ck-legend__item"><span className="ck-dot ck-dot--occupied" /> مشغولة</span>
            <span className="ck-legend__item"><span className="ck-dot ck-dot--awaiting" /> بانتظار الدفع</span>
          </div>
          {userCan(user, "tables:manage") && (
            <Link href="/tables/manage" className="text-xs font-bold text-[#0b888f] underline">
              إدارة الطاولات
            </Link>
          )}
        </div>

        {user.role === "WAITER" && userCan(user, "tables:add") && <AddTableFab />}

        {tables.length === 0 ? (
          <p className="ck-card text-sm text-[#547276]">
            لا توجد طاولات بعد.{" "}
            {userCan(user, "tables:manage") ? (
              <Link href="/tables/manage" className="font-bold text-[#0b888f] underline">
                أضف طاولة من إدارة الطاولات
              </Link>
            ) : (
              "اضغط «إضافة طاولة» بالأعلى."
            )}
          </p>
        ) : (
          <div className="ck-tables">
            {tables.map((t) => {
              const total = t.orders
                .flatMap((o) => o.items)
                .reduce((s, i) => s + Math.round(Number(i.qty) * i.unitPriceCents), 0);
              const st = TABLE_STATUS[t.status];
              return (
                <Link key={t.id} href={`/tables/${t.id}`} className={`ck-table ${st.cls}`}>
                  <h3 className="ck-table__name">{t.name}</h3>
                  <p className="ck-table__meta">{st.label}</p>
                  <span className="ck-table__amount ck-num">{total > 0 ? formatMoney(total, cur) : "—"}</span>
                </Link>
              );
            })}
          </div>
        )}
      </AppShell>
    );
  }

  const canReadAll = userCan(user, "invoices:read_all");
  const canPurchases = userCan(user, "purchases:manage");
  const canMenu = userCan(user, "menu:manage") || userCan(user, "menu:edit");

  const today = todayYmd();
  const gte = startOfDay(today);
  const lt = startOfDay(addDays(today, 1));
  const isPharmacy = user.businessType === "PHARMACY";
  const expiryCutoff = startOfDay(addDays(today, 45));

  const invoiceScope = {
    branchId: user.branchId,
    createdAt: { gte, lt },
    status: "PAID" as const,
    payments: { none: { method: "DEBT" as const } },
    ...(canReadAll ? {} : { createdById: user.id }),
  };

  const [salesAgg, byMethod, latestInvoices, expensesAgg, cashPurchasesAgg, lowStock, expiringDrugs, openTables] = await Promise.all([
    db.invoice.aggregate({ where: invoiceScope, _count: true, _sum: { totalCents: true, cogsCents: true } }),
    db.payment.groupBy({ by: ["method"], where: { invoice: invoiceScope }, _sum: { amountCents: true } }),
    db.invoice.findMany({ where: invoiceScope, orderBy: { number: "desc" }, take: 5, include: { payments: true } }),
    canReadAll
      ? db.expense.aggregate({ where: { branchId: user.branchId, spentAt: { gte, lt } }, _sum: { amountCents: true } })
      : Promise.resolve({ _sum: { amountCents: 0 } }),
    canReadAll
      ? db.purchase.aggregate({ where: { branchId: user.branchId, purchasedAt: { gte, lt }, method: "CASH" }, _sum: { paidCents: true } })
      : Promise.resolve({ _sum: { paidCents: 0 } }),
    canReadAll
      ? db.product.findMany({
          where: { branchId: user.branchId, deleted: false, tracksStock: true, stockQty: { lte: 5 } },
          orderBy: { stockQty: "asc" },
          take: 5,
        })
      : Promise.resolve([]),
    canReadAll && isPharmacy
      ? db.product.findMany({
          where: { branchId: user.branchId, deleted: false, expiryDate: { lte: expiryCutoff } },
          orderBy: { expiryDate: "asc" },
          take: 6,
        })
      : Promise.resolve([]),
    biz.hasTables
      ? db.diningTable.findMany({
          where: { branchId: user.branchId, deleted: false, status: { not: "AVAILABLE" } },
          include: { orders: { where: { status: "OPEN" }, include: { items: true } } },
        })
      : Promise.resolve([]),
  ]);

  const todaySales = salesAgg._sum.totalCents ?? 0;
  const todayCogs = salesAgg._sum.cogsCents ?? 0;
  const todayCount = salesAgg._count;
  const todayCash = byMethod.find((x) => x.method === "CASH")?._sum.amountCents ?? 0;
  const todayDigital = byMethod.find((x) => x.method === "DIGITAL")?._sum.amountCents ?? 0;
  const todayExpenses = expensesAgg._sum.amountCents ?? 0;
  const todayCashBuy = cashPurchasesAgg._sum.paidCents ?? 0;
  const todayProfit = todaySales - todayCogs - todayExpenses;
  const cashInDrawer = todayCash - todayCashBuy - todayExpenses;

  const hero = (
    <>
      <div className="ck-hero">
        <p className="ck-hero__label">{canReadAll ? t.todaySales : t.myTodaySales}</p>
        <div className="ck-hero__amount">{formatMoney(todaySales, cur)}</div>
      </div>
      <div className="ck-stats">
        <div className="ck-stat">
          <span className="ck-stat__label">{t.cash}</span>
          <span className="ck-stat__value ck-num">{formatMoney(todayCash, cur)}</span>
        </div>
        <div className="ck-stat">
          <span className="ck-stat__label">{t.digital}</span>
          <span className="ck-stat__value ck-num">{formatMoney(todayDigital, cur)}</span>
        </div>
        {canReadAll ? (
          <div className="ck-stat ck-stat--profit">
            <span className="ck-stat__label">{t.netProfit}</span>
            <span className="ck-stat__value ck-num">{formatMoney(todayProfit, cur)}</span>
          </div>
        ) : (
          <div className="ck-stat ck-stat--profit">
            <span className="ck-stat__label">{t.invoices}</span>
            <span className="ck-stat__value ck-num">{todayCount}</span>
          </div>
        )}
      </div>
    </>
  );

  return (
    <AppShell user={user} hero={hero}>
      {/* Overlapping Cash in Drawer card */}
      <div className={canReadAll ? "ck-overlap" : "mt-4"}>
        {canReadAll && (
          <Link href="/invoices" className="ck-card ck-card--cash">
            <span className="ck-card__label">
              <span className="ck-card__icon" aria-hidden="true">{cur === "EUR" ? "€" : "₪"}</span>
              {t.cashInDrawer}
            </span>
            <strong className="ck-card__value ck-num">{formatMoney(cashInDrawer, cur)}</strong>
          </Link>
        )}
      </div>

      {denied && (
        <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-sm font-bold text-[#d64545]">
          ليست لديك صلاحية لهذه الصفحة
        </p>
      )}

      {/* Quick Actions */}
      <section>
        <div className="ck-section-head">
          <h2 className="ck-section-title">{t.quickActions}</h2>
          {userCan(user, "reports:export") && <Link href="/reports" className="ck-section-link">{t.reports} ‹</Link>}
        </div>
        <div className="ck-quick-actions">
          <Link href="/sell" className="ck-tile ck-tile--sale !text-white">
            <span className="ck-tile__icon !text-white" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span className="ck-tile__title !text-white">{isPharmacy ? t.dispenseSale : t.quickSale}</span>
            <span className="ck-tile__hint !text-white/90">{isPharmacy ? t.rxHint : t.instantInvoice}</span>
          </Link>

          {canPurchases ? (
            <Link href="/purchases" className="ck-tile ck-tile--purchase !text-white">
              <span className="ck-tile__icon !text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="9" cy="20" r="1.5" />
                  <circle cx="18" cy="20" r="1.5" />
                  <path d="M3 4h2l2.4 11h11l2-8H6.5" />
                </svg>
              </span>
              <span className="ck-tile__title !text-white">{t.purchases}</span>
              <span className="ck-tile__hint !text-white/90">{t.andExpenses}</span>
            </Link>
          ) : (
            <Link href="/more" className="ck-tile ck-tile--purchase !text-white">
              <span className="ck-tile__icon !text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </span>
              <span className="ck-tile__title !text-white">{t.navMore}</span>
              <span className="ck-tile__hint !text-white/90">{t.navMore}</span>
            </Link>
          )}

          {canReadAll ? (
            <Link href="/invoices/debts" className="ck-tile ck-tile--menu !text-white">
              <span className="ck-tile__icon !text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                  <path d="M9 8h6M9 12h4" />
                </svg>
              </span>
              <span className="ck-tile__title !text-white">{t.debtsLedger}</span>
              <span className="ck-tile__hint !text-white/90">{t.debtsHint}</span>
            </Link>
          ) : canMenu ? (
            <Link href="/menu" className="ck-tile ck-tile--menu !text-white">
              <span className="ck-tile__icon !text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="4" width="7" height="7" rx="1.5" />
                  <rect x="13" y="4" width="7" height="7" rx="1.5" />
                  <rect x="4" y="13" width="7" height="7" rx="1.5" />
                  <rect x="13" y="13" width="7" height="7" rx="1.5" />
                </svg>
              </span>
              <span className="ck-tile__title !text-white">{biz.hasTables ? t.navMenu : t.navItems}</span>
              <span className="ck-tile__hint !text-white/90">{t.prices}</span>
            </Link>
          ) : (
            <Link href="/sell" className="ck-tile ck-tile--menu !text-white">
              <span className="ck-tile__icon !text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
                </svg>
              </span>
              <span className="ck-tile__title !text-white">{t.quickSale}</span>
              <span className="ck-tile__hint !text-white/90">{t.instantInvoice}</span>
            </Link>
          )}

          {biz.hasTables ? (
            <Link href="/tables" className="ck-tile ck-tile--debts !text-white">
              <span className="ck-tile__icon !text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <rect x="4" y="5" width="16" height="4" rx="1" />
                  <path d="M7 9v10M17 9v10M4 14h16" />
                </svg>
              </span>
              <span className="ck-tile__title !text-white">{t.navTables}</span>
              <span className="ck-tile__hint !text-white/90">{openTables.length} {t.openCount}</span>
            </Link>
          ) : canReadAll ? (
            <Link href="/invoices" className="ck-tile ck-tile--debts !text-white">
              <span className="ck-tile__icon !text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
                  <path d="M9 8h6M9 12h6" />
                </svg>
              </span>
              <span className="ck-tile__title !text-white">{t.invoices}</span>
              <span className="ck-tile__hint !text-white/90">{todayCount} {t.todayCount}</span>
            </Link>
          ) : (
            <Link href="/more" className="ck-tile ck-tile--debts !text-white">
              <span className="ck-tile__icon !text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 8v4l3 2" />
                </svg>
              </span>
              <span className="ck-tile__title !text-white">{t.navMore}</span>
              <span className="ck-tile__hint !text-white/90">{t.navMore}</span>
            </Link>
          )}
        </div>
      </section>

      {/* Active Tables preview only in Restaurant/Cafe mode */}
      {biz.hasTables && (
        <section>
          <div className="ck-section-head">
            <h2 className="ck-section-title">الطاولات المفتوحة</h2>
            <Link href="/tables" className="ck-section-link">عرض كل الطاولات ‹</Link>
          </div>
          {openTables.length === 0 ? (
            <Link href="/tables" className="ck-card ck-card--interactive flex items-center justify-between text-sm text-[#547276]">
              <span>كل الطاولات متاحة حالياً</span>
              <span className="font-bold text-[#0b888f]">فتح واجهة الطاولات ‹</span>
            </Link>
          ) : (
            <div className="ck-tables">
              {openTables.slice(0, 4).map((t) => {
                const total = t.orders
                  .flatMap((o) => o.items)
                  .reduce((s, i) => s + Math.round(Number(i.qty) * i.unitPriceCents), 0);
                const awaiting = t.status === "AWAITING_PAYMENT";
                return (
                  <Link
                    key={t.id}
                    href={`/tables/${t.id}`}
                    className={`ck-table ${awaiting ? "ck-table--awaiting" : "ck-table--occupied"}`}
                  >
                    <h3 className="ck-table__name">{t.name}</h3>
                    <p className="ck-table__meta">{awaiting ? "بانتظار الدفع" : "مشغولة"}</p>
                    <span className="ck-table__amount ck-num">{formatMoney(total)}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Pharmacy Expiry Alerts */}
      {isPharmacy && expiringDrugs.length > 0 && (
        <section className="ck-card ck-alerts">
          <div className="ck-alerts__head">
            <span>{t.expiryAlerts}</span>
            <Link href="/menu" className="text-xs font-bold text-[#0b888f]">{t.navDrugs}</Link>
          </div>
          <ul className="ck-alerts__list">
            {expiringDrugs.map((p) => {
              const exp = p.expiryDate!;
              const expired = exp <= gte;
              return (
                <li key={p.id} className={`ck-alert ${expired ? "ck-alert--danger" : "ck-alert--warning"}`}>
                  <div className="ck-alert__icon" aria-hidden="true">!</div>
                  <div className="ck-alert__body">
                    <p className="ck-alert__title">{p.name}</p>
                    <p className="ck-alert__text">
                      {expired ? "منتهي الصلاحية" : "تنتهي الصلاحية"}: <b className="ck-num">{exp.toISOString().slice(0, 10)}</b>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Low Stock Alerts */}
      {lowStock.length > 0 && (
        <section className="ck-card ck-alerts">
          <div className="ck-alerts__head">
            <span>{t.stockAlerts}</span>
            <Link href="/purchases" className="text-xs font-bold text-[#0b888f]">{t.restock}</Link>
          </div>
          <ul className="ck-alerts__list">
            {lowStock.map((p) => {
              const q = Number(p.stockQty);
              return (
                <li key={p.id} className={`ck-alert ${q <= 0 ? "ck-alert--danger" : "ck-alert--warning"}`}>
                  <div className="ck-alert__icon" aria-hidden="true">!</div>
                  <div className="ck-alert__body">
                    <p className="ck-alert__title">{p.name}</p>
                    <p className="ck-alert__text">
                      {t.remaining}:{" "}
                      <b className="ck-num">
                        {isPharmacy && p.stripsPerBox > 1 ? formatPharmacyStock(q, p.stripsPerBox) : `${formatQty(q)} ${p.unit}`}
                      </b>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Latest Invoices Today */}
      <section>
        <div className="ck-section-head">
          <h2 className="ck-section-title">{t.latestInvoicesToday}</h2>
          {canReadAll && <Link href="/invoices" className="ck-section-link">{t.allInvoices} ‹</Link>}
        </div>
        {latestInvoices.length === 0 ? (
          <div className="ck-card text-sm text-[#547276]">
            {t.noInvoicesToday}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {latestInvoices.map((inv) => (
              <Link
                key={inv.id}
                href={`/invoices/${inv.id}`}
                className="ck-card ck-card--interactive flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <b className="ck-num text-sm">#{String(inv.number).padStart(4, "0")}</b>
                    <span className="truncate text-sm font-semibold">{inv.tableName}</span>
                  </div>
                  <div className="text-xs text-[#547276]">
                    {inv.payments.map((p) => METHOD[p.method]).join("، ")} ·{" "}
                    <span dir="ltr">{fmtTime(inv.createdAt)}</span>
                  </div>
                </div>
                <b className="ck-num text-base text-[#0b888f]">{formatMoney(inv.totalCents, cur)}</b>
              </Link>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
