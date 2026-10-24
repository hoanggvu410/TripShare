import { NextResponse } from "next/server";
import { z } from "zod";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { syncItinerary } from "@/modules/planning/server";

// M9-B6: this route can hold a Liveblocks lock transaction for up to 30 s (several provider
// calls in a row). Give the function room so the platform does not cut it off mid-cutover.
export const maxDuration = 60;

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
