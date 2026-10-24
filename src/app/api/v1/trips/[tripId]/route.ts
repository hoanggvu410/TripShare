import { NextResponse } from "next/server";

import { updateTripSchema } from "@/modules/trips/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { deleteTrip, getTripForUser, updateTrip } from "@/modules/trips/server";

// M9-B6: this route can hold a Liveblocks lock transaction for up to 30 s (several provider
// calls in a row). Give the function room so the platform does not cut it off mid-cutover.
export const maxDuration = 60;

type Context = { params: Promise<{ tripId: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getTripForUser(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, updateTripSchema),
    ]);
    return NextResponse.json(await updateTrip(user.id, tripId, input));
  } catch (error) {
    return errorResponse(error);
  }
}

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
