-- Plan 41 L6: activity log of a trip.
-- CreateTable
CREATE TABLE "TripActivity" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "actorId" TEXT,
    "type" VARCHAR(32) NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TripActivity_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TripActivity_data_object" CHECK (jsonb_typeof("data") = 'object'),
    CONSTRAINT "TripActivity_data_size" CHECK (octet_length("data"::text) <= 2048)
);

-- CreateIndex
CREATE INDEX "TripActivity_tripId_createdAt_idx" ON "TripActivity"("tripId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "TripActivity_actorId_idx" ON "TripActivity"("actorId");

-- AddForeignKey
ALTER TABLE "TripActivity" ADD CONSTRAINT "TripActivity_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripActivity" ADD CONSTRAINT "TripActivity_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
