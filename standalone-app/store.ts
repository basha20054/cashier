import type { LocalDB, LocalAccount, MobileSnapshot, CurrencyCode, Debtor, DiningTable, PendingSyncItem } from "./types";

export const API_BASE = "https://cashier-pied.vercel.app";
const STORAGE_KEY = "cashier_standalone_db_v1";

/** Always a real UUID: the server only accepts UUIDs as sync keys, also on old phones without randomUUID */
export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const b = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(b);
  } else {
    for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  }
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Kinds the server makes safe to send twice when they carry a clientUuid */
const KEYED_KINDS: readonly PendingSyncItem["kind"][] = ["EXPENSE", "PURCHASE", "CHARGING_START"];

/**
 * What goes to the server for one queued change. Expenses, purchases and charging tickets get the
 * queue item's own id as their clientUuid, so a change sent again after a lost answer is not saved twice.
 */
export function syncBody(item: PendingSyncItem): { kind: PendingSyncItem["kind"]; payload: unknown } {
  const payload = item.payload as Record<string, unknown> | null;
  if (KEYED_KINDS.includes(item.kind) && payload && typeof payload === "object" && !payload.clientUuid && UUID_RE.test(item.id)) {
    return { kind: item.kind, payload: { ...payload, clientUuid: item.id } };
  }
  return { kind: item.kind, payload: item.payload };
}

export const EMPTY_DB: LocalDB = {
  accounts: [],
  activeAccountId: null,
  authToken: null,
  deviceId: null,
  pendingSync: [],
  lang: "ar",
  categories: [],
  products: [],
  tables: [],
  invoices: [],
  debtors: [],
  debtEntries: [],
  chargingTickets: [],
  expenses: [],
  purchases: [],
};

export function loadDB(): LocalDB {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY_DB };
    const parsed = JSON.parse(raw) as Partial<LocalDB>;
    return {
      ...EMPTY_DB,
      ...parsed,
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      authToken: typeof parsed.authToken === "string" ? parsed.authToken : null,
      deviceId: typeof parsed.deviceId === "string" ? parsed.deviceId : null,
      pendingSync: Array.isArray(parsed.pendingSync) ? parsed.pendingSync : [],
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      products: Array.isArray(parsed.products) ? parsed.products : [],
      tables: Array.isArray(parsed.tables) ? parsed.tables : [],
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      debtors: Array.isArray(parsed.debtors) ? parsed.debtors : [],
      debtEntries: Array.isArray(parsed.debtEntries) ? parsed.debtEntries : [],
      chargingTickets: Array.isArray(parsed.chargingTickets) ? parsed.chargingTickets : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
    };
  } catch {
    return { ...EMPTY_DB };
  }
}

/** Server tables, with the unpaid orders that exist only on this device put back on them. */
function mergeTables(local: DiningTable[], server: DiningTable[], accId: string): DiningTable[] {
  const open = local.filter((t) => t.localOrder);
  const kept = new Set<string>();
  const merged = server.map((t) => {
    // A table added here gets its real id from the server, so the name is the second key
    const mine = open.find((o) => o.id === t.id) ?? open.find((o) => o.name === t.name && !server.some((s) => s.id === o.id));
    if (!mine) return { ...t, accountId: accId };
    kept.add(mine.id);
    return { ...t, accountId: accId, items: mine.items, status: mine.status, localOrder: true };
  });
  // The table was deleted elsewhere while its order is still unpaid
  return [...merged, ...open.filter((o) => !kept.has(o.id))];
}

export function mergeSnapshotIntoDB(
  db: LocalDB,
  account: LocalAccount,
  snapshot: MobileSnapshot,
  extra?: { authToken?: string | null; deviceId?: string | null }
): LocalDB {
  const accId = account.id;
  const otherAccounts = db.accounts.filter((a) => a.id !== accId);
  return {
    ...db,
    accounts: [...otherAccounts, { ...account, lastInvoiceNumber: snapshot.lastInvoiceNumber }],
    activeAccountId: accId,
    authToken: extra?.authToken !== undefined ? extra.authToken : db.authToken,
    deviceId: extra?.deviceId !== undefined ? extra.deviceId : db.deviceId,
    categories: [
      ...db.categories.filter((c) => c.accountId !== accId),
      ...(snapshot.categories ?? []).map((c) => ({ ...c, accountId: accId })),
    ],
    products: [
      ...db.products.filter((p) => p.accountId !== accId),
      ...(snapshot.products ?? []).map((p) => ({ ...p, accountId: accId })),
    ],
    tables: [
      ...db.tables.filter((t) => t.accountId !== accId),
      ...mergeTables(db.tables.filter((t) => t.accountId === accId), snapshot.tables ?? [], accId),
    ],
    debtors: [
      ...db.debtors.filter((d) => d.accountId !== accId),
      ...(snapshot.debtors ?? []).map((d) => ({ ...d, accountId: accId })),
    ],
    debtEntries: [
      ...db.debtEntries.filter((e) => e.accountId !== accId),
      ...(snapshot.debtEntries ?? []).map((e) => ({ ...e, accountId: accId })),
    ],
    chargingTickets: [
      ...db.chargingTickets.filter((t) => t.accountId !== accId),
      ...(snapshot.chargingTickets ?? []).map((t) => ({ ...t, accountId: accId })),
    ],
    invoices: [
      ...db.invoices.filter((i) => i.accountId !== accId),
      ...(snapshot.invoices ?? []).map((i) => ({ ...i, accountId: accId })),
    ],
    expenses: [
      ...db.expenses.filter((e) => e.accountId !== accId),
      ...(snapshot.expenses ?? []).map((e) => ({ ...e, accountId: accId })),
    ],
    purchases: [
      ...db.purchases.filter((p) => p.accountId !== accId),
      ...(snapshot.purchases ?? []).map((p) => ({ ...p, accountId: accId })),
    ],
  };
}

/**
 * Takes the server's data without losing this phone's changes that are still waiting to be sent:
 * while some wait, only the account itself (role, subscription) is updated, and the shop's data
 * follows on the next sync round, once they have arrived.
 */
export function mergeSnapshotSafely(db: LocalDB, account: LocalAccount, snapshot: MobileSnapshot): LocalDB {
  const mine = db.accounts.find((a) => a.id === account.id);
  const waiting = (db.pendingSync ?? []).some((q) => canSend(q, mine) || canSend(q, account));
  if (!waiting) return mergeSnapshotIntoDB(db, account, snapshot);
  return {
    ...db,
    accounts: db.accounts.map((a) => (a.id === account.id ? { ...a, ...account, lastInvoiceNumber: a.lastInvoiceNumber } : a)),
  };
}

export function saveDB(db: LocalDB): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore storage quota errors
  }
}

export function formatMoney(cents: number, currency: CurrencyCode = "ILS"): string {
  const sym = currency === "EUR" ? "€" : "₪";
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents) / 100;
  return `${sign}${sym}${abs.toFixed(2)}`;
}

export function parseMoneyToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function todayYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDaysYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

export function fmtTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function fmtDateTime(iso: string): string {
  return new Intl.DateTimeFormat("ar-EG", {
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** The debtor after a new debt (negative) or a payment (positive) */
export function applyDebt(d: Debtor, amountCents: number, now: string): Debtor {
  const balanceCents = d.balanceCents + amountCents;
  const restart = amountCents > 0 || d.balanceCents >= 0; // a payment, or the first debt after being clear
  return { ...d, balanceCents, updatedAt: now, owingSince: balanceCents < 0 ? (restart ? now : (d.owingSince ?? now)) : undefined };
}

const SELLER_KINDS: readonly PendingSyncItem["kind"][] = ["SALE", "TABLE_CREATE", "CHARGING_START"];

/** Changes this person can send. On a shared device the manager's changes wait for the manager. */
export function canSend(item: PendingSyncItem, account: LocalAccount | undefined): boolean {
  if (account?.isMarketer) return false;
  if (item.accountId && item.accountId !== account?.id) return false;
  return account?.role !== "WAITER" || SELLER_KINDS.includes(item.kind);
}

export function getNextInvoiceNumber(db: LocalDB, accountId: string): number {
  const nums = db.invoices.filter((i) => i.accountId === accountId).map((i) => i.number);
  const last = db.accounts.find((a) => a.id === accountId)?.lastInvoiceNumber ?? 0;
  return Math.max(last, ...nums) + 1;
}

export type LocalSubscriptionState = "ACTIVE" | "EXPIRING_SOON" | "GRACE_PERIOD" | "READ_ONLY" | "SUSPENDED";

export function getLocalSubscriptionStatus(account: LocalAccount, nowMs: number) {
  const isActive = account.isActive !== false;
  const plan = account.subscriptionPlan ?? (account.isTrial ? "TRIAL" : "PRO");
  const rawEnd = account.subscriptionEndDate ?? (account.isTrial ? account.trialExpiresAt : null);

  if (!isActive) {
    return { plan, endDateIso: rawEnd ?? null, state: "SUSPENDED" as LocalSubscriptionState, daysRemaining: 0, graceDaysLeft: 0, canCreateInvoices: false };
  }
  if (!rawEnd) {
    return { plan, endDateIso: null, state: "ACTIVE" as LocalSubscriptionState, daysRemaining: 999, graceDaysLeft: 0, canCreateInvoices: true };
  }

  const endMs = new Date(rawEnd).getTime();
  const DAY_MS = 86_400_000;
  const diffMs = endMs - nowMs;
  const daysRemaining = Math.ceil(diffMs / DAY_MS);

  if (diffMs > 0) {
    return {
      plan,
      endDateIso: rawEnd,
      state: (daysRemaining <= 5 ? "EXPIRING_SOON" : "ACTIVE") as LocalSubscriptionState,
      daysRemaining,
      graceDaysLeft: 0,
      canCreateInvoices: true,
    };
  }

  const expiredDays = Math.floor((nowMs - endMs) / DAY_MS);
  if (expiredDays < 3) {
    return {
      plan,
      endDateIso: rawEnd,
      state: "GRACE_PERIOD" as LocalSubscriptionState,
      daysRemaining: 0,
      graceDaysLeft: 3 - expiredDays,
      canCreateInvoices: true,
    };
  }

  return {
    plan,
    endDateIso: rawEnd,
    state: "READ_ONLY" as LocalSubscriptionState,
    daysRemaining: 0,
    graceDaysLeft: 0,
    canCreateInvoices: false,
  };
}
