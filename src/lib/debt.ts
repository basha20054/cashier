import type { Prisma } from "@/generated/prisma/client";

/**
 * Adds a debt charge to an existing Debtor by exact name (per branch) or creates one if new.
 * Guarantees the same person's name never duplicates in the Debts Ledger.
 */
export async function recordDebtCharge(
  tx: Prisma.TransactionClient,
  params: {
    branchId: string;
    debtorName: string;
    invoiceId: string;
    amountCents: number;
    note?: string;
  },
) {
  const cleanName = params.debtorName.trim().replace(/\s+/g, " ");
  if (!cleanName) throw new Error("أدخل اسم صاحب الدين");

  const debtor = await tx.debtor.upsert({
    where: { branchId_name: { branchId: params.branchId, name: cleanName } },
    create: {
      branchId: params.branchId,
      name: cleanName,
      balanceCents: params.amountCents,
    },
    update: {
      balanceCents: { increment: params.amountCents },
    },
  });

  await tx.debtEntry.create({
    data: {
      branchId: params.branchId,
      debtorId: debtor.id,
      invoiceId: params.invoiceId,
      amountCents: params.amountCents,
      note: params.note || null,
    },
  });

  return debtor;
}
