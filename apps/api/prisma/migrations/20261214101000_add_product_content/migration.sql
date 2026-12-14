-- CreateTable
CREATE TABLE "product_content" (
    "productId" UUID NOT NULL,
    "title" TEXT,
    "subtitle" TEXT,
    "about" TEXT,
    "description" TEXT,
    "aplusContent" TEXT,
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_content_pkey" PRIMARY KEY ("productId")
);

-- AddForeignKey
ALTER TABLE "product_content" ADD CONSTRAINT "product_content_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
