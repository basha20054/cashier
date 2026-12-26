import React, { useEffect, useRef, useState } from "react";
import { useGlassNav } from "../src/components/useGlassNav";
import {
  BUSINESS_OPTIONS,
  type AccountBackupPayload,
  type LocalAccount,
  type LocalDB,
  type MobileSnapshot,
  type PaymentMethod,
  type PaymentProviderId,
  type PendingSyncItem,
} from "./types";
import {
  API_BASE,
  formatMoney,
  getLocalSubscriptionStatus,
  getNextInvoiceNumber,
  loadDB,
  mergeSnapshotIntoDB,
  newId,
  saveDB,
  todayYmd,
} from "./store";
import { AnimatedSplash } from "./components/SharedUI";
import { UserAccountMenu } from "./components/UserAccountMenu";
import { AuthView } from "./views/AuthView";
import { SubscriptionModal } from "./views/SubscriptionModal";
import TablesView from "./views/TablesView";
import SellView from "./views/SellView";
import DebtChargingView from "./views/DebtChargingView";
import InvoicesView from "./views/InvoicesView";
import { MenuView, MoreView, PurchasesView } from "./views/MenuPurchasesMoreView";

type Tab = "home" | "menu" | "sell" | "debts" | "invoices" | "purchases" | "more";

export default function App() {
  const [splashDone, setSplashDone] = useState(false);
  const [db, setDb] = useState<LocalDB>(() => loadDB());
  const [tab, setTab] = useState<Tab>("home");
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [moreNotice, setMoreNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [showSubModal, setShowSubModal] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const syncingRef = useRef(false);
  const navInnerRef = useRef<HTMLDivElement | null>(null);
  const navPillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useGlassNav(navInnerRef, navPillRef, [tab, db.activeAccountId]);

  const updateDb = (updater: (prev: LocalDB) => LocalDB) => {
    setDb((prev) => {
      const next = updater(prev);
      saveDB(next);
      return next;
    });
  };

  useEffect(() => {
    document.documentElement.lang = "ar";
    document.documentElement.dir = "rtl";
  }, []);

  useEffect(() => {
    const acc = db.accounts.find((a) => a.id === db.activeAccountId) ?? null;
    const isLoggedIn = Boolean(acc && db.authToken);
    const ymd = todayYmd();
    const accInvs = acc ? db.invoices.filter((i) => i.accountId === acc.id && i.createdAt.slice(0, 10) === ymd) : [];
    const salesCents = accInvs.filter((i) => i.method !== "DEBT").reduce((s, i) => s + i.totalCents, 0);
    const debtCents = acc
      ? db.debtors.filter((d) => d.accountId === acc.id).reduce((s, d) => s + (d.balanceCents < 0 ? Math.abs(d.balanceCents) : 0), 0)
      : 0;
    const salesText = acc ? formatMoney(salesCents, acc.currency) : "";
    const debtText = acc ? formatMoney(debtCents, acc.currency) : "";

    const wk = (window as unknown as {
      webkit?: { messageHandlers?: { cashierNotify?: { postMessage: (msg: unknown) => void } } };
    }).webkit;
    try {
      wk?.messageHandlers?.cashierNotify?.postMessage({
        loggedIn: isLoggedIn,
        shopName: acc?.shopName ?? "كاشير",
        salesText,
        invoicesCount: accInvs.length,
        debtText,
      });
    } catch {
      // ignore bridge errors
    }

    const timer = window.setInterval(() => {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const title = isLoggedIn ? `ملخص يومك · ${acc?.shopName ?? "كاشير"}` : "كاشير · ابدأ الآن";
        const body = isLoggedIn
          ? `مبيعات اليوم: ${salesText} · الفواتير: ${accInvs.length} · الديون المستحقة: ${debtText}`
          : "نظّم مبيعاتك وفواتيرك ودفتر الديون بسهولة وبدون إنترنت! جرّب النظام مجاناً لمدة شهر.";
        try {
          new Notification(title, { body });
        } catch {
          // ignore
        }
      }
    }, 30 * 60 * 1000);

    return () => window.clearInterval(timer);
  }, [db.activeAccountId, db.authToken, db.accounts, db.invoices, db.debtors]);

  useEffect(() => {
    const token = db.authToken;
    const activeId = db.activeAccountId;
    if (!token || !activeId) return;

    let cancelled = false;

    const runSyncAndPull = async () => {
      if (syncingRef.current) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      syncingRef.current = true;
      try {
        const current = loadDB();
        const allQueue = current.pendingSync ?? [];
        const queue = allQueue.filter((q) => !q.accountId || q.accountId === activeId);
        const otherQueues = allQueue.filter((q) => q.accountId && q.accountId !== activeId);
        const remaining: PendingSyncItem[] = [];
        let blockedMsg: string | null = null;

        for (let i = 0; i < queue.length; i++) {
          const item = queue[i];
          try {
            const res = await fetch(`${API_BASE}/api/mobile/sync`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ kind: item.kind, payload: item.payload }),
            });
            if (res.status === 401 || res.status === 403) {
              const errData = (await res.json().catch(() => ({}))) as { error?: string };
              blockedMsg = errData.error || "تم إيقاف الحساب أو انتهت صلاحيته.";
              break;
            }
            if (!res.ok) {
              remaining.push(item);
            }
          } catch {
            remaining.push(...queue.slice(i));
            break;
          }
        }

        if (cancelled) return;

        if (blockedMsg) {
          setAuthNotice(blockedMsg);
          updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
          return;
        }

        if (remaining.length !== queue.length) {
          updateDb((prev) => ({ ...prev, pendingSync: [...otherQueues, ...remaining] }));
        }

        if (remaining.length === 0) {
          const pullRes = await fetch(`${API_BASE}/api/mobile/pull`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (pullRes.status === 401 || pullRes.status === 403) {
            const errData = (await pullRes.json().catch(() => ({}))) as { error?: string };
            if (!cancelled) {
              setAuthNotice(errData.error || "تم إيقاف الحساب أو انتهت صلاحيته.");
              updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
            }
            return;
          }
          if (pullRes.ok) {
            const data = (await pullRes.json().catch(() => ({}))) as {
              account?: LocalAccount;
              snapshot?: MobileSnapshot;
            };
            if (!cancelled && data.account && data.snapshot) {
              updateDb((prev) => {
                const stillMine = (prev.pendingSync ?? []).some((q) => !q.accountId || q.accountId === activeId);
                if (stillMine) return prev;
                return mergeSnapshotIntoDB(prev, data.account!, data.snapshot!);
              });
            }
          }
        }
      } catch {
        // Offline or transient network error; keep working locally
      } finally {
        syncingRef.current = false;
      }
    };

    void runSyncAndPull();
    const onOnline = () => void runSyncAndPull();
    window.addEventListener("online", onOnline);
    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
    };
  }, [db.activeAccountId, db.authToken, db.pendingSync?.length]);

  const account = db.accounts.find((a) => a.id === db.activeAccountId) ?? null;

  if (!account || !db.authToken) {
    return (
      <>
        {!splashDone && <AnimatedSplash onDone={() => setSplashDone(true)} />}
        <AuthView
          db={db}
          notice={authNotice}
          onAuthSuccess={(nextDb) => {
            saveDB(nextDb);
            setDb(nextDb);
            setAuthNotice(null);
            setTab("home");
          }}
        />
      </>
    );
  }

  const subStatus = getLocalSubscriptionStatus(account, nowMs);

  const accId = account.id;
  const biz = BUSINESS_OPTIONS.find((b) => b.value === account.businessType)!;
  const isRestaurant = account.businessType === "RESTAURANT";
  const isDebtBook = account.businessType === "DEBT_BOOK";
  const isCharging = account.businessType === "CHARGING_POINT";
  const isLedgerOnly = isDebtBook || isCharging;

  const accCategories = db.categories.filter((c) => c.accountId === accId);
  const accProducts = db.products.filter((p) => p.accountId === accId);
  const accTables = db.tables.filter((t) => t.accountId === accId);
  const accInvoices = db.invoices.filter((i) => i.accountId === accId).sort((a, b) => b.number - a.number);
  const accDebtors = db.debtors.filter((d) => d.accountId === accId);
  const accEntries = db.debtEntries.filter((e) => e.accountId === accId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const accTickets = db.chargingTickets.filter((t) => t.accountId === accId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const accExpenses = db.expenses.filter((e) => e.accountId === accId).sort((a, b) => b.spentAt.localeCompare(a.spentAt));
  const accPurchases = db.purchases.filter((p) => p.accountId === accId).sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt));

  const recordSale = (input: {
    items: { productId: string | null; name: string; qty: number; unitPriceCents: number; unitCostCents: number }[];
    method: PaymentMethod;
    provider?: PaymentProviderId;
    debtorId?: string;
    label?: string;
  }) => {
    if (!subStatus.canCreateInvoices) {
      setShowSubModal(true);
      return;
    }
    updateDb((prev) => {
      const totalCents = input.items.reduce((s, it) => s + Math.round(it.qty * it.unitPriceCents), 0);
      const cogsCents = input.items.reduce((s, it) => s + Math.round(it.qty * it.unitCostCents), 0);
      const number = getNextInvoiceNumber(prev, accId);
      const invId = newId();
      const debtor = input.method === "DEBT" && input.debtorId
        ? prev.debtors.find((d) => d.id === input.debtorId)
        : undefined;
      const now = new Date().toISOString();

      const nextInvoices = [
        {
          id: invId,
          accountId: accId,
          number,
          tableName: input.method === "DEBT" ? (debtor?.name ? `دين - ${debtor.name}` : "دين") : (input.label || "بيع مباشر"),
          totalCents,
          cogsCents,
          method: input.method,
          provider: input.provider,
          customerPhone: debtor?.phone,
          status: "PAID" as const,
          items: input.items,
          createdAt: now,
        },
        ...prev.invoices,
      ];

      let nextDebtors = prev.debtors;
      let nextEntries = prev.debtEntries;
      if (input.method === "DEBT" && debtor) {
        nextDebtors = prev.debtors.map((d) =>
          d.id === debtor.id ? { ...d, balanceCents: d.balanceCents - totalCents, updatedAt: now } : d,
        );
        nextEntries = [
          {
            id: newId(),
            accountId: accId,
            debtorId: debtor.id,
            invoiceId: invId,
            amountCents: -totalCents,
            note: input.items.map((i) => i.name).join("، ").slice(0, 120),
            createdAt: now,
          },
          ...prev.debtEntries,
        ];
      }

      return {
        ...prev,
        invoices: nextInvoices,
        debtors: nextDebtors,
        debtEntries: nextEntries,
        pendingSync: [
          ...(prev.pendingSync ?? []),
          {
            id: newId(),
            accountId: accId,
            kind: "SALE",
            payload: {
              clientUuid: invId,
              items: input.items,
              method: input.method,
              provider: input.provider,
              debtorId: input.debtorId,
              debtorName: debtor?.name,
              label: input.label,
            },
          },
        ],
      };
    });
  };

  const today = todayYmd();
  const todayPaid = accInvoices.filter((i) => i.createdAt.slice(0, 10) === today && i.method !== "DEBT");
  const todaySales = todayPaid.reduce((s, i) => s + i.totalCents, 0);
  const todayCogs = todayPaid.reduce((s, i) => s + i.cogsCents, 0);
  const todayExpenses = accExpenses.filter((e) => e.spentAt.slice(0, 10) === today).reduce((s, e) => s + e.amountCents, 0);
  const todayProfit = todaySales - todayCogs - todayExpenses;
  const todayCash = todayPaid.filter((i) => i.method === "CASH").reduce((s, i) => s + i.totalCents, 0);
  const todayDigital = todayPaid.filter((i) => i.method === "DIGITAL").reduce((s, i) => s + i.totalCents, 0);
  const totalDebtDue = accDebtors.reduce((s, d) => s + (d.balanceCents < 0 ? Math.abs(d.balanceCents) : 0), 0);
  const isHomeHero = tab === "home" && !isRestaurant && !isLedgerOnly;

  const pageTitle =
    tab === "menu" ? (isRestaurant ? "المنيو" : "الأصناف")
      : tab === "sell" ? "بيع سريع"
        : tab === "debts" ? "دفتر الديون"
          : tab === "invoices" ? "الفواتير"
            : tab === "purchases" ? "المشتريات والمصاريف"
              : tab === "more" ? "المزيد"
                : isRestaurant ? "الطاولات"
                  : isCharging ? "دفتر نقطة شحن"
                    : isDebtBook ? "دفتر الديون"
                      : account.shopName;

  type NavIconId = "home" | "items" | "sell" | "invoices" | "tables" | "more";
  const renderNavSvg = (icon: NavIconId) => {
    switch (icon) {
      case "home":
        return (
          <>
            <path d="M3 10.5L12 3l9 7.5" />
            <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
          </>
        );
      case "items":
        return (
          <>
            <rect x="3" y="4" width="7" height="7" rx="1.5" />
            <rect x="14" y="4" width="7" height="7" rx="1.5" />
            <rect x="3" y="13" width="7" height="7" rx="1.5" />
            <path d="M14 16.5h7M17.5 13v7" />
          </>
        );
      case "sell":
        return <path d="M12 5v14M5 12h14" />;
      case "invoices":
        return (
          <>
            <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
            <path d="M9 8h6M9 12h6" />
          </>
        );
      case "tables":
        return (
          <>
            <rect x="4" y="5" width="16" height="4" rx="1" />
            <path d="M7 9v10M17 9v10M4 14h16" />
          </>
        );
      case "more":
        return <path d="M4 7h16M4 12h16M4 17h16" />;
    }
  };

  const navItems: { id: Tab; label: string; icon: NavIconId; isFab?: boolean }[] = isLedgerOnly
    ? [
        { id: "home", label: isCharging ? "نقطة الشحن" : "دفتر الديون", icon: "invoices" },
        { id: "invoices", label: "الفواتير", icon: "invoices" },
        { id: "more", label: "المزيد", icon: "more" },
      ]
    : isRestaurant
      ? [
          { id: "home", label: "الطاولات", icon: "tables" },
          { id: "menu", label: "المنيو", icon: "items" },
          { id: "invoices", label: "الفواتير", icon: "invoices" },
          { id: "more", label: "المزيد", icon: "more" },
        ]
      : [
          { id: "home", label: "الرئيسية", icon: "home" },
          { id: "menu", label: account.businessType === "PHARMACY" ? "الأدوية" : "الأصناف", icon: "items" },
          { id: "sell", label: "بيع", icon: "sell", isFab: true },
          { id: "invoices", label: "الفواتير", icon: "invoices" },
          { id: "more", label: "المزيد", icon: "more" },
        ];

  return (
    <>
      {!splashDone && <AnimatedSplash onDone={() => setSplashDone(true)} />}
      <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
        <header
          className="ck-header"
          style={
            isHomeHero
              ? undefined
              : {
                  paddingBlockStart: "calc(var(--ck-safe-top) + 14px)",
                  paddingBlockEnd: "18px",
                  borderEndStartRadius: 18,
                  borderEndEndRadius: 18,
                }
          }
        >
          <div className="ck-container">
            <div className="ck-header__top">
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                {tab !== "home" && (
                  <button
                    type="button"
                    onClick={() => setTab("home")}
                    aria-label="رجوع"
                    className="ck-header__icon-btn"
                    style={{ flexShrink: 0 }}
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M9 18l6-6-6-6" />
                    </svg>
                  </button>
                )}
                <div style={{ width: 40, height: 40, borderRadius: 12, overflow: "hidden", flexShrink: 0 }}>
                  <img src="./logo.png" alt="كاشير" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                <div className="ck-header__shop">
                  <h1 className="ck-header__title ck-truncate" style={isHomeHero ? undefined : { fontSize: 19 }}>{pageTitle}</h1>
                  <p className="ck-header__subtitle ck-truncate">{account.shopName} · {biz.shortLabel}</p>
                </div>
              </div>
              <UserAccountMenu
                account={account}
                businessLabel={biz.shortLabel}
                authToken={db.authToken}
                onUpdateAccount={(patch) =>
                  updateDb((prev) => ({
                    ...prev,
                    accounts: prev.accounts.map((a) => (a.id === accId ? { ...a, ...patch } : a)),
                  }))
                }
                onLogout={() => {
                  setAuthNotice(null);
                  setMoreNotice(null);
                  updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
                }}
              />
            </div>

            {isHomeHero && (
              <>
                <div className="ck-hero">
                  <p className="ck-hero__label">مبيعات اليوم</p>
                  <div className="ck-hero__amount">{formatMoney(todaySales, account.currency)}</div>
                </div>
                <div className="ck-stats">
                  <div className="ck-stat">
                    <span className="ck-stat__label">نقدي</span>
                    <span className="ck-stat__value ck-num">{formatMoney(todayCash, account.currency)}</span>
                  </div>
                  <div className="ck-stat">
                    <span className="ck-stat__label">إلكتروني</span>
                    <span className="ck-stat__value ck-num">{formatMoney(todayDigital, account.currency)}</span>
                  </div>
                  <div className="ck-stat ck-stat--profit">
                    <span className="ck-stat__label">صافي الربح</span>
                    <span className="ck-stat__value ck-num">{formatMoney(todayProfit, account.currency)}</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        <main
          className="ck-container"
          style={{
            flex: 1,
            paddingTop: 16,
            paddingBottom: "calc(var(--ck-nav-height) + var(--ck-safe-bottom) + 28px)",
          }}
        >
          {account.isTrial && subStatus.state === "ACTIVE" && (
            <div
              style={{
                marginBottom: 12,
                padding: "10px 14px",
                borderRadius: 14,
                background: "linear-gradient(90deg, #f59e0b, #ea580c)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 800,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>حساب تجريبي · الشهر المجاني</span>
              <span>متبقي {subStatus.daysRemaining} يوم</span>
            </div>
          )}
          {subStatus.state === "EXPIRING_SOON" && (
            <div
              style={{
                marginBottom: 12,
                padding: "10px 14px",
                borderRadius: 14,
                background: "linear-gradient(90deg, #f59e0b, #ea580c)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 800,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>تنبيه: ينتهي اشتراكك خلال {subStatus.daysRemaining} أيام</span>
              <button
                type="button"
                onClick={() => setShowSubModal(true)}
                style={{ border: 0, borderRadius: 10, padding: "5px 10px", background: "#fff", color: "#ea580c", fontWeight: 900, fontSize: 11, cursor: "pointer" }}
              >
                تجديد
              </button>
            </div>
          )}

          {subStatus.state === "GRACE_PERIOD" && (
            <div
              style={{
                marginBottom: 12,
                padding: "10px 14px",
                borderRadius: 14,
                background: "#dc2626",
                color: "#fff",
                fontSize: 12,
                fontWeight: 800,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>فترة السماح (متبقي {subStatus.graceDaysLeft} أيام) · جدد لتجنب القراءة فقط</span>
              <button
                type="button"
                onClick={() => setShowSubModal(true)}
                style={{ border: 0, borderRadius: 10, padding: "5px 10px", background: "#fff", color: "#dc2626", fontWeight: 900, fontSize: 11, cursor: "pointer" }}
              >
                تجديد الآن
              </button>
            </div>
          )}

          {(subStatus.state === "READ_ONLY" || subStatus.state === "SUSPENDED") && (
            <div
              style={{
                marginBottom: 12,
                padding: "12px 14px",
                borderRadius: 14,
                background: "#7f1d1d",
                color: "#fff",
                fontSize: 12,
                fontWeight: 800,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>وضع القراءة فقط: الفواتير الجديدة متوقفة، ويمكنك عرض التقارير والديون والتجديد.</span>
              <button
                type="button"
                onClick={() => setShowSubModal(true)}
                style={{ border: 0, borderRadius: 10, padding: "6px 12px", background: "#fff", color: "#7f1d1d", fontWeight: 900, fontSize: 11, cursor: "pointer", flexShrink: 0 }}
              >
                تفعيل الاشتراك
              </button>
            </div>
          )}
          {tab === "home" && isRestaurant && (
            <TablesView
              tables={accTables}
              categories={accCategories}
              products={accProducts}
              debtors={accDebtors}
              currency={account.currency}
              onAddTable={(name) =>
                updateDb((prev) => ({
                  ...prev,
                  tables: [...prev.tables, { id: newId(), accountId: accId, name, status: "AVAILABLE", items: [] }],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "TABLE_CREATE", payload: { name } },
                  ],
                }))
              }
              onDeleteTable={(tid) =>
                updateDb((prev) => {
                  const target = prev.tables.find((t) => t.id === tid);
                  return {
                    ...prev,
                    tables: prev.tables.filter((t) => t.id !== tid),
                    pendingSync: target
                      ? [...(prev.pendingSync ?? []), { id: newId(), accountId: accId, kind: "TABLE_DELETE", payload: { name: target.name } }]
                      : prev.pendingSync,
                  };
                })
              }
              onUpdateTableItems={(tid, items) =>
                updateDb((prev) => ({
                  ...prev,
                  tables: prev.tables.map((t) =>
                    t.id === tid ? { ...t, items, status: items.length === 0 ? "AVAILABLE" : "OCCUPIED" } : t,
                  ),
                }))
              }
              onSetTableStatus={(tid, status) =>
                updateDb((prev) => ({
                  ...prev,
                  tables: prev.tables.map((t) => (t.id === tid ? { ...t, status } : t)),
                }))
              }
              onPayTable={(tid, method, provider, debtorId) => {
                const table = accTables.find((t) => t.id === tid);
                if (!table || table.items.length === 0) return;
                recordSale({
                  items: table.items.map((it) => {
                    const p = accProducts.find((pr) => pr.id === it.productId);
                    return {
                      productId: it.productId,
                      name: it.name,
                      qty: it.qty,
                      unitPriceCents: it.unitPriceCents,
                      unitCostCents: p?.costCents ?? 0,
                    };
                  }),
                  method,
                  provider,
                  debtorId,
                  label: table.name,
                });
                updateDb((prev) => ({
                  ...prev,
                  tables: prev.tables.map((t) => (t.id === tid ? { ...t, items: [], status: "AVAILABLE" } : t)),
                }));
              }}
            />
          )}

          {tab === "home" && isLedgerOnly && (
            <DebtChargingView
              mode={account.businessType as "DEBT_BOOK" | "CHARGING_POINT"}
              debtors={accDebtors}
              entries={accEntries}
              tickets={accTickets}
              invoices={accInvoices}
              currency={account.currency}
              onAddDebtor={(name, phone) => {
                const clean = name.trim().replace(/\s+/g, " ");
                if (clean.length < 2) return "اكتب الاسم (حرفين فأكثر)";
                if (accDebtors.some((d) => d.name === clean)) return "هذا الاسم موجود مسبقاً";
                const now = new Date().toISOString();
                updateDb((prev) => ({
                  ...prev,
                  debtors: [
                    { id: newId(), accountId: accId, name: clean, phone: phone?.trim() || undefined, balanceCents: 0, createdAt: now, updatedAt: now },
                    ...prev.debtors,
                  ],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "DEBTOR_CREATE", payload: { name: clean, phone: phone?.trim() || undefined } },
                  ],
                }));
                return null;
              }}
              onAddDebt={(debtorId, amountCents, note) =>
                recordSale({
                  items: [{ productId: null, name: note || "تسجيل دين", qty: 1, unitPriceCents: amountCents, unitCostCents: 0 }],
                  method: "DEBT",
                  debtorId,
                })
              }
              onPayDebtor={(debtorId, amountCents, method, provider, note) => {
                updateDb((prev) => {
                  const d = prev.debtors.find((x) => x.id === debtorId);
                  if (!d) return prev;
                  const now = new Date().toISOString();
                  const invId = newId();
                  const num = getNextInvoiceNumber(prev, accId);
                  const lbl = note || (method === "DIGITAL" ? "سداد إلكتروني" : "سداد نقدي");
                  return {
                    ...prev,
                    debtors: prev.debtors.map((x) =>
                      x.id === debtorId ? { ...x, balanceCents: x.balanceCents + amountCents, updatedAt: now } : x,
                    ),
                    invoices: [
                      {
                        id: invId,
                        accountId: accId,
                        number: num,
                        tableName: `سداد - ${d.name}`,
                        totalCents: amountCents,
                        cogsCents: 0,
                        method,
                        provider,
                        customerPhone: d.phone,
                        status: "PAID",
                        items: [{ name: lbl, qty: 1, unitPriceCents: amountCents, unitCostCents: 0 }],
                        createdAt: now,
                      },
                      ...prev.invoices,
                    ],
                    debtEntries: [
                      {
                        id: newId(),
                        accountId: accId,
                        debtorId,
                        invoiceId: invId,
                        amountCents,
                        method,
                        provider,
                        note: lbl,
                        createdAt: now,
                      },
                      ...prev.debtEntries,
                    ],
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      {
                        id: newId(),
                        accountId: accId,
                        kind: "DEBT_PAY",
                        payload: {
                          clientUuid: invId,
                          debtorName: d.name,
                          amountCents,
                          method,
                          provider,
                          note: lbl,
                        },
                      },
                    ],
                  };
                });
              }}
              onQuickSale={(input) => recordSale(input)}
              onStartCharging={(items, note) => {
                const totalCents = items.reduce((s, it) => s + it.qty * it.unitPriceCents, 0);
                updateDb((prev) => ({
                  ...prev,
                  chargingTickets: [
                    { id: newId(), accountId: accId, customerNote: note, items, totalCents, createdAt: new Date().toISOString() },
                    ...prev.chargingTickets,
                  ],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "CHARGING_START", payload: { customerNote: note, totalCents, items } },
                  ],
                }));
              }}
              onCompleteCharging={(ticketId, method, provider, debtorId) => {
                const tk = accTickets.find((t) => t.id === ticketId);
                if (!tk) return;
                recordSale({
                  items: tk.items.map((it) => ({ productId: null, name: it.name, qty: it.qty, unitPriceCents: it.unitPriceCents, unitCostCents: 0 })),
                  method,
                  provider,
                  debtorId,
                  label: "شحن جديد",
                });
                updateDb((prev) => ({
                  ...prev,
                  chargingTickets: prev.chargingTickets.filter((t) => t.id !== ticketId),
                }));
              }}
              onCancelCharging={(ticketId) =>
                updateDb((prev) => ({
                  ...prev,
                  chargingTickets: prev.chargingTickets.filter((t) => t.id !== ticketId),
                }))
              }
            />
          )}

          {tab === "home" && !isRestaurant && !isLedgerOnly && (
            <div className="ck-stack">
              <section>
                <div className="ck-section-head">
                  <h2 className="ck-section-title">إجراءات سريعة</h2>
                </div>
                <div className="ck-quick-actions">
                  <button type="button" onClick={() => setTab("sell")} className="ck-tile ck-tile--sale">
                    <span className="ck-tile__icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </span>
                    <span className="ck-tile__title">{account.businessType === "PHARMACY" ? "صرف وبيع" : "بيع سريع"}</span>
                    <span className="ck-tile__hint">فاتورة فورية</span>
                  </button>

                  <button type="button" onClick={() => setTab("purchases")} className="ck-tile ck-tile--purchase">
                    <span className="ck-tile__icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="9" cy="20" r="1.5" />
                        <circle cx="18" cy="20" r="1.5" />
                        <path d="M3 4h2l2.4 11h11l2-8H6.5" />
                      </svg>
                    </span>
                    <span className="ck-tile__title">المشتريات</span>
                    <span className="ck-tile__hint">موردين ومصاريف</span>
                  </button>

                  <button type="button" onClick={() => setTab("debts")} className="ck-tile ck-tile--menu">
                    <span className="ck-tile__icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                        <path d="M9 8h6M9 12h4" />
                      </svg>
                    </span>
                    <span className="ck-tile__title">دفتر الديون</span>
                    <span className="ck-tile__hint">{formatMoney(totalDebtDue, account.currency)}</span>
                  </button>

                  <button type="button" onClick={() => setTab("invoices")} className="ck-tile ck-tile--debts">
                    <span className="ck-tile__icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
                        <path d="M9 8h6M9 12h6" />
                      </svg>
                    </span>
                    <span className="ck-tile__title">الفواتير</span>
                    <span className="ck-tile__hint">{accInvoices.length} فاتورة</span>
                  </button>
                </div>
              </section>

              <section>
                <div className="ck-section-head">
                  <h2 className="ck-section-title">الفواتير</h2>
                  <button type="button" onClick={() => setTab("invoices")} className="ck-section-link" style={{ border: 0, background: "none" }}>
                    الفواتير ‹
                  </button>
                </div>
                {accInvoices.length === 0 ? (
                  <div className="ck-card" style={{ textAlign: "center", fontSize: 13, color: "var(--ck-text-muted)" }}>
                    لا توجد فواتير بعد
                  </div>
                ) : (
                  <div className="ck-stack ck-stack-sm">
                    {accInvoices.slice(0, 5).map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => setTab("invoices")}
                        className="ck-card ck-card--interactive"
                        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", textAlign: "start" }}
                      >
                        <div>
                          <b style={{ fontSize: 13 }}>#{inv.number} · {inv.tableName}</b>
                          <div style={{ fontSize: 11, color: "var(--ck-text-muted)" }}>
                            {inv.method === "CASH" ? "نقدي" : inv.method === "DIGITAL" ? "إلكتروني" : "دين"}
                          </div>
                        </div>
                        <b className="ck-num" style={{ fontSize: 14, color: "var(--ck-emerald-700)" }}>
                          {formatMoney(inv.totalCents, account.currency)}
                        </b>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === "debts" && !isLedgerOnly && (
            <DebtChargingView
              mode="DEBT_BOOK"
              debtors={accDebtors}
              entries={accEntries}
              tickets={accTickets}
              invoices={accInvoices}
              currency={account.currency}
              onAddDebtor={(name, phone) => {
                const clean = name.trim().replace(/\s+/g, " ");
                if (clean.length < 2) return "اكتب الاسم (حرفين فأكثر)";
                if (accDebtors.some((d) => d.name === clean)) return "هذا الاسم موجود مسبقاً";
                const now = new Date().toISOString();
                updateDb((prev) => ({
                  ...prev,
                  debtors: [
                    { id: newId(), accountId: accId, name: clean, phone: phone?.trim() || undefined, balanceCents: 0, createdAt: now, updatedAt: now },
                    ...prev.debtors,
                  ],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "DEBTOR_CREATE", payload: { name: clean, phone: phone?.trim() || undefined } },
                  ],
                }));
                return null;
              }}
              onAddDebt={(debtorId, amountCents, note) =>
                recordSale({
                  items: [{ productId: null, name: note || "تسجيل دين", qty: 1, unitPriceCents: amountCents, unitCostCents: 0 }],
                  method: "DEBT",
                  debtorId,
                })
              }
              onPayDebtor={(debtorId, amountCents, method, provider, note) => {
                updateDb((prev) => {
                  const d = prev.debtors.find((x) => x.id === debtorId);
                  if (!d) return prev;
                  const now = new Date().toISOString();
                  const invId = newId();
                  const num = getNextInvoiceNumber(prev, accId);
                  const lbl = note || (method === "DIGITAL" ? "سداد إلكتروني" : "سداد نقدي");
                  return {
                    ...prev,
                    debtors: prev.debtors.map((x) =>
                      x.id === debtorId ? { ...x, balanceCents: x.balanceCents + amountCents, updatedAt: now } : x,
                    ),
                    invoices: [
                      {
                        id: invId,
                        accountId: accId,
                        number: num,
                        tableName: `سداد - ${d.name}`,
                        totalCents: amountCents,
                        cogsCents: 0,
                        method,
                        provider,
                        customerPhone: d.phone,
                        status: "PAID",
                        items: [{ name: lbl, qty: 1, unitPriceCents: amountCents, unitCostCents: 0 }],
                        createdAt: now,
                      },
                      ...prev.invoices,
                    ],
                    debtEntries: [
                      {
                        id: newId(),
                        accountId: accId,
                        debtorId,
                        invoiceId: invId,
                        amountCents,
                        method,
                        provider,
                        note: lbl,
                        createdAt: now,
                      },
                      ...prev.debtEntries,
                    ],
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      {
                        id: newId(),
                        accountId: accId,
                        kind: "DEBT_PAY",
                        payload: {
                          clientUuid: invId,
                          debtorName: d.name,
                          amountCents,
                          method,
                          provider,
                          note: lbl,
                        },
                      },
                    ],
                  };
                });
              }}
              onQuickSale={(input) => recordSale(input)}
              onStartCharging={() => {}}
              onCompleteCharging={() => {}}
              onCancelCharging={() => {}}
            />
          )}

          {tab === "sell" && (
            <SellView
              businessType={account.businessType}
              categories={accCategories}
              products={accProducts}
              debtors={accDebtors}
              currency={account.currency}
              onCompleteSale={recordSale}
            />
          )}

          {tab === "menu" && (
            <MenuView
              businessType={account.businessType}
              categories={accCategories}
              products={accProducts}
              currency={account.currency}
              onAddCategory={(name) => {
                const id = newId();
                updateDb((prev) => ({
                  ...prev,
                  categories: [...prev.categories, { id, accountId: accId, name }],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "CATEGORY_CREATE", payload: { id, name } },
                  ],
                }));
                return id;
              }}
              onUpdateCategory={(id, name) =>
                updateDb((prev) => {
                  const target = prev.categories.find((c) => c.id === id);
                  return {
                    ...prev,
                    categories: prev.categories.map((c) => (c.id === id ? { ...c, name } : c)),
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      {
                        id: newId(),
                        accountId: accId,
                        kind: "CATEGORY_UPDATE",
                        payload: { previousName: target?.name ?? name, name },
                      },
                    ],
                  };
                })
              }
              onDeleteCategory={(id) =>
                updateDb((prev) => {
                  const target = prev.categories.find((c) => c.id === id);
                  return {
                    ...prev,
                    categories: prev.categories.filter((c) => c.id !== id),
                    pendingSync: target
                      ? [
                          ...(prev.pendingSync ?? []),
                          { id: newId(), accountId: accId, kind: "CATEGORY_DELETE", payload: { name: target.name } },
                        ]
                      : prev.pendingSync,
                  };
                })
              }
              onAddProduct={(input) =>
                updateDb((prev) => {
                  const cat = prev.categories.find((c) => c.id === input.categoryId);
                  return {
                    ...prev,
                    products: [...prev.products, { ...input, id: newId(), accountId: accId }],
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      {
                        id: newId(),
                        accountId: accId,
                        kind: "PRODUCT_CREATE",
                        payload: { ...input, categoryName: cat?.name },
                      },
                    ],
                  };
                })
              }
              onUpdateProduct={(id, input) =>
                updateDb((prev) => {
                  const target = prev.products.find((p) => p.id === id);
                  const cat = prev.categories.find((c) => c.id === input.categoryId);
                  return {
                    ...prev,
                    products: prev.products.map((p) => (p.id === id ? { ...input, id, accountId: accId } : p)),
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      {
                        id: newId(),
                        accountId: accId,
                        kind: "PRODUCT_UPDATE",
                        payload: {
                          previousName: target?.name ?? input.name,
                          name: input.name,
                          categoryName: cat?.name,
                          unit: input.unit,
                          priceCents: input.priceCents,
                          costCents: input.costCents,
                          barcode: input.barcode ?? null,
                          stripsPerBox: input.stripsPerBox ?? 1,
                          available: input.available,
                        },
                      },
                    ],
                  };
                })
              }
              onDeleteProduct={(id) =>
                updateDb((prev) => {
                  const target = prev.products.find((p) => p.id === id);
                  return {
                    ...prev,
                    products: prev.products.filter((p) => p.id !== id),
                    pendingSync: target
                      ? [...(prev.pendingSync ?? []), { id: newId(), accountId: accId, kind: "PRODUCT_DELETE", payload: { name: target.name } }]
                      : prev.pendingSync,
                  };
                })
              }
            />
          )}

          {tab === "invoices" && (
            <InvoicesView
              businessType={account.businessType}
              shopName={account.shopName}
              invoices={accInvoices}
              expenses={accExpenses}
              purchases={accPurchases}
              currency={account.currency}
              onAddExpense={(title, amountCents) =>
                updateDb((prev) => ({
                  ...prev,
                  expenses: [{ id: newId(), accountId: accId, title, amountCents, spentAt: new Date().toISOString() }, ...prev.expenses],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "EXPENSE", payload: { title, amountCents } },
                  ],
                }))
              }
            />
          )}

          {tab === "purchases" && (
            <PurchasesView
              purchases={accPurchases}
              expenses={accExpenses}
              currency={account.currency}
              onAddPurchase={(input) =>
                updateDb((prev) => ({
                  ...prev,
                  purchases: [{ id: newId(), accountId: accId, ...input, purchasedAt: new Date().toISOString() }, ...prev.purchases],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "PURCHASE", payload: input },
                  ],
                }))
              }
              onAddExpense={(title, amountCents) =>
                updateDb((prev) => ({
                  ...prev,
                  expenses: [{ id: newId(), accountId: accId, title, amountCents, spentAt: new Date().toISOString() }, ...prev.expenses],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "EXPENSE", payload: { title, amountCents } },
                  ],
                }))
              }
            />
          )}

          {tab === "more" && (
            <MoreView
              account={account}
              pendingSyncCount={(db.pendingSync ?? []).filter((q) => !q.accountId || q.accountId === accId).length}
              statusNotice={moreNotice}
              onClearNotice={() => setMoreNotice(null)}
              onSwitchAccount={() => {
                setAuthNotice(null);
                setMoreNotice(null);
                updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
              }}
              onOpenPurchases={isLedgerOnly ? undefined : () => setTab("purchases")}
              onOpenDebts={isLedgerOnly ? undefined : () => setTab("debts")}
              onOpenSubscription={() => setShowSubModal(true)}
              onExportBackup={async () => {
                const filename = `cashier-${account.username || accId.slice(0, 6)}-${todayYmd()}.json`;
                const backupPayload: AccountBackupPayload = {
                  version: 2,
                  exportedAt: new Date().toISOString(),
                  exportedByAccountId: accId,
                  exportedByUsername: account.username,
                  account,
                  categories: accCategories,
                  products: accProducts,
                  tables: accTables,
                  invoices: accInvoices,
                  debtors: accDebtors,
                  debtEntries: accEntries,
                  chargingTickets: accTickets,
                  expenses: accExpenses,
                  purchases: accPurchases,
                };
                const content = JSON.stringify(backupPayload, null, 2);
                const wk = (window as unknown as {
                  webkit?: { messageHandlers?: { cashierShare?: { postMessage: (msg: unknown) => void } } };
                }).webkit;
                if (wk?.messageHandlers?.cashierShare) {
                  wk.messageHandlers.cashierShare.postMessage({ filename, content });
                  setMoreNotice({ type: "success", text: "تم تجهيز النسخة الاحتياطية الخاصة بحسابك للمشاركة والحفظ." });
                  return;
                }
                try {
                  const file = new File([content], filename, { type: "application/json" });
                  if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
                    await navigator.share({ files: [file], title: "نسخة احتياطية - كاشير" });
                    setMoreNotice({ type: "success", text: "تم تصدير النسخة الاحتياطية الخاصة بحسابك بنجاح." });
                    return;
                  }
                } catch {
                  // user cancelled or unsupported
                }
                try {
                  await navigator.clipboard?.writeText(content);
                  setMoreNotice({ type: "success", text: "تم نسخ النسخة الاحتياطية بنجاح! يمكنك حفظها في الملاحظات أو إرسالها عبر واتساب." });
                } catch {
                  setMoreNotice({ type: "success", text: "بيانات حسابك محفوظة تلقائياً على الجهاز وفي السيرفر." });
                }
              }}
              onImportBackup={(rawJson) => {
                try {
                  const parsed = JSON.parse(rawJson) as Partial<AccountBackupPayload & LocalDB>;
                  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.invoices)) {
                    setMoreNotice({ type: "error", text: "ملف النسخة الاحتياطية غير صالح." });
                    return;
                  }
                  if (parsed.exportedByAccountId && parsed.exportedByAccountId !== accId) {
                    setMoreNotice({
                      type: "error",
                      text: "هذه النسخة الاحتياطية تخص حساباً آخر! لا يمكن استيرادها هنا للحفاظ على عدم خلط الحسابات.",
                    });
                    return;
                  }
                  const remap = <T extends { accountId?: string }>(arr: T[] | undefined) =>
                    Array.isArray(arr) ? arr.map((item) => ({ ...item, accountId: accId })) : [];
                  updateDb((prev) => ({
                    ...prev,
                    categories: [...prev.categories.filter((x) => x.accountId !== accId), ...remap(parsed.categories)],
                    products: [...prev.products.filter((x) => x.accountId !== accId), ...remap(parsed.products)],
                    tables: [...prev.tables.filter((x) => x.accountId !== accId), ...remap(parsed.tables)],
                    invoices: [...prev.invoices.filter((x) => x.accountId !== accId), ...remap(parsed.invoices)],
                    debtors: [...prev.debtors.filter((x) => x.accountId !== accId), ...remap(parsed.debtors)],
                    debtEntries: [...prev.debtEntries.filter((x) => x.accountId !== accId), ...remap(parsed.debtEntries)],
                    chargingTickets: [...prev.chargingTickets.filter((x) => x.accountId !== accId), ...remap(parsed.chargingTickets)],
                    expenses: [...prev.expenses.filter((x) => x.accountId !== accId), ...remap(parsed.expenses)],
                    purchases: [...prev.purchases.filter((x) => x.accountId !== accId), ...remap(parsed.purchases)],
                  }));
                  setMoreNotice({ type: "success", text: "تم استرجاع معلوماتك بنجاح!" });
                } catch {
                  setMoreNotice({ type: "error", text: "تعذر قراءة ملف النسخة الاحتياطية. تأكد أنه ملف JSON صحيح." });
                }
              }}
            />
          )}
        </main>

        {showSubModal && db.authToken && (
          <SubscriptionModal
            authToken={db.authToken}
            account={account}
            title="تجديد الاشتراك"
            onClose={() => setShowSubModal(false)}
            onActivated={(updatedAcc) => {
              updateDb((prev) => ({
                ...prev,
                accounts: prev.accounts.map((a) => (a.id === accId ? { ...a, ...updatedAcc } : a)),
              }));
              setShowSubModal(false);
            }}
          />
        )}

        <nav
          className="ck-bottom-nav"
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            e.currentTarget.style.setProperty("--mx", `${((e.clientX - rect.left) / rect.width) * 100}%`);
            e.currentTarget.style.setProperty("--my", `${((e.clientY - rect.top) / rect.height) * 100}%`);
          }}
        >
          <div
            ref={navInnerRef}
            className="ck-bottom-nav__inner"
            style={
              navItems.some((it) => it.isFab)
                ? undefined
                : { gridTemplateColumns: `repeat(${navItems.length}, 1fr)` }
            }
          >
            <div className="ck-nav-spotlight" aria-hidden="true" />
            <div ref={navPillRef} className="ck-nav-pill" aria-hidden="true" />
            {navItems.map((it) => {
              const active = tab === it.id;
              const navColor =
                it.id === "home"
                  ? "#0b888f"
                  : it.id === "menu"
                    ? "#04c297"
                    : it.id === "invoices"
                      ? "#f59e0b"
                      : "#a855f7";
              if (it.isFab) {
                return (
                  <div key={it.id} className="ck-nav-fab-slot">
                    <button
                      type="button"
                      onClick={() => setTab(it.id)}
                      className="ck-nav-fab"
                      aria-current={active ? "page" : undefined}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {renderNavSvg(it.icon)}
                      </svg>
                      <span>{it.label}</span>
                    </button>
                  </div>
                );
              }
              return (
                <button
                  key={it.id}
                  type="button"
                  data-color={navColor}
                  style={{ "--nc": navColor } as React.CSSProperties}
                  onClick={() => setTab(it.id)}
                  className={`ck-nav-item ${active ? "is-active" : ""}`}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {renderNavSvg(it.icon)}
                  </svg>
                  <span>{it.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </>
  );
}
