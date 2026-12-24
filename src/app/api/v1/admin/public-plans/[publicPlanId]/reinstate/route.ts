import { reinstatePublicPlan } from "@/modules/community/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ publicPlanId: string }> };

/** API POST /api/v1/admin/public-plans/[publicPlanId]/reinstate: cho tác giả đăng lại plan đã bị gỡ. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { publicPlanId }] = await Promise.all([requireApiUser(), context.params]);
    await reinstatePublicPlan(user.id, publicPlanId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
