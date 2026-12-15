ALTER TABLE "packages" ADD COLUMN "promisedDelivery" TIMESTAMP(3);

CREATE TABLE "expense_corrections" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "previousAmount" DECIMAL(12,2) NOT NULL,
    "newAmount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "correctedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "expense_corrections_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "expense_corrections_expenseId_createdAt_idx" ON "expense_corrections"("expenseId", "createdAt");
ALTER TABLE "expense_corrections" ADD CONSTRAINT "expense_corrections_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "expense_corrections" ADD CONSTRAINT "expense_corrections_correctedById_fkey" FOREIGN KEY ("correctedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;