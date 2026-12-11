-- AlterTable
ALTER TABLE "Expense" ADD COLUMN "importKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Expense_groupId_importKey_key" ON "Expense"("groupId", "importKey");

