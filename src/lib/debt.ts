import type { Prisma } from "@/generated/prisma/client";

/**
 * Records a debt charge against an existing Debtor (picked from the Debts Ledger).
 * Debt is stored as negative balance (-amountCents).
 */
export async function recordDebtCharge(
  tx: Prisma.TransactionClient,
  params: {
    branchId: string;
    debtorId: string;
    invoiceId: string;
    amountCents: number;
    note?: string;
  },
) {
  const debtor = await tx.debtor.findFirst({
    where: { id: params.debtorId, branchId: params.branchId },
  });
  if (!debtor) throw new Error("الزبون غير موجود في دفتر الديون");

  await tx.debtor.update({
    where: { id: debtor.id },
    data: { balanceCents: { decrement: params.amountCents } },
  });

  await tx.debtEntry.create({
    data: {
      branchId: params.branchId,
      debtorId: debtor.id,
      invoiceId: params.invoiceId,
      amountCents: -params.amountCents,
      note: params.note || null,
    },
  });

  return debtor;
}
