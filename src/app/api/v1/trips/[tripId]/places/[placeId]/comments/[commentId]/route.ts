import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { deleteComment } from "@/modules/planning/server";

type Context = {
  params: Promise<{ tripId: string; placeId: string; commentId: string }>;
};

/** API DELETE /api/v1/trips/[tripId]/places/[placeId]/comments/[commentId]: xóa bình luận của một địa điểm. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, placeId, commentId }] = await Promise.all([
      requireApiUser(),
      context.params,
    ]);
    await deleteComment(user.id, tripId, placeId, commentId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
