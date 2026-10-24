import { WebhookHandler } from "@liveblocks/node";
import { NextResponse } from "next/server";

import { AppError } from "@/shared/http/errors";
import { errorResponse } from "@/shared/http/route";
import { syncItinerary } from "@/modules/planning/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

function ignored() {
  return new NextResponse(null, { status: 204 });
}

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
    // Liveblocks retries any non-2xx reply. The project is shared by dev, CI and production
    // (plan 25 Q4), so events for rooms this database does not own are acknowledged and ignored.
    if (event.type !== "ydocUpdated") return ignored();
    const roomId = event.data.roomId;
    if (!/^trip:[^:]+$/.test(roomId)) return ignored();
    try {
      await syncItinerary(roomId.slice(5));
    } catch (error) {
      if (error instanceof AppError && error.code === "TRIP_NOT_FOUND") return ignored();
      throw error;
    }
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
