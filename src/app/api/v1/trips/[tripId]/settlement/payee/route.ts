import { NextResponse } from "next/server";

import { getTransferPayee } from "@/modules/expenses/server";
import { requireApiUser } from "@/modules/identity/session";
import { AppError } from "@/shared/http/errors";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/settlement/payee?toUserId=…: tài khoản VietQR của người mình đang nợ. */
export async function GET(request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    const toUserId = new URL(request.url).searchParams.get("toUserId");
    if (!toUserId)
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "toUserId is required.",
        status: 400,
      });
    return NextResponse.json(await getTransferPayee(user.id, tripId, toUserId), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
