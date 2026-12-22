import { NextResponse } from "next/server";

import { getPublicPlanSave, setPublicPlanSave } from "@/modules/community/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ publicPlanId: string }> };

/** API GET /api/v1/public-plans/[publicPlanId]/save: người đang đăng nhập đã lưu plan này chưa. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { publicPlanId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getPublicPlanSave(user.id, publicPlanId), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Xử lý chung cho lưu và bỏ lưu một plan. */
async function handle(request: Request, context: Context, saved: boolean) {
  try {
    assertSameOrigin(request);
    const [user, { publicPlanId }] = await Promise.all([requireApiUser(), context.params]);
    await enforceRateLimits([{ rule: RATE_LIMITS.publicPlanLike, subject: user.id }]);
    return NextResponse.json(await setPublicPlanSave(user.id, publicPlanId, saved));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API PUT /api/v1/public-plans/[publicPlanId]/save: lưu plan để dùng sau. */
export function PUT(request: Request, context: Context) {
  return handle(request, context, true);
}

/** API DELETE /api/v1/public-plans/[publicPlanId]/save: bỏ lưu plan. */
export function DELETE(request: Request, context: Context) {
  return handle(request, context, false);
}
