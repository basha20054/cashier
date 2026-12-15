import type { Lang } from "@/lib/i18n";

const WA_COPY: Record<
  Lang,
  {
    guestLabel: string;
    guestMsg: string;
    subscriberLabel: string;
    subscriberSub: string;
    subscriberMsg: string;
  }
> = {
  ar: {
    guestLabel: "للتواصل مع المدير العام",
    guestMsg: "السلام عليكم، أود الاستفسار عن نظام كاشير والحصول على حساب لتجربة البرنامج وتفعيله لنشاطي.",
    subscriberLabel: "للاستفسار والدعم الفني (واتساب)",
    subscriberSub: "تواصل مباشر مع المدير العام",
    subscriberMsg: "السلام عليكم، أنا مشترك في نظام كاشير وأود الاستفسار أو طلب مساعدة بخصوص حسابي.",
  },
  en: {
    guestLabel: "Contact General Manager",
    guestMsg: "Hello, I would like to inquire about the Cashier system and request an account for my business.",
    subscriberLabel: "Support & Inquiries (WhatsApp)",
    subscriberSub: "Direct chat with General Manager",
    subscriberMsg: "Hello, I am a Cashier subscriber and would like to ask a question or request support.",
  },
  es: {
    guestLabel: "Contactar al Gerente General",
    guestMsg: "Hola, me gustaría consultar sobre el sistema Cashier y solicitar una cuenta para mi negocio.",
    subscriberLabel: "Soporte y consultas (WhatsApp)",
    subscriberSub: "Contacto directo con el Gerente",
    subscriberMsg: "Hola, soy suscriptor de Cashier y me gustaría hacer una consulta o pedir soporte.",
  },
};

export default function WhatsAppSupportCard({
  lang,
  variant = "subscriber",
}: {
  lang: Lang;
  variant?: "guest" | "subscriber";
}) {
  const c = WA_COPY[lang];
  const title = variant === "guest" ? c.guestLabel : c.subscriberLabel;
  const msg = variant === "guest" ? c.guestMsg : c.subscriberMsg;
  const waUrl = `https://wa.me/972597487181?text=${encodeURIComponent(msg)}`;

  return (
    <a
      href={waUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-center gap-2.5 rounded-2xl border border-[#cdeed9] bg-white px-4 py-3 text-xs font-bold text-[#1b1f3b] shadow-sm transition hover:border-[#25D366] hover:bg-[#f2fcf5] active:scale-[0.99] dark:border-[#25D366]/35 dark:bg-[#171b33] dark:text-[#f5f6fb] dark:hover:bg-[#1c2838]"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#25D366] text-white shadow-sm" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12.03 2a9.97 9.97 0 0 0-8.6 15.01L2 22l5.13-1.39A9.97 9.97 0 1 0 12.03 2Zm5.82 14.09c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.93-4.37-.14-.19-1.18-1.57-1.18-3 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.78-.36h.56c.18 0 .42-.07.66.5.24.58.83 2.02.9 2.17.08.14.13.31.03.5-.1.19-.15.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.74 1.22 1.59 1.98 1.1.98 2.02 1.28 2.31 1.43.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.27.1 1.69.8 1.98.94.29.15.48.22.55.34.07.12.07.69-.17 1.37Z" />
        </svg>
      </span>
      <span className="flex flex-col text-start">
        <span>{title}</span>
        {variant === "subscriber" && <span className="text-[11px] font-normal text-[#646b8c] dark:text-[#a6aed0]">{c.subscriberSub}</span>}
        <span dir="ltr" className="text-[11px] font-semibold text-[#1c8a5f] dark:text-[#4ade80]">+972 59 748 7181</span>
      </span>
    </a>
  );
}
