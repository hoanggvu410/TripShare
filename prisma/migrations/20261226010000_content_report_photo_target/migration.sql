-- Plan 41 L21: a report about one photo stores the photo id as its target.
-- The new check accepts every row the old one accepted, so running code keeps working.
ALTER TABLE "ContentReport" DROP CONSTRAINT "ContentReport_target_check";
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_target_check" CHECK (
  ("commentId" IS NULL AND "photoId" IS NULL AND "targetKey" = 'PLAN')
  OR ("commentId" IS NOT NULL AND "photoId" IS NULL AND "targetKey" = "commentId")
  OR ("commentId" IS NULL AND "photoId" IS NOT NULL AND "targetKey" = "photoId")
);
