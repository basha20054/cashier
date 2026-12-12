-- Add DEBT payment method and Debtor / DebtEntry models for the Debts Ledger.
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'DEBT';

CREATE TABLE "Debtor" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "balanceCents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Debtor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DebtEntry" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "debtorId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "amountCents" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DebtEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Debtor_branchId_name_key" ON "Debtor"("branchId", "name");
CREATE INDEX "Debtor_branchId_balanceCents_idx" ON "Debtor"("branchId", "balanceCents");
CREATE INDEX "DebtEntry_debtorId_createdAt_idx" ON "DebtEntry"("debtorId", "createdAt");

ALTER TABLE "Debtor" ADD CONSTRAINT "Debtor_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DebtEntry" ADD CONSTRAINT "DebtEntry_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DebtEntry" ADD CONSTRAINT "DebtEntry_debtorId_fkey" FOREIGN KEY ("debtorId") REFERENCES "Debtor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
