import { NextResponse } from "next/server";

import { createTripFromDraftSchema } from "@/modules/community/domain/plan-draft";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { createTripFromDraft } from "@/modules/community/server";

// A 7-day draft with notes exceeds the default 16 KiB (B1 measured ~20–50 KB); the schema still
// caps days, places, stops and text lengths.
const MAX_DRAFT_BODY_BYTES = 256 * 1024;

// AI-01 (plan 29 §6.3): creates a Trip from a reviewed draft; no AI or geocoding call here.
/** API POST /api/v1/plan-drafts/trips: tạo chuyến đi từ bản nháp AI. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    await enforceRateLimits([{ rule: RATE_LIMITS.planDraftCreate, subject: user.id }]);
    const input = await parseJsonBody(request, createTripFromDraftSchema, {
      maxBytes: MAX_DRAFT_BODY_BYTES,
    });
    return NextResponse.json(await createTripFromDraft(user.id, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
