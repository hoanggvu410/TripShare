import { NextResponse } from "next/server";

import { createPlaceSchema } from "@/modules/planning/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { createPlace, listPlaces } from "@/modules/planning/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/places: lấy danh sách địa điểm của chuyến đi. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await listPlaces(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API POST /api/v1/trips/[tripId]/places: thêm địa điểm mới. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, createPlaceSchema),
    ]);
    return NextResponse.json(await createPlace(user.id, tripId, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
