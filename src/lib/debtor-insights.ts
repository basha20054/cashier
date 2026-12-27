import "server-only";
import { db } from "@/lib/db";
import { owingSince } from "@/lib/debtor";

// The limit lives in the shop's settings rows, one per debtor
const LIMIT_PREFIX = "creditLimit:";

export async function loadCreditLimits(branchId: string): Promise<Map<string, number>> {
  const rows = await db.setting.findMany({ where: { branchId, key: { startsWith: LIMIT_PREFIX } }, select: { key: true, value: true } });
  return new Map(rows.map((r) => [r.key.slice(LIMIT_PREFIX.length), Number(r.value)]));
}

export async function saveDebtorDetails(
  branchId: string,
  debtorId: string,
  details: { phone: string | null; creditLimitCents: number | null },
): Promise<void> {
  const key = LIMIT_PREFIX + debtorId;
  await db.$transaction([
    db.debtor.updateMany({ where: { id: debtorId, branchId }, data: { phone: details.phone } }),
    details.creditLimitCents === null
      ? db.setting.deleteMany({ where: { branchId, key } })
      : db.setting.upsert({
          where: { branchId_key: { branchId, key } },
          create: { branchId, key, value: String(details.creditLimitCents) },
          update: { value: String(details.creditLimitCents) },
        }),
  ]);
}

/** Since when each customer who owes has been waiting to pay */
export async function loadOwingSince(branchId: string): Promise<Map<string, string>> {
  const owing = await db.debtor.findMany({
    where: { branchId, balanceCents: { lt: 0 } },
    select: { id: true, balanceCents: true, entries: { select: { amountCents: true, createdAt: true } } },
  });
  const map = new Map<string, string>();
  for (const d of owing) {
    const since = owingSince(d.balanceCents, d.entries);
    if (since) map.set(d.id, since);
  }
  return map;
}
