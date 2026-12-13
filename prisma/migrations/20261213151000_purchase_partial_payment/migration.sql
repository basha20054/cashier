-- Support partial payments on purchases (first payment + remaining supplier balance).
ALTER TABLE "Purchase" ADD COLUMN "paidCents" INTEGER NOT NULL DEFAULT 0;

-- Existing purchases were recorded as fully paid.
UPDATE "Purchase" SET "paidCents" = "totalCents";
