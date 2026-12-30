"use client";

import { useEffect, useMemo, useState } from "react";
import { BUSINESS_OPTIONS, type BusinessType } from "@/lib/business";
import ConfirmButton from "@/app/menu/ConfirmButton";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import type { Lang } from "@/lib/i18n";
import UserForm from "./UserForm";
import { AddMemberForm, MemberRoleForm } from "./MemberForms";
import MarketersSection, { type BranchOption, type MarketerRow } from "./MarketersSection";
import {
  approvePaymentRequest,
  deleteSubscriber,
  extendBranchSubscription,
  generateActivationCode,
  rejectPaymentRequest,
  revokeUserSessions,
  setUserActive,
  updateSubscriber,
} from "./actions";

export type AdminMemberView = {
  id: string;
  name: string;
  username: string;
  role: "ADMIN" | "WAITER";
  active: boolean;
  maxDevices: number;
  onlineDevices: number;
};

export type AdminShopView = {
  branchId: string;
  branchName: string;
  businessType: BusinessType;
  businessLabel: string;
  currency: string;
  isTrial: boolean;
  trialExpiresAtLabel: string | null;
  trialDaysLeft: number | null;
  subscriptionPlan: string;
  subscriptionEndLabel: string | null;
  mainUserId: string;
  mainName: string;
  mainUsername: string;
  mainActive: boolean;
  mainMaxDevices: number;
  mainActiveDevices: number;
  mainLogsCount: number;
  createdAtMs: number;
  daysJoined: number;
  lastUsedLabel: string | null;
  invoiceCount: number;
  canBeSeller: boolean;
  members: AdminMemberView[];
};

export type AdminReceiptView = {
  id: string;
  branchId: string | null;
  displayName: string;
  plan: string;
  billingCycle: string;
  paymentMethod: string;
  amountCents: number;
  receiptImageUrl: string;
  note: string | null;
  status: string;
  createdAtLabel: string;
};

export type AdminCodeView = {
  id: string;
  code: string;
  plan: string;
  durationDays: number;
  usedAt: string | null;
  usedByName: string | null;
};

type AdminSection = "real" | "trial" | "receipts" | "marketers" | "add" | "codes";

const field = "min-h-10 rounded-xl border border-[var(--ck-border)] bg-white px-3 text-xs";

function methodLabel(m: string) {
  return m === "PALPAY"
    ? "PalPay محفظتي"
    : m === "JAWWAL_PAY"
      ? "Jawwal Pay"
      : m === "IBURAQ"
        ? "iBuraq"
        : "حساب بنكي";
}

function ShopCard({ shop }: { shop: AdminShopView }) {
  return (
    <div className="ck-card flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-sm text-[var(--ck-text)]">{shop.branchName}</b>
            <span className="ck-badge ck-badge--info">{shop.businessLabel}</span>
            {shop.isTrial && (
              <span className="ck-badge ck-badge--awaiting">
                تجريبي{shop.trialDaysLeft !== null ? ` · متبقي ${shop.trialDaysLeft} يوم` : ""}
              </span>
            )}
            <span className={`ck-badge ${shop.mainActive ? "ck-badge--paid" : "ck-badge--unpaid"}`}>
              {shop.mainActive ? "فعّال" : "موقوف"}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-[var(--ck-text-muted)]">
            {shop.mainName} · <span dir="ltr">{shop.mainUsername}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[var(--ck-text-muted)]">
            <span className="rounded-lg bg-[var(--ck-emerald-50)] px-2 py-0.5">
              المدة: {shop.daysJoined === 0 ? "اليوم" : `${shop.daysJoined} يوم`}
            </span>
            <span className="rounded-lg bg-[var(--ck-emerald-50)] px-2 py-0.5">
              الاستخدام: <b className="ck-num text-[var(--ck-accent)]">{shop.invoiceCount}</b> فاتورة ·{" "}
              <b className="ck-num text-[var(--ck-accent)]">{shop.mainLogsCount}</b> نشاط
            </span>
            <span className="rounded-lg bg-[var(--ck-emerald-50)] px-2 py-0.5">
              آخر نشاط: {shop.lastUsedLabel ? <span dir="ltr">{shop.lastUsedLabel}</span> : "لم يستخدم بعد"}
            </span>
            <span className="rounded-lg bg-[var(--ck-emerald-50)] px-2 py-0.5 text-[var(--ck-accent)]">
              الأجهزة: <b className="ck-num">{shop.mainActiveDevices}</b> / <b className="ck-num">{shop.mainMaxDevices}</b>
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <form action={setUserActive}>
            <input type="hidden" name="id" value={shop.mainUserId} />
            <input type="hidden" name="active" value={shop.mainActive ? "0" : "1"} />
            <input type="hidden" name="wholeShop" value="1" />
            <button
              className={`min-h-9 rounded-xl border px-3 text-xs font-bold ${
                shop.mainActive
                  ? "border-[#ffc7ad] bg-[#fff0ea] text-[#c95224]"
                  : "border-[#a9e5d7] bg-[#e8faf5] text-[#0b888f]"
              }`}
            >
              {shop.mainActive ? "إيقاف" : "تفعيل"}
            </button>
          </form>
          <form action={deleteSubscriber}>
            <input type="hidden" name="id" value={shop.mainUserId} />
            <input type="hidden" name="wholeShop" value="1" />
            <ConfirmButton
              message={`هل أنت متأكد من حذف محل «${shop.branchName}» وكل حساباته (${shop.members.length}) نهائياً؟`}
              className="min-h-9 rounded-xl border border-[#f5c6cf] bg-[#fde8ec] px-3 text-xs font-bold text-[#c0334d]"
            >
              حذف
            </ConfirmButton>
          </form>
        </div>
      </div>

      <form action={updateSubscriber} className="flex flex-wrap gap-2 border-t border-[var(--ck-border)] pt-2.5">
        <input type="hidden" name="id" value={shop.mainUserId} />
        <input
          name="shopName"
          defaultValue={shop.branchName}
          required
          aria-label="اسم المحل"
          className={`${field} min-w-0 flex-1`}
        />
        <select name="businessType" defaultValue={shop.businessType} aria-label="نوع الخدمة" className={field}>
          {BUSINESS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
        <select name="currency" defaultValue={shop.currency} aria-label="العملة" className={field}>
          <option value="ILS">₪ شيكل</option>
          <option value="EUR">€ يورو</option>
        </select>
        <button className="min-h-10 rounded-xl bg-[#0b888f] px-3 text-xs font-bold text-white">
          حفظ الخدمة
        </button>
      </form>

      <form action={extendBranchSubscription} className="flex flex-wrap items-center gap-2 border-t border-[var(--ck-border)]/60 pt-2">
        <input type="hidden" name="branchId" value={shop.branchId} />
        <span className="text-[11px] font-bold text-[var(--ck-text-muted)]">
          الاشتراك: {shop.subscriptionPlan === "TRIAL" ? "تجريبي" : shop.subscriptionPlan === "PRO" ? "متقدمة" : "أساسية"}
          {shop.subscriptionEndLabel ? ` · ينتهي ${shop.subscriptionEndLabel}` : ""}
        </span>
        <select name="plan" defaultValue={shop.subscriptionPlan === "PRO" ? "PRO" : "BASIC"} className="min-h-8 rounded-lg border border-[var(--ck-border)] bg-white px-2 text-[11px]">
          <option value="BASIC">أساسية</option>
          <option value="PRO">متقدمة</option>
        </select>
        <select name="days" defaultValue="30" className="min-h-8 rounded-lg border border-[var(--ck-border)] bg-white px-2 text-[11px]">
          <option value="30">+30 يوم (شهر)</option>
          <option value="365">+365 يوم (سنة)</option>
        </select>
        <button className="min-h-8 rounded-lg bg-[#1c8a5f] px-3 text-[11px] font-bold text-white">
          {shop.isTrial ? "تحويل وتفعيل" : "تجديد الاشتراك"}
        </button>
      </form>

      {shop.mainActiveDevices > 0 && (
        <form action={revokeUserSessions} className="flex justify-end">
          <input type="hidden" name="id" value={shop.mainUserId} />
          <button className="min-h-8 rounded-lg border border-[var(--ck-border)] bg-[var(--ck-emerald-50)] px-3 text-[11px] font-bold text-[var(--ck-text-muted)] hover:text-[#d64545]">
            تسجيل خروج الأجهزة النشطة ({shop.mainActiveDevices})
          </button>
        </form>
      )}

      <details className="rounded-xl border border-[var(--ck-border)] bg-[var(--ck-emerald-50)]/40 px-3 py-2">
        <summary className="cursor-pointer select-none text-xs font-black text-[var(--ck-text)]">
          حسابات المحل ({shop.members.length})
        </summary>
        <div className="mt-2.5 flex flex-col gap-2">
          {shop.members.map((m) => {
            const isMain = m.id === shop.mainUserId;
            return (
              <div key={m.id} className="flex flex-col gap-2 rounded-xl border border-[var(--ck-border)] bg-white/80 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                    <b className="text-[var(--ck-text)]">{m.name}</b>
                    <span dir="ltr" className="text-[var(--ck-text-muted)]">{m.username}</span>
                    <span className="ck-badge ck-badge--info">{m.role === "WAITER" ? "بيّاع فقط" : "مدير وبيّاع"}</span>
                    {!m.active && <span className="ck-badge ck-badge--unpaid">موقوف</span>}
                  </div>
                  {!isMain && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {m.onlineDevices > 0 && (
                        <form action={revokeUserSessions}>
                          <input type="hidden" name="id" value={m.id} />
                          <button className="min-h-8 rounded-lg border border-[var(--ck-border)] px-2.5 text-[11px] font-bold text-[var(--ck-text-muted)]">
                            تسجيل خروج ({m.onlineDevices})
                          </button>
                        </form>
                      )}
                      <form action={setUserActive}>
                        <input type="hidden" name="id" value={m.id} />
                        <input type="hidden" name="active" value={m.active ? "0" : "1"} />
                        <button
                          className={`min-h-8 rounded-lg border px-2.5 text-[11px] font-bold ${
                            m.active
                              ? "border-[#ffc7ad] bg-[#fff0ea] text-[#c95224]"
                              : "border-[#a9e5d7] bg-[#e8faf5] text-[#0b888f]"
                          }`}
                        >
                          {m.active ? "إيقاف" : "تفعيل"}
                        </button>
                      </form>
                      <form action={deleteSubscriber}>
                        <input type="hidden" name="id" value={m.id} />
                        <ConfirmButton
                          message={`حذف حساب «${m.name}» (${m.username})؟ فواتيره القديمة بتضل محفوظة.`}
                          className="min-h-8 rounded-lg border border-[#f5c6cf] bg-[#fde8ec] px-2.5 text-[11px] font-bold text-[#c0334d]"
                        >
                          حذف
                        </ConfirmButton>
                      </form>
                    </div>
                  )}
                </div>
                <MemberRoleForm id={m.id} role={m.role} maxDevices={m.maxDevices} canBeSeller={shop.canBeSeller} />
              </div>
            );
          })}
          <AddMemberForm branchId={shop.branchId} canBeSeller={shop.canBeSeller} />
        </div>
      </details>
    </div>
  );
}

export default function AdminDashboardClient({
  lang,
  realShops,
  trialShops,
  pendingReceipts,
  reviewedReceipts,
  codes,
  marketers,
  branchOptions,
}: {
  lang: Lang;
  realShops: AdminShopView[];
  trialShops: AdminShopView[];
  pendingReceipts: AdminReceiptView[];
  reviewedReceipts: AdminReceiptView[];
  codes: AdminCodeView[];
  marketers: MarketerRow[];
  branchOptions: BranchOption[];
}) {
  const [section, setSection] = useState<AdminSection>("real");
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Search, filter & sort for subscribers
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "STOPPED">("ALL");
  const [sortBy, setSortBy] = useState<"NEWEST" | "OLDEST" | "NAME" | "INVOICES">("NEWEST");

  // Pending receipts: shuffled randomly on client mount & collapsed by default
  const [shuffledIds, setShuffledIds] = useState<string[]>([]);
  const [openReceiptId, setOpenReceiptId] = useState<string | null>(null);

  useEffect(() => {
    const ids = pendingReceipts.map((r) => r.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    const id = window.setTimeout(() => setShuffledIds(ids), 0);
    return () => window.clearTimeout(id);
  }, [pendingReceipts]);

  // Keep top bar bell badge count & dropdown items synced
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("cashier:pending-receipts", {
        detail: {
          count: pendingReceipts.length,
          items: pendingReceipts.map((r) => ({
            id: r.id,
            displayName: r.displayName,
            plan: r.plan,
            billingCycle: r.billingCycle,
            amountCents: r.amountCents,
            createdAtLabel: r.createdAtLabel,
          })),
        },
      }),
    );
  }, [pendingReceipts]);

  // Listen to header Bell & More Drawer triggers
  useEffect(() => {
    const onDrawer = (e: Event) => {
      const open = (e as CustomEvent<{ open?: boolean }>).detail?.open;
      setDrawerOpen(open !== undefined ? open : (v) => !v);
    };
    const onTab = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: AdminSection; receiptId?: string }>).detail;
      if (detail?.tab) {
        setSection(detail.tab);
        setDrawerOpen(false);
        if (detail.receiptId) setOpenReceiptId(detail.receiptId);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    };
    window.addEventListener("cashier:admin-drawer", onDrawer);
    window.addEventListener("cashier:admin-tab", onTab);
    return () => {
      window.removeEventListener("cashier:admin-drawer", onDrawer);
      window.removeEventListener("cashier:admin-tab", onTab);
    };
  }, []);

  const orderedPending = useMemo(() => {
    if (shuffledIds.length === 0) return pendingReceipts;
    const rank = new Map(shuffledIds.map((id, idx) => [id, idx]));
    return [...pendingReceipts].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
  }, [pendingReceipts, shuffledIds]);

  const filterShops = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (list: AdminShopView[]) => {
      const filtered = list.filter((s) => {
        if (statusFilter === "ACTIVE" && !s.mainActive) return false;
        if (statusFilter === "STOPPED" && s.mainActive) return false;
        if (!q) return true;
        return (
          s.branchName.toLowerCase().includes(q) ||
          s.mainName.toLowerCase().includes(q) ||
          s.mainUsername.toLowerCase().includes(q) ||
          s.businessLabel.toLowerCase().includes(q)
        );
      });
      return [...filtered].sort((a, b) => {
        if (sortBy === "OLDEST") return a.createdAtMs - b.createdAtMs;
        if (sortBy === "NAME") return a.branchName.localeCompare(b.branchName, "ar");
        if (sortBy === "INVOICES") return b.invoiceCount - a.invoiceCount;
        return b.createdAtMs - a.createdAtMs;
      });
    };
  }, [query, statusFilter, sortBy]);

  const visibleReal = useMemo(() => filterShops(realShops), [filterShops, realShops]);
  const visibleTrial = useMemo(() => filterShops(trialShops), [filterShops, trialShops]);

  const activeRealCount = realShops.filter((s) => s.mainActive).length;
  const openSection = (next: AdminSection) => {
    setSection(next);
    setDrawerOpen(false);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Right-side slide-out «المزيد» drawer */}
      <div
        className={`ck-drawer-backdrop ${drawerOpen ? "is-open" : ""}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden={!drawerOpen}
      />
      <aside className={`ck-drawer ${drawerOpen ? "is-open" : ""}`} aria-label="قائمة المزيد">
        <div className="flex items-center justify-between border-b border-[var(--ck-border)] pb-3">
          <div>
            <b className="text-base font-black text-[var(--ck-text)]">المزيد</b>
            <div className="text-[11px] text-[var(--ck-text-muted)]">أدوات وإدارات المدير العام</div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="إغلاق القائمة"
            className="grid size-9 place-items-center rounded-xl border border-[var(--ck-border)] bg-[var(--ck-emerald-50)] text-base font-black text-[var(--ck-text)]"
          >
            ×
          </button>
        </div>

        {/* Group 1: Subscriptions */}
        <div className="flex flex-col gap-1.5">
          <div className="px-1 text-[11px] font-black text-[var(--ck-text-muted)]">الاشتراكات والعملاء</div>
          <button
            type="button"
            onClick={() => openSection("real")}
            className={`flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-bold transition ${
              section === "real" ? "bg-[#0b888f] text-white" : "bg-[var(--ck-emerald-50)]/60 text-[var(--ck-text)]"
            }`}
          >
            <span>المشتركون الحقيقيون</span>
            <span className="ck-num text-xs opacity-85">{realShops.length}</span>
          </button>
          <button
            type="button"
            onClick={() => openSection("trial")}
            className={`flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-bold transition ${
              section === "trial" ? "bg-[#0b888f] text-white" : "bg-[var(--ck-emerald-50)]/60 text-[var(--ck-text)]"
            }`}
          >
            <span>المشتركون التجريبيون</span>
            <span className="ck-num text-xs opacity-85">{trialShops.length}</span>
          </button>
          <button
            type="button"
            onClick={() => openSection("receipts")}
            className={`flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-bold transition ${
              section === "receipts" ? "bg-[#0b888f] text-white" : "bg-[var(--ck-emerald-50)]/60 text-[var(--ck-text)]"
            }`}
          >
            <span>إيصالات الاشتراكات</span>
            {pendingReceipts.length > 0 ? (
              <span className="rounded-full bg-[#f59e0b] px-2 py-0.5 text-[11px] font-black text-white ck-num">
                {pendingReceipts.length} جديد
              </span>
            ) : (
              <span className="ck-num text-xs opacity-70">{reviewedReceipts.length}</span>
            )}
          </button>
        </div>

        {/* Group 2: Team & Growth */}
        <div className="flex flex-col gap-1.5 border-t border-[var(--ck-border)] pt-3">
          <div className="px-1 text-[11px] font-black text-[var(--ck-text-muted)]">الإدارة والمسوقون</div>
          <button
            type="button"
            onClick={() => openSection("marketers")}
            className={`flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-bold transition ${
              section === "marketers" ? "bg-[#0b888f] text-white" : "bg-[var(--ck-emerald-50)]/60 text-[var(--ck-text)]"
            }`}
          >
            <span>إدارة المسوقين الميدانيين</span>
            <span className="ck-num text-xs opacity-85">{marketers.length}</span>
          </button>
          <button
            type="button"
            onClick={() => openSection("add")}
            className={`flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-bold transition ${
              section === "add" ? "bg-[#0b888f] text-white" : "bg-[var(--ck-emerald-50)]/60 text-[var(--ck-text)]"
            }`}
          >
            <span>إضافة مشترك جديد</span>
            <span className="text-base leading-none">+</span>
          </button>
          <button
            type="button"
            onClick={() => openSection("codes")}
            className={`flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-bold transition ${
              section === "codes" ? "bg-[#0b888f] text-white" : "bg-[var(--ck-emerald-50)]/60 text-[var(--ck-text)]"
            }`}
          >
            <span>أكواد التفعيل</span>
            <span className="ck-num text-xs opacity-85">{codes.length}</span>
          </button>
        </div>

        {/* Group 3: Preferences */}
        <div className="mt-auto flex flex-col gap-2 border-t border-[var(--ck-border)] pt-3">
          <div className="px-1 text-[11px] font-black text-[var(--ck-text-muted)]">الإعدادات واللغة</div>
          <div className="flex items-center justify-between rounded-xl bg-[var(--ck-emerald-50)]/60 px-3 py-2">
            <span className="text-xs font-bold text-[var(--ck-text)]">اللغة / Language</span>
            <LanguageSwitcher lang={lang} compact />
          </div>
        </div>
      </aside>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button type="button" onClick={() => setSection("real")} className="ck-card text-center transition active:scale-[0.98]">
          <div className="text-[11px] font-bold text-[var(--ck-text-muted)]">المشتركون الحقيقيون</div>
          <b className="ck-num text-xl text-[#0b888f]">{realShops.length}</b>
          <div className="text-[10px] font-bold text-[#1c8a5f]">{activeRealCount} فعّال</div>
        </button>
        <button type="button" onClick={() => setSection("trial")} className="ck-card text-center transition active:scale-[0.98]">
          <div className="text-[11px] font-bold text-[var(--ck-text-muted)]">التجريبيون</div>
          <b className="ck-num text-xl text-[#ea580c]">{trialShops.length}</b>
          <div className="text-[10px] font-bold text-[var(--ck-text-muted)]">فترة تجريبية</div>
        </button>
        <button type="button" onClick={() => setSection("receipts")} className="ck-card text-center transition active:scale-[0.98]">
          <div className="text-[11px] font-bold text-[var(--ck-text-muted)]">إيصالات جديدة</div>
          <b className={`ck-num text-xl ${pendingReceipts.length > 0 ? "text-[#f59e0b]" : "text-[var(--ck-text)]"}`}>
            {pendingReceipts.length}
          </b>
          <div className="text-[10px] font-bold text-[var(--ck-text-muted)]">بانتظار المراجعة</div>
        </button>
        <button type="button" onClick={() => setSection("marketers")} className="ck-card text-center transition active:scale-[0.98]">
          <div className="text-[11px] font-bold text-[var(--ck-text-muted)]">المسوقون الميدانيون</div>
          <b className="ck-num text-xl text-[#1c8a5f]">{marketers.length}</b>
          <div className="text-[10px] font-bold text-[var(--ck-text-muted)]">إدارة الفريق</div>
        </button>
      </div>

      {/* Primary 3-tab switcher */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--glass-line)] bg-[var(--glass)] p-1.5">
        {([
          ["real", "المشتركون الحقيقيون", realShops.length],
          ["trial", "المشتركون التجريبيون", trialShops.length],
          ["receipts", "إيصالات الاشتراكات", pendingReceipts.length],
        ] as const).map(([id, label, count]) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-black transition sm:flex-row sm:gap-2 sm:text-xs ${
                active
                  ? "bg-[#0b888f] text-white shadow-sm"
                  : "text-[var(--ck-text)] hover:bg-[var(--ck-emerald-50)]/60"
              }`}
            >
              <span className="truncate">{label}</span>
              <span
                className={`ck-num rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                  active
                    ? "bg-white/20 text-white"
                    : id === "receipts" && count > 0
                      ? "bg-[#f59e0b] text-white"
                      : "bg-[var(--ck-emerald-50)] text-[var(--ck-accent)]"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search / Filter / Sort bar for real & trial views */}
      {(section === "real" || section === "trial") && (
        <div className="ck-card flex flex-wrap gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم المحل أو المستخدم أو النشاط..."
            className={`${field} min-w-0 flex-1`}
          />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "STOPPED")} className={field} aria-label="الحالة">
            <option value="ALL">كل الحالات</option>
            <option value="ACTIVE">فعّال فقط</option>
            <option value="STOPPED">موقوف فقط</option>
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as "NEWEST" | "OLDEST" | "NAME" | "INVOICES")} className={field} aria-label="الفرز">
            <option value="NEWEST">الأحدث أولاً</option>
            <option value="OLDEST">الأقدم أولاً</option>
            <option value="NAME">حسب الاسم</option>
            <option value="INVOICES">الأكثر فواتير</option>
          </select>
        </div>
      )}

      {/* VIEW 1: Real Subscribers */}
      {section === "real" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="ck-section-title">المشتركون الحقيقيون ({visibleReal.length})</h2>
            <button
              type="button"
              onClick={() => setSection("add")}
              className="min-h-9 rounded-xl bg-[#0b888f] px-3.5 text-xs font-bold text-white"
            >
              + إضافة مشترك
            </button>
          </div>
          {visibleReal.length === 0 ? (
            <div className="ck-card text-center text-sm font-bold text-[var(--ck-text-muted)]">
              لا توجد حسابات مشتركين حقيقية مطابقة.
            </div>
          ) : (
            visibleReal.map((shop) => <ShopCard key={shop.branchId} shop={shop} />)
          )}
        </div>
      )}

      {/* VIEW 2: Trial Subscribers */}
      {section === "trial" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="ck-section-title">المشتركون التجريبيون ({visibleTrial.length})</h2>
            <span className="text-xs font-bold text-[var(--ck-text-muted)]">الحسابات ضمن الفترة التجريبية</span>
          </div>
          {visibleTrial.length === 0 ? (
            <div className="ck-card text-center text-sm font-bold text-[var(--ck-text-muted)]">
              لا توجد حسابات تجريبية حالياً.
            </div>
          ) : (
            visibleTrial.map((shop) => <ShopCard key={shop.branchId} shop={shop} />)
          )}
        </div>
      )}

      {/* VIEW 3: Subscription Receipts */}
      {section === "receipts" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="ck-section-title">إيصالات الاشتراكات</h2>
            <span className="text-xs font-bold text-[var(--ck-text-muted)]">
              {pendingReceipts.length > 0 ? `${pendingReceipts.length} وصل جديد بانتظار المراجعة` : "لا توجد إيصالات جديدة"}
            </span>
          </div>

          {orderedPending.length > 0 && (
            <div className="flex flex-col gap-3">
              {orderedPending.map((req) => {
                const isOpen = openReceiptId === req.id;
                return (
                  <div key={req.id} className="ck-card ck-receipt-new flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={() => setOpenReceiptId(isOpen ? null : req.id)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-2 text-start"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="rounded-full bg-gradient-to-l from-[#f59e0b] to-[#ea580c] px-2.5 py-0.5 text-[11px] font-black text-white shadow-xs">
                          وصل جديد
                        </span>
                        <b className="truncate text-sm text-[var(--ck-text)]">{req.displayName}</b>
                        <span className="text-xs font-bold text-[var(--ck-text-muted)]">
                          ₪{(req.amountCents / 100).toFixed(0)} · {req.plan === "PRO" ? "متقدمة" : "أساسية"}
                        </span>
                      </div>
                      <span className="shrink-0 text-xs font-black text-[#c95224]">
                        {isOpen ? "إخفاء ▲" : "عرض ▼"}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="flex flex-col gap-2.5 border-t border-amber-500/30 pt-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="rounded-lg border border-[var(--ck-border)] bg-white/80 px-2.5 py-1 font-bold text-[#0b888f]">
                            {req.plan === "PRO" ? "الباقة المتقدمة" : "الباقة الأساسية"} ({req.billingCycle === "YEARLY" ? "سنوي" : "شهري"})
                          </span>
                          <span className="rounded-lg border border-[var(--ck-border)] bg-white/80 px-2.5 py-1 font-bold text-[#1c8a5f]">
                            ₪{(req.amountCents / 100).toFixed(0)}
                          </span>
                          <span className="rounded-lg border border-[var(--ck-border)] bg-white/80 px-2.5 py-1 font-bold text-[var(--ck-text)]">
                            {methodLabel(req.paymentMethod)}
                          </span>
                          <span className="text-[11px] font-bold text-[var(--ck-text-muted)]" dir="ltr">
                            {req.createdAtLabel}
                          </span>
                        </div>

                        {req.note && (
                          <div className="rounded-xl border border-[var(--ck-border)] bg-white/80 px-3 py-2 text-xs text-[var(--ck-text)] whitespace-pre-wrap">
                            <b className="text-[var(--ck-text-muted)]">الرسالة: </b>{req.note}
                          </div>
                        )}

                        <a href={req.receiptImageUrl} target="_blank" rel="noreferrer" className="block w-fit">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={req.receiptImageUrl}
                            alt="إيصال الدفع"
                            className="max-h-64 w-auto rounded-xl border border-[var(--ck-border)] bg-white object-contain"
                          />
                        </a>

                        <div className="flex flex-wrap gap-2 pt-1">
                          <form action={approvePaymentRequest}>
                            <input type="hidden" name="id" value={req.id} />
                            <button className="min-h-10 rounded-xl bg-[#1c8a5f] px-4 text-xs font-bold text-white">
                              {req.branchId ? "الموافقة وتفعيل الاشتراك" : "الموافقة وتأكيد الاستلام"}
                            </button>
                          </form>
                          <form action={rejectPaymentRequest}>
                            <input type="hidden" name="id" value={req.id} />
                            <button className="min-h-10 rounded-xl bg-[#fdeaea] px-4 text-xs font-bold text-[#d64545]">
                              رفض الإيصال
                            </button>
                          </form>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {reviewedReceipts.length === 0 && orderedPending.length === 0 && (
            <div className="ck-card text-center text-sm font-bold text-[var(--ck-text-muted)]">
              لا توجد إيصالات اشتراك مرسلة حتى الآن.
            </div>
          )}

          {reviewedReceipts.length > 0 && (
            <div className="ck-card flex flex-col gap-2">
              <h3 className="text-xs font-black text-[var(--ck-text-muted)]">
                الإيصالات المعالجة سابقاً ({reviewedReceipts.length})
              </h3>
              {reviewedReceipts.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-emerald-50)]/40 px-3 py-2 text-xs"
                >
                  <div>
                    <b className="text-[var(--ck-text)]">{req.displayName}</b>
                    <span className="ms-2 text-[var(--ck-text-muted)]">
                      {req.plan === "PRO" ? "متقدمة" : "أساسية"} · {req.billingCycle === "YEARLY" ? "سنوي" : "شهري"} · ₪{(req.amountCents / 100).toFixed(0)} · {methodLabel(req.paymentMethod)}
                    </span>
                  </div>
                  <span className={`ck-badge ${req.status === "APPROVED" ? "ck-badge--paid" : "ck-badge--unpaid"}`}>
                    {req.status === "APPROVED" ? "تم التفعيل" : "مرفوض"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECONDARY: Field Marketers Management */}
      {section === "marketers" && (
        <MarketersSection marketers={marketers} branches={branchOptions} />
      )}

      {/* SECONDARY: Add Subscriber */}
      {section === "add" && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="ck-section-title">إضافة مشترك جديد</h2>
            <button type="button" onClick={() => setSection("real")} className="text-xs font-bold text-[#0b888f]">
              ← العودة للمشتركين
            </button>
          </div>
          <UserForm />
        </div>
      )}

      {/* SECONDARY: Activation Codes */}
      {section === "codes" && (
        <div className="ck-card flex flex-col gap-3">
          <h2 className="text-sm font-black text-[var(--ck-text)]">توليد أكواد التفعيل (كاش أو تحويل)</h2>
          <form action={generateActivationCode} className="flex flex-wrap gap-2">
            <select name="plan" className={field} defaultValue="BASIC">
              <option value="BASIC">الباقة الأساسية (جهاز واحد)</option>
              <option value="PRO">الباقة المتقدمة (5 أجهزة + تقارير)</option>
            </select>
            <select name="cycle" className={field} defaultValue="MONTHLY">
              <option value="MONTHLY">شهري (30 يوم)</option>
              <option value="YEARLY">سنوي (365 يوم - خصم)</option>
            </select>
            <button className="min-h-10 rounded-xl bg-[#0b888f] px-4 text-xs font-bold text-white">
              + توليد كود جديد
            </button>
          </form>
          {codes.length > 0 && (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {codes.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-xl border border-[var(--ck-border)] bg-[var(--ck-emerald-50)]/50 px-3 py-2 text-xs">
                  <span dir="ltr" className="font-mono font-black text-[var(--ck-text)]">{c.code}</span>
                  <span className={c.usedAt ? "text-[var(--ck-text-muted)]" : "font-bold text-[#1c8a5f]"}>
                    {c.usedAt ? `مستخدم (${c.usedByName ?? ""})` : `${c.plan === "PRO" ? "متقدمة" : "أساسية"} · ${c.durationDays}ي`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
