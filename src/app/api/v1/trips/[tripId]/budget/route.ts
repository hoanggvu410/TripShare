import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { tripBudgetSchema } from "@/modules/expenses/domain/spending-insights";
import { getTripBudget, setTripBudget } from "@/modules/expenses/server";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/budget: lấy ngân sách của chuyến đi. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getTripBudget(user.id, tripId), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** API PUT /api/v1/trips/[tripId]/budget: chủ chuyến đi đặt hoặc xóa ngân sách. */
export async function PUT(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, tripBudgetSchema),
    ]);
    return NextResponse.json(await setTripBudget(user.id, tripId, input.amount));
  } catch (error) {
    return errorResponse(error);
  }
}
