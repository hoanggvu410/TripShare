import "server-only";

import { Liveblocks } from "@liveblocks/node";

import { AppError } from "@/shared/http/errors";

let client: Liveblocks | undefined;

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

export function canonicalRoomId(tripId: string): string {
  return `trip:${tripId}`;
}

export function quarantineRoomId(tripId: string): string {
  return `${canonicalRoomId(tripId)}:quarantine`;
}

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
