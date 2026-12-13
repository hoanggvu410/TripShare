import { NextResponse } from "next/server";

import { requireApiUser } from "@/modules/identity/session";
import { listPlaceVotes } from "@/modules/planning/server";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/places/votes: phiếu bầu của các địa điểm đã lưu. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await listPlaceVotes(user.id, tripId), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
