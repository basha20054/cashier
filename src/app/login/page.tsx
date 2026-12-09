"use client";
import Image from "next/image";
import { useActionState } from "react";
import { login, type LoginState } from "./actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, undefined);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <div className="mx-auto mb-3 inline-flex items-center justify-center rounded-3xl border border-[#e3e6f2] bg-white p-2.5 shadow-[0_10px_28px_rgba(77,86,167,0.16)]">
          <Image src="/logo.png" alt="شعار التطبيق" width={88} height={88} priority className="size-22 rounded-2xl object-contain" />
        </div>
        <h1 className="text-3xl font-extrabold text-[#3d4592]">Cashier</h1>
        <p className="mt-1 text-sm text-[#646b8c]">دفتر الحسابات والكاشير · سجّل الدخول للمتابعة</p>
      </div>
      <form action={action} className="ck-card ck-card--elevated flex flex-col gap-4 border-[#e3e6f2]">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-bold text-[#646b8c]">اسم المستخدم</span>
          <input name="username" autoComplete="username" required dir="ltr" className="min-h-12 rounded-xl border border-[#e3e6f2] px-3 text-left focus:border-[#4d56a7] focus:outline-none" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-bold text-[#646b8c]">كلمة المرور</span>
          <input name="password" type="password" autoComplete="current-password" required dir="ltr" className="min-h-12 rounded-xl border border-[#e3e6f2] px-3 text-left focus:border-[#4d56a7] focus:outline-none" />
        </label>
        {state?.error && <p role="alert" className="text-sm font-bold text-[#d64545]">{state.error}</p>}
        <button disabled={pending} className="min-h-12 rounded-xl bg-gradient-to-l from-[#4d56a7] to-[#666dbf] font-bold text-white shadow-[0_6px_16px_rgba(77,86,167,0.28)] transition active:scale-[0.99] disabled:opacity-60">
          {pending ? "جارٍ الدخول..." : "دخول"}
        </button>
      </form>
    </main>
  );
}
