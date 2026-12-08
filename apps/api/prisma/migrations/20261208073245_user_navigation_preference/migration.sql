-- CreateTable
CREATE TABLE "user_nav_preference" (
    "userId" UUID NOT NULL,
    "hidden" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_nav_preference_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "user_nav_preference" ADD CONSTRAINT "user_nav_preference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
