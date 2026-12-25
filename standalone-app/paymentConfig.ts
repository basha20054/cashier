export type TransferMethodId = "PALPAY" | "JAWWAL_PAY" | "BANK_TRANSFER" | "IBURAQ";

export const MANAGER_TRANSFER_ACCOUNTS: Record<
  TransferMethodId,
  {
    label: string;
    subtitle?: string;
    accountNumber: string | null;
    emptyMessage?: string;
  }
> = {
  PALPAY: {
    label: "PalPay محفظتي",
    accountNumber: "0597487181",
  },
  JAWWAL_PAY: {
    label: "Jawwal Pay",
    accountNumber: "0597487181",
  },
  IBURAQ: {
    label: "iBuraq",
    subtitle: "تحويل من البنك للمحفظة",
    accountNumber: "090001495152376004000",
  },
  BANK_TRANSFER: {
    label: "حساب بنكي",
    accountNumber: null,
    emptyMessage: "تواصل معنا عبر الواتساب للحصول على رقم الحساب",
  },
};
