"use client";
import { useActionState } from "react";
import { BUSINESS_OPTIONS } from "@/lib/business";
import { createUser, type UserFormState } from "./actions";

const input = "min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm";

export default function UserForm() {
  const [state, action, pending] = useActionState<UserFormState, FormData>(createUser, undefined);
  return (
    <form action={action} className="ck-card ck-card--elevated flex flex-col gap-3 border-[#a9e5d7]">
      <div>
        <h2 className="text-base font-extrabold text-[#0b2a2e]">إضافة مشترك جديد</h2>
        <p className="text-xs text-[#547276]">يحصل كل مشترك على متجر وحسابات مستقلة بالخدمة التي تحددها له فقط.</p>
      </div>

      <input name="shopName" placeholder="اسم المحل أو المطعم (مثال: خضار أبو أحمد)" className={input} />
      <input name="name" placeholder="اسم صاحب الحساب" required className={input} />
      <div className="flex gap-2">
        <input name="username" placeholder="اسم الدخول (إنجليزي)" required dir="ltr" className={`${input} min-w-0 flex-1 text-left`} />
        <input name="password" type="password" placeholder="كلمة المرور (8+ أحرف)" required dir="ltr" className={`${input} min-w-0 flex-1 text-left`} />
        <select name="currency" defaultValue="ILS" aria-label="العملة" className={`${input} w-28`}>
          <option value="ILS">₪ شيكل</option>
          <option value="EUR">€ يورو</option>
        </select>
      </div>

      <label className="flex items-center justify-between gap-2 rounded-xl border border-[#d7ece7] bg-[#f2fbf8]/60 px-3 py-2">
        <span className="text-xs font-bold text-[#0b2a2e]">عدد الأجهزة المسموح بها لهذا الحساب</span>
        <input
          name="maxDevices"
          type="number"
          min={1}
          max={20}
          defaultValue={1}
          dir="ltr"
          className="min-h-9 w-20 rounded-lg border border-[#d7ece7] bg-white px-2 text-center text-sm font-bold text-[#0b2a2e]"
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-[#547276]">نوع الخدمة المطلوبة</span>
        <div className="grid gap-2 sm:grid-cols-2">
          {BUSINESS_OPTIONS.map((opt, idx) => (
            <label
              key={opt.value}
              className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#d7ece7] bg-[#f2fbf8]/60 p-2.5 has-[:checked]:border-[#0b888f] has-[:checked]:bg-[#e8faf5]"
            >
              <input
                type="radio"
                name="businessType"
                value={opt.value}
                defaultChecked={idx === 2}
                className="mt-1 size-4 accent-[#0b888f]"
              />
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[#0b2a2e]">{opt.label}</div>
                <div className="text-[11px] leading-snug text-[#547276]">{opt.description}</div>
              </div>
            </label>
          ))}
        </div>
      </div>

      {state?.error && <p role="alert" className="rounded-xl bg-[#fdeaea] p-2.5 text-xs font-bold text-[#d64545]">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-xl bg-[#e8faf5] p-2.5 text-xs font-bold text-[#0b888f]">تم إنشاء حساب المشترك وتفعيل خدمته بنجاح</p>}

      <button disabled={pending} className="min-h-12 rounded-xl bg-gradient-to-l from-[#0b888f] to-[#04c297] text-sm font-bold text-white shadow-sm disabled:opacity-60">
        {pending ? "جارٍ الإنشاء..." : "إضافة المستخدم وتفعيل الخدمة"}
      </button>
    </form>
  );
}
