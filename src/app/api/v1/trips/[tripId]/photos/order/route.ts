import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { reorderTripPhotosSchema } from "@/modules/trips/domain/photos";
import { reorderTripPhotos } from "@/modules/trips/server";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API PUT /api/v1/trips/[tripId]/photos/order: sắp xếp lại thứ tự ảnh. */
export async function PUT(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, reorderTripPhotosSchema),
    ]);
    return NextResponse.json(await reorderTripPhotos(user.id, tripId, input.photoIds));
  } catch (error) {
    return errorResponse(error);
  }
}
