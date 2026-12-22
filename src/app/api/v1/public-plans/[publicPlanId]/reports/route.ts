import { NextResponse } from "next/server";

import { createReportSchema } from "@/modules/community/domain/report";
import { reportContent } from "@/modules/community/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ publicPlanId: string }> };

/** API POST /api/v1/public-plans/[publicPlanId]/reports: báo cáo plan hoặc một bình luận. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { publicPlanId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, createReportSchema),
    ]);
    await enforceRateLimits([{ rule: RATE_LIMITS.contentReport, subject: user.id }]);
    return NextResponse.json(await reportContent(user.id, publicPlanId, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
