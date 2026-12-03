import { NextResponse } from "next/server";

import { createTripSchema } from "@/modules/trips/domain/validation";
import { requireApiUser, assertSameOrigin } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { createTrip, listTripsForUser } from "@/modules/trips/server";

/** API GET /api/v1/trips: lấy danh sách chuyến đi của người dùng. */
export async function GET() {
  try {
    const user = await requireApiUser();
    return NextResponse.json(await listTripsForUser(user.id));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API POST /api/v1/trips: tạo chuyến đi mới. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const input = await parseJsonBody(request, createTripSchema);
    return NextResponse.json(await createTrip(user.id, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
