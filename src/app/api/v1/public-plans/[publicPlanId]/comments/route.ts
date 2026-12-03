import { NextResponse } from "next/server";

import {
  createPublicCommentSchema,
  publicCommentListQuerySchema,
} from "@/modules/community/domain/validation";
import { assertSameOrigin, requireApiUser, resolveCurrentUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { createPublicPlanComment, listPublicPlanComments } from "@/modules/community/server";

type Context = { params: Promise<{ publicPlanId: string }> };

/** API GET /api/v1/public-plans/[publicPlanId]/comments: lấy danh sách bình luận của plan công khai. */
export async function GET(request: Request, context: Context) {
  try {
    const { publicPlanId } = await context.params;
    const searchParams = new URL(request.url).searchParams;
    const input = publicCommentListQuerySchema.parse({
      cursor: searchParams.get("cursor") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });
    let viewerUserId: string | null = null;
    try {
      viewerUserId = (await resolveCurrentUser())?.id ?? null;
    } catch {
      viewerUserId = null;
    }
    return NextResponse.json(await listPublicPlanComments(publicPlanId, input, viewerUserId));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API POST /api/v1/public-plans/[publicPlanId]/comments: thêm bình luận vào plan công khai. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { publicPlanId }] = await Promise.all([requireApiUser(), context.params]);
    await enforceRateLimits([{ rule: RATE_LIMITS.publicPlanComment, subject: user.id }]);
    const input = await parseJsonBody(request, createPublicCommentSchema);
    return NextResponse.json(await createPublicPlanComment(user.id, publicPlanId, input), {
      status: 201,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
