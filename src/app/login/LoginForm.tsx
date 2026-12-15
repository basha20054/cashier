"use client";
import { useActionState } from "react";
import { tDict, type Lang } from "@/lib/i18n";
import WhatsAppSupportCard from "@/components/WhatsAppSupportCard";
import { login, type LoginState } from "./actions";

export default function LoginForm({ lang }: { lang: Lang }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, undefined);
  const t = tDict(lang);

  return (
    <>
      <div className="text-center">
        <div className="mx-auto mb-2 flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand-wordmark.png" alt="كاشير" className="h-16 w-auto object-contain" />
        </div>
        <p className="mt-1 text-sm text-[#646b8c]">{t.loginSubtitle}</p>
      </div>

      <form action={action} className="ck-card ck-card--elevated flex flex-col gap-4 border-[#e3e6f2]">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-bold text-[#646b8c]">{t.username}</span>
          <input name="username" autoComplete="username" required dir="ltr" className="min-h-12 rounded-xl border border-[#e3e6f2] px-3 text-left focus:border-[#4d56a7] focus:outline-none" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-bold text-[#646b8c]">{t.password}</span>
          <input name="password" type="password" autoComplete="current-password" required dir="ltr" className="min-h-12 rounded-xl border border-[#e3e6f2] px-3 text-left focus:border-[#4d56a7] focus:outline-none" />
        </label>
        {state?.error && <p role="alert" className="text-sm font-bold text-[#d64545]">{state.error}</p>}
        <button disabled={pending} className="min-h-12 rounded-xl bg-gradient-to-l from-[#4d56a7] to-[#666dbf] font-bold text-white shadow-[0_6px_16px_rgba(77,86,167,0.28)] transition active:scale-[0.99] disabled:opacity-60">
          {pending ? t.signingIn : t.signIn}
        </button>
      </form>

      <WhatsAppSupportCard lang={lang} variant="guest" />
    </>
  );
}
