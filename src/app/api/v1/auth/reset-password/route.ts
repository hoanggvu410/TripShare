import { NextResponse } from "next/server";

import { AUTH_MESSAGES, resetPasswordSchema } from "@/modules/identity";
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
