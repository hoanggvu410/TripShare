import { NextResponse } from "next/server";

import { AUTH_MESSAGES, registerSchema } from "@/modules/identity";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { registerWithEmail } from "@/modules/identity/server";

export async function POST(request: Request) {
  try {
    const input = await parseJsonBody(request, registerSchema);
    await registerWithEmail(input);
    return NextResponse.json({ message: AUTH_MESSAGES.register }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
