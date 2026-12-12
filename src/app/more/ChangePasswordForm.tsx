"use client";
import { useActionState } from "react";
import { changeOwnPassword, type PasswordState } from "./password-actions";

const field = "min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm";

export default function ChangePasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changeOwnPassword, undefined);
  return (
    <form action={action} className="ck-card flex flex-col gap-2">
      <b className="text-sm text-[#1b1f3b]">تغيير كلمة المرور</b>
      <input
        name="currentPassword"
        type="password"
        required
        dir="ltr"
        placeholder="كلمة المرور الحالية"
        className={`${field} text-left`}
      />
      <input
        name="newPassword"
        type="password"
        required
        minLength={8}
        dir="ltr"
        placeholder="كلمة المرور الجديدة (8 أحرف فأكثر)"
        className={`${field} text-left`}
      />
      <input
        name="confirmPassword"
        type="password"
        required
        minLength={8}
        dir="ltr"
        placeholder="تأكيد كلمة المرور الجديدة"
        className={`${field} text-left`}
      />
      {state?.error && <p role="alert" className="text-xs font-bold text-[#d64545]">{state.error}</p>}
      {state?.ok && <p role="status" className="text-xs font-bold text-[#1c8a5f]">تم تغيير كلمة المرور بنجاح ✓</p>}
      <button disabled={pending} className="min-h-11 rounded-xl bg-[#4d56a7] text-sm font-bold text-white disabled:opacity-60">
        {pending ? "جارٍ التحديث..." : "تحديث كلمة المرور"}
      </button>
    </form>
  );
}
