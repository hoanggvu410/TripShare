import { NextResponse } from "next/server";

import { AUTH_MESSAGES, emailOnlySchema } from "@/modules/identity";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { requestPasswordReset } from "@/modules/identity/server";

export async function POST(request: Request) {
  try {
    const { email } = await parseJsonBody(request, emailOnlySchema);
    await requestPasswordReset(email);
    return NextResponse.json({ message: AUTH_MESSAGES.forgot }, { status: 202 });
  } catch (error) {
    return errorResponse(error);
  }
}
