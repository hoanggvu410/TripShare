import { NextResponse } from "next/server";

import { updatePlaceSchema } from "@/modules/planning/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { deletePlace, getPlace, updatePlace } from "@/modules/planning/server";

// M9-B6: this route can hold a Liveblocks lock transaction for up to 30 s (several provider
// calls in a row). Give the function room so the platform does not cut it off mid-cutover.
export const maxDuration = 60;

type Context = { params: Promise<{ tripId: string; placeId: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId, placeId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getPlace(user.id, tripId, placeId));
  } catch (error) {
    return errorResponse(error);
  }
}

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
