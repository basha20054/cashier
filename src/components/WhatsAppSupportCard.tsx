import type { Lang } from "@/lib/i18n";
import WhatsAppIcon from "./WhatsAppIcon";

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
  asRow = false,
}: {
  lang: Lang;
  variant?: "guest" | "subscriber";
  /** Plain row inside another card (sign-in page) */
  asRow?: boolean;
}) {
  const c = WA_COPY[lang];
  const title = variant === "guest" ? c.guestLabel : c.subscriberLabel;
  const msg = variant === "guest" ? c.guestMsg : c.subscriberMsg;
  const waUrl = `https://wa.me/972597487181?text=${encodeURIComponent(msg)}`;

  if (asRow) {
    return (
      <a href={waUrl} target="_blank" rel="noopener noreferrer" className="ck-help-row">
        <span className="ck-help-row__main">
          <span className="ck-wa-badge" aria-hidden="true">
            <WhatsAppIcon />
          </span>
          <span className="text-xs font-bold">{title}</span>
        </span>
        <span dir="ltr" className="ck-help-row__go">+972 59 748 7181</span>
      </a>
    );
  }

  return (
    <a
      href={waUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-center gap-2.5 rounded-2xl border border-[#cdeed9] bg-white px-4 py-3 text-xs font-bold text-[#0b2a2e] shadow-sm transition hover:border-[#25D366] hover:bg-[#f2fcf5] active:scale-[0.99] dark:border-[#25D366]/35 dark:bg-[#0c282f] dark:text-[#f2fbf8] dark:hover:bg-[#1c2838]"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#25D366] text-white shadow-sm" aria-hidden="true">
        <WhatsAppIcon />
      </span>
      <span className="flex flex-col text-start">
        <span>{title}</span>
        {variant === "subscriber" && <span className="text-[11px] font-normal text-[#547276] dark:text-[#8cb6ba]">{c.subscriberSub}</span>}
        <span dir="ltr" className="text-[11px] font-semibold text-[#1c8a5f] dark:text-[#4ade80]">+972 59 748 7181</span>
      </span>
    </a>
  );
}
