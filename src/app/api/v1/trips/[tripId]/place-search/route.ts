import { NextResponse } from "next/server";

import { placeSearchQuerySchema } from "@/modules/planning/domain/validation";
import { requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { searchPlaces } from "@/modules/planning/server";

type Context = { params: Promise<{ tripId: string }> };

// The only caller of the geocoding provider: the browser never contacts Photon directly.
export async function GET(request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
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
