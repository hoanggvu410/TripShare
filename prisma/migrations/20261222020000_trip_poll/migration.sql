-- Plan 41 L4: polls inside a trip.
-- CreateTable
CREATE TABLE "TripPoll" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "question" VARCHAR(200) NOT NULL,
    "multiple" BOOLEAN NOT NULL DEFAULT false,
    "closedAt" TIMESTAMPTZ(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TripPoll_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TripPoll_question_nonempty" CHECK (length(btrim("question")) > 0)
);

-- CreateTable
CREATE TABLE "TripPollOption" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "TripPollOption_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TripPollOption_label_nonempty" CHECK (length(btrim("label")) > 0),
    CONSTRAINT "TripPollOption_position_range" CHECK ("position" >= 0 AND "position" < 10)
);

-- CreateTable
CREATE TABLE "TripPollVote" (
    "optionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TripPollVote_pkey" PRIMARY KEY ("optionId","userId")
);

-- CreateIndex
CREATE INDEX "TripPoll_tripId_createdAt_id_idx" ON "TripPoll"("tripId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "TripPoll_createdBy_idx" ON "TripPoll"("createdBy");

-- CreateIndex
CREATE UNIQUE INDEX "TripPollOption_pollId_position_key" ON "TripPollOption"("pollId", "position");

-- CreateIndex
CREATE INDEX "TripPollVote_pollId_userId_idx" ON "TripPollVote"("pollId", "userId");

-- CreateIndex
CREATE INDEX "TripPollVote_userId_idx" ON "TripPollVote"("userId");

-- AddForeignKey
ALTER TABLE "TripPoll" ADD CONSTRAINT "TripPoll_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripPoll" ADD CONSTRAINT "TripPoll_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripPollOption" ADD CONSTRAINT "TripPollOption_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "TripPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripPollVote" ADD CONSTRAINT "TripPollVote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "TripPollOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripPollVote" ADD CONSTRAINT "TripPollVote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "TripPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripPollVote" ADD CONSTRAINT "TripPollVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
