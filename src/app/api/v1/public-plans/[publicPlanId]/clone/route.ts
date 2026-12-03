import { NextResponse } from "next/server";

import { clonePublicPlanSchema } from "@/modules/community/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { clonePublicPlan } from "@/modules/community/server";

type Context = { params: Promise<{ publicPlanId: string }> };

/** API POST /api/v1/public-plans/[publicPlanId]/clone: sao chép một plan công khai thành chuyến đi của mình. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { publicPlanId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, clonePublicPlanSchema),
    ]);
    return NextResponse.json(await clonePublicPlan(user.id, publicPlanId, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
