import { NextResponse } from "next/server";

import { updateTripCoverSchema } from "@/modules/trips/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { updateTripCover } from "@/modules/trips/server";

/** API PUT /api/v1/trips/[tripId]/cover: đổi ảnh bìa chuyến đi. */
export async function PUT(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      params,
      parseJsonBody(request, updateTripCoverSchema),
    ]);
    return NextResponse.json(await updateTripCover(user.id, tripId, input));
  } catch (error) {
    return errorResponse(error);
  }
}
