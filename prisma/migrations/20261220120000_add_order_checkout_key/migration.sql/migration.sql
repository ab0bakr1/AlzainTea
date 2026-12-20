-- AlterTable: عمود اختياري بلا قيمة افتراضية — لا يمس الصفوف الحالية ولا يكسر أي استعلام قائم
ALTER TABLE "Order" ADD COLUMN "checkoutKey" TEXT;

-- CreateIndex
CREATE INDEX "Order_userId_checkoutKey_idx" ON "Order"("userId", "checkoutKey");