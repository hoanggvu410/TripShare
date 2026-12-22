-- Plan 41 L14: reports of public plans and their comments.
-- CreateTable
CREATE TABLE "ContentReport" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "publicPlanId" TEXT NOT NULL,
    "commentId" VARCHAR(64),
    "targetKey" VARCHAR(64) NOT NULL,
    "reason" VARCHAR(16) NOT NULL,
    "note" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ContentReport_reason_check" CHECK ("reason" IN ('spam', 'offensive', 'misleading', 'other')),
    CONSTRAINT "ContentReport_target_check" CHECK (("commentId" IS NULL AND "targetKey" = 'PLAN') OR ("commentId" IS NOT NULL AND "targetKey" = "commentId"))
);

-- CreateIndex
CREATE UNIQUE INDEX "ContentReport_reporterId_publicPlanId_targetKey_key" ON "ContentReport"("reporterId", "publicPlanId", "targetKey");

-- CreateIndex
CREATE INDEX "ContentReport_publicPlanId_createdAt_idx" ON "ContentReport"("publicPlanId", "createdAt");

-- AddForeignKey
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_publicPlanId_fkey" FOREIGN KEY ("publicPlanId") REFERENCES "PublicPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
