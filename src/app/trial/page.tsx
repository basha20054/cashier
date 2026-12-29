import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getDeviceIdFromCookie, getSessionUser } from "@/lib/session";
import { hashDeviceClaim, TRIAL_DAYS } from "@/lib/trial";
import { getLang } from "@/lib/i18n-server";
import WhatsAppSupportCard from "@/components/WhatsAppSupportCard";
import TrialForm from "./TrialForm";

export default async function TrialPage() {
  const user = await getSessionUser();
  if (user) redirect("/");

  const lang = await getLang();
  const deviceId = await getDeviceIdFromCookie();
  const claim = deviceId
    ? await db.trialClaim.findUnique({ where: { ipHash: hashDeviceClaim(deviceId) } })
    : null;

  return (
    <main className="ck-auth flex min-h-dvh flex-col items-center justify-center p-5">
      <div className="ck-stack w-full max-w-md" style={{ gap: 16 }}>
      <div className="text-center">
        <div className="ck-auth__logo mx-auto mb-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png?v=5" alt="كاشير" className="size-full object-cover dark:hidden" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-dark.png?v=5" alt="كاشير" className="hidden size-full object-cover dark:block" />
        </div>
        <h1 className="text-xl font-extrabold text-[#0b2a2e] dark:text-[#eefaf7]">تجربة مجانية {TRIAL_DAYS} يوماً · كاشير</h1>
      </div>

      {claim ? (
        <div className="ck-card ck-card--elevated flex flex-col gap-4 rounded-3xl p-5 text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#fdeaea] text-2xl text-[#d64545]">
            ⏳
          </div>
          <h2 className="text-base font-extrabold text-[#0b2a2e] dark:text-[#eefaf7]">
            {claim.expiresAt <= new Date()
              ? "انتهت مدة التجربة المجانية"
              : "تم استخدام التجربة المجانية على هذا الجهاز"}
          </h2>
          <p className="text-xs leading-relaxed text-[#547276] dark:text-[#8cb6ba]">
            {claim.expiresAt <= new Date()
              ? `لقد انتهت فترة التجربة المجانية (${TRIAL_DAYS} يوماً) المرتبطة بجهازك، وتم إغلاق الحساب التجريبي نهائياً. للاشتراك وتفعيل حساب دائم تواصل مع المدير العام.`
              : `تم تفعيل التجربة المجانية (${TRIAL_DAYS} يوماً) مسبقاً على هذا الجهاز، ولا يمكن فتح أكثر من حساب تجريبي واحد لكل جهاز.`}
          </p>
          <WhatsAppSupportCard lang={lang} variant="guest" />
          <Link
            href="/login"
            className="flex min-h-11 items-center justify-center rounded-xl bg-[#0b888f] text-sm font-bold text-white"
          >
            العودة لصفحة تسجيل الدخول
          </Link>
        </div>
      ) : (
        <>
          <TrialForm />
          <WhatsAppSupportCard lang={lang} variant="guest" />
        </>
      )}
      </div>
    </main>
  );
}
