import { NextResponse } from "next/server";

import { updateTripSchema } from "@/modules/trips/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { changeTripDates } from "@/modules/planning/server";
import { deleteTrip, getTripForUser, updateTrip } from "@/modules/trips/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]: lấy thông tin một chuyến đi. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getTripForUser(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API PATCH /api/v1/trips/[tripId]: sửa thông tin chuyến đi. */
export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, updateTripSchema),
    ]);
    return NextResponse.json(await updateTrip(user.id, tripId, input, changeTripDates));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/trips/[tripId]: xóa chuyến đi. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    await deleteTrip(user.id, tripId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
