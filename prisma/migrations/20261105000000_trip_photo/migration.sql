-- CreateTable
CREATE TABLE "TripPhoto" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "contentType" VARCHAR(32) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "caption" VARCHAR(80),
    "position" INTEGER NOT NULL,
    "publishedPosition" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TripPhoto_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TripPhoto_position_check" CHECK ("position" >= 0),
    CONSTRAINT "TripPhoto_publishedPosition_check" CHECK ("publishedPosition" IS NULL OR "publishedPosition" >= 0),
    CONSTRAINT "TripPhoto_sizeBytes_check" CHECK ("sizeBytes" > 0),
    CONSTRAINT "TripPhoto_width_check" CHECK ("width" BETWEEN 1 AND 4096),
    CONSTRAINT "TripPhoto_height_check" CHECK ("height" BETWEEN 1 AND 4096),
    CONSTRAINT "TripPhoto_contentType_check" CHECK ("contentType" IN ('image/webp', 'image/jpeg'))
);

-- CreateIndex
CREATE INDEX "TripPhoto_tripId_position_idx" ON "TripPhoto"("tripId", "position");

-- CreateIndex
CREATE INDEX "TripPhoto_tripId_publishedPosition_idx" ON "TripPhoto"("tripId", "publishedPosition");

-- AddForeignKey
ALTER TABLE "TripPhoto" ADD CONSTRAINT "TripPhoto_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripPhoto" ADD CONSTRAINT "TripPhoto_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
