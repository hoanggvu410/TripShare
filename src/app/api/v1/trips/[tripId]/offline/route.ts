import { NextResponse } from "next/server";

import { requireApiUser } from "@/modules/identity/session";
import { getOfflineItinerary } from "@/modules/planning/server";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/offline: lịch trình để lưu trên thiết bị và xem khi mất mạng. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getOfflineItinerary(user.id, tripId), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
