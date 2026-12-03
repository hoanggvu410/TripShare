import { NextResponse } from "next/server";

import { publishPlanSchema } from "@/modules/community/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { getTripPublication, publishPlan, unpublishPlan } from "@/modules/community/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/publication: lấy trạng thái xuất bản của chuyến đi. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getTripPublication(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API POST /api/v1/trips/[tripId]/publication: xuất bản chuyến đi thành plan công khai. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, publishPlanSchema),
    ]);
    const result = await publishPlan(user.id, tripId, input);
    return NextResponse.json(result.publication, { status: result.created ? 201 : 200 });
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/trips/[tripId]/publication: gỡ plan công khai của chuyến đi. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    await unpublishPlan(user.id, tripId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
