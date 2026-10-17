import { NextResponse } from "next/server";
import { z } from "zod";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { syncItinerary } from "@/services/itinerary-sync-service";

const emptyHint = z.object({}).strict();

export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, body] = await Promise.all([
      requireApiUser(),
      params,
      parseJsonBody(request, emptyHint),
    ]);
    void body;
    return NextResponse.json(await syncItinerary(tripId, user.id));
  } catch (error) {
    return errorResponse(error);
  }
}
