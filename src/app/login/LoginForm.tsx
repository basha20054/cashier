"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { tDict, type Lang } from "@/lib/i18n";
import WhatsAppSupportCard from "@/components/WhatsAppSupportCard";
import { login, type LoginState } from "./actions";

export default function LoginForm({ lang }: { lang: Lang }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, undefined);
  const t = tDict(lang);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <>
      <div className="text-center">
        {/* New App Icon (adapts to Light & Dark mode) */}
        <div className="ck-auth__logo mx-auto mb-3">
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
            autoCapitalize="none"
            className="ck-input"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#547276] dark:text-[#96b8bc]">{t.password}</span>
          <span className="ck-auth__password">
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              dir="ltr"
              className="ck-input"
            />
            <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={t.password} aria-pressed={showPassword}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
                <circle cx="12" cy="12" r="3" />
                {showPassword && <path d="M4 20L20 4" />}
              </svg>
            </button>
          </span>
        </label>
        {state?.error && <p role="alert" className="ck-auth__error">{state.error}</p>}
        <button
          disabled={pending}
          className="ck-btn ck-btn--primary"
        >
          {pending ? t.signingIn : t.signIn}
        </button>
      </form>

      <div className="ck-card ck-auth__help">
        <Link href="/trial" className="ck-help-row ck-help-row--plans">
          <b>تجربة مجانية 14 يوماً · جرّب النظام الآن</b>
          <span aria-hidden="true">‹</span>
        </Link>
        <WhatsAppSupportCard lang={lang} variant="guest" asRow />
      </div>
    </>
  );
}
