import { NextResponse } from "next/server";

import { createSettlementPaymentSchema } from "@/modules/expenses/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { createSettlementPayment } from "@/modules/expenses/server";

type Context = { params: Promise<{ tripId: string }> };

export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, createSettlementPaymentSchema),
    ]);
    return NextResponse.json(await createSettlementPayment(user.id, tripId, input), {
      status: 201,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
