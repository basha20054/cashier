"use client";
import { useActionState } from "react";
import Link from "next/link";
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
        <div className="mx-auto mb-3 size-24 overflow-hidden rounded-3xl shadow-[0_12px_28px_rgba(4,194,151,0.28)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.5)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png?v=5"
            alt="كاشير"
            className="size-full object-cover dark:hidden"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-dark.png?v=5"
            alt="كاشير"
            className="hidden size-full object-cover dark:block"
          />
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#0b2a2e] dark:text-[#eefaf7]">{t.appName}</h1>
        <p className="mt-1 text-sm font-medium text-[#547276] dark:text-[#8cb6ba]">{t.loginSubtitle}</p>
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

      <Link
        href="/trial"
        className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-[#04c297] bg-[#e8faf5] px-4 text-sm font-extrabold text-[#074f59] shadow-sm transition hover:bg-[#d2f5ec] dark:border-[#04c297]/60 dark:bg-[#0c282f] dark:text-[#5eead4]"
      >
        <span>✨</span>
        <span>أسبوع مجاني · جرّب النظام الآن</span>
      </Link>

      <WhatsAppSupportCard lang={lang} variant="guest" />
    </>
  );
}
