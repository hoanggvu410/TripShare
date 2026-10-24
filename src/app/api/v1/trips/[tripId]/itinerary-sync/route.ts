import { NextResponse } from "next/server";
import { z } from "zod";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { syncItinerary } from "@/modules/planning/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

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
