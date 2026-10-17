import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/lib/auth/constants";
import { emailOnlySchema } from "@/lib/auth/validation";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { requestPasswordReset } from "@/services/auth-service";

export async function POST(request: Request) {
  try {
    const { email } = await parseJsonBody(request, emailOnlySchema);
    await requestPasswordReset(email);
    return NextResponse.json({ message: AUTH_MESSAGES.forgot }, { status: 202 });
  } catch (error) {
    return errorResponse(error);
  }
}
