import "server-only";

import { Liveblocks } from "@liveblocks/node";

import { AppError } from "@/shared/http/errors";

let client: Liveblocks | undefined;

/** Tạo client server của Liveblocks. */
export function liveblocksServer(): Liveblocks {
  const secret = process.env.LIVEBLOCKS_SECRET_KEY;
  if (!secret) {
    throw new AppError({
      code: "REALTIME_UNAVAILABLE",
      message: "Realtime service is not configured.",
      status: 503,
    });
  }
  client ??= new Liveblocks({ secret });
  return client;
}

/** Tạo mã phòng Liveblocks của chuyến đi. */
export function canonicalRoomId(tripId: string): string {
  return `trip:${tripId}`;
}

/** Tạo mã phòng cách ly của chuyến đi. */
export function quarantineRoomId(tripId: string): string {
  return `${canonicalRoomId(tripId)}:quarantine`;
}

/** Lấy phòng Liveblocks, trả null nếu chưa có. */
export async function getRoomOrNull(roomId: string) {
  try {
    return await liveblocksServer().getRoom(roomId);
  } catch (error) {
    if (error && typeof error === "object" && "status" in error && error.status === 404) {
      return null;
    }
    throw error;
  }
}
