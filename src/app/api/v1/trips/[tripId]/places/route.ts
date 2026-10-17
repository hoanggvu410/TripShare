import { NextResponse } from "next/server";

import { createPlaceSchema } from "@/modules/planning/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { createPlace, listPlaces } from "@/modules/planning/server";

type Context = { params: Promise<{ tripId: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await listPlaces(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}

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
