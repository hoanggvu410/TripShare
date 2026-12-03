import { NextResponse } from "next/server";

import { PlanMode } from "@/generated/prisma/client";
import { updatePlanModeSchema } from "@/modules/trips/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { updateTripPlanMode } from "@/modules/trips/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

/** API PATCH /api/v1/trips/[tripId]/plan-mode: đổi chế độ lập kế hoạch của chuyến đi. */
export async function PATCH(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      params,
      parseJsonBody(request, updatePlanModeSchema),
    ]);
    return NextResponse.json(await updateTripPlanMode(user.id, tripId, input.mode as PlanMode));
  } catch (error) {
    return errorResponse(error);
  }
}
