import { overLimit } from "../lib/debtor";
import { formatMoney } from "../lib/money";

/** Shown under the customer while the new debt passes their limit (website and mobile app) */
export default function CreditWarning({ left, amountCents, currency }: { left: number | null | undefined; amountCents: number | null; currency: string }) {
  if (!overLimit(left, amountCents)) return null;
  return (
    <p role="alert" className="ck-credit-warning">
      ⚠ هاد الدين بيتجاوز سقف الزبون. المتبقي من السقف: <b className="ck-num">{formatMoney(left!, currency)}</b>
    </p>
  );
}

export function LateBadge({ days }: { days: number | null | undefined }) {
  return days ? <span className="ck-badge ck-badge--late">متأخر {days} يوم</span> : null;
}
