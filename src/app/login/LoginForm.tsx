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
        {/* New App Icon (adapts to Light & Dark mode) */}
        <div className="mx-auto mb-2 size-24 overflow-hidden rounded-3xl shadow-[0_12px_28px_rgba(4,194,151,0.28)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.5)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png?v=4"
            alt="كاشير"
            className="size-full object-cover dark:hidden"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-dark.png?v=4"
            alt="كاشير"
            className="hidden size-full object-cover dark:block"
          />
        </div>
        {/* Old wordmark logo rendered as text underneath the new icon */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand-wordmark.png"
          alt="كاشير"
          className="mx-auto mb-1 h-9 w-auto object-contain dark:brightness-0 dark:invert"
        />
        <p className="mt-1 text-sm font-medium text-[#547276] dark:text-[#96b8bc]">{t.loginSubtitle}</p>
      </div>

      <form action={action} className="ck-card ck-card--elevated flex flex-col gap-4 rounded-3xl p-5">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#547276] dark:text-[#96b8bc]">{t.username}</span>
          <input
            name="username"
            autoComplete="username"
            required
            dir="ltr"
            className="min-h-12 rounded-xl border border-[#d5ece7] bg-white px-3 text-left text-[#0b2a2e] focus:border-[#04c297] focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#547276] dark:text-[#96b8bc]">{t.password}</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            dir="ltr"
            className="min-h-12 rounded-xl border border-[#d5ece7] bg-white px-3 text-left text-[#0b2a2e] focus:border-[#04c297] focus:outline-none"
          />
        </label>
        {state?.error && <p role="alert" className="text-sm font-bold text-[#d64545]">{state.error}</p>}
        <button
          disabled={pending}
          className="min-h-12 rounded-xl bg-gradient-to-l from-[#04c297] to-[#0d8190] font-bold text-white shadow-[0_6px_16px_rgba(4,194,151,0.32)] transition active:scale-[0.99] disabled:opacity-60"
        >
          {pending ? t.signingIn : t.signIn}
        </button>
      </form>

      <WhatsAppSupportCard lang={lang} variant="guest" />
    </>
  );
}
