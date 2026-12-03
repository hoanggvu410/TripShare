import { NextResponse } from "next/server";

import { updateExpenseSchema } from "@/modules/expenses/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { deleteExpense, getExpense, updateExpense } from "@/modules/expenses/server";

type Context = { params: Promise<{ tripId: string; expenseId: string }> };

/** API GET /api/v1/trips/[tripId]/expenses/[expenseId]: lấy một khoản chi. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId, expenseId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getExpense(user.id, tripId, expenseId));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API PATCH /api/v1/trips/[tripId]/expenses/[expenseId]: sửa một khoản chi. */
export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, expenseId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, updateExpenseSchema),
    ]);
    return NextResponse.json(await updateExpense(user.id, tripId, expenseId, input));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/trips/[tripId]/expenses/[expenseId]: xóa một khoản chi. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, expenseId }] = await Promise.all([requireApiUser(), context.params]);
    await deleteExpense(user.id, tripId, expenseId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
