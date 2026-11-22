-- CreateTable
CREATE TABLE "TripMemberRemoval" (
    "tripId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "removedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TripMemberRemoval_pkey" PRIMARY KEY ("tripId","userId")
);

-- CreateIndex
CREATE INDEX "TripMemberRemoval_userId_idx" ON "TripMemberRemoval"("userId");

-- AddForeignKey
ALTER TABLE "TripMemberRemoval" ADD CONSTRAINT "TripMemberRemoval_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripMemberRemoval" ADD CONSTRAINT "TripMemberRemoval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
