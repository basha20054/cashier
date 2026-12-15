"use client";
import { PAYMENT_PROVIDERS, type PaymentProviderId } from "@/lib/payment-providers";

export default function BankProviderPicker({
  value,
  onChange,
}: {
  value: PaymentProviderId;
  onChange: (next: PaymentProviderId) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {PAYMENT_PROVIDERS.map((p) => {
        const selected = value === p.id;
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange(p.id)}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-2 text-center transition ${
              selected
                ? "border-[#0b888f] bg-[#e8faf5] ring-2 ring-[#0b888f]/30"
                : "border-[#d7ece7] bg-white hover:border-[#04c297]"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.logo}
              alt={p.label}
              className="size-12 rounded-xl object-cover shadow-xs"
            />
            <span className="text-[11px] font-extrabold text-[#0b2a2e]">{p.label}</span>
          </button>
        );
      })}
    </div>
  );
}
