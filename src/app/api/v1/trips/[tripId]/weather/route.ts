import { NextResponse } from "next/server";

import { requireApiUser } from "@/modules/identity/session";
import { getTripWeather } from "@/modules/planning/server";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/weather: dự báo thời tiết các ngày của chuyến đi. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getTripWeather(user.id, tripId), {
      headers: { "cache-control": "private, max-age=600" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
