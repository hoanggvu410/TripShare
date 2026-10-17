import { NextResponse } from "next/server";

import { AUTH_MESSAGES, resendVerificationSchema } from "@/modules/identity";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { resendVerification } from "@/modules/identity/server";

export async function POST(request: Request) {
  try {
    const { email, callbackUrl } = await parseJsonBody(request, resendVerificationSchema);
    await resendVerification(email, undefined, callbackUrl);
    return NextResponse.json({ message: AUTH_MESSAGES.resend }, { status: 202 });
  } catch (error) {
    return errorResponse(error);
  }
}
