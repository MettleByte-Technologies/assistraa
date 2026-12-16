-- AlterTable
ALTER TABLE "report" ADD COLUMN     "canadaProfitsCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "doneAt" TIMESTAMP(3),
ADD COLUMN     "fixedExpensesCents" BIGINT,
ADD COLUMN     "netProfitCents" BIGINT,
ADD COLUMN     "netProfitPercentHundredths" BIGINT,
ADD COLUMN     "operatingExpenseCents" BIGINT,
ADD COLUMN     "reimbursementsCents" BIGINT,
ADD COLUMN     "reimbursementsInputCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "totalCostCents" BIGINT,
ADD COLUMN     "totalIncomeCents" BIGINT,
ADD COLUMN     "totalSalesCents" BIGINT;

-- CreateTable
CREATE TABLE "report_fixed_expense" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "report_fixed_expense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "report_fixed_expense_reportId_createdAt_idx" ON "report_fixed_expense"("reportId", "createdAt");

-- AddForeignKey
ALTER TABLE "report_fixed_expense" ADD CONSTRAINT "report_fixed_expense_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_fixed_expense" ADD CONSTRAINT "report_fixed_expense_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
