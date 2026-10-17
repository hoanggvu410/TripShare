import { WebhookHandler } from "@liveblocks/node";
import { NextResponse } from "next/server";

import { AppError } from "@/shared/http/errors";
import { errorResponse } from "@/shared/http/route";
import { syncItinerary } from "@/services/itinerary-sync-service";

export async function POST(request: Request) {
  try {
    const secret = process.env.LIVEBLOCKS_WEBHOOK_SECRET;
    if (!secret) {
      throw new AppError({
        code: "WEBHOOK_UNAVAILABLE",
        message: "Realtime recovery webhook is not configured.",
        status: 503,
      });
    }
    const rawBody = await request.text();
    const event = new WebhookHandler(secret).verifyRequest({
      headers: Object.fromEntries(request.headers),
      rawBody,
    });
    if (event.type !== "ydocUpdated") return new NextResponse(null, { status: 204 });
    const roomId = event.data.roomId;
    if (!/^trip:[^:]+$/.test(roomId)) {
      throw new AppError({
        code: "INVALID_ROOM_ID",
        message: "Webhook room is not canonical.",
        status: 400,
      });
    }
    await syncItinerary(roomId.slice(5));
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
