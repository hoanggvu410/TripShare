import { NextResponse } from "next/server";

import { createCommentSchema } from "@/modules/planning/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { createComment, listComments } from "@/modules/planning/server";

type Context = { params: Promise<{ tripId: string; placeId: string }> };

/** API GET /api/v1/trips/[tripId]/places/[placeId]/comments: lấy bình luận của một địa điểm. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId, placeId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await listComments(user.id, tripId, placeId));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API POST /api/v1/trips/[tripId]/places/[placeId]/comments: thêm bình luận cho một địa điểm. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, placeId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, createCommentSchema),
    ]);
    return NextResponse.json(await createComment(user.id, tripId, placeId, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
