import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/lib/http/auth";
import { errorResponse } from "@/shared/http/route";
import { authorizeRealtime } from "@/services/realtime-service";

export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), params]);
    return NextResponse.json(await authorizeRealtime(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}
