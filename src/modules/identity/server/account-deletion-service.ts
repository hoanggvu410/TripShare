import "server-only";

import { randomUUID } from "node:crypto";

import { type Prisma, PublicPlanStatus, TripRole, UserStatus } from "@/generated/prisma/client";
import { withAccountPermissionCutover } from "@/modules/collaboration/server";
import type { AccountDeletionPreview } from "@/modules/identity/domain/account-deletion";
import { normalizeEmail } from "@/modules/identity/domain/validation";
import { notify } from "@/modules/identity/server/notification-service";
import { revalidatePublicPlanPage } from "@/shared/cache/public-plan-page";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";
import { getPhotoStorage } from "@/shared/storage/photo-storage";

/** What deleting the account does to each trip it belongs to (user decisions, 2026-12-13). */
type TripStep =
  | { tripId: string; name: string; action: "delete" }
  | {
      tripId: string;
      name: string;
      action: "transfer";
      newOwnerId: string;
      newOwnerName: string | null;
    }
  | { tripId: string; name: string; action: "leave" };

/**
 * Lên kế hoạch cho từng chuyến đi: chủ không còn ai hoạt động thì xóa chuyến đi, chủ còn thành viên
 * thì chuyển quyền cho người vào sớm nhất, thành viên thường thì rời đi.
 */
async function planTrips(
  client: Prisma.TransactionClient | typeof prisma,
  userId: string,
): Promise<TripStep[]> {
  const memberships = await client.tripMember.findMany({
    where: { userId },
    orderBy: { tripId: "asc" },
    select: {
      tripId: true,
      role: true,
      trip: {
        select: {
          name: true,
          members: {
            where: { userId: { not: userId }, user: { status: UserStatus.ACTIVE } },
            orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
            take: 1,
            select: { userId: true, nickname: true, user: { select: { name: true } } },
          },
        },
      },
    },
  });
  return memberships.map(({ tripId, role, trip }): TripStep => {
    if (role !== TripRole.OWNER) return { tripId, name: trip.name, action: "leave" };
    const next = trip.members[0];
    if (!next) return { tripId, name: trip.name, action: "delete" };
    return {
      tripId,
      name: trip.name,
      action: "transfer",
      newOwnerId: next.userId,
      newOwnerName: next.nickname ?? next.user.name,
    };
  });
}

/** Xem trước điều gì sẽ xảy ra khi xóa tài khoản. */
export async function getAccountDeletionPreview(userId: string): Promise<AccountDeletionPreview> {
  const [steps, publishedPlanCount] = await Promise.all([
    planTrips(prisma, userId),
    prisma.publicPlan.count({ where: { authorId: userId, status: PublicPlanStatus.PUBLISHED } }),
  ]);
  return {
    deletedTrips: steps.filter((step) => step.action === "delete").map((step) => step.name),
    transferredTrips: steps.flatMap((step) =>
      step.action === "transfer" ? [{ name: step.name, newOwnerName: step.newOwnerName }] : [],
    ),
    leftTripCount: steps.filter((step) => step.action === "leave").length,
    publishedPlanCount,
  };
}

/** Kiểm tra tài khoản còn hoạt động và email gõ lại đúng trước khi xóa. */
async function assertDeletable(
  client: Prisma.TransactionClient | typeof prisma,
  userId: string,
  confirmEmail: string,
): Promise<void> {
  const user = await client.user.findUnique({
    where: { id: userId },
    select: { status: true, email: true },
  });
  if (!user)
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
  if (user.status !== UserStatus.ACTIVE)
    throw new AppError({
      code: "ACCOUNT_DISABLED",
      message: "This account is not active.",
      status: 403,
    });
  if (normalizeEmail(confirmEmail) !== normalizeEmail(user.email))
    throw new AppError({
      code: "CONFIRMATION_MISMATCH",
      message: "Type the email address of this account to confirm.",
      status: 422,
    });
}

/**
 * Deletes the caller's own account. The User row stays (expenses, payments, places and photos of
 * other members point at it) but becomes DELETED with every personal field cleared: name, email,
 * password, avatar, payee account, Google link and auth tokens. Shared trip data stays under
 * "Former member". Every Trip room is revoked first (`withAccountPermissionCutover`).
 */
/** Xóa tài khoản của chính mình sau khi gõ đúng email. */
export async function deleteOwnAccount(
  userId: string,
  confirmEmail: string,
  now = new Date(),
): Promise<void> {
  const photoKeys: string[] = [];
  const publicPlanIds = new Set<string>();

  // Checked before the cutover touches any room (a wrong email must not disconnect co-members),
  // then again under the User lock in case a second deletion raced this one.
  await assertDeletable(prisma, userId, confirmEmail);
  await withAccountPermissionCutover(userId, async (transaction) => {
    await assertDeletable(transaction, userId, confirmEmail);

    const deletedTripIds: string[] = [];
    for (const step of await planTrips(transaction, userId)) {
      if (step.action === "delete") {
        // Same order as deleteTrip: unlink public plans, drop the itinerary, then the Trip.
        const linked = await transaction.publicPlan.findMany({
          where: { sourceTripId: step.tripId },
          select: { id: true },
        });
        for (const plan of linked) publicPlanIds.add(plan.id);
        await transaction.publicPlan.updateMany({
          where: { sourceTripId: step.tripId },
          data: { status: PublicPlanStatus.UNPUBLISHED, sourceTripId: null },
        });
        await transaction.itinerary.deleteMany({ where: { tripId: step.tripId } });
        const photos = await transaction.tripPhoto.findMany({
          where: { tripId: step.tripId },
          select: { storageKey: true },
        });
        photoKeys.push(...photos.map((photo) => photo.storageKey));
        await transaction.trip.delete({ where: { id: step.tripId } });
        deletedTripIds.push(step.tripId);
        continue;
      }
      if (step.action === "transfer") {
        await transaction.tripMember.update({
          where: { tripId_userId: { tripId: step.tripId, userId: step.newOwnerId } },
          data: { role: TripRole.OWNER },
        });
        // Plan 40 K3: the new owner learns the trip is now theirs.
        await notify(transaction, [
          {
            userId: step.newOwnerId,
            type: "OWNERSHIP_TRANSFERRED",
            tripId: step.tripId,
            actorId: userId,
            data: {},
          },
        ]);
      }
      await transaction.tripMember.delete({
        where: { tripId_userId: { tripId: step.tripId, userId } },
      });
    }

    // Community: plans off Explore, comment text erased, likes withdrawn with their counters.
    const authored = await transaction.publicPlan.findMany({
      where: { authorId: userId, status: PublicPlanStatus.PUBLISHED },
      select: { id: true },
    });
    for (const plan of authored) publicPlanIds.add(plan.id);
    await transaction.publicPlan.updateMany({
      where: { authorId: userId, status: PublicPlanStatus.PUBLISHED },
      data: { status: PublicPlanStatus.UNPUBLISHED },
    });
    const commented = await transaction.publicPlanComment.findMany({
      where: { authorId: userId, deletedAt: null },
      distinct: ["publicPlanId"],
      select: { publicPlanId: true },
    });
    for (const comment of commented) publicPlanIds.add(comment.publicPlanId);
    await transaction.publicPlanComment.updateMany({
      where: { authorId: userId, deletedAt: null },
      data: { deletedAt: now },
    });
    await transaction.publicPlanComment.updateMany({
      where: { authorId: userId },
      // The check constraint needs non-blank text; deleted comments are never returned.
      data: { content: "[deleted]" },
    });
    const liked = await transaction.publicPlanLike.findMany({
      where: { userId },
      select: { publicPlanId: true },
    });
    for (const like of liked) publicPlanIds.add(like.publicPlanId);
    // Raw SQL like setPublicPlanLike: a Prisma update would also bump `updatedAt`.
    await transaction.$executeRaw`
      UPDATE "PublicPlan"
      SET "likeCount" = GREATEST("likeCount" - 1, 0)
      WHERE "id" IN (SELECT "publicPlanId" FROM "PublicPlanLike" WHERE "userId" = ${userId})
    `;
    await transaction.publicPlanLike.deleteMany({ where: { userId } });
    // Plan 40 K2: likes on saved places go too (the User row stays, so no cascade).
    await transaction.placeVote.deleteMany({ where: { userId } });
    // Plan 41 L4: their poll votes go too (polls they started stay, shown as a former member).
    await transaction.tripPollVote.deleteMany({ where: { userId } });
    await transaction.publicPlanSave.deleteMany({ where: { userId } });
    // Plan 40 K3: their own notifications go (the User row stays, so no cascade).
    await transaction.notification.deleteMany({ where: { userId } });

    // Name snapshots: trips copied from this person's plans lose their attribution (the copy
    // stays; Trip_source_lineage_check needs all three lineage fields null together), and their
    // unpublished plans no longer store the name.
    await transaction.trip.updateMany({
      where: { sourceAuthorId: userId },
      data: { sourcePublicPlanId: null, sourceAuthorId: null, sourceAuthorNameSnapshot: null },
    });
    await transaction.publicPlan.updateMany({
      where: { authorId: userId },
      data: { authorNameSnapshot: "[deleted]" },
    });

    await transaction.authToken.deleteMany({ where: { userId } });
    await transaction.account.deleteMany({ where: { userId } });
    // Plan 41 L16: no more pushes to the devices of a deleted account.
    await transaction.pushSubscription.deleteMany({ where: { userId } });
    await transaction.assistantConversation.deleteMany({ where: { userId } });
    await transaction.user.update({
      where: { id: userId },
      data: {
        status: UserStatus.DELETED,
        // Frees the address: the same email (or Google account) can sign up again later.
        email: `deleted+${userId}+${randomUUID()}@deleted.invalid`,
        emailVerified: null,
        passwordHash: null,
        name: null,
        image: null,
        bankBin: null,
        bankAccountNumber: null,
        bankAccountName: null,
      },
    });
    return { deletedTripIds };
  });

  for (const publicPlanId of publicPlanIds) revalidatePublicPlanPage(publicPlanId);
  await deleteStoredPhotos(photoKeys);
}

/** Xóa file ảnh của các chuyến đi đã xóa; lỗi chỉ để lại file mồ côi, không chặn việc xóa. */
async function deleteStoredPhotos(storageKeys: string[]): Promise<void> {
  if (storageKeys.length === 0) return;
  const storage = getPhotoStorage();
  if (!storage) return;
  try {
    await storage.delete(storageKeys);
  } catch (error) {
    logUnexpectedError(error, { route: "account-deletion-photos" });
  }
}
