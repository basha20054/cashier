-- Add PHARMACY business type and pharmacy-specific product fields (barcode, active ingredient, box/strip, expiry date).
ALTER TYPE "BusinessType" ADD VALUE IF NOT EXISTS 'PHARMACY';

ALTER TABLE "Product"
  ADD COLUMN "barcode" TEXT,
  ADD COLUMN "activeIngredient" TEXT,
  ADD COLUMN "stripsPerBox" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "stripPriceCents" INTEGER,
  ADD COLUMN "expiryDate" TIMESTAMP(3);

CREATE INDEX "Product_branchId_barcode_idx" ON "Product"("branchId", "barcode");
