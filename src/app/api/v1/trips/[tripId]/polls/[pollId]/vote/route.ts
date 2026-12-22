import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { votePollSchema } from "@/modules/trips/domain/poll";
import { votePoll } from "@/modules/trips/server";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string; pollId: string }> };

/** API PUT /api/v1/trips/[tripId]/polls/[pollId]/vote: đặt lựa chọn của mình ([] là rút phiếu). */
export async function PUT(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, pollId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, votePollSchema),
    ]);
    await enforceRateLimits([{ rule: RATE_LIMITS.pollWrite, subject: user.id }]);
    return NextResponse.json(await votePoll(user.id, tripId, pollId, input.optionIds), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
