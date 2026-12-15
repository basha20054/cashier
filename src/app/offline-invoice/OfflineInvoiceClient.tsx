"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatMoney } from "@/lib/money";
import { formatQty } from "@/lib/business";
import { getPaymentProvider } from "@/lib/payment-providers";
import { getOfflineInvoice, OFFLINE_EVENT, type OfflineInvoiceRecord } from "@/lib/offline-db";

const METHOD = { CASH: "نقدي", DIGITAL: "إلكتروني", DEBT: "دين" } as const;

export default function OfflineInvoiceClient() {
  const sp = useSearchParams();
  const uuid = sp.get("uuid") ?? "";
  const [inv, setInv] = useState<OfflineInvoiceRecord | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchLocal = () => {
      if (!uuid) {
        Promise.resolve().then(() => {
          if (active) setLoaded(true);
        });
        return;
      }
      getOfflineInvoice(uuid).then((row) => {
        if (!active) return;
        setInv(row);
        setLoaded(true);
      });
    };
    fetchLocal();
    window.addEventListener(OFFLINE_EVENT, fetchLocal);
    return () => {
      active = false;
      window.removeEventListener(OFFLINE_EVENT, fetchLocal);
    };
  }, [uuid]);

  if (!loaded) {
    return <div className="ck-card text-sm text-[#646b8c]">جارٍ تحميل الإيصال...</div>;
  }

  if (!inv) {
    return (
      <div className="ck-card flex flex-col gap-3">
        <p className="text-sm text-[#646b8c]">لم يتم العثور على الإيصال المحلي.</p>
        <Link href="/" className="flex min-h-11 items-center justify-center rounded-xl bg-[#4d56a7] font-bold text-white">
          العودة للتطبيق
        </Link>
      </div>
    );
  }

  const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short" }).format(
    new Date(inv.createdAt),
  );

  return (
    <div className="ck-stack">
      <div className="print:hidden">
        {inv.syncedInvoiceId ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#c4e2d0] bg-[#e0f5ec] px-3 py-2.5 text-xs font-bold text-[#1c8a5f]">
            <span>تمت مزامنة الفاتورة مع السيرفر ✓</span>
            <Link href={`/invoices/${inv.syncedInvoiceId}`} className="underline">
              عرض الفاتورة الرسمية
            </Link>
          </div>
        ) : (
          <div className="rounded-xl border border-[#ffd5a8] bg-[#fff3e4] px-3 py-2.5 text-xs font-bold text-[#7a4212]">
            فاتورة محفوظة محلياً (بانتظار عودة الإنترنت للمزامنة التلقائية)
          </div>
        )}
      </div>

      <article className="ck-card flex flex-col gap-3 print:border-0 print:shadow-none">
        <header className="text-center">
          <h2 className="text-xl font-extrabold">{inv.branchName}</h2>
          <p className="text-sm text-[#646b8c]">
            {inv.syncedInvoiceId ? "فاتورة متزامنة" : "إيصال بيع (بانتظار المزامنة)"}
          </p>
        </header>
        <div className="flex justify-between text-xs text-[#646b8c]">
          <span>{inv.tableName}</span>
          <span dir="ltr">{when}</span>
        </div>
        <div className="text-xs text-[#646b8c]">الكاشير: {inv.cashierName}</div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#e3e6f2] text-right text-[#646b8c]">
              <th className="py-1.5">الصنف</th>
              <th>الكمية</th>
              <th>السعر</th>
              <th>المجموع</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((i, idx) => (
              <tr key={idx} className="border-b border-[#f5f6fb]">
                <td className="py-1.5">{i.name}</td>
                <td className="ck-num">{formatQty(i.qty)}</td>
                <td className="ck-num">{formatMoney(i.unitPriceCents)}</td>
                <td className="ck-num font-bold">{formatMoney(Math.round(i.qty * i.unitPriceCents))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex justify-between text-xl font-extrabold">
          <span>الإجمالي</span>
          <span className="ck-num text-[#4d56a7]">{formatMoney(inv.totalCents)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#646b8c]">
          <span>طريقة الدفع: {METHOD[inv.method]}</span>
          {(() => {
            const prov = getPaymentProvider(inv.provider);
            if (!prov) return null;
            return (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#eef0fa] px-2 py-0.5 text-[11px] font-bold text-[#3d4592]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={prov.logo} alt={prov.label} className="size-4 rounded object-cover" />
                {prov.label}
              </span>
            );
          })()}
        </div>
      </article>

      <div className="flex flex-wrap gap-2 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-12 flex-1 rounded-xl bg-[#4d56a7] px-3 font-bold text-white"
        >
          طباعة
        </button>
        <Link
          href="/"
          className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-[#e3e6f2] bg-white px-3 font-bold"
        >
          العودة للتطبيق
        </Link>
      </div>
    </div>
  );
}
