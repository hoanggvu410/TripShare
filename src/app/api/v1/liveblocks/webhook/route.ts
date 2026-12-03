import { WebhookHandler } from "@liveblocks/node";
import { NextResponse } from "next/server";

import { AppError } from "@/shared/http/errors";
import { errorResponse } from "@/shared/http/route";
import { syncItineraryHint } from "@/modules/planning/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

/** Trả 204 cho sự kiện webhook không cần xử lý. */
function ignored() {
  return new NextResponse(null, { status: 204 });
}

/** API POST /api/v1/liveblocks/webhook: nhận webhook từ Liveblocks để đồng bộ lịch trình. */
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
    let event: ReturnType<WebhookHandler["verifyRequest"]>;
    try {
      event = new WebhookHandler(secret).verifyRequest({
        headers: Object.fromEntries(request.headers),
        rawBody,
      });
    } catch {
      // A bad or missing signature is the caller's fault (or a secret mismatch), not a server
      // error: answer 401 so it is not logged as an unexpected 500.
      throw new AppError({
        code: "INVALID_WEBHOOK_SIGNATURE",
        message: "Webhook signature is invalid.",
        status: 401,
      });
    }
    // Liveblocks retries any non-2xx reply. The project is shared by dev, CI and production
    // (plan 25 Q4), so events for rooms this database does not own are acknowledged and ignored.
    if (event.type !== "ydocUpdated") return ignored();
    const roomId = event.data.roomId;
    if (!/^trip:[^:]+$/.test(roomId)) return ignored();
    try {
      // WA-F2: a no-op event is answered 204 without the Trip lock; real work runs the full sync.
      await syncItineraryHint(roomId.slice(5));
    } catch (error) {
      if (error instanceof AppError && error.code === "TRIP_NOT_FOUND") return ignored();
      throw error;
    }
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
