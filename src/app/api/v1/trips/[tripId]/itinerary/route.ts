import { NextResponse } from "next/server";

import { requireApiUser } from "@/lib/http/auth";
import { errorResponse } from "@/shared/http/route";
import { getMaterializedItinerary } from "@/services/itinerary-service";

export async function GET(_request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), params]);
    return NextResponse.json(await getMaterializedItinerary(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}
