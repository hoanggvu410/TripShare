import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { updatePollSchema } from "@/modules/trips/domain/poll";
import { deletePoll, setPollClosed } from "@/modules/trips/server";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string; pollId: string }> };

/** API PATCH /api/v1/trips/[tripId]/polls/[pollId]: đóng hoặc mở lại bình chọn. */
export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, pollId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, updatePollSchema),
    ]);
    return NextResponse.json(await setPollClosed(user.id, tripId, pollId, input.closed));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/trips/[tripId]/polls/[pollId]: xóa bình chọn. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, pollId }] = await Promise.all([requireApiUser(), context.params]);
    await deletePoll(user.id, tripId, pollId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
