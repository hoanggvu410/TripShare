import { NextResponse } from "next/server";

import { requireApiUser } from "@/modules/identity/session";
import { listTripActivity } from "@/modules/trips/server";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/activity?cursor=: một trang nhật ký hoạt động của chuyến đi. */
export async function GET(request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    const cursor = new URL(request.url).searchParams.get("cursor");
    return NextResponse.json(
      await listTripActivity(user.id, tripId, cursor?.slice(0, 64) || null),
      {
        headers: { "cache-control": "private, no-store" },
      },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
