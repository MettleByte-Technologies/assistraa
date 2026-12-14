-- CreateTable
CREATE TABLE "product_faq" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_faq_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_faq_productId_position_idx" ON "product_faq"("productId", "position");

-- AddForeignKey
ALTER TABLE "product_faq" ADD CONSTRAINT "product_faq_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
