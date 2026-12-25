import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/modules/identity/domain/constants";
import { emailOnlySchema } from "@/modules/identity/domain/validation";
import { clientIp, enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { requestLocale } from "@/shared/http/request-locale";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { requestPasswordReset } from "@/modules/identity/server";

/** API POST /api/v1/auth/forgot-password: quên mật khẩu: gửi email đặt lại, có giới hạn số lần. */
export async function POST(request: Request) {
  try {
    await enforceRateLimits([
      { rule: RATE_LIMITS.emailRequest, subject: clientIp(request.headers) },
    ]);
    const { email } = await parseJsonBody(request, emailOnlySchema);
    await requestPasswordReset(email, { locale: requestLocale(request.headers) });
    return NextResponse.json({ message: AUTH_MESSAGES.forgot }, { status: 202 });
  } catch (error) {
    return errorResponse(error);
  }
}
