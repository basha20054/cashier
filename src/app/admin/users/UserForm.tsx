"use client";
import { useActionState, useState } from "react";
import { BUSINESS_OPTIONS } from "@/lib/business";
import { createUser, type UserFormState } from "./actions";

const input = "ck-adm-field";

const MODES = [
  { value: "ONE", label: "حساب واحد: مدير وبيّاع", hint: "نفس اسم الدخول بيبيع وبيشوف الأرباح والتقارير." },
  { value: "TWO", label: "حسابين: مدير لحال وبيّاع لحال", hint: "نفس المحل، والبيّاع بيبيع بس وما بيشوف الأرباح." },
] as const;

export default function UserForm() {
  const [state, action, pending] = useActionState<UserFormState, FormData>(createUser, undefined);
  const [mode, setMode] = useState<"ONE" | "TWO">("ONE");
  return (
    <form action={action} className="ck-card ck-card--elevated flex flex-col gap-3">
      <div>
        <h2 className="ck-adm-title text-base font-extrabold">إضافة مشترك جديد</h2>
        <p className="ck-adm-muted text-xs leading-6">يحصل كل مشترك على متجر وحسابات مستقلة بالخدمة التي تحددها له فقط.</p>
      </div>

      <input name="shopName" placeholder="اسم المحل أو المطعم (مثال: خضار أبو أحمد)" className={input} />
      <input name="name" placeholder="اسم صاحب الحساب" required className={input} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_8rem]">
        <input name="username" placeholder="اسم الدخول (إنجليزي)" required dir="ltr" autoComplete="off" className={`${input} text-left`} />
        <input name="password" type="password" placeholder="كلمة المرور (8+ أحرف)" required dir="ltr" autoComplete="new-password" className={`${input} text-left`} />
        <select name="currency" defaultValue="ILS" aria-label="العملة" className={input}>
          <option value="ILS">₪ شيكل</option>
          <option value="EUR">€ يورو</option>
        </select>
      </div>

      <label className="ck-adm-devices">
        <span>عدد الأجهزة المسموح بها لهذا الحساب</span>
        <input name="maxDevices" type="number" min={1} max={20} defaultValue={1} dir="ltr" aria-label="عدد الأجهزة" className="ck-adm-field ck-adm-field--num" />
      </label>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="ck-adm-muted mb-1.5 text-xs font-bold">مين بيستخدم المحل؟</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {MODES.map((m) => (
            <label
              key={m.value}
              className="ck-adm-option"
            >
              <input
                type="radio"
                name="accountMode"
                value={m.value}
                checked={mode === m.value}
                onChange={() => setMode(m.value)}
                className="mt-1 size-4 shrink-0"
              />
              <div className="min-w-0">
                <div className="ck-adm-title text-xs font-extrabold">{m.label}</div>
                <div className="ck-adm-muted text-[11px] leading-snug">{m.hint}</div>
              </div>
            </label>
          ))}
        </div>
        {mode === "TWO" && (
          <div className="ck-adm-box mt-1 flex flex-col gap-2 p-3">
            <b className="ck-adm-title text-xs">حساب البيّاع (الحساب اللي فوق هو المدير)</b>
            <input name="sellerName" placeholder="اسم البيّاع" required className={input} />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input name="sellerUsername" placeholder="اسم دخول البيّاع (إنجليزي)" required dir="ltr" autoComplete="off" className={`${input} text-left`} />
              <input name="sellerPassword" type="password" placeholder="كلمة مرور البيّاع (8+ أحرف)" required dir="ltr" autoComplete="new-password" className={`${input} text-left`} />
            </div>
            <label className="ck-adm-devices">
              عدد أجهزة البيّاع
              <input name="sellerMaxDevices" type="number" min={1} max={20} defaultValue={1} dir="ltr" aria-label="عدد أجهزة البيّاع" className="ck-adm-field ck-adm-field--num" />
            </label>
          </div>
        )}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <span className="ck-adm-muted text-xs font-bold">نوع الخدمة المطلوبة</span>
        <div className="grid gap-2 sm:grid-cols-2">
          {BUSINESS_OPTIONS.map((opt, idx) => (
            <label
              key={opt.value}
              className="ck-adm-option"
            >
              <input
                type="radio"
                name="businessType"
                value={opt.value}
                defaultChecked={idx === 2}
                className="mt-1 size-4 shrink-0"
              />
              <div className="min-w-0">
                <div className="ck-adm-title text-xs font-extrabold">{opt.label}</div>
                <div className="ck-adm-muted text-[11px] leading-snug">{opt.description}</div>
              </div>
            </label>
          ))}
        </div>
      </div>

      {state?.error && <p role="alert" className="ck-adm-note ck-adm-note--error">{state.error}</p>}
      {state?.ok && <p role="status" className="ck-adm-note ck-adm-note--ok">تم إنشاء حساب المشترك وتفعيل خدمته بنجاح</p>}

      <button disabled={pending} className="ck-adm-btn ck-adm-btn--primary ck-adm-btn--block min-h-12 text-sm">
        {pending ? "جارٍ الإنشاء..." : "إضافة المستخدم وتفعيل الخدمة"}
      </button>
    </form>
  );
}
