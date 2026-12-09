-- Rules Prisma cannot express. Apply as a second migration (see README-STAGE1).

-- One OPEN order per table at a time.
CREATE UNIQUE INDEX "Order_one_open_per_table" ON "Order"("tableId") WHERE "status" = 'OPEN';
-- Table names unique per branch, but a deleted table's name can be reused.
CREATE UNIQUE INDEX "DiningTable_branch_name_live" ON "DiningTable"("branchId","name") WHERE "deleted" = false;

-- Money and quantity sanity.
ALTER TABLE "OrderItem"    ADD CONSTRAINT "OrderItem_qty_pos"   CHECK ("qty" > 0 AND "unitPriceCents" >= 0);
ALTER TABLE "InvoiceItem"  ADD CONSTRAINT "InvoiceItem_chk"     CHECK ("qty" > 0 AND "unitPriceCents" >= 0 AND "unitCostCents" >= 0);
ALTER TABLE "Invoice"      ADD CONSTRAINT "Invoice_totals_chk"  CHECK ("subtotalCents" >= 0 AND "taxCents" >= 0 AND "totalCents" = "subtotalCents" + "taxCents" AND "cogsCents" >= 0);
ALTER TABLE "Payment"      ADD CONSTRAINT "Payment_amount_pos"  CHECK ("amountCents" > 0);
ALTER TABLE "Product"      ADD CONSTRAINT "Product_money_chk"   CHECK ("priceCents" >= 0 AND "costCents" >= 0);
ALTER TABLE "Purchase"     ADD CONSTRAINT "Purchase_total_chk"  CHECK ("totalCents" >= 0);
ALTER TABLE "PurchaseItem" ADD CONSTRAINT "PurchaseItem_chk"    CHECK ("qty" > 0 AND "unitCostCents" >= 0 AND "totalCents" >= 0);
ALTER TABLE "Expense"      ADD CONSTRAINT "Expense_amount_pos"  CHECK ("amountCents" > 0);

-- Paid invoices can never be deleted or have financial data edited; only voiding is allowed.
CREATE FUNCTION invoice_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Invoices cannot be deleted'; END IF;
  IF OLD."status" = 'VOID' THEN RAISE EXCEPTION 'A voided invoice is final'; END IF;
  IF NEW."number" IS DISTINCT FROM OLD."number" OR NEW."branchId" IS DISTINCT FROM OLD."branchId"
     OR NEW."clientUuid" IS DISTINCT FROM OLD."clientUuid" OR NEW."orderId" IS DISTINCT FROM OLD."orderId"
     OR NEW."tableName" IS DISTINCT FROM OLD."tableName" OR NEW."subtotalCents" IS DISTINCT FROM OLD."subtotalCents"
     OR NEW."taxCents" IS DISTINCT FROM OLD."taxCents" OR NEW."totalCents" IS DISTINCT FROM OLD."totalCents"
     OR NEW."cogsCents" IS DISTINCT FROM OLD."cogsCents" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
     OR NEW."createdById" IS DISTINCT FROM OLD."createdById" THEN
    RAISE EXCEPTION 'Invoice amounts and identity are immutable';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "Invoice_guard" BEFORE UPDATE OR DELETE ON "Invoice" FOR EACH ROW EXECUTE FUNCTION invoice_guard();

CREATE FUNCTION invoice_children_guard() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Invoice lines and payments are immutable'; END $$ LANGUAGE plpgsql;
CREATE TRIGGER "InvoiceItem_guard" BEFORE UPDATE OR DELETE ON "InvoiceItem" FOR EACH ROW EXECUTE FUNCTION invoice_children_guard();
CREATE TRIGGER "Payment_guard"     BEFORE UPDATE OR DELETE ON "Payment"     FOR EACH ROW EXECUTE FUNCTION invoice_children_guard();
