-- Support deleting unwanted subscriber accounts safely (even when immutable invoices exist).
ALTER TABLE "User" ADD COLUMN "deleted" BOOLEAN NOT NULL DEFAULT false;
