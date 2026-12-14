-- CreateEnum
CREATE TYPE "SalesChannel" AS ENUM ('AMAZON', 'SHOPIFY', 'WALMART');

-- CreateEnum
CREATE TYPE "FulfillmentType" AS ENUM ('DROPSHIP', 'FBA', 'WFS');

-- CreateTable
CREATE TABLE "product" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "brandId" UUID NOT NULL,
    "productCategoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "upc" TEXT NOT NULL,
    "asin" TEXT,
    "salesChannel" "SalesChannel" NOT NULL,
    "fulfillment" "FulfillmentType" NOT NULL,
    "links" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "description" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variant" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "variantTypeId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "skuKey" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "sellingPrice" INTEGER NOT NULL,
    "shippingCharged" INTEGER NOT NULL DEFAULT 0,
    "mapPrice" INTEGER,
    "cogs" INTEGER NOT NULL DEFAULT 0,
    "prepAndLabel" INTEGER NOT NULL DEFAULT 0,
    "channelInbound" INTEGER NOT NULL DEFAULT 0,
    "shippingCost" INTEGER NOT NULL DEFAULT 0,
    "inboundWarehouse" INTEGER NOT NULL DEFAULT 0,
    "otherCosts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "variant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_workspaceId_deletedAt_idx" ON "product"("workspaceId", "deletedAt");

-- CreateIndex
CREATE INDEX "product_workspaceId_brandId_idx" ON "product"("workspaceId", "brandId");

-- CreateIndex
CREATE INDEX "product_workspaceId_fulfillment_idx" ON "product"("workspaceId", "fulfillment");

-- CreateIndex
CREATE INDEX "variant_productId_idx" ON "variant"("productId");

-- CreateIndex
CREATE INDEX "variant_workspaceId_deletedAt_idx" ON "variant"("workspaceId", "deletedAt");

-- AddForeignKey
ALTER TABLE "product" ADD CONSTRAINT "product_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product" ADD CONSTRAINT "product_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product" ADD CONSTRAINT "product_productCategoryId_fkey" FOREIGN KEY ("productCategoryId") REFERENCES "product_category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product" ADD CONSTRAINT "product_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant" ADD CONSTRAINT "variant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant" ADD CONSTRAINT "variant_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant" ADD CONSTRAINT "variant_variantTypeId_fkey" FOREIGN KEY ("variantTypeId") REFERENCES "variant_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreatePartialUniqueIndex
CREATE UNIQUE INDEX "variant_workspaceId_skuKey_active_key" ON "variant"("workspaceId", "skuKey") WHERE "deletedAt" IS NULL;
