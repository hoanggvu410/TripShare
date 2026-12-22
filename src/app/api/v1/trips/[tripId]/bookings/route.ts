import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { createBookingSchema } from "@/modules/trips/domain/booking";
import { createBooking, listBookings } from "@/modules/trips/server";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/bookings: lấy các đặt chỗ của chuyến đi. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await listBookings(user.id, tripId), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** API POST /api/v1/trips/[tripId]/bookings: thêm một đặt chỗ. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, createBookingSchema),
    ]);
    return NextResponse.json(await createBooking(user.id, tripId, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
