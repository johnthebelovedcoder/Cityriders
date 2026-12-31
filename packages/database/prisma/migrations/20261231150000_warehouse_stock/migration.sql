CREATE TYPE "StockMovementType" AS ENUM ('RECEIVED', 'DISPATCHED', 'ADJUSTMENT');

ALTER TABLE "customers"
  ADD COLUMN "stockReportEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "stockReportDay" INTEGER NOT NULL DEFAULT 6,
  ADD COLUMN "stockReportLastSentAt" TIMESTAMP(3);

CREATE TABLE "stock_items" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sku" TEXT,
  "unit" TEXT NOT NULL DEFAULT 'pcs',
  "quantity" INTEGER NOT NULL DEFAULT 0,
  "lowStockThreshold" INTEGER,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "stock_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "stock_movements" (
  "id" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "type" "StockMovementType" NOT NULL,
  "quantity" INTEGER NOT NULL,
  "balanceAfter" INTEGER NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "groupId" TEXT,
  "recipientName" TEXT,
  "recipientPhone" TEXT,
  "recipientAddress" TEXT,
  "packageId" TEXT,
  "reference" TEXT,
  "reason" TEXT,
  "note" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stock_items_customerId_name_key" ON "stock_items"("customerId", "name");
CREATE INDEX "stock_items_customerId_idx" ON "stock_items"("customerId");
CREATE INDEX "stock_movements_customerId_occurredAt_idx" ON "stock_movements"("customerId", "occurredAt");
CREATE INDEX "stock_movements_itemId_idx" ON "stock_movements"("itemId");
CREATE INDEX "stock_movements_groupId_idx" ON "stock_movements"("groupId");

ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "stock_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
