import { NextResponse } from "next/server";

import { clonePublicPlanSchema } from "@/domain/public-plan/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { clonePublicPlan } from "@/services/clone-plan-service";

type Context = { params: Promise<{ publicPlanId: string }> };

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
