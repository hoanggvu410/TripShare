import { NextResponse } from "next/server";

import { requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { getSettlement } from "@/modules/expenses/server";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/settlement: lấy bảng quyết toán (ai nợ ai). */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getSettlement(user.id, tripId));
  } catch (error) {
    return errorResponse(error);
  }
}
