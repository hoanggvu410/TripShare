import { NextResponse } from "next/server";

import { PlanMode } from "@/generated/prisma/client";
import { updatePlanModeSchema } from "@/modules/trips/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { updateTripPlanMode } from "@/modules/trips/server";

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
