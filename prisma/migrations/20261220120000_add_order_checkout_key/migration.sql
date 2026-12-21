-- AlterTable: Add optional checkout key
ALTER TABLE "Order" ADD COLUMN "checkoutKey" TEXT;

-- CreateIndex
CREATE INDEX "Order_userId_checkoutKey_idx" ON "Order"("userId", "checkoutKey");