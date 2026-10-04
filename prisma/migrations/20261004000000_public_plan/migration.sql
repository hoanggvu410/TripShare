CREATE TYPE "PublicPlanStatus" AS ENUM ('PUBLISHED', 'UNPUBLISHED');

ALTER TABLE "Trip"
ADD COLUMN "sourcePublicPlanId" TEXT,
ADD COLUMN "sourceAuthorId" TEXT,
ADD COLUMN "sourceAuthorNameSnapshot" TEXT,
ADD CONSTRAINT "Trip_source_lineage_check" CHECK (
    (
        "sourcePublicPlanId" IS NULL
        AND "sourceAuthorId" IS NULL
        AND "sourceAuthorNameSnapshot" IS NULL
    )
    OR
    (
        "sourcePublicPlanId" IS NOT NULL
        AND "sourceAuthorId" IS NOT NULL
        AND "sourceAuthorNameSnapshot" IS NOT NULL
    )
);

CREATE TABLE "PublicPlan" (
    "id" TEXT NOT NULL,
    "sourceTripId" TEXT,
    "authorId" TEXT NOT NULL,
    "authorNameSnapshot" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "destination" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "status" "PublicPlanStatus" NOT NULL DEFAULT 'PUBLISHED',
    "snapshot" JSONB NOT NULL,
    "publishedAt" TIMESTAMP(3) WITH TIME ZONE NOT NULL,
    "createdAt" TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) WITH TIME ZONE NOT NULL,

    CONSTRAINT "PublicPlan_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PublicPlan_durationDays_check" CHECK ("durationDays" > 0),
    CONSTRAINT "PublicPlan_published_source_check" CHECK (
        "status" <> 'PUBLISHED' OR "sourceTripId" IS NOT NULL
    )
);

CREATE UNIQUE INDEX "PublicPlan_sourceTripId_key" ON "PublicPlan"("sourceTripId");
CREATE INDEX "PublicPlan_status_publishedAt_id_idx" ON "PublicPlan"("status", "publishedAt" DESC, "id" DESC);
CREATE INDEX "PublicPlan_status_destination_duration_publishedAt_id_idx"
ON "PublicPlan"("status", lower("destination"), "durationDays", "publishedAt" DESC, "id" DESC);
CREATE INDEX "PublicPlan_status_durationDays_publishedAt_id_idx"
ON "PublicPlan"("status", "durationDays", "publishedAt" DESC, "id" DESC);
CREATE INDEX "PublicPlan_search_idx"
ON "PublicPlan"
USING GIN (
    to_tsvector(
        'simple',
        "title" || ' ' || "destination" || ' ' || coalesce("description", '')
    )
);
CREATE INDEX "PublicPlan_authorId_status_idx" ON "PublicPlan"("authorId", "status");

ALTER TABLE "PublicPlan"
ADD CONSTRAINT "PublicPlan_sourceTripId_fkey"
FOREIGN KEY ("sourceTripId") REFERENCES "Trip"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PublicPlan"
ADD CONSTRAINT "PublicPlan_authorId_fkey"
FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Trip"
ADD CONSTRAINT "Trip_sourcePublicPlanId_fkey"
FOREIGN KEY ("sourcePublicPlanId") REFERENCES "PublicPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Trip"
ADD CONSTRAINT "Trip_sourceAuthorId_fkey"
FOREIGN KEY ("sourceAuthorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
