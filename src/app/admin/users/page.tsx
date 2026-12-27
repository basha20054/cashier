import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { BUSINESS_OPTIONS, getBusinessConfig } from "@/lib/business";
import { fmtDateTime } from "@/lib/time";
import { getLang } from "@/lib/i18n-server";
import AppShell from "@/components/AppShell";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ConfirmButton from "@/app/menu/ConfirmButton";
import UserForm from "./UserForm";
import { AddMemberForm, MemberRoleForm } from "./MemberForms";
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
  const [subscribers, codes, paymentRequests] = await Promise.all([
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
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { branch: { select: { name: true } } },
    }),
  ]);
  const pendingRequests = paymentRequests.filter((r) => r.status === "PENDING");
  const reviewedRequests = paymentRequests.filter((r) => r.status !== "PENDING");
  const methodLabel = (m: string) =>
    m === "PALPAY" ? "PalPay محفظتي"
      : m === "JAWWAL_PAY" ? "Jawwal Pay"
        : m === "IBURAQ" ? "iBuraq"
          : "حساب بنكي";
  const nowMs = subscribers.reduce((m) => m, 0) || new Date().getTime();
  const nowDate = new Date(nowMs);

  // One card per shop: the oldest manager is the main sign-in, the rest are listed inside it
  const byBranch = new Map<string, typeof subscribers>();
  for (const u of subscribers) byBranch.set(u.branch.id, [...(byBranch.get(u.branch.id) ?? []), u]);
  const shops = [...byBranch.values()].map((users) => {
    const oldestFirst = [...users].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const main = oldestFirst.find((u) => u.role === "ADMIN") ?? oldestFirst[0];
    return { main, members: [main, ...oldestFirst.filter((u) => u.id !== main.id)] };
  });
  const activeDevices = (u: (typeof subscribers)[number]) =>
    new Set(u.sessions.filter((x) => x.expiresAt >= nowDate).map((x) => x.deviceId ?? x.id)).size;

  const activeCount = shops.filter((shop) => shop.main.active).length;

  return (
    <AppShell user={admin} title="إدارة المشتركين">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#547276]">اللغة / Language</span>
        <LanguageSwitcher lang={lang} compact />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="ck-card text-center">
          <div className="text-[11px] font-bold text-[#547276]">المشتركون</div>
          <b className="ck-num text-xl text-[#0b888f]">{shops.length}</b>
        </div>
        <div className="ck-card text-center">
          <div className="text-[11px] font-bold text-[#547276]">الفعّالون</div>
          <b className="ck-num text-xl text-[#1c8a5f]">{activeCount}</b>
        </div>
        <div className="ck-card text-center">
          <div className="text-[11px] font-bold text-[#547276]">الموقوفون</div>
          <b className="ck-num text-xl text-[#d64545]">{shops.length - activeCount}</b>
        </div>
      </div>

      {/* Dedicated section: إيصالات المشتركين */}
      <section className="ck-card flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-black text-[#0b2a2e]">إيصالات المشتركين</h2>
            {pendingRequests.length > 0 && (
              <span className="ck-count">{pendingRequests.length}</span>
            )}
          </div>
          <span className="text-xs font-bold text-[#547276]">
            {pendingRequests.length > 0 ? `${pendingRequests.length} بانتظار المراجعة` : "لا توجد طلبات معلّقة"}
          </span>
        </div>

        {pendingRequests.length === 0 && reviewedRequests.length === 0 ? (
          <div className="rounded-xl border border-[#d7ece7] bg-[#f2fbf8]/60 p-4 text-center text-xs font-bold text-[#547276]">
            لا توجد إيصالات دفع مرسلة حتى الآن.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {pendingRequests.map((req) => (
              <div key={req.id} className="rounded-2xl border border-[#ffd5a8] bg-[#fff3e4]/60 p-3.5 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <b className="text-sm text-[#0b2a2e]">{req.branch?.name ?? req.senderShopName ?? "عميل جديد"}</b>
                    <span className="ck-badge ck-badge--awaiting">بانتظار التفعيل</span>
                    {!req.branchId && (
                      <span className="ck-badge ck-badge--info">مشترك جديد</span>
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-[#547276]" dir="ltr">
                    {fmtDateTime(req.createdAt)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-lg bg-white px-2.5 py-1 font-bold text-[#0b888f] border border-[#d7ece7]">
                    {req.plan === "PRO" ? "الباقة المتقدمة" : "الباقة الأساسية"} ({req.billingCycle === "YEARLY" ? "سنوي" : "شهري"})
                  </span>
                  <span className="rounded-lg bg-white px-2.5 py-1 font-bold text-[#1c8a5f] border border-[#d7ece7]">
                    ₪{(req.amountCents / 100).toFixed(0)}
                  </span>
                  <span className="rounded-lg bg-white px-2.5 py-1 font-bold text-[#0b2a2e] border border-[#d7ece7]">
                    {methodLabel(req.paymentMethod)}
                  </span>
                </div>

                {req.note && (
                  <div className="rounded-xl border border-[#d7ece7] bg-white px-3 py-2 text-xs text-[#0b2a2e] whitespace-pre-wrap">
                    <b className="text-[#547276]">الرسالة: </b>{req.note}
                  </div>
                )}

                <a href={req.receiptImageUrl} target="_blank" rel="noreferrer" className="block w-fit">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={req.receiptImageUrl}
                    alt="إيصال الدفع"
                    className="max-h-56 w-auto rounded-xl border border-[#d7ece7] bg-white object-contain"
                  />
                </a>

                <div className="flex flex-wrap gap-2 pt-1">
                  <form action={approvePaymentRequest}>
                    <input type="hidden" name="id" value={req.id} />
                    <button className="min-h-9 rounded-xl bg-[#1c8a5f] px-4 text-xs font-bold text-white">
                      {req.branchId ? "تفعيل الاشتراك الآن" : "تأكيد استلام الإيصال"}
                    </button>
                  </form>
                  <form action={rejectPaymentRequest}>
                    <input type="hidden" name="id" value={req.id} />
                    <button className="min-h-9 rounded-xl bg-[#fdeaea] px-4 text-xs font-bold text-[#d64545]">
                      رفض
                    </button>
                  </form>
                </div>
              </div>
            ))}

            {reviewedRequests.length > 0 && (
              <details className="rounded-xl border border-[#d7ece7] bg-[#f2fbf8]/60 px-3 py-2">
                <summary className="cursor-pointer text-xs font-bold text-[#547276]">
                  سجل الإيصالات السابقة ({reviewedRequests.length})
                </summary>
                <div className="mt-2 flex flex-col gap-2">
                  {reviewedRequests.slice(0, 10).map((req) => (
                    <div key={req.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d7ece7] bg-white px-3 py-2 text-xs">
                      <div>
                        <b className="text-[#0b2a2e]">{req.branch?.name ?? req.senderShopName ?? "عميل"}</b>
                        <span className="ms-2 text-[#547276]">
                          {req.plan === "PRO" ? "متقدمة" : "أساسية"} · {req.billingCycle === "YEARLY" ? "سنوي" : "شهري"} · ₪{(req.amountCents / 100).toFixed(0)} · {methodLabel(req.paymentMethod)}
                        </span>
                      </div>
                      <span className={`ck-badge ${req.status === "APPROVED" ? "ck-badge--paid" : "ck-badge--unpaid"}`}>
                        {req.status === "APPROVED" ? "تم التفعيل" : "مرفوض"}
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </section>

      <UserForm />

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
        <span className="text-xs text-[#547276]">{shops.length} محل · {subscribers.length} حساب</span>
      </div>

      {subscribers.length === 0 ? (
        <div className="ck-card text-sm text-[#547276]">
          لا يوجد مشتركون بعد. استخدم النموذج بالأعلى لإضافة أول مستخدم وتحديد خدمته.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {shops.map(({ main: u, members }) => {
            const biz = getBusinessConfig(u.branch.businessType);
            const daysJoined = Math.max(0, Math.floor((nowMs - u.createdAt.getTime()) / 86_400_000));
            const lastLog = u.logs[0]?.createdAt ?? null;
            const lastSess = u.sessions[0]?.createdAt ?? null;
            const lastUsed = lastLog && lastSess ? (lastLog > lastSess ? lastLog : lastSess) : (lastLog ?? lastSess);
            const activeDeviceCount = activeDevices(u);
            const invoiceCount = members.reduce((sum, m) => sum + m._count.invoices, 0);
            const canBeSeller = u.branch.businessType !== "DEBT_BOOK";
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
                        الاستخدام: <b className="ck-num text-[#0b888f]">{invoiceCount}</b> فاتورة · <b className="ck-num text-[#0b888f]">{u._count.logs}</b> نشاط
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
                      <input type="hidden" name="wholeShop" value="1" />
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
                      <input type="hidden" name="wholeShop" value="1" />
                      <ConfirmButton
                        message={`هل أنت متأكد من حذف محل «${u.branch.name}» وكل حساباته (${members.length}) نهائياً؟`}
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

                <section className="flex flex-col gap-2 border-t border-[#d7ece7] pt-2.5" aria-label={`حسابات ${u.branch.name}`}>
                  <h3 className="text-xs font-black text-[#0b2a2e]">حسابات المحل ({members.length})</h3>
                  {members.map((m) => {
                    const isMain = m.id === u.id;
                    const online = activeDevices(m);
                    return (
                      <div key={m.id} className="flex flex-col gap-2 rounded-xl border border-[#d7ece7] bg-[#f2fbf8]/60 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                            <b className="text-[#0b2a2e]">{m.name}</b>
                            <span dir="ltr" className="text-[#547276]">{m.username}</span>
                            <span className="ck-badge ck-badge--info">{m.role === "WAITER" ? "بيّاع فقط" : "مدير وبيّاع"}</span>
                            {!m.active && <span className="ck-badge ck-badge--unpaid">موقوف</span>}
                          </div>
                          {!isMain && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {online > 0 && (
                                <form action={revokeUserSessions}>
                                  <input type="hidden" name="id" value={m.id} />
                                  <button className="min-h-8 rounded-lg border border-[#d7ece7] px-2.5 text-[11px] font-bold text-[#547276]">تسجيل خروج ({online})</button>
                                </form>
                              )}
                              <form action={setUserActive}>
                                <input type="hidden" name="id" value={m.id} />
                                <input type="hidden" name="active" value={m.active ? "0" : "1"} />
                                <button className={`min-h-8 rounded-lg border px-2.5 text-[11px] font-bold ${m.active ? "border-[#ffc7ad] bg-[#fff0ea] text-[#c95224]" : "border-[#a9e5d7] bg-[#e8faf5] text-[#0b888f]"}`}>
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
                        <MemberRoleForm id={m.id} role={m.role === "WAITER" ? "WAITER" : "ADMIN"} maxDevices={m.maxDevices} canBeSeller={canBeSeller} />
                      </div>
                    );
                  })}
                  <AddMemberForm branchId={u.branch.id} canBeSeller={canBeSeller} />
                </section>
              </div>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
