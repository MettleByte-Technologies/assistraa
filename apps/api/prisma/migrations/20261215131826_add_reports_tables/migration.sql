-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('DRAFT', 'DONE');

-- CreateEnum
CREATE TYPE "ReportImportStatus" AS ENUM ('UPLOADING', 'NEEDS_SKUS', 'READY', 'FINALIZING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReportImportRowState" AS ENUM ('OK', 'SKIPPED', 'DUPLICATE');

-- CreateTable
CREATE TABLE "report" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "salesChannel" "SalesChannel" NOT NULL,
    "dateFrom" DATE NOT NULL,
    "dateTo" DATE NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_import" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "status" "ReportImportStatus" NOT NULL DEFAULT 'UPLOADING',
    "phase" TEXT NOT NULL DEFAULT 'UPLOADING',
    "mapping" JSONB NOT NULL,
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "processedRows" INTEGER NOT NULL DEFAULT 0,
    "invalidRows" INTEGER NOT NULL DEFAULT 0,
    "duplicateInFileRows" INTEGER NOT NULL DEFAULT 0,
    "duplicateExistingRows" INTEGER NOT NULL DEFAULT 0,
    "skippedRows" INTEGER NOT NULL DEFAULT 0,
    "importedRows" INTEGER NOT NULL DEFAULT 0,
    "blankSkuRows" INTEGER NOT NULL DEFAULT 0,
    "createdProducts" INTEGER NOT NULL DEFAULT 0,
    "createdVariants" INTEGER NOT NULL DEFAULT 0,
    "fulfillmentFallbackRows" INTEGER NOT NULL DEFAULT 0,
    "statusCounts" JSONB NOT NULL DEFAULT '{}',
    "errorSamples" JSONB NOT NULL DEFAULT '[]',
    "errorCounts" JSONB NOT NULL DEFAULT '{}',
    "failureCode" TEXT,
    "failureMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "report_import_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_import_row" (
    "id" BIGSERIAL NOT NULL,
    "importId" UUID NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderDate" DATE NOT NULL,
    "status" TEXT NOT NULL,
    "statusKey" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "productNameKey" TEXT NOT NULL,
    "asin" TEXT,
    "sku" TEXT,
    "skuKey" TEXT,
    "variantName" TEXT,
    "variantType" TEXT,
    "fulfillmentRaw" TEXT,
    "quantity" INTEGER NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "discountCents" INTEGER NOT NULL,
    "incentiveCents" INTEGER NOT NULL,
    "rowState" "ReportImportRowState" NOT NULL DEFAULT 'OK',

    CONSTRAINT "report_import_row_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_order_line" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "salesChannel" "SalesChannel" NOT NULL,
    "importId" UUID,
    "orderId" TEXT NOT NULL,
    "orderDate" DATE NOT NULL,
    "status" TEXT NOT NULL,
    "statusKey" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "productNameKey" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "skuKey" TEXT NOT NULL,
    "variantId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "discountCents" INTEGER NOT NULL,
    "incentiveCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_order_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_variant_cost" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "salesPriceCents" INTEGER NOT NULL,
    "cogs" INTEGER NOT NULL,
    "prepAndLabel" INTEGER NOT NULL,
    "channelInbound" INTEGER NOT NULL,
    "shippingCost" INTEGER NOT NULL,
    "inboundWarehouse" INTEGER NOT NULL,
    "otherCosts" INTEGER NOT NULL,

    CONSTRAINT "report_variant_cost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "report_workspaceId_createdAt_idx" ON "report"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "report_import_reportId_startedAt_idx" ON "report_import"("reportId", "startedAt");

-- CreateIndex
CREATE INDEX "report_import_workspaceId_status_idx" ON "report_import"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "report_import_status_updatedAt_idx" ON "report_import"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "report_import_row_importId_rowState_idx" ON "report_import_row"("importId", "rowState");

-- CreateIndex
CREATE INDEX "report_import_row_importId_skuKey_idx" ON "report_import_row"("importId", "skuKey");

-- CreateIndex
CREATE INDEX "report_order_line_reportId_orderDate_id_idx" ON "report_order_line"("reportId", "orderDate", "id");

-- CreateIndex
CREATE INDEX "report_order_line_reportId_variantId_idx" ON "report_order_line"("reportId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "report_order_line_workspaceId_salesChannel_orderId_orderDat_key" ON "report_order_line"("workspaceId", "salesChannel", "orderId", "orderDate", "productNameKey", "skuKey", "statusKey");

-- CreateIndex
CREATE UNIQUE INDEX "report_variant_cost_reportId_variantId_key" ON "report_variant_cost"("reportId", "variantId");

-- CreateIndex
CREATE INDEX "product_workspaceId_asin_idx" ON "product"("workspaceId", "asin");

-- AddForeignKey
ALTER TABLE "report" ADD CONSTRAINT "report_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report" ADD CONSTRAINT "report_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_import" ADD CONSTRAINT "report_import_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_import" ADD CONSTRAINT "report_import_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_import" ADD CONSTRAINT "report_import_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_import_row" ADD CONSTRAINT "report_import_row_importId_fkey" FOREIGN KEY ("importId") REFERENCES "report_import"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_order_line" ADD CONSTRAINT "report_order_line_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_order_line" ADD CONSTRAINT "report_order_line_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_order_line" ADD CONSTRAINT "report_order_line_importId_fkey" FOREIGN KEY ("importId") REFERENCES "report_import"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_order_line" ADD CONSTRAINT "report_order_line_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "variant"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_variant_cost" ADD CONSTRAINT "report_variant_cost_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_variant_cost" ADD CONSTRAINT "report_variant_cost_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_variant_cost" ADD CONSTRAINT "report_variant_cost_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "variant"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
