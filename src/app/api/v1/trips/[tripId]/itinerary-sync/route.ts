import { NextResponse } from "next/server";
import { z } from "zod";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { syncItineraryHint } from "@/modules/planning/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

const emptyHint = z.object({}).strict();

/** API POST /api/v1/trips/[tripId]/itinerary-sync: đồng bộ lịch trình xuống database. */
export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, body] = await Promise.all([
      requireApiUser(),
      params,
      parseJsonBody(request, emptyHint),
    ]);
    void body;
    // WA-F2: answers without the Trip lock when there is nothing to persist or repair.
    return NextResponse.json(await syncItineraryHint(tripId, user.id));
  } catch (error) {
    return errorResponse(error);
  }
}
