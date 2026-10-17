import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { authorizeRealtime } from "@/modules/collaboration/server";

export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), params]);
    return NextResponse.json(await authorizeRealtime(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}
