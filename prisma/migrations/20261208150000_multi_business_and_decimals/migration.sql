-- Support multiple business types (restaurant, shop, produce), quick direct sales without tables,
-- product units (e.g. kilo, piece), and decimal quantities for weight-based items.

-- CreateEnum
CREATE TYPE "BusinessType" AS ENUM ('RESTAURANT', 'SHOP', 'PRODUCE');

-- AlterTable Branch
ALTER TABLE "Branch" ADD COLUMN "businessType" "BusinessType" NOT NULL DEFAULT 'SHOP';

-- AlterTable Product
ALTER TABLE "Product" ADD COLUMN "unit" TEXT NOT NULL DEFAULT 'قطعة';

-- AlterTable Order (nullable tableId for direct/quick sales)
ALTER TABLE "Order" DROP CONSTRAINT "Order_tableId_fkey";
ALTER TABLE "Order" ALTER COLUMN "tableId" DROP NOT NULL;
ALTER TABLE "Order" ADD CONSTRAINT "Order_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "DiningTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable OrderItem (nullable productId + productName for custom quick items, decimal qty)
ALTER TABLE "OrderItem" DROP CONSTRAINT "OrderItem_productId_fkey";
ALTER TABLE "OrderItem" ADD COLUMN "productName" TEXT;
ALTER TABLE "OrderItem" ALTER COLUMN "productId" DROP NOT NULL;
ALTER TABLE "OrderItem" ALTER COLUMN "qty" TYPE DECIMAL(12,3) USING "qty"::DECIMAL(12,3);
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable InvoiceItem (decimal qty)
ALTER TABLE "InvoiceItem" ALTER COLUMN "qty" TYPE DECIMAL(12,3) USING "qty"::DECIMAL(12,3);
