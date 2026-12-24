-- Plan 41 L14c: a plan an admin removed stays unpublished until an admin allows it again; the
-- author hears about it in the bell.
ALTER TYPE "NotificationType" ADD VALUE 'PUBLIC_PLAN_REMOVED';

ALTER TABLE "PublicPlan" ADD COLUMN "removedAt" TIMESTAMPTZ(3);
ALTER TABLE "PublicPlan" ADD COLUMN "removedBy" TEXT;

ALTER TABLE "PublicPlan" ADD CONSTRAINT "PublicPlan_removedBy_fkey"
  FOREIGN KEY ("removedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A removed plan is never published. removedBy alone may be null (the admin's account was deleted).
ALTER TABLE "PublicPlan" ADD CONSTRAINT "PublicPlan_removed_unpublished"
  CHECK ("removedAt" IS NULL OR "status" = 'UNPUBLISHED');
ALTER TABLE "PublicPlan" ADD CONSTRAINT "PublicPlan_removedBy_needs_removedAt"
  CHECK ("removedBy" IS NULL OR "removedAt" IS NOT NULL);

CREATE INDEX "PublicPlan_removedBy_idx" ON "PublicPlan"("removedBy");

-- Plans removed through the L14b queue before this column existed and still unpublished.
UPDATE "PublicPlan" AS p
SET "removedAt" = r."resolvedAt", "removedBy" = r."resolvedBy"
FROM (
  SELECT DISTINCT ON ("publicPlanId") "publicPlanId", "resolvedAt", "resolvedBy"
  FROM "ContentReport"
  WHERE "targetKey" = 'PLAN' AND "resolution" = 'REMOVED'
  ORDER BY "publicPlanId", "resolvedAt" DESC
) AS r
WHERE p."id" = r."publicPlanId" AND p."status" = 'UNPUBLISHED';
