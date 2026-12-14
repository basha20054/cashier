"use client";
import Image from "next/image";
import { useActionState } from "react";
import { tDict, type Lang } from "@/lib/i18n";
import { login, type LoginState } from "./actions";

const WA_CONTENT: Record<Lang, { label: string; msg: string }> = {
  ar: {
    label: "للتواصل مع المدير العام",
    msg: "السلام عليكم، أود الاستفسار عن نظام كاشير والحصول على حساب لتجربة البرنامج وتفعيله لنشاطي.",
  },
  en: {
    label: "Contact General Manager",
    msg: "Hello, I would like to inquire about the Cashier system and request an account for my business.",
  },
  es: {
    label: "Contactar al Gerente General",
    msg: "Hola, me gustaría consultar sobre el sistema Cashier y solicitar una cuenta para mi negocio.",
  },
};

export default function LoginForm({ lang }: { lang: Lang }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, undefined);
  const t = tDict(lang);
  const wa = WA_CONTENT[lang];
  const waUrl = `https://wa.me/972597487181?text=${encodeURIComponent(wa.msg)}`;

  return (
    <>
      <div className="text-center">
        <div className="mx-auto mb-2.5 inline-flex items-center justify-center rounded-3xl border border-[#e3e6f2] bg-white p-2.5 shadow-[0_10px_28px_rgba(77,86,167,0.16)]">
          <Image src="/logo.png" alt="كاشير" width={84} height={84} priority className="size-20 rounded-2xl object-contain" />
        </div>
        <div className="mx-auto my-1 flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand-wordmark.png" alt="كاشير" className="h-12 w-auto object-contain" />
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

      <a
        href={waUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-2.5 rounded-2xl border border-[#cdeed9] bg-white px-4 py-3 text-xs font-bold text-[#1b1f3b] shadow-sm transition hover:border-[#25D366] hover:bg-[#f2fcf5] active:scale-[0.99]"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#25D366] text-white shadow-sm" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12.03 2a9.97 9.97 0 0 0-8.6 15.01L2 22l5.13-1.39A9.97 9.97 0 1 0 12.03 2Zm5.82 14.09c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.93-4.37-.14-.19-1.18-1.57-1.18-3 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.78-.36h.56c.18 0 .42-.07.66.5.24.58.83 2.02.9 2.17.08.14.13.31.03.5-.1.19-.15.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.74 1.22 1.59 1.98 1.1.98 2.02 1.28 2.31 1.43.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.27.1 1.69.8 1.98.94.29.15.48.22.55.34.07.12.07.69-.17 1.37Z" />
          </svg>
        </span>
        <span className="flex flex-col text-start">
          <span>{wa.label}</span>
          <span dir="ltr" className="text-[11px] font-semibold text-[#1c8a5f]">+972 59 748 7181</span>
        </span>
      </a>
    </>
  );
}
