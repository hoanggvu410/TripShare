import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/modules/identity/domain/constants";
import { registerSchema } from "@/modules/identity/domain/validation";
import { clientIp, enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { requestLocale } from "@/shared/http/request-locale";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { registerWithEmail } from "@/modules/identity/server";

/** API POST /api/v1/auth/register: đăng ký tài khoản. */
export async function POST(request: Request) {
  try {
    await enforceRateLimits([{ rule: RATE_LIMITS.register, subject: clientIp(request.headers) }]);
    const input = await parseJsonBody(request, registerSchema);
    const { verificationTicket } = await registerWithEmail(input, {
      locale: requestLocale(request.headers),
    });
    return NextResponse.json(
      { message: AUTH_MESSAGES.register, verificationTicket },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
