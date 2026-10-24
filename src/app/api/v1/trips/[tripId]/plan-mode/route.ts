import { NextResponse } from "next/server";

import { PlanMode } from "@/generated/prisma/client";
import { updatePlanModeSchema } from "@/modules/trips/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { updateTripPlanMode } from "@/modules/trips/server";

// M9-B6: this route can hold a Liveblocks lock transaction for up to 30 s (several provider
// calls in a row). Give the function room so the platform does not cut it off mid-cutover.
export const maxDuration = 60;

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
