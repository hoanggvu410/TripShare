import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { createPollSchema } from "@/modules/trips/domain/poll";
import { createPoll, listPolls } from "@/modules/trips/server";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/polls: lấy các bình chọn của chuyến đi. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await listPolls(user.id, tripId), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** API POST /api/v1/trips/[tripId]/polls: tạo bình chọn mới. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, createPollSchema),
    ]);
    await enforceRateLimits([{ rule: RATE_LIMITS.pollWrite, subject: user.id }]);
    return NextResponse.json(await createPoll(user.id, tripId, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
