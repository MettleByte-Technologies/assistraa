-- CreateEnum
CREATE TYPE "PoCurrency" AS ENUM ('USD', 'CNY', 'EUR');

-- CreateEnum
CREATE TYPE "PoPaymentTerm" AS ENUM ('NET_15', 'NET_30', 'NET_45', 'NET_60', 'FIFTY_UPFRONT_FIFTY_DELIVERY', 'CASH_ON_DELIVERY', 'PREPAID_100', 'AS_PER_AGREEMENT');

-- CreateEnum
CREATE TYPE "PoPaymentMethod" AS ENUM ('BANK_TRANSFER', 'WIRE', 'ACH', 'CREDIT_CARD', 'PAYPAL', 'CHEQUE', 'LETTER_OF_CREDIT');

-- CreateEnum
CREATE TYPE "PoDeliveryType" AS ENUM ('FBA', 'WFS', 'WAREHOUSE');

-- CreateEnum
CREATE TYPE "PoShippingMethod" AS ENUM ('EXPRESS_COURIER', 'SEA_FREIGHT', 'AIR_FREIGHT');

-- CreateEnum
CREATE TYPE "InvoiceTemplateStyle" AS ENUM ('MODERN_TEAL', 'MINIMAL_BW', 'BOLD_YELLOW');

-- CreateEnum
CREATE TYPE "InvoiceDueDays" AS ENUM ('DUE_ON_RECEIPT', 'DAYS_7', 'DAYS_14', 'DAYS_30', 'DAYS_45', 'DAYS_60');

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'SENT', 'CONFIRMED', 'PAID');

-- CreateEnum
CREATE TYPE "ReconStatus" AS ENUM ('MATCHED', 'VARIANCE', 'AWAITING', 'DISPUTED');

-- CreateTable
CREATE TABLE "supplier" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "taxId" TEXT,
    "phone" TEXT NOT NULL,
    "website" TEXT,
    "city" TEXT,
    "zipCode" TEXT,
    "country" TEXT NOT NULL DEFAULT 'US',
    "state" TEXT,
    "fullAddress" TEXT,
    "currency" "PoCurrency" NOT NULL DEFAULT 'USD',
    "paymentTerms" "PoPaymentTerm",
    "defaultPaymentMethod" "PoPaymentMethod",
    "leadTimeDays" INTEGER,
    "minOrderAmountCents" INTEGER,
    "preferredDeliveryType" "PoDeliveryType",
    "defaultWarehouseId" UUID,
    "internalNotes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "po_item" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "brandId" UUID NOT NULL,
    "sku" TEXT,
    "itemCode" TEXT NOT NULL,
    "cogsCents" INTEGER NOT NULL,
    "msrpCents" INTEGER,
    "packSize" INTEGER,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "po_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "po_settings" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "logoAssetId" UUID,
    "companyName" TEXT NOT NULL,
    "tradingName" TEXT,
    "addressLine" TEXT NOT NULL,
    "city" TEXT,
    "state" TEXT,
    "zipCode" TEXT,
    "country" TEXT,
    "phone" TEXT,
    "website" TEXT,
    "taxId" TEXT,
    "vatNumber" TEXT,
    "poSenderEmail" TEXT NOT NULL,
    "invoiceSenderEmail" TEXT,
    "invoiceScanEmail" TEXT,
    "ccTeamPo" TEXT,
    "ccTeamInvoice" TEXT,
    "bccAll" TEXT,
    "poPrefix" TEXT,
    "nextPoNumber" INTEGER NOT NULL DEFAULT 1,
    "defaultPaymentTerms" "PoPaymentTerm",
    "defaultCurrency" "PoCurrency" NOT NULL DEFAULT 'USD',
    "invoicePrefix" TEXT,
    "nextInvoiceNumber" INTEGER NOT NULL DEFAULT 1,
    "defaultDueDays" "InvoiceDueDays",
    "defaultInvoiceCurrency" "PoCurrency",
    "defaultTaxRateBps" INTEGER,
    "invoiceTemplateStyle" "InvoiceTemplateStyle" NOT NULL DEFAULT 'MODERN_TEAL',
    "bankName" TEXT,
    "accountName" TEXT,
    "accountNumber" TEXT,
    "routingNumber" TEXT,
    "swiftBic" TEXT,
    "iban" TEXT,
    "onlinePaymentUrl" TEXT,
    "poStandardTerms" TEXT,
    "invoiceStandardNotes" TEXT,
    "latePaymentPolicy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "po_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "poNumber" TEXT NOT NULL,
    "supplierId" UUID NOT NULL,
    "supplierEmail" TEXT,
    "supplierContact" TEXT,
    "warehouseId" UUID NOT NULL,
    "deliveryAddress" TEXT NOT NULL,
    "poDate" DATE NOT NULL,
    "expectedDeliveryDate" DATE,
    "internalNotes" TEXT,
    "supplierNotes" TEXT,
    "shippingCostCents" INTEGER NOT NULL DEFAULT 0,
    "shippingMethod" "PoShippingMethod",
    "dutyCents" INTEGER NOT NULL DEFAULT 0,
    "otherChargesCents" INTEGER NOT NULL DEFAULT 0,
    "subtotalCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "invoiceAmountCents" INTEGER NOT NULL DEFAULT 0,
    "paidAmountCents" INTEGER NOT NULL DEFAULT 0,
    "paymentTerms" "PoPaymentTerm" NOT NULL,
    "paymentMethod" "PoPaymentMethod" NOT NULL,
    "paymentDueDate" DATE,
    "currency" "PoCurrency" NOT NULL DEFAULT 'USD',
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "reconStatus" "ReconStatus" NOT NULL DEFAULT 'AWAITING',
    "sentAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "purchase_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_line_item" (
    "id" UUID NOT NULL,
    "purchaseOrderId" UUID NOT NULL,
    "poItemId" UUID,
    "itemName" TEXT NOT NULL,
    "sku" TEXT,
    "quantity" INTEGER NOT NULL,
    "unitPriceCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_line_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_attachment" (
    "id" UUID NOT NULL,
    "purchaseOrderId" UUID NOT NULL,
    "mediaAssetId" UUID NOT NULL,
    "fileName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_attachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_workspaceId_deletedAt_idx" ON "supplier"("workspaceId", "deletedAt");

-- CreateIndex
CREATE INDEX "supplier_workspaceId_isActive_idx" ON "supplier"("workspaceId", "isActive");

-- CreateIndex
CREATE INDEX "po_item_workspaceId_deletedAt_idx" ON "po_item"("workspaceId", "deletedAt");

-- CreateIndex
CREATE INDEX "po_item_workspaceId_brandId_idx" ON "po_item"("workspaceId", "brandId");

-- CreateIndex
CREATE UNIQUE INDEX "po_settings_workspaceId_key" ON "po_settings"("workspaceId");

-- CreateIndex
CREATE INDEX "purchase_order_workspaceId_deletedAt_status_idx" ON "purchase_order"("workspaceId", "deletedAt", "status");

-- CreateIndex
CREATE INDEX "purchase_order_workspaceId_poDate_idx" ON "purchase_order"("workspaceId", "poDate");

-- CreateIndex
CREATE INDEX "purchase_order_supplierId_idx" ON "purchase_order"("supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_workspaceId_poNumber_key" ON "purchase_order"("workspaceId", "poNumber");

-- CreateIndex
CREATE INDEX "purchase_order_line_item_purchaseOrderId_position_idx" ON "purchase_order_line_item"("purchaseOrderId", "position");

-- CreateIndex
CREATE INDEX "purchase_order_attachment_purchaseOrderId_idx" ON "purchase_order_attachment"("purchaseOrderId");

-- AddForeignKey
ALTER TABLE "supplier" ADD CONSTRAINT "supplier_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier" ADD CONSTRAINT "supplier_defaultWarehouseId_fkey" FOREIGN KEY ("defaultWarehouseId") REFERENCES "warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier" ADD CONSTRAINT "supplier_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "po_item" ADD CONSTRAINT "po_item_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "po_item" ADD CONSTRAINT "po_item_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "po_item" ADD CONSTRAINT "po_item_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "po_settings" ADD CONSTRAINT "po_settings_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "po_settings" ADD CONSTRAINT "po_settings_logoAssetId_fkey" FOREIGN KEY ("logoAssetId") REFERENCES "media_asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_line_item" ADD CONSTRAINT "purchase_order_line_item_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_line_item" ADD CONSTRAINT "purchase_order_line_item_poItemId_fkey" FOREIGN KEY ("poItemId") REFERENCES "po_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_attachment" ADD CONSTRAINT "purchase_order_attachment_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_attachment" ADD CONSTRAINT "purchase_order_attachment_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "media_asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
