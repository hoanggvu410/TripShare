-- CreateEnum
CREATE TYPE "PublicPlanSpendTier" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- AlterTable
ALTER TABLE "PublicPlan" ADD COLUMN     "groupSize" INTEGER,
ADD COLUMN     "showSpend" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "spendCurrency" VARCHAR(3),
ADD COLUMN     "spendPerPersonDayMinor" BIGINT,
ADD COLUMN     "spendTier" "PublicPlanSpendTier",
ADD COLUMN     "spendTotalMinor" BIGINT;

-- CreateIndex
CREATE INDEX "PublicPlan_status_spendTier_publishedAt_id_idx" ON "PublicPlan"("status", "spendTier", "publishedAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "PublicPlan_status_groupSize_publishedAt_id_idx" ON "PublicPlan"("status", "groupSize", "publishedAt" DESC, "id" DESC);

-- Wave I (plan 38 I-D12): plans published before this wave get the current member count of their
-- source Trip. Spend stays null until the owner publishes again.
UPDATE "PublicPlan" p
SET "groupSize" = (SELECT count(*) FROM "TripMember" m WHERE m."tripId" = p."sourceTripId")
WHERE p."sourceTripId" IS NOT NULL;
