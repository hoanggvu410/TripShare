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
import { assertActiveUser } from "@/modules/identity/server";
import { withPermissionCutover } from "@/modules/collaboration/server";
import { getTripForUser } from "@/modules/trips/server/trip-service";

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

export async function acceptTripInvite(userId: string, token: string, now = new Date()) {
  await assertActiveUser(userId);
  let tripId: string;
  try {
    tripId = verifyInviteToken(token, getAuthEnvironment().TRIP_INVITE_SECRET, now).tripId;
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
  try {
    const member = await prisma.tripMember.create({
      data: { tripId, userId, role: TripRole.MEMBER },
      select: { tripId: true, userId: true, role: true, joinedAt: true },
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

export async function removeTripMember(
  ownerId: string,
  tripId: string,
  targetUserId: string,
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
    },
    async (transaction) => {
      await transaction.tripMember.delete({
        where: { tripId_userId: { tripId, userId: targetUserId } },
      });
    },
  );
}

export async function leaveTrip(userId: string, tripId: string): Promise<void> {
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
    },
    async (transaction) => {
      await transaction.tripMember.delete({ where: { tripId_userId: { tripId, userId } } });
    },
  );
}
