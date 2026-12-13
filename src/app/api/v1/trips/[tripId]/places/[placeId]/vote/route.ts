import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { setPlaceVote } from "@/modules/planning/server";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string; placeId: string }> };

/** Bầu hoặc bỏ phiếu sau khi kiểm nguồn gốc và giới hạn số lần gọi. */
async function handle(request: Request, context: Context, vote: boolean) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, placeId }] = await Promise.all([requireApiUser(), context.params]);
    await enforceRateLimits([{ rule: RATE_LIMITS.placeVote, subject: user.id }]);
    return NextResponse.json(await setPlaceVote(user.id, tripId, placeId, vote), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** API PUT /api/v1/trips/[tripId]/places/[placeId]/vote: thích một địa điểm. */
export async function PUT(request: Request, context: Context) {
  return handle(request, context, true);
}

/** API DELETE /api/v1/trips/[tripId]/places/[placeId]/vote: bỏ thích một địa điểm. */
export async function DELETE(request: Request, context: Context) {
  return handle(request, context, false);
}
