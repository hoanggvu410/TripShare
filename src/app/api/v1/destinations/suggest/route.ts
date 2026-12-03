import { NextResponse } from "next/server";

import type { DestinationSuggestResponseDto } from "@/modules/planning/domain/dto";
import { destinationSuggestQuerySchema } from "@/modules/planning/domain/validation";
import { requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse } from "@/shared/http/route";
import { suggestDestinations } from "@/modules/planning/server";

// Wave A (plan 30 §4.3, A-D8): city/region suggestions while a signed-in user types a
// destination. The browser never contacts Photon directly.
/** API GET /api/v1/destinations/suggest: gợi ý tên thành phố khi nhập điểm đến. */
export async function GET(request: Request) {
  try {
    const user = await requireApiUser();
    // Per-user cap protects the shared Photon quota, as for place search.
    await enforceRateLimits([{ rule: RATE_LIMITS.destinationSuggest, subject: user.id }]);
    const input = destinationSuggestQuerySchema.parse({
      q: new URL(request.url).searchParams.get("q") ?? undefined,
    });
    const body: DestinationSuggestResponseDto = { results: await suggestDestinations(input.q) };
    return NextResponse.json(body);
  } catch (error) {
    return errorResponse(error);
  }
}
