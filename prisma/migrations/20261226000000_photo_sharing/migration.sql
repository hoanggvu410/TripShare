-- Plan 41 L21: members add photos too, each photo is shared on Explore or not, readers report one.
-- Existing photos were all added by the owner, who shares them by publishing: they stay shareable.
ALTER TABLE "TripPhoto" ADD COLUMN "shareable" BOOLEAN NOT NULL DEFAULT true;
-- Set when an admin removes the photo from Explore: it stays in the trip but cannot be shared again.
ALTER TABLE "TripPhoto" ADD COLUMN "publicBlockedAt" TIMESTAMPTZ(3);
ALTER TABLE "TripPhoto" ADD CONSTRAINT "TripPhoto_blocked_not_shareable"
  CHECK ("publicBlockedAt" IS NULL OR ("shareable" = false AND "publishedPosition" IS NULL));

ALTER TABLE "ContentReport" ADD COLUMN "photoId" VARCHAR(64);
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_one_target"
  CHECK ("commentId" IS NULL OR "photoId" IS NULL);
