export type PaymentProviderId = "BANK_OF_PALESTINE" | "PALPAY" | "JAWWAL_PAY";

export type PaymentProviderOption = {
  id: PaymentProviderId;
  label: string;
  logo: string;
};

export const PAYMENT_PROVIDERS: readonly PaymentProviderOption[] = [
  {
    id: "BANK_OF_PALESTINE",
    label: "بنك فلسطين",
    logo: "/banks/bank-of-palestine.png",
  },
  {
    id: "PALPAY",
    label: "بال بي",
    logo: "/banks/palpay.png",
  },
  {
    id: "JAWWAL_PAY",
    label: "جوال بي",
    logo: "/banks/jawwal-pay.jpg",
  },
] as const;

export function getPaymentProvider(id: string | null | undefined): PaymentProviderOption | null {
  if (!id) return null;
  return PAYMENT_PROVIDERS.find((p) => p.id === id) ?? null;
}
