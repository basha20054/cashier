"use client";

import { BUSINESS_OPTIONS } from "@/lib/business";
import { enterMarketerDemo } from "./actions";

export default function MarketerPortalClient({
  canAdmin,
  canStaff,
  error,
}: {
  canAdmin: boolean;
  canStaff: boolean;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">
          {error}
        </p>
      )}

      <div className="ck-banner flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="ck-badge ck-badge--info">بيئة عرض وهمية ومعزولة</span>
          <b className="text-sm text-[var(--ck-text)]">اختر الواجهة التي تريد شرحها للعميل</b>
        </div>
        <p className="text-xs leading-relaxed text-[var(--ck-text-muted)]">
          كل واجهة تفتح داخل حسابك التجريبي الوهمي فقط مع أصناف وفواتير جاهزة للشرح الميداني. لا يمكنك الوصول لحسابات المشتركين الحقيقيين، ولا يُنشأ أي حساب جديد في لوحة المدير.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {BUSINESS_OPTIONS.map((biz) => {
          const allowStaff = canStaff && biz.value !== "DEBT_BOOK";
          return (
            <div key={biz.value} className="ck-card flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="text-sm font-black text-[var(--ck-text)]">{biz.label}</b>
                  <span className="ck-badge ck-badge--awaiting">عرض وهمي</span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--ck-text-muted)]">
                  {biz.description}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {canAdmin && (
                  <form action={enterMarketerDemo} className="flex-1 min-w-[120px]">
                    <input type="hidden" name="businessType" value={biz.value} />
                    <input type="hidden" name="viewRole" value="ADMIN" />
                    <button className="min-h-10 w-full rounded-xl bg-[#0b888f] px-3 text-xs font-bold text-white">
                      واجهة المدير
                    </button>
                  </form>
                )}
                {allowStaff && (
                  <form action={enterMarketerDemo} className="flex-1 min-w-[120px]">
                    <input type="hidden" name="businessType" value={biz.value} />
                    <input type="hidden" name="viewRole" value="WAITER" />
                    <button className="min-h-10 w-full rounded-xl border border-[#0b888f] bg-[#e8faf5] px-3 text-xs font-bold text-[#0b888f]">
                      واجهة الموظف
                    </button>
                  </form>
                )}
                {!canAdmin && !allowStaff && (
                  <div className="text-xs font-bold text-[var(--ck-text-muted)]">
                    غير مفعّلة لحسابك
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
