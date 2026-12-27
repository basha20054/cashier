import { formatMoney } from "./money";

// Debtor rules shared by the website and the mobile app. No server code here.
// Balances are negative when the customer owes. Entries: negative = debt, positive = payment.

export const LATE_AFTER_DAYS = 30;
const DAY_MS = 86_400_000;

/** What is left of the agreed limit. null = no limit was set. */
export function creditLeft(limitCents: number | null | undefined, balanceCents: number): number | null {
  return limitCents == null ? null : Math.max(0, limitCents + balanceCents);
}

export const overLimit = (left: number | null | undefined, amountCents: number | null) =>
  left != null && amountCents != null && amountCents > left;

/** Asks before a debt that passes the limit. true = go on. */
export function confirmOverLimit(name: string, left: number | null | undefined, amountCents: number | null, currency: string): boolean {
  if (!overLimit(left, amountCents)) return true;
  return window.confirm(
    `تنبيه: الدين الجديد ${formatMoney(amountCents!, currency)} بيتجاوز سقف الدين لـ «${name}».\nالمتبقي من السقف: ${formatMoney(left!, currency)}\n\nبدك تكمّل؟`,
  );
}

/** Start of the wait: the last payment while still owing, or the first unpaid debt if none was made. */
export function owingSince(balanceCents: number, entries: { amountCents: number; createdAt: Date | string }[]): string | null {
  if (balanceCents >= 0) return null;
  const newestFirst = entries
    .map((e) => ({ amountCents: e.amountCents, at: new Date(e.createdAt).getTime() }))
    .sort((a, b) => b.at - a.at);
  let balance = balanceCents;
  let since: number | null = null;
  for (const e of newestFirst) {
    since = e.at;
    if (e.amountCents > 0) break;
    balance -= e.amountCents;
    if (balance >= 0) break; // before this debt nothing was owed
  }
  return since === null ? null : new Date(since).toISOString();
}

/** Days waited, once it is long enough to call the customer late. */
export function lateDays(since: string | null | undefined, nowMs: number): number | null {
  if (!since) return null;
  const days = Math.floor((nowMs - new Date(since).getTime()) / DAY_MS);
  return days >= LATE_AFTER_DAYS ? days : null;
}

/** 059… -> 97259…. A number typed with its country code (+970, 00970, 970…) is kept as it is. */
export function whatsappNumber(raw: string | null | undefined): string | null {
  const latin = (raw ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  let digits = latin.replace(/\D/g, "").replace(/^00/, "");
  if (/^0\d{8,9}$/.test(digits)) digits = `972${digits.slice(1)}`;
  else if (/^5\d{8}$/.test(digits)) digits = `972${digits}`;
  return /^\d{10,15}$/.test(digits) ? digits : null;
}

export type DebtMovement = {
  amountCents: number;
  createdAt: string;
  note?: string | null;
  invoiceNumber?: number | null;
  items?: { name: string; qty: number }[];
};

const day = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Hebron" });

function movementLine(m: DebtMovement, currency: string): string {
  const money = formatMoney(Math.abs(m.amountCents), currency);
  const what = m.items?.length
    ? m.items.map((i) => (i.qty === 1 ? i.name : `${i.name} ×${i.qty}`)).join("، ")
    : (m.note ?? "");
  const invoice = m.invoiceNumber ? ` (فاتورة ${m.invoiceNumber})` : "";
  return `${m.amountCents < 0 ? "🔸 دين" : "✅ سداد"} ${day.format(new Date(m.createdAt))}: *${money}*${invoice}${what ? `\n${what}` : ""}`;
}

// WhatsApp refuses very long links, so a long account keeps its newest movements in the link
const MAX_LINK = 6500;

/** Account statement as a WhatsApp message. `older` counts the movements folded into one line to fit. */
export function debtStatement(d: {
  shopName: string;
  name: string;
  phone: string | null | undefined;
  balanceCents: number;
  currency: string;
  movements: DebtMovement[];
}): { url: string | null; full: string; older: number } {
  const list = [...d.movements].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const text = (skip: number) => {
    const shown = list.slice(skip);
    const before = d.balanceCents - shown.reduce((s, m) => s + m.amountCents, 0);
    return [
      `مرحبا ${d.name}،`,
      `هاد كشف حسابك عند *${d.shopName}*:`,
      "",
      ...(before !== 0 ? [`رصيد سابق ${before < 0 ? "عليك" : "إلك"}: *${formatMoney(Math.abs(before), d.currency)}*`, ""] : []),
      ...shown.map((m) => movementLine(m, d.currency)),
      "",
      d.balanceCents < 0
        ? `*المبلغ المطلوب: ${formatMoney(-d.balanceCents, d.currency)}*`
        : d.balanceCents > 0
          ? `*إلك رصيد عنا: ${formatMoney(d.balanceCents, d.currency)}*`
          : "*ما عليك أي دين. شكراً إلك.*",
    ].join("\n");
  };
  const number = whatsappNumber(d.phone);
  const link = (skip: number) => `https://wa.me/${number}?text=${encodeURIComponent(text(skip))}`;
  let older = 0;
  while (older < list.length && link(older).length > MAX_LINK) older += 1;
  return { url: number ? link(older) : null, full: text(0), older };
}
