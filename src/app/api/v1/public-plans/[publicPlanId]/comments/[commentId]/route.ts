import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { deletePublicPlanComment } from "@/modules/community/server";

type Context = { params: Promise<{ publicPlanId: string; commentId: string }> };

/** API DELETE /api/v1/public-plans/[publicPlanId]/comments/[commentId]: xóa bình luận trên plan công khai. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { publicPlanId, commentId }] = await Promise.all([
      requireApiUser(),
      context.params,
    ]);
    await deletePublicPlanComment(user.id, publicPlanId, commentId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
