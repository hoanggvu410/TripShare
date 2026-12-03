import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { issueTripInvite } from "@/modules/trips/server";

/** API POST /api/v1/trips/[tripId]/invites: tạo link mời vào chuyến đi. */
export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), params]);
    return NextResponse.json(await issueTripInvite(user.id, tripId), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
