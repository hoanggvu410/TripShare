import { NextResponse } from "next/server";

import { publicPlanListQuerySchema } from "@/domain/public-plan/validation";
import { errorResponse } from "@/shared/http/route";
import { listPublicPlans } from "@/services/public-plan-service";

export async function GET(request: Request) {
  try {
    const searchParams = new URL(request.url).searchParams;
    const input = publicPlanListQuerySchema.parse({
      q: searchParams.get("q") ?? undefined,
      destination: searchParams.get("destination") ?? undefined,
      durationDays: searchParams.get("durationDays") ?? undefined,
      cursor: searchParams.get("cursor") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });
    return NextResponse.json(await listPublicPlans(input));
  } catch (error) {
    return errorResponse(error);
  }
}
