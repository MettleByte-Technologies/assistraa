-- CreateTable
CREATE TABLE "stock" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_workspaceId_warehouseId_idx" ON "stock"("workspaceId", "warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "stock_variantId_warehouseId_key" ON "stock"("variantId", "warehouseId");

-- AddForeignKey
ALTER TABLE "stock" ADD CONSTRAINT "stock_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock" ADD CONSTRAINT "stock_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock" ADD CONSTRAINT "stock_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "stock" ADD CONSTRAINT "stock_quantity_check" CHECK ("quantity" >= 0);
