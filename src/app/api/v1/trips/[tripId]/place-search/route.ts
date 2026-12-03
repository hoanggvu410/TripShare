import { NextResponse } from "next/server";

import { placeSearchQuerySchema } from "@/modules/planning/domain/validation";
import { requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse } from "@/shared/http/route";
import { searchPlaces } from "@/modules/planning/server";

type Context = { params: Promise<{ tripId: string }> };

// The only caller of the geocoding provider: the browser never contacts Photon directly.
/** API GET /api/v1/trips/[tripId]/place-search: tìm địa điểm để thêm vào chuyến đi. */
export async function GET(request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    // Per-user cap protects the shared Photon quota (plan 23 G9, M9-B2).
    await enforceRateLimits([{ rule: RATE_LIMITS.placeSearch, subject: user.id }]);
    const searchParams = new URL(request.url).searchParams;
    const input = placeSearchQuerySchema.parse({
      q: searchParams.get("q") ?? undefined,
      lat: searchParams.get("lat") ?? undefined,
      lon: searchParams.get("lon") ?? undefined,
    });
    return NextResponse.json(await searchPlaces(user.id, tripId, input));
  } catch (error) {
    return errorResponse(error);
  }
}
