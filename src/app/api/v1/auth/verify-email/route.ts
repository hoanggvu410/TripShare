import { NextResponse } from "next/server";

import { AUTH_MESSAGES } from "@/lib/auth/constants";
import { tokenOnlySchema } from "@/lib/auth/validation";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { verifyEmail } from "@/services/auth-service";

export async function POST(request: Request) {
  try {
    const { token } = await parseJsonBody(request, tokenOnlySchema);
    await verifyEmail(token);
    return NextResponse.json({ message: AUTH_MESSAGES.verify });
  } catch (error) {
    return errorResponse(error);
  }
}
