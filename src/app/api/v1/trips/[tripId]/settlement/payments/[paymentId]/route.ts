import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { deleteSettlementPayment } from "@/modules/expenses/server";

type Context = { params: Promise<{ tripId: string; paymentId: string }> };

/** API DELETE /api/v1/trips/[tripId]/settlement/payments/[paymentId]: xóa một lần thanh toán đã ghi. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, paymentId }] = await Promise.all([requireApiUser(), context.params]);
    await deleteSettlementPayment(user.id, tripId, paymentId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
