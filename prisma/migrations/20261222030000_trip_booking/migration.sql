-- Plan 41 L5: bookings of a trip with their confirmation codes.
-- CreateTable
CREATE TABLE "TripBooking" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "confirmationCode" VARCHAR(80),
    "startsAt" VARCHAR(16),
    "endsAt" VARCHAR(16),
    "address" VARCHAR(500),
    "url" VARCHAR(500),
    "notes" VARCHAR(1000),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TripBooking_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TripBooking_kind_check" CHECK ("kind" IN ('flight', 'train', 'bus', 'car', 'stay', 'activity', 'other')),
    CONSTRAINT "TripBooking_title_nonempty" CHECK (length(btrim("title")) > 0),
    CONSTRAINT "TripBooking_startsAt_format" CHECK ("startsAt" IS NULL OR "startsAt" ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$'),
    CONSTRAINT "TripBooking_endsAt_format" CHECK ("endsAt" IS NULL OR "endsAt" ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$'),
    CONSTRAINT "TripBooking_url_scheme" CHECK ("url" IS NULL OR "url" ~* '^https?://')
);

-- CreateIndex
CREATE INDEX "TripBooking_tripId_startsAt_idx" ON "TripBooking"("tripId", "startsAt");

-- CreateIndex
CREATE INDEX "TripBooking_createdBy_idx" ON "TripBooking"("createdBy");

-- AddForeignKey
ALTER TABLE "TripBooking" ADD CONSTRAINT "TripBooking_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripBooking" ADD CONSTRAINT "TripBooking_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
