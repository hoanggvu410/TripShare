-- CreateTable
CREATE TABLE "SettlementPayment" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "amount" DECIMAL(20,4) NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "SettlementPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SettlementPayment_tripId_createdAt_id_idx" ON "SettlementPayment"("tripId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "SettlementPayment_fromUserId_idx" ON "SettlementPayment"("fromUserId");

-- CreateIndex
CREATE INDEX "SettlementPayment_toUserId_idx" ON "SettlementPayment"("toUserId");

-- CreateIndex
CREATE INDEX "SettlementPayment_createdBy_idx" ON "SettlementPayment"("createdBy");

-- AddForeignKey
ALTER TABLE "SettlementPayment" ADD CONSTRAINT "SettlementPayment_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementPayment" ADD CONSTRAINT "SettlementPayment_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementPayment" ADD CONSTRAINT "SettlementPayment_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementPayment" ADD CONSTRAINT "SettlementPayment_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: Prisma does not model CHECK constraints (FEAT-01 S1).
ALTER TABLE "SettlementPayment"
  ADD CONSTRAINT "SettlementPayment_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "SettlementPayment_distinct_parties" CHECK ("fromUserId" <> "toUserId");
