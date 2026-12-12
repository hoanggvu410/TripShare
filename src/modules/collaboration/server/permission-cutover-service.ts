import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import {
  decodePlanSnapshot,
  encodePlanDocument,
} from "@/modules/collaboration/domain/yjs-document";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";
import {
  canonicalRoomId,
  getRoomOrNull,
  liveblocksServer,
  quarantineRoomId,
} from "@/modules/collaboration/server/liveblocks";
import { lockTripRealtime } from "@/modules/collaboration/server/realtime-lock";
import { ensureRoomUnderLock, roomAccesses } from "@/modules/collaboration/server/realtime-service";

/** Tạo danh sách quyền rỗng để thu hồi toàn bộ truy cập phòng. */
function clearedAccesses(room: {
  usersAccesses: Record<string, unknown>;
  groupsAccesses: Record<string, unknown>;
}) {
  return {
    defaultAccesses: [] as [],
    usersAccesses: Object.fromEntries(Object.keys(room.usersAccesses).map((id) => [id, null])),
    groupsAccesses: Object.fromEntries(Object.keys(room.groupsAccesses).map((id) => [id, null])),
  };
}

/** Thu hồi quyền vào phòng trước khi đổi dữ liệu thành viên trong database. */
export async function withPermissionCutover<T>(
  tripId: string,
  authorize: (transaction: Prisma.TransactionClient) => Promise<void>,
  applyDatabaseChange: (transaction: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const client = liveblocksServer();
  const canonicalId = canonicalRoomId(tripId);
  const quarantineId = quarantineRoomId(tripId);
  let cutoverStarted = false;
  const result = await prisma.$transaction(
    async (transaction) => {
      await lockTripRealtime(transaction, tripId);
      await authorize(transaction);
      if (await getRoomOrNull(quarantineId)) {
        await ensureRoomUnderLock(transaction, tripId);
      }
      const room = await getRoomOrNull(canonicalId);
      if (!room) return applyDatabaseChange(transaction);
      await client.updateRoom(canonicalId, clearedAccesses(room));
      await client.updateRoomId({ currentRoomId: canonicalId, newRoomId: quarantineId });
      cutoverStarted = true;
      const binary = new Uint8Array(await client.getYjsDocumentAsBinaryUpdate(quarantineId));
      const snapshot = decodePlanSnapshot(binary);
      const updated = await applyDatabaseChange(transaction);
      // Recreate with no access until SQL commits; this is fail closed even for
      // VIEW→EDIT. Any crash is repaired from the access-cleared quarantine.
      await client.createRoom(
        canonicalId,
        { defaultAccesses: [], metadata: room.metadata },
        { idempotent: true },
      );
      await client.sendYjsBinaryUpdate(canonicalId, encodePlanDocument(snapshot));
      const verified = decodePlanSnapshot(
        new Uint8Array(await client.getYjsDocumentAsBinaryUpdate(canonicalId)),
      );
      if (JSON.stringify(verified) !== JSON.stringify(snapshot)) {
        throw new AppError({
          code: "REALTIME_CUTOVER_IN_PROGRESS",
          message: "Realtime permission change is still in progress.",
          status: 503,
        });
      }
      return updated;
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
  if (cutoverStarted) {
    await prisma.$transaction(
      async (transaction) => {
        await lockTripRealtime(transaction, tripId);
        const permitted = await roomAccesses(transaction, tripId);
        await client.updateRoom(canonicalId, { defaultAccesses: [], usersAccesses: permitted });
        await client.deleteRoom(quarantineId);
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
  }
  return result;
}

/** Revoke one account from every active Trip room before committing its disabled
 * status. Room IDs are locked in order; no room receives access until SQL commits. */
/** Thu hồi một tài khoản khỏi mọi phòng trước khi vô hiệu hóa. */
export async function withAccountPermissionCutover(
  userId: string,
  applyDatabaseChange: (
    transaction: Prisma.TransactionClient,
  ) => Promise<void | { deletedTripIds: readonly string[] }>,
): Promise<void> {
  const affected: string[] = [];
  let deleted: ReadonlySet<string> = new Set();
  await prisma.$transaction(
    async (transaction) => {
      await transaction.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
      const memberships = await transaction.tripMember.findMany({
        where: { userId },
        select: { tripId: true },
        orderBy: { tripId: "asc" },
      });
      for (const { tripId } of memberships) await lockTripRealtime(transaction, tripId);
      for (const { tripId } of memberships) {
        const canonicalId = canonicalRoomId(tripId);
        const quarantineId = quarantineRoomId(tripId);
        if (await getRoomOrNull(quarantineId)) await ensureRoomUnderLock(transaction, tripId);
        const room = await getRoomOrNull(canonicalId);
        if (!room) continue;
        const client = liveblocksServer();
        await client.updateRoom(canonicalId, clearedAccesses(room));
        await client.updateRoomId({ currentRoomId: canonicalId, newRoomId: quarantineId });
        const binary = new Uint8Array(await client.getYjsDocumentAsBinaryUpdate(quarantineId));
        const snapshot = decodePlanSnapshot(binary);
        await client.createRoom(
          canonicalId,
          { defaultAccesses: [], metadata: room.metadata },
          { idempotent: true },
        );
        await client.sendYjsBinaryUpdate(canonicalId, encodePlanDocument(snapshot));
        if (JSON.stringify(await ensureRoomSnapshot(canonicalId)) !== JSON.stringify(snapshot)) {
          throw new AppError({
            code: "REALTIME_CUTOVER_IN_PROGRESS",
            message: "Realtime account revocation is still in progress.",
            status: 503,
          });
        }
        affected.push(tripId);
      }
      const change = await applyDatabaseChange(transaction);
      deleted = new Set(change?.deletedTripIds ?? []);
    },
    { timeout: 120_000, maxWait: 10_000 },
  );

  // Account deletion removes the trips it was the only member of: their rooms go too.
  for (const tripId of deleted) {
    for (const roomId of [canonicalRoomId(tripId), quarantineRoomId(tripId)]) {
      try {
        if (await getRoomOrNull(roomId)) await liveblocksServer().deleteRoom(roomId);
      } catch (error) {
        logUnexpectedError(error, { route: "account-deletion-room" });
      }
    }
  }

  for (const tripId of affected.filter((id) => !deleted.has(id))) {
    await prisma.$transaction(
      async (transaction) => {
        const client = liveblocksServer();
        await lockTripRealtime(transaction, tripId);
        const canonicalId = canonicalRoomId(tripId);
        const quarantineId = quarantineRoomId(tripId);
        const permitted = await roomAccesses(transaction, tripId);
        await client.updateRoom(canonicalId, { defaultAccesses: [], usersAccesses: permitted });
        await client.deleteRoom(quarantineId);
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
  }
}

/** Lấy snapshot lịch trình hiện tại của phòng. */
async function ensureRoomSnapshot(roomId: string) {
  return decodePlanSnapshot(
    new Uint8Array(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId)),
  );
}

/** Đóng phòng an toàn khi xóa chuyến đi. */
export async function withTripDeletionCutover(
  tripId: string,
  authorize: (transaction: Prisma.TransactionClient) => Promise<void>,
  deleteDatabaseTrip: (transaction: Prisma.TransactionClient) => Promise<void>,
): Promise<void> {
  let quarantined = false;
  await prisma.$transaction(
    async (transaction) => {
      await lockTripRealtime(transaction, tripId);
      const trip = await transaction.trip.findUnique({
        where: { id: tripId },
        select: { id: true },
      });
      if (!trip)
        throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
      await authorize(transaction);
      const canonicalId = canonicalRoomId(tripId);
      const quarantineId = quarantineRoomId(tripId);
      if (await getRoomOrNull(quarantineId)) await ensureRoomUnderLock(transaction, tripId);
      const room = await getRoomOrNull(canonicalId);
      if (room) {
        await liveblocksServer().updateRoom(canonicalId, clearedAccesses(room));
        await liveblocksServer().updateRoomId({
          currentRoomId: canonicalId,
          newRoomId: quarantineId,
        });
        quarantined = true;
      }
      await deleteDatabaseTrip(transaction);
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
  if (quarantined) {
    try {
      await liveblocksServer().deleteRoom(quarantineRoomId(tripId));
    } catch {
      throw new AppError({
        code: "REALTIME_CLEANUP_PENDING",
        message: "Trip was deleted, but realtime room cleanup must be retried.",
        status: 503,
      });
    }
  }
}
