import { NextResponse } from "next/server";

import { errorResponse } from "@/shared/http/route";
import { getPublicPlan } from "@/modules/community/server";

type Context = { params: Promise<{ publicPlanId: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const { publicPlanId } = await context.params;
    return NextResponse.json(await getPublicPlan(publicPlanId));
  } catch (error) {
    return errorResponse(error);
  }
}
