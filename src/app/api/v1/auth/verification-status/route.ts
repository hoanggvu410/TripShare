import { NextResponse } from "next/server";

import { getVerificationStatus } from "@/modules/identity/server";
import { clientIp, enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse } from "@/shared/http/route";

/** API GET /api/v1/auth/verification-status?ticket=: tài khoản vừa đăng ký đã xác minh email chưa. */
export async function GET(request: Request) {
  try {
    await enforceRateLimits([
      { rule: RATE_LIMITS.verificationStatus, subject: clientIp(request.headers) },
    ]);
    const ticket = new URL(request.url).searchParams.get("ticket") ?? "";
    return NextResponse.json(await getVerificationStatus(ticket), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
