import { NextResponse } from "next/server";

import { clonePublicPlanSchema } from "@/modules/community/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { clonePublicPlan } from "@/modules/community/server";

// M9-B6: this route can hold a Liveblocks lock transaction for up to 30 s (several provider
// calls in a row). Give the function room so the platform does not cut it off mid-cutover.
export const maxDuration = 60;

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
