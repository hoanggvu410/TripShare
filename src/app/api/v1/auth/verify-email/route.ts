import { NextResponse } from "next/server";

import { AUTH_MESSAGES, tokenOnlySchema } from "@/modules/identity";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { verifyEmail } from "@/modules/identity/server";

export async function POST(request: Request) {
  try {
    const { token } = await parseJsonBody(request, tokenOnlySchema);
    await verifyEmail(token);
    return NextResponse.json({ message: AUTH_MESSAGES.verify });
  } catch (error) {
    return errorResponse(error);
  }
}
