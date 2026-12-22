import { NextResponse } from "next/server";

import { duplicateTripSchema } from "@/modules/community/domain/duplicate-trip";
import { duplicateTrip } from "@/modules/community/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API POST /api/v1/trips/[tripId]/duplicate: chủ chuyến đi nhân bản chuyến sang ngày mới. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, duplicateTripSchema),
    ]);
    return NextResponse.json(await duplicateTrip(user.id, tripId, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
