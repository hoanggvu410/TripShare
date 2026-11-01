-- AlterTable
ALTER TABLE "PublicPlan" ADD COLUMN     "likeCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "viewCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PublicPlanLike" (
    "publicPlanId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicPlanLike_pkey" PRIMARY KEY ("publicPlanId","userId")
);

-- CreateTable
CREATE TABLE "PublicPlanView" (
    "publicPlanId" TEXT NOT NULL,
    "viewerKey" CHAR(32) NOT NULL,
    "day" DATE NOT NULL,

    CONSTRAINT "PublicPlanView_pkey" PRIMARY KEY ("publicPlanId","viewerKey","day")
);

-- CreateTable
CREATE TABLE "PublicPlanComment" (
    "id" TEXT NOT NULL,
    "publicPlanId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicPlanComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PublicPlanLike_userId_idx" ON "PublicPlanLike"("userId");

-- CreateIndex
CREATE INDEX "PublicPlanView_day_idx" ON "PublicPlanView"("day");

-- CreateIndex
CREATE INDEX "PublicPlanComment_publicPlanId_createdAt_id_idx" ON "PublicPlanComment"("publicPlanId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "PublicPlanComment_authorId_idx" ON "PublicPlanComment"("authorId");

-- CreateIndex
CREATE INDEX "PublicPlan_status_likeCount_id_idx" ON "PublicPlan"("status", "likeCount" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Trip_sourcePublicPlanId_idx" ON "Trip"("sourcePublicPlanId");

-- AddForeignKey
ALTER TABLE "PublicPlanLike" ADD CONSTRAINT "PublicPlanLike_publicPlanId_fkey" FOREIGN KEY ("publicPlanId") REFERENCES "PublicPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicPlanLike" ADD CONSTRAINT "PublicPlanLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicPlanView" ADD CONSTRAINT "PublicPlanView_publicPlanId_fkey" FOREIGN KEY ("publicPlanId") REFERENCES "PublicPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicPlanComment" ADD CONSTRAINT "PublicPlanComment_publicPlanId_fkey" FOREIGN KEY ("publicPlanId") REFERENCES "PublicPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicPlanComment" ADD CONSTRAINT "PublicPlanComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written (plan 31 §4.2): Prisma does not model CHECK constraints.
ALTER TABLE "PublicPlan"
  ADD CONSTRAINT "PublicPlan_likeCount_check" CHECK ("likeCount" >= 0),
  ADD CONSTRAINT "PublicPlan_viewCount_check" CHECK ("viewCount" >= 0);

ALTER TABLE "PublicPlanComment"
  ADD CONSTRAINT "PublicPlanComment_content_check"
  CHECK (char_length("content") BETWEEN 1 AND 1000 AND btrim("content") <> '');
