import { NextResponse } from "next/server";

import { acceptInviteSchema } from "@/modules/trips/domain/validation";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { acceptTripInvite } from "@/modules/trips/server";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, input] = await Promise.all([
      requireApiUser(),
      parseJsonBody(request, acceptInviteSchema),
    ]);
    return NextResponse.json(await acceptTripInvite(user.id, input.token), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
