import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/modules/identity/domain/constants";
import { resetPasswordSchema } from "@/modules/identity/domain/validation";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { resetPassword } from "@/modules/identity/server";

export async function POST(request: Request) {
  try {
    const { token, password } = await parseJsonBody(request, resetPasswordSchema);
    await resetPassword(token, password);
    return NextResponse.json({ message: AUTH_MESSAGES.reset });
  } catch (error) {
    return errorResponse(error);
  }
}
