import { NextResponse } from "next/server";

import { createTripFromDraftSchema } from "@/modules/community/domain/plan-draft";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { createTripFromDraft } from "@/modules/community/server";

// AI-01 (plan 29 §6.3): creates a Trip from a reviewed draft; no AI or geocoding call here.
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    await enforceRateLimits([{ rule: RATE_LIMITS.planDraftCreate, subject: user.id }]);
    const input = await parseJsonBody(request, createTripFromDraftSchema);
    return NextResponse.json(await createTripFromDraft(user.id, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
