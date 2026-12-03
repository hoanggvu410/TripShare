import { assertSameOrigin, resolveCurrentUser } from "@/modules/identity/session";
import { AppError } from "@/shared/http/errors";
import { clientIp, enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse } from "@/shared/http/route";
import { recordPublicPlanView } from "@/modules/community/server";

type Context = { params: Promise<{ publicPlanId: string }> };

// Plan 31 B-D2/B-D6: always 204, whether or not the view was counted (no probing of plan state,
// bots or limits).
/** API POST /api/v1/public-plans/[publicPlanId]/views: ghi nhận lượt xem plan (luôn trả 204). */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const { publicPlanId } = await context.params;
    let viewerUserId: string | null = null;
    try {
      viewerUserId = (await resolveCurrentUser())?.id ?? null;
    } catch {
      viewerUserId = null;
    }
    const ip = clientIp(request.headers);

    try {
      await enforceRateLimits([
        { rule: RATE_LIMITS.publicPlanView, subject: viewerUserId ?? `ip:${ip}` },
      ]);
    } catch (error) {
      if (error instanceof AppError && error.code === "RATE_LIMITED") {
        return new Response(null, { status: 204 });
      }
      throw error;
    }

    await recordPublicPlanView({
      publicPlanId,
      viewerUserId,
      ip,
      userAgent: request.headers.get("user-agent"),
    });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
