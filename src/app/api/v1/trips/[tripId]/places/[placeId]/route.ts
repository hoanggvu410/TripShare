import { NextResponse } from "next/server";

import { updatePlaceSchema } from "@/modules/planning/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { deletePlace, getPlace, updatePlace } from "@/modules/planning/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

type Context = { params: Promise<{ tripId: string; placeId: string }> };

/** API GET /api/v1/trips/[tripId]/places/[placeId]: lấy một địa điểm. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId, placeId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getPlace(user.id, tripId, placeId));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API PATCH /api/v1/trips/[tripId]/places/[placeId]: sửa một địa điểm. */
export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, placeId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, updatePlaceSchema),
    ]);
    return NextResponse.json(await updatePlace(user.id, tripId, placeId, input));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/trips/[tripId]/places/[placeId]: xóa một địa điểm. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, placeId }] = await Promise.all([requireApiUser(), context.params]);
    await deletePlace(user.id, tripId, placeId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
