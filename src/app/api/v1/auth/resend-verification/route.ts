import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/modules/identity/domain/constants";
import { resendVerificationSchema } from "@/modules/identity/domain/validation";
import { clientIp, enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { requestLocale } from "@/shared/http/request-locale";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { resendVerification } from "@/modules/identity/server";

/** API POST /api/v1/auth/resend-verification: gửi lại email xác minh. */
export async function POST(request: Request) {
  try {
    await enforceRateLimits([
      { rule: RATE_LIMITS.emailRequest, subject: clientIp(request.headers) },
    ]);
    const { email, callbackUrl } = await parseJsonBody(request, resendVerificationSchema);
    await resendVerification(email, { locale: requestLocale(request.headers) }, callbackUrl);
    return NextResponse.json({ message: AUTH_MESSAGES.resend }, { status: 202 });
  } catch (error) {
    return errorResponse(error);
  }
}
