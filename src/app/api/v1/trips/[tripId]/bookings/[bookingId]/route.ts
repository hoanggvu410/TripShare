import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { updateBookingSchema } from "@/modules/trips/domain/booking";
import { deleteBooking, updateBooking } from "@/modules/trips/server";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string; bookingId: string }> };

/** API PATCH /api/v1/trips/[tripId]/bookings/[bookingId]: sửa một đặt chỗ. */
export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, bookingId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, updateBookingSchema),
    ]);
    return NextResponse.json(await updateBooking(user.id, tripId, bookingId, input));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/trips/[tripId]/bookings/[bookingId]: xóa một đặt chỗ. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, bookingId }] = await Promise.all([requireApiUser(), context.params]);
    await deleteBooking(user.id, tripId, bookingId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
