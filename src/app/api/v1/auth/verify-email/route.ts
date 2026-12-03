import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/modules/identity/domain/constants";
import { tokenOnlySchema } from "@/modules/identity/domain/validation";
import { clientIp, enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { verifyEmail } from "@/modules/identity/server";

/** API POST /api/v1/auth/verify-email: xác minh email bằng token. */
export async function POST(request: Request) {
  try {
    await enforceRateLimits([{ rule: RATE_LIMITS.tokenUse, subject: clientIp(request.headers) }]);
    const { token } = await parseJsonBody(request, tokenOnlySchema);
    await verifyEmail(token);
    return NextResponse.json({ message: AUTH_MESSAGES.verify });
  } catch (error) {
    return errorResponse(error);
  }
}
