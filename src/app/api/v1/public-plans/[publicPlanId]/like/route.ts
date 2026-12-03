import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse } from "@/shared/http/route";
import { setPublicPlanLike } from "@/modules/community/server";

type Context = { params: Promise<{ publicPlanId: string }> };

/** Xử lý chung cho thích và bỏ thích một plan. */
async function handle(request: Request, context: Context, liked: boolean) {
  try {
    assertSameOrigin(request);
    const [user, { publicPlanId }] = await Promise.all([requireApiUser(), context.params]);
    await enforceRateLimits([{ rule: RATE_LIMITS.publicPlanLike, subject: user.id }]);
    return NextResponse.json(await setPublicPlanLike(user.id, publicPlanId, liked));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API PUT /api/v1/public-plans/[publicPlanId]/like: thích một plan. */
export function PUT(request: Request, context: Context) {
  return handle(request, context, true);
}

/** API DELETE /api/v1/public-plans/[publicPlanId]/like: bỏ thích một plan. */
export function DELETE(request: Request, context: Context) {
  return handle(request, context, false);
}
