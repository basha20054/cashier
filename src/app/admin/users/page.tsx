import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { BUSINESS_OPTIONS, getBusinessConfig } from "@/lib/business";
import { fmtDateTime } from "@/lib/time";
import { getLang } from "@/lib/i18n-server";
import AppShell from "@/components/AppShell";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ConfirmButton from "@/app/menu/ConfirmButton";
import UserForm from "./UserForm";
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

const field = "min-h-10 rounded-xl border border-[#d7ece7] bg-white px-3 text-xs";

export default async function UsersPage() {
  const admin = await requirePermission("users:manage");
  const lang = await getLang();
  const [subscribers, codes, pendingRequests] = await Promise.all([
    db.user.findMany({
      where: { role: { not: "SUPER_ADMIN" }, deleted: false },
      include: {
        branch: {
          select: {
            id: true,
            name: true,
            businessType: true,
            currency: true,
            isTrial: true,
            trialExpiresAt: true,
            subscriptionPlan: true,
            subscriptionEndDate: true,
            isActive: true,
          },
        },
        _count: { select: { invoices: true, logs: true } },
        logs: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
        sessions: { orderBy: { createdAt: "desc" }, select: { id: true, deviceId: true, createdAt: true, expiresAt: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.activationCode.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { usedByBranch: { select: { name: true } } },
    }),
    db.subscriptionPaymentRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      include: { branch: { select: { name: true } } },
    }),
  ]);
  const nowMs = subscribers.reduce((m) => m, 0) || new Date().getTime();
  const nowDate = new Date(nowMs);

  const activeCount = subscribers.filter((u) => u.active).length;

  return (
    <AppShell user={admin} title="إدارة المشتركين">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#547276]">اللغة / Language</span>
        <LanguageSwitcher lang={lang} compact />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="ck-card text-center">
          <div className="text-[11px] font-bold text-[#547276]">المشتركون</div>
          <b className="ck-num text-xl text-[#0b888f]">{subscribers.length}</b>
        </div>
        <div className="ck-card text-center">
          <div className="text-[11px] font-bold text-[#547276]">الفعّالون</div>
          <b className="ck-num text-xl text-[#1c8a5f]">{activeCount}</b>
        </div>
        <div className="ck-card text-center">
          <div className="text-[11px] font-bold text-[#547276]">الموقوفون</div>
          <b className="ck-num text-xl text-[#d64545]">{subscribers.length - activeCount}</b>
        </div>
      </div>

      <UserForm />

      {pendingRequests.length > 0 && (
        <div className="ck-card flex flex-col gap-3 border-[#f59e0b]/40 bg-[#fffbeb]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-[#b45309]">طلبات التفعيل بالإيصال ({pendingRequests.length})</h2>
          </div>
          {pendingRequests.map((req) => (
            <div key={req.id} className="rounded-xl border border-[#fde68a] bg-white p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <b className="text-[#0b2a2e]">{req.branch.name}</b>
                <span className="font-bold text-[#0b888f]">
                  {req.plan === "PRO" ? "متقدمة" : "أساسية"} · {req.billingCycle === "YEARLY" ? "سنوي" : "شهري"} · {req.paymentMethod}
                </span>
              </div>
              {req.note && <p className="text-xs text-[#547276]">{req.note}</p>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={req.receiptImageUrl} alt="إيصال" className="max-h-48 w-auto rounded-lg border border-[#d7ece7] object-contain" />
              <div className="flex gap-2">
                <form action={approvePaymentRequest}>
                  <input type="hidden" name="id" value={req.id} />
                  <button className="min-h-9 rounded-xl bg-[#1c8a5f] px-4 text-xs font-bold text-white">تفعيل الاشتراك الآن</button>
                </form>
                <form action={rejectPaymentRequest}>
                  <input type="hidden" name="id" value={req.id} />
                  <button className="min-h-9 rounded-xl bg-[#fdeaea] px-4 text-xs font-bold text-[#d64545]">رفض</button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="ck-card flex flex-col gap-3">
        <h2 className="text-sm font-black text-[#0b2a2e]">توليد أكواد التفعيل (غزة / كاش أو تحويل)</h2>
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
            {codes.slice(0, 8).map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-xl border border-[#d7ece7] bg-[#f2fbf8]/60 px-3 py-2 text-xs">
                <span dir="ltr" className="font-mono font-black text-[#0b2a2e]">{c.code}</span>
                <span className={c.usedAt ? "text-[#547276]" : "font-bold text-[#1c8a5f]"}>
                  {c.usedAt ? `مستخدم (${c.usedByBranch?.name ?? ""})` : `${c.plan === "PRO" ? "متقدمة" : "أساسية"} · ${c.durationDays}ي`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="ck-section-head">
        <h2 className="ck-section-title">المستخدمون المسجلون</h2>
        <span className="text-xs text-[#547276]">{subscribers.length} حساب</span>
      </div>

      {subscribers.length === 0 ? (
        <div className="ck-card text-sm text-[#547276]">
          لا يوجد مشتركون بعد. استخدم النموذج بالأعلى لإضافة أول مستخدم وتحديد خدمته.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {subscribers.map((u) => {
            const biz = getBusinessConfig(u.branch.businessType);
            const daysJoined = Math.max(0, Math.floor((nowMs - u.createdAt.getTime()) / 86_400_000));
            const lastLog = u.logs[0]?.createdAt ?? null;
            const lastSess = u.sessions[0]?.createdAt ?? null;
            const lastUsed = lastLog && lastSess ? (lastLog > lastSess ? lastLog : lastSess) : (lastLog ?? lastSess);
            const activeDeviceCount = new Set(
              u.sessions.filter((s) => s.expiresAt >= nowDate).map((s) => s.deviceId ?? s.id),
            ).size;
            return (
              <div key={u.id} className="ck-card flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="text-sm text-[#0b2a2e]">{u.branch.name}</b>
                      <span className="ck-badge ck-badge--info">{biz.label}</span>
                      <span className={`ck-badge ${u.active ? "ck-badge--paid" : "ck-badge--unpaid"}`}>
                        {u.active ? "فعّال" : "موقوف"}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-[#547276]">
                      {u.name} · <span dir="ltr">{u.username}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#547276]">
                      <span className="rounded-lg bg-[#f2fbf8] px-2 py-0.5">
                        المدة: {daysJoined === 0 ? "اليوم" : `${daysJoined} يوم`}
                      </span>
                      <span className="rounded-lg bg-[#f2fbf8] px-2 py-0.5">
                        الاستخدام: <b className="ck-num text-[#0b888f]">{u._count.invoices}</b> فاتورة · <b className="ck-num text-[#0b888f]">{u._count.logs}</b> نشاط
                      </span>
                      <span className="rounded-lg bg-[#f2fbf8] px-2 py-0.5">
                        آخر دخول/نشاط: {lastUsed ? <span dir="ltr">{fmtDateTime(lastUsed)}</span> : "لم يستخدم بعد"}
                      </span>
                      <span className="rounded-lg bg-[#e8faf5] px-2 py-0.5 text-[#0a6c78]">
                        الأجهزة النشطة: <b className="ck-num">{activeDeviceCount}</b> / <b className="ck-num">{u.maxDevices}</b>
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <form action={setUserActive}>
                      <input type="hidden" name="id" value={u.id} />
                      <input type="hidden" name="active" value={u.active ? "0" : "1"} />
                      <button
                        className={`min-h-9 rounded-xl border px-3 text-xs font-bold ${
                          u.active
                            ? "border-[#ffc7ad] bg-[#fff0ea] text-[#c95224]"
                            : "border-[#a9e5d7] bg-[#e8faf5] text-[#0b888f]"
                        }`}
                      >
                        {u.active ? "إيقاف" : "تفعيل"}
                      </button>
                    </form>
                    <form action={deleteSubscriber}>
                      <input type="hidden" name="id" value={u.id} />
                      <ConfirmButton
                        message={`هل أنت متأكد من حذف حساب «${u.branch.name}» (${u.username}) نهائياً؟`}
                        className="min-h-9 rounded-xl border border-[#f5c6cf] bg-[#fde8ec] px-3 text-xs font-bold text-[#c0334d]"
                      >
                        حذف
                      </ConfirmButton>
                    </form>
                  </div>
                </div>

                <form action={updateSubscriber} className="flex flex-wrap gap-2 border-t border-[#d7ece7] pt-2.5">
                  <input type="hidden" name="id" value={u.id} />
                  <input
                    name="shopName"
                    defaultValue={u.branch.name}
                    required
                    aria-label="اسم المحل"
                    className={`${field} min-w-0 flex-1`}
                  />
                  <select
                    name="businessType"
                    defaultValue={u.branch.businessType}
                    aria-label="نوع الخدمة"
                    className={field}
                  >
                    {BUSINESS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <select
                    name="currency"
                    defaultValue={u.branch.currency}
                    aria-label="العملة"
                    className={field}
                  >
                    <option value="ILS">₪ شيكل</option>
                    <option value="EUR">€ يورو</option>
                  </select>
                  <label className="flex items-center gap-1 rounded-xl border border-[#d7ece7] bg-[#f2fbf8]/60 px-2 text-[11px] font-bold text-[#547276]">
                    أجهزة:
                    <input
                      name="maxDevices"
                      type="number"
                      min={1}
                      max={20}
                      defaultValue={u.maxDevices}
                      dir="ltr"
                      aria-label="عدد الأجهزة المسموح بها"
                      className="min-h-8 w-12 rounded-lg border border-[#d7ece7] bg-white px-1 text-center text-xs font-bold text-[#0b2a2e]"
                    />
                  </label>
                  <button className="min-h-10 rounded-xl bg-[#0b888f] px-3 text-xs font-bold text-white">
                    حفظ الخدمة
                  </button>
                </form>
                <form action={extendBranchSubscription} className="flex flex-wrap items-center gap-2 border-t border-[#d7ece7]/60 pt-2">
                  <input type="hidden" name="branchId" value={u.branch.id} />
                  <span className="text-[11px] font-bold text-[#547276]">
                    الاشتراك: {u.branch.subscriptionPlan === "TRIAL" ? "تجريبي" : u.branch.subscriptionPlan === "PRO" ? "متقدمة" : "أساسية"}
                    {u.branch.subscriptionEndDate ? ` · ينتهي ${fmtDateTime(u.branch.subscriptionEndDate)}` : ""}
                  </span>
                  <select name="plan" defaultValue={u.branch.subscriptionPlan === "PRO" ? "PRO" : "BASIC"} className="min-h-8 rounded-lg border border-[#d7ece7] bg-white px-2 text-[11px]">
                    <option value="BASIC">أساسية</option>
                    <option value="PRO">متقدمة</option>
                  </select>
                  <select name="days" defaultValue="30" className="min-h-8 rounded-lg border border-[#d7ece7] bg-white px-2 text-[11px]">
                    <option value="30">+30 يوم (شهر)</option>
                    <option value="365">+365 يوم (سنة)</option>
                  </select>
                  <button className="min-h-8 rounded-lg bg-[#1c8a5f] px-3 text-[11px] font-bold text-white">
                    تجديد الاشتراك
                  </button>
                </form>
                {activeDeviceCount > 0 && (
                  <form action={revokeUserSessions} className="flex justify-end">
                    <input type="hidden" name="id" value={u.id} />
                    <button className="min-h-8 rounded-lg border border-[#d7ece7] bg-[#f2fbf8] px-3 text-[11px] font-bold text-[#547276] hover:text-[#d64545]">
                      تسجيل خروج الأجهزة النشطة ({activeDeviceCount})
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
