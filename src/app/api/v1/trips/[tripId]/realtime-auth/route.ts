import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { authorizeRealtime } from "@/modules/collaboration/server";
import { prepareRealtimeConnect } from "@/modules/planning/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

/** API POST /api/v1/trips/[tripId]/realtime-auth: cấp quyền vào phòng chỉnh sửa thời gian thực. */
export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), params]);
    return NextResponse.json(await authorizeRealtime(user.id, tripId, prepareRealtimeConnect));
  } catch (error) {
    return errorResponse(error);
  }
}
