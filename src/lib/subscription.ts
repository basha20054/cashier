import crypto from "node:crypto";

export type SubscriptionPlan = "TRIAL" | "BASIC" | "PRO";
export type SubscriptionState = "ACTIVE" | "EXPIRING_SOON" | "GRACE_PERIOD" | "READ_ONLY" | "SUSPENDED";

export const SUBSCRIPTION_PLANS = {
  BASIC: {
    id: "BASIC" as const,
    name: "الباقة الأساسية",
    description: "محل واحد · جهاز واحد · عمل كامل أوفلاين وأونلاين",
    maxDevices: 1,
    monthlyCents: 5000, // 50 ILS
    yearlyCents: 48000, // 480 ILS (خصم 20%)
  },
  PRO: {
    id: "PRO" as const,
    name: "الباقة المتقدمة",
    description: "حتى 5 أجهزة/كاشير · تقارير متقدمة وصلاحيات",
    maxDevices: 5,
    monthlyCents: 9000, // 90 ILS
    yearlyCents: 86400, // 864 ILS (خصم 20%)
  },
};

export const PAYMENT_CHANNELS = [
  { id: "PALPAY", label: "PalPay محفظتي", details: "التحويل عبر تطبيق PalPay" },
  { id: "JAWWAL_PAY", label: "Jawwal Pay", details: "التحويل عبر محفظة جوال باي" },
  { id: "BANK_TRANSFER", label: "حساب بنكي", details: "بنك فلسطين / تحويل بنكي" },
  { id: "IBURAQ", label: "iBuraq", details: "التحويل الفوري عبر نظام iBuraq" },
] as const;

const DAY_MS = 86_400_000;
const GRACE_DAYS = 3;
const WARN_DAYS = 5;

function getSignSecret(): string {
  return process.env.AUTH_SECRET || process.env.SESSION_SECRET || "cashier-offline-sub-key-v1";
}

export function signSubscriptionPayload(
  storeId: string,
  plan: string,
  endDateIso: string | null,
  isActive: boolean,
): string {
  const raw = `${storeId}|${plan}|${endDateIso ?? ""}|${isActive ? "1" : "0"}`;
  return crypto.createHmac("sha256", getSignSecret()).update(raw).digest("hex").slice(0, 32);
}

export function computeSubscriptionStatus(
  input: {
    isActive?: boolean;
    isTrial?: boolean;
    trialExpiresAt?: Date | string | null;
    subscriptionPlan?: string | null;
    subscriptionEndDate?: Date | string | null;
  },
  nowMs = Date.now(),
) {
  const isActive = input.isActive !== false;
  const plan = (input.subscriptionPlan || (input.isTrial ? "TRIAL" : "PRO")) as SubscriptionPlan;
  const rawEnd = input.subscriptionEndDate ?? (input.isTrial ? input.trialExpiresAt : null);
  const endDate = rawEnd ? new Date(rawEnd) : null;

  if (!isActive) {
    return {
      plan,
      endDateIso: endDate ? endDate.toISOString() : null,
      isActive: false,
      state: "SUSPENDED" as SubscriptionState,
      daysRemaining: 0,
      graceDaysLeft: 0,
      canCreateInvoices: false,
    };
  }

  if (!endDate) {
    return {
      plan,
      endDateIso: null,
      isActive: true,
      state: "ACTIVE" as SubscriptionState,
      daysRemaining: 999,
      graceDaysLeft: 0,
      canCreateInvoices: true,
    };
  }

  const diffMs = endDate.getTime() - nowMs;
  const daysRemaining = Math.ceil(diffMs / DAY_MS);

  if (diffMs > 0) {
    const state: SubscriptionState = daysRemaining <= WARN_DAYS ? "EXPIRING_SOON" : "ACTIVE";
    return {
      plan,
      endDateIso: endDate.toISOString(),
      isActive: true,
      state,
      daysRemaining,
      graceDaysLeft: 0,
      canCreateInvoices: true,
    };
  }

  const expiredDays = Math.floor((nowMs - endDate.getTime()) / DAY_MS);
  if (expiredDays < GRACE_DAYS) {
    return {
      plan,
      endDateIso: endDate.toISOString(),
      isActive: true,
      state: "GRACE_PERIOD" as SubscriptionState,
      daysRemaining: 0,
      graceDaysLeft: GRACE_DAYS - expiredDays,
      canCreateInvoices: true,
    };
  }

  return {
    plan,
    endDateIso: endDate.toISOString(),
    isActive: true,
    state: "READ_ONLY" as SubscriptionState,
    daysRemaining: 0,
    graceDaysLeft: 0,
    canCreateInvoices: false,
  };
}
