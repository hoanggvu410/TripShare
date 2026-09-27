import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/lib/auth/constants";
import { emailOnlySchema } from "@/lib/auth/validation";
import { errorResponse, parseJsonBody } from "@/lib/http/route";
import { resendVerification } from "@/services/auth-service";

export async function POST(request: Request) {
  try {
    const { email } = await parseJsonBody(request, emailOnlySchema);
    await resendVerification(email);
    return NextResponse.json({ message: AUTH_MESSAGES.resend }, { status: 202 });
  } catch (error) {
    return errorResponse(error);
  }
}
