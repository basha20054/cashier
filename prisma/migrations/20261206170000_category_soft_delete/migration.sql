-- Categories can be deleted (soft delete) and renamed; names must be unique only among live categories.
ALTER TABLE "Category" ADD COLUMN "deleted" BOOLEAN NOT NULL DEFAULT false;
DROP INDEX "Category_branchId_name_key";
CREATE UNIQUE INDEX "Category_branch_name_live" ON "Category"("branchId", "name") WHERE "deleted" = false;
CREATE INDEX "Category_branchId_idx" ON "Category"("branchId");
