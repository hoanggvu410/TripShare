import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/modules/identity/domain/constants";
import { resetPasswordSchema } from "@/modules/identity/domain/validation";
import { clientIp, enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { resetPassword } from "@/modules/identity/server";

export async function POST(request: Request) {
  try {
    await enforceRateLimits([{ rule: RATE_LIMITS.tokenUse, subject: clientIp(request.headers) }]);
    const { token, password } = await parseJsonBody(request, resetPasswordSchema);
    await resetPassword(token, password);
    return NextResponse.json({ message: AUTH_MESSAGES.reset });
  } catch (error) {
    return errorResponse(error);
  }
}
