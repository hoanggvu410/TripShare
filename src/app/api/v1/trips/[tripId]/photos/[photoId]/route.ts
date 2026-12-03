import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { updateTripPhotoSchema } from "@/modules/trips/domain/photos";
import { deleteTripPhoto, updateTripPhoto } from "@/modules/trips/server";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string; photoId: string }> };

/** API PATCH /api/v1/trips/[tripId]/photos/[photoId]: sửa thông tin một ảnh. */
export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, photoId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, updateTripPhotoSchema),
    ]);
    return NextResponse.json(await updateTripPhoto(user.id, tripId, photoId, input));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/trips/[tripId]/photos/[photoId]: xóa một ảnh. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, photoId }] = await Promise.all([requireApiUser(), context.params]);
    await deleteTripPhoto(user.id, tripId, photoId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
