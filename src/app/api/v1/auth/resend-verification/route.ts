import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/lib/auth/constants";
import { resendVerificationSchema } from "@/lib/auth/validation";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { resendVerification } from "@/services/auth-service";

export async function POST(request: Request) {
  try {
    const { email, callbackUrl } = await parseJsonBody(request, resendVerificationSchema);
    await resendVerification(email, undefined, callbackUrl);
    return NextResponse.json({ message: AUTH_MESSAGES.resend }, { status: 202 });
  } catch (error) {
    return errorResponse(error);
  }
}
