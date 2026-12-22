-- Plan 41 L12: public plans a person saved for later.
-- CreateTable
CREATE TABLE "PublicPlanSave" (
    "publicPlanId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicPlanSave_pkey" PRIMARY KEY ("publicPlanId","userId")
);

-- CreateIndex
CREATE INDEX "PublicPlanSave_userId_createdAt_idx" ON "PublicPlanSave"("userId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "PublicPlanSave" ADD CONSTRAINT "PublicPlanSave_publicPlanId_fkey" FOREIGN KEY ("publicPlanId") REFERENCES "PublicPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicPlanSave" ADD CONSTRAINT "PublicPlanSave_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
