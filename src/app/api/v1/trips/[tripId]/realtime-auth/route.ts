import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { authorizeRealtime } from "@/modules/collaboration/server";

// M9-B6: this route can hold a Liveblocks lock transaction for up to 30 s (several provider
// calls in a row). Give the function room so the platform does not cut it off mid-cutover.
export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), params]);
    return NextResponse.json(await authorizeRealtime(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}
