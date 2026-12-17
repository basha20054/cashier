"use client";
import { useActionState } from "react";
import Link from "next/link";
import { BUSINESS_OPTIONS } from "@/lib/business";
import { startFreeTrial, type TrialState } from "./actions";

export default function TrialForm() {
  const [state, action, pending] = useActionState<TrialState, FormData>(startFreeTrial, undefined);

  return (
    <form action={action} className="ck-card ck-card--elevated flex flex-col gap-4 rounded-3xl p-5">
      <div>
        <h2 className="text-lg font-extrabold text-[#0b2a2e] dark:text-[#eefaf7]">اختر نوع الخدمة للتجربة المجانية</h2>
        <p className="mt-0.5 text-xs text-[#547276] dark:text-[#8cb6ba]">
          أسبوع مجاني كامل (7 أيام) لحساب واحد مرتبط بجهازك. بعد انتهاء المدة يُغلق الحساب التجريبي تلقائياً.
        </p>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-xs font-bold text-[#547276] dark:text-[#8cb6ba]">اسم المحل أو النشاط (اختياري)</span>
        <input
          name="shopName"
          maxLength={60}
          placeholder="مثال: سوبر ماركت النور"
          className="min-h-11 rounded-xl border border-[#d7ece7] bg-white px-3 text-sm text-[#0b2a2e] focus:border-[#0b888f] focus:outline-none"
        />
      </label>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold text-[#547276] dark:text-[#8cb6ba]">ما هي خدمتك؟</span>
        {BUSINESS_OPTIONS.map((opt, idx) => (
          <label
            key={opt.value}
            className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-[#d7ece7] bg-[#f2fbf8]/70 p-3 transition has-[:checked]:border-[#0b888f] has-[:checked]:bg-[#e8faf5] dark:border-[#1a434d] dark:bg-[#082026]"
          >
            <input
              type="radio"
              name="businessType"
              value={opt.value}
              defaultChecked={idx === 1}
              className="mt-1 size-4 accent-[#0b888f]"
            />
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-[#0b2a2e] dark:text-[#eefaf7]">{opt.label}</div>
              <div className="text-xs leading-snug text-[#547276] dark:text-[#8cb6ba]">{opt.description}</div>
            </div>
          </label>
        ))}
      </div>

      {state?.error && (
        <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="min-h-12 rounded-xl bg-gradient-to-l from-[#04c297] to-[#0b888f] text-sm font-extrabold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-60"
      >
        {pending ? "جارٍ تجهيز حسابك التجريبي..." : "ابدأ الأسبوع المجاني الآن"}
      </button>

      <Link href="/login" className="text-center text-xs font-bold text-[#0b888f] underline">
        لديك حساب بالفعل؟ العودة لتسجيل الدخول
      </Link>
    </form>
  );
}
