-- CreateTable
CREATE TABLE "PlaceVote" (
    "placeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaceVote_pkey" PRIMARY KEY ("placeId","userId")
);

-- CreateIndex
CREATE INDEX "PlaceVote_userId_idx" ON "PlaceVote"("userId");

-- AddForeignKey
ALTER TABLE "PlaceVote" ADD CONSTRAINT "PlaceVote_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "Place"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaceVote" ADD CONSTRAINT "PlaceVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

