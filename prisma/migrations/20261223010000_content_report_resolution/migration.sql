-- Plan 41 L14b: an admin closes a report, either dismissing it or removing the content.
ALTER TABLE "ContentReport" ADD COLUMN "resolvedAt" TIMESTAMPTZ(3);
ALTER TABLE "ContentReport" ADD COLUMN "resolvedBy" TEXT;
ALTER TABLE "ContentReport" ADD COLUMN "resolution" VARCHAR(16);

ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_resolvedBy_fkey"
  FOREIGN KEY ("resolvedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_resolution_valid"
  CHECK (
    ("resolvedAt" IS NULL AND "resolution" IS NULL)
    OR ("resolvedAt" IS NOT NULL AND "resolution" IN ('DISMISSED', 'REMOVED'))
  );

CREATE INDEX "ContentReport_resolvedAt_createdAt_idx" ON "ContentReport"("resolvedAt", "createdAt" DESC);
CREATE INDEX "ContentReport_resolvedBy_idx" ON "ContentReport"("resolvedBy");
