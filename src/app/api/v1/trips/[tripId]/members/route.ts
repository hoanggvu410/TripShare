import { NextResponse } from "next/server";

import { requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { listTripMembers } from "@/modules/trips/server";

/** API GET /api/v1/trips/[tripId]/members: lấy danh sách thành viên. */
export async function GET(_request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), params]);
    return NextResponse.json(await listTripMembers(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}
