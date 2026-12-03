import { NextResponse } from "next/server";

import { publicPlanListQuerySchema } from "@/modules/community/domain/validation";
import { errorResponse } from "@/shared/http/route";
import { listPublicPlans } from "@/modules/community/server";

/** API GET /api/v1/public-plans: lấy danh sách plan công khai theo bộ lọc. */
export async function GET(request: Request) {
  try {
    const searchParams = new URL(request.url).searchParams;
    const input = publicPlanListQuerySchema.parse({
      q: searchParams.get("q") ?? undefined,
      destination: searchParams.get("destination") ?? undefined,
      durationDays: searchParams.get("durationDays") ?? undefined,
      cursor: searchParams.get("cursor") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      sort: searchParams.get("sort") ?? undefined,
      people: searchParams.get("people") ?? undefined,
      spend: searchParams.get("spend") ?? undefined,
    });
    return NextResponse.json(await listPublicPlans(input));
  } catch (error) {
    return errorResponse(error);
  }
}
