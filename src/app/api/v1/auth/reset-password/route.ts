import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/lib/auth/constants";
import { resetPasswordSchema } from "@/lib/auth/validation";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { resetPassword } from "@/services/auth-service";

export async function POST(request: Request) {
  try {
    const { token, password } = await parseJsonBody(request, resetPasswordSchema);
    await resetPassword(token, password);
    return NextResponse.json({ message: AUTH_MESSAGES.reset });
  } catch (error) {
    return errorResponse(error);
  }
}
