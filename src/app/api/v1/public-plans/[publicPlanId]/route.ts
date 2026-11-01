import { NextResponse } from "next/server";

import { resolveCurrentUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { getPublicPlan } from "@/modules/community/server";

type Context = { params: Promise<{ publicPlanId: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const { publicPlanId } = await context.params;
    let viewerUserId: string | null = null;
    try {
      viewerUserId = (await resolveCurrentUser())?.id ?? null;
    } catch {
      viewerUserId = null;
    }
    return NextResponse.json(await getPublicPlan(publicPlanId, viewerUserId));
  } catch (error) {
    return errorResponse(error);
  }
}
