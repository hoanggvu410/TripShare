import "server-only";

import { Prisma, TripRole, UserStatus } from "@/generated/prisma/client";
import {
  createInviteToken,
  InviteTokenError,
  verifyInviteToken,
} from "@/modules/trips/server/invite-token";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { AppError } from "@/shared/http/errors";
import { assertActiveUser, notify } from "@/modules/identity/server";
import { withPermissionCutover } from "@/modules/collaboration/server";
import { getTripForUser } from "@/modules/trips/server/trip-service";
import { recordTripActivity } from "@/modules/trips/server/activity-service";

/** Plan 37 H-D1/H-D2. Signed decimal, never zero: > 0 = is owed, < 0 = owes. */
export interface MemberBalance {
  balance: string;
  currency: string;
}

/**
 * Reads one member's live balance inside the cutover transaction. `trips` ranks below `expenses`,
 * so `src/app` passes the reader in (`readMemberBalance` from `@/modules/expenses/server`).
 */
export type ReadMemberBalance = (
  transaction: Prisma.TransactionClient,
  tripId: string,
  userId: string,
) => Promise<MemberBalance | null>;

export interface DepartureOptions {
  /** True once the user saw the balance warning (`?confirmBalance=1`). */
  confirmBalance: boolean;
  readBalance: ReadMemberBalance;
}

/** Runs last in `authorize`, so OUTSTANDING_BALANCE never hides an access or role error. */
/** Yêu cầu xác nhận số dư trước khi rời hoặc xóa thành viên. */
async function assertBalanceConfirmed(
  transaction: Prisma.TransactionClient,
  tripId: string,
  userId: string,
  options: DepartureOptions,
  message: (owes: boolean, amount: string, currency: string) => string,
) {
  if (options.confirmBalance) return;
  const result = await options.readBalance(transaction, tripId, userId);
  if (!result) return;
  const owes = result.balance.startsWith("-");
  const amount = owes ? result.balance.slice(1) : result.balance;
  throw new AppError({
    code: "OUTSTANDING_BALANCE",
    message: message(owes, amount, result.currency),
    status: 409,
  });
}

/** Kiểm tra người dùng là chủ chuyến đi. */
async function requireOwner(userId: string, tripId: string) {
  await assertActiveUser(userId);
  const membership = await prisma.tripMember.findUnique({
    where: { tripId_userId: { tripId, userId } },
    select: { role: true },
  });
  if (!membership) {
    if (!(await prisma.trip.count({ where: { id: tripId } })))
      throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
    throw new AppError({
      code: "FORBIDDEN",
      message: "You do not have access to this trip.",
      status: 403,
    });
  }
  if (membership.role !== TripRole.OWNER)
    throw new AppError({
      code: "FORBIDDEN",
      message: "Trip owner access is required.",
      status: 403,
    });
}

/** Lấy danh sách thành viên. */
export async function listTripMembers(userId: string, tripId: string) {
  await getTripForUser(userId, tripId);
  const members = await prisma.tripMember.findMany({
    where: { tripId },
    orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
    select: {
      userId: true,
      nickname: true,
      role: true,
      joinedAt: true,
      user: { select: { name: true, image: true } },
    },
  });
  return members.map(({ user, ...member }) => ({
    ...member,
    name: user.name,
    image: user.image,
    joinedAt: member.joinedAt.toISOString(),
  }));
}

/** Tạo link mời. */
export async function issueTripInvite(userId: string, tripId: string, now = new Date()) {
  await requireOwner(userId, tripId);
  const environment = getAuthEnvironment();
  const result = createInviteToken(tripId, environment.TRIP_INVITE_SECRET, now);
  const inviteUrl = new URL("/invites/accept", environment.APP_URL);
  inviteUrl.searchParams.set("token", result.token);
  return {
    token: result.token,
    inviteUrl: inviteUrl.toString(),
    expiresAt: result.expiresAt.toISOString(),
  };
}

/** Từ chối link mời được tạo trước khi người này bị chủ chuyến xóa. */
async function assertInviteNotRevoked(
  client: Prisma.TransactionClient,
  tripId: string,
  userId: string,
  issuedAt: number,
): Promise<void> {
  const removal = await client.tripMemberRemoval.findUnique({
    where: { tripId_userId: { tripId, userId } },
    select: { removedAt: true },
  });
  if (removal && issuedAt * 1000 <= removal.removedAt.getTime()) {
    throw new AppError({
      code: "MEMBER_REMOVED",
      message: "You were removed from this trip. Ask the owner for a new invite link.",
      status: 403,
    });
  }
}

/** Chấp nhận lời mời vào chuyến đi. */
export async function acceptTripInvite(userId: string, token: string, now = new Date()) {
  await assertActiveUser(userId);
  let tripId: string;
  let issuedAt: number;
  try {
    ({ tripId, iat: issuedAt } = verifyInviteToken(
      token,
      getAuthEnvironment().TRIP_INVITE_SECRET,
      now,
    ));
  } catch (error) {
    if (error instanceof InviteTokenError) {
      throw new AppError({
        code: error.reason === "expired" ? "INVITE_EXPIRED" : "INVALID_INVITE_TOKEN",
        message: error.message,
        status: 400,
      });
    }
    throw error;
  }
  if (!(await prisma.trip.count({ where: { id: tripId } })))
    throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
  // Plan 37 H-D6: an OWNER removal revokes every invite issued at or before it, for that user only.
  await assertInviteNotRevoked(prisma, tripId, userId, issuedAt);
  try {
    const member = await prisma.$transaction(async (transaction) => {
      const created = await transaction.tripMember.create({
        data: { tripId, userId, role: TripRole.MEMBER },
        select: { tripId: true, userId: true, role: true, joinedAt: true },
      });
      // Again now that the row is ours: a removal that was still committing during the first check
      // held this insert back, so it is visible here. Throwing undoes the insert.
      await assertInviteNotRevoked(transaction, tripId, userId, issuedAt);
      await transaction.tripMemberRemoval.deleteMany({ where: { tripId, userId } });
      await recordTripActivity(transaction, {
        tripId,
        actorId: userId,
        type: "MEMBER_JOINED",
        data: {},
      });
      // Plan 40 K3: the owner hears that someone joined.
      const owners = await transaction.tripMember.findMany({
        where: { tripId, role: TripRole.OWNER },
        select: { userId: true },
      });
      await notify(
        transaction,
        owners.map((owner) => ({
          userId: owner.userId,
          type: "MEMBER_JOINED" as const,
          tripId,
          actorId: userId,
          data: {},
        })),
      );
      return created;
    });
    return { ...member, joinedAt: member.joinedAt.toISOString() };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError({
        code: "ALREADY_MEMBER",
        message: "You are already a member of this trip.",
        status: 409,
      });
    }
    throw error;
  }
}

/** Chủ chuyến đi xóa một thành viên. */
export async function removeTripMember(
  ownerId: string,
  tripId: string,
  targetUserId: string,
  options: DepartureOptions,
): Promise<void> {
  await withPermissionCutover(
    tripId,
    async (transaction) => {
      const actor = await transaction.user.findUnique({
        where: { id: ownerId },
        select: { status: true },
      });
      if (!actor || actor.status !== UserStatus.ACTIVE)
        throw new AppError({
          code: actor ? "ACCOUNT_DISABLED" : "AUTH_REQUIRED",
          message: actor ? "This account is not active." : "Authentication is required.",
          status: actor ? 403 : 401,
        });
      const owner = await transaction.tripMember.findUnique({
        where: { tripId_userId: { tripId, userId: ownerId } },
        select: { role: true },
      });
      if (!owner || owner.role !== TripRole.OWNER)
        throw new AppError({
          code: "FORBIDDEN",
          message: "Trip owner access is required.",
          status: 403,
        });
      const target = await transaction.tripMember.findUnique({
        where: { tripId_userId: { tripId, userId: targetUserId } },
        select: { role: true },
      });
      if (!target)
        throw new AppError({
          code: "MEMBER_NOT_FOUND",
          message: "Trip member was not found.",
          status: 404,
        });
      if (target.role === TripRole.OWNER || targetUserId === ownerId)
        throw new AppError({
          code: "OWNER_CANNOT_BE_REMOVED",
          message: "The trip owner cannot be removed.",
          status: 409,
        });
      await assertBalanceConfirmed(
        transaction,
        tripId,
        targetUserId,
        options,
        (owes, amount, code) =>
          owes
            ? `This member still owes ${amount} ${code} in this trip.`
            : `This member is still owed ${amount} ${code} in this trip.`,
      );
    },
    async (transaction) => {
      await transaction.tripMember.delete({
        where: { tripId_userId: { tripId, userId: targetUserId } },
      });
      await recordTripActivity(transaction, {
        tripId,
        actorId: ownerId,
        type: "MEMBER_REMOVED",
        data: { userId: targetUserId },
      });
      // Plan 37 H-D6/H-D8: same clock as the invite `iat`; a second removal moves `removedAt`.
      const removedAt = new Date();
      await transaction.tripMemberRemoval.upsert({
        where: { tripId_userId: { tripId, userId: targetUserId } },
        create: { tripId, userId: targetUserId, removedAt },
        update: { removedAt },
      });
    },
  );
}

/** Thành viên rời chuyến đi. */
export async function leaveTrip(
  userId: string,
  tripId: string,
  options: DepartureOptions,
): Promise<void> {
  await withPermissionCutover(
    tripId,
    async (transaction) => {
      const user = await transaction.user.findUnique({
        where: { id: userId },
        select: { status: true },
      });
      if (!user || user.status !== UserStatus.ACTIVE)
        throw new AppError({
          code: user ? "ACCOUNT_DISABLED" : "AUTH_REQUIRED",
          message: user ? "This account is not active." : "Authentication is required.",
          status: user ? 403 : 401,
        });
      const membership = await transaction.tripMember.findUnique({
        where: { tripId_userId: { tripId, userId } },
        select: { role: true },
      });
      if (!membership)
        throw new AppError({
          code: "FORBIDDEN",
          message: "You do not have access to this trip.",
          status: 403,
        });
      if (membership.role === TripRole.OWNER)
        throw new AppError({
          code: "OWNER_CANNOT_LEAVE",
          message: "The trip owner cannot leave the trip.",
          status: 409,
        });
      await assertBalanceConfirmed(transaction, tripId, userId, options, (owes, amount, code) =>
        owes
          ? `You still owe ${amount} ${code} in this trip.`
          : `Other members still owe you ${amount} ${code} in this trip.`,
      );
    },
    async (transaction) => {
      // Leaving never writes a TripMemberRemoval row (plan 37 H-D6): the old link still works.
      await transaction.tripMember.delete({ where: { tripId_userId: { tripId, userId } } });
      await recordTripActivity(transaction, {
        tripId,
        actorId: userId,
        type: "MEMBER_LEFT",
        data: {},
      });
    },
  );
}
