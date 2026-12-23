import { NextResponse } from "next/server";

import { getExchangeRate } from "@/modules/expenses/server";
import { requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/exchange-rate?from=USD: tỷ giá sang tiền của chuyến đi. */
export async function GET(request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    const from = (new URL(request.url).searchParams.get("from") ?? "").toUpperCase();
    return NextResponse.json(await getExchangeRate(user.id, tripId, from), {
      headers: { "cache-control": "private, max-age=3600" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
