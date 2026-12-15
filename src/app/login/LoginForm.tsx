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
        {/* Adaptive Logo Square: Light mode = Indigo square + white wordmark | Dark mode = White square + black wordmark */}
        <div className="mx-auto mb-3 grid size-24 place-items-center rounded-3xl border border-[#3d4592]/20 bg-gradient-to-br from-[#4d56a7] to-[#38408b] p-3 shadow-[0_12px_30px_rgba(77,86,167,0.28)] dark:border-white/20 dark:bg-white dark:bg-none dark:shadow-[0_12px_30px_rgba(0,0,0,0.45)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand-wordmark.png"
            alt="كاشير"
            className="h-auto w-full object-contain brightness-0 invert dark:invert-0"
          />
        </div>
        <p className="mt-1 text-sm font-medium text-[#646b8c] dark:text-[#a6aed0]">{t.loginSubtitle}</p>
      </div>

      <form action={action} className="ck-card ck-card--elevated flex flex-col gap-4 rounded-3xl p-5">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#646b8c] dark:text-[#a6aed0]">{t.username}</span>
          <input
            name="username"
            autoComplete="username"
            required
            dir="ltr"
            className="min-h-12 rounded-xl border border-[#e3e6f2] bg-white px-3 text-left text-[#1b1f3b] focus:border-[#4d56a7] focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#646b8c] dark:text-[#a6aed0]">{t.password}</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            dir="ltr"
            className="min-h-12 rounded-xl border border-[#e3e6f2] bg-white px-3 text-left text-[#1b1f3b] focus:border-[#4d56a7] focus:outline-none"
          />
        </label>
        {state?.error && <p role="alert" className="text-sm font-bold text-[#d64545]">{state.error}</p>}
        <button
          disabled={pending}
          className="min-h-12 rounded-xl bg-gradient-to-l from-[#4d56a7] to-[#666dbf] font-bold text-white shadow-[0_6px_16px_rgba(77,86,167,0.32)] transition active:scale-[0.99] disabled:opacity-60"
        >
          {pending ? t.signingIn : t.signIn}
        </button>
      </form>

      <WhatsAppSupportCard lang={lang} variant="guest" />
    </>
  );
}
