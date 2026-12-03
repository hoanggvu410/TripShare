import { NextResponse } from "next/server";

import { requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { getMaterializedItinerary } from "@/modules/planning/server";

/** API GET /api/v1/trips/[tripId]/itinerary: lấy lịch trình của chuyến đi. */
export async function GET(_request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), params]);
    return NextResponse.json(await getMaterializedItinerary(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}
