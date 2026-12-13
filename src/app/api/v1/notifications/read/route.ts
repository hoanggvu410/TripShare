import { NextResponse } from "next/server";

import { markNotificationsReadSchema } from "@/modules/identity/domain/notification";
import { markNotificationsRead } from "@/modules/identity/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

/** API POST /api/v1/notifications/read: đánh dấu đã đọc một số thông báo hoặc tất cả. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, input] = await Promise.all([
      requireApiUser(),
      parseJsonBody(request, markNotificationsReadSchema),
    ]);
    await enforceRateLimits([{ rule: RATE_LIMITS.notificationRead, subject: user.id }]);
    return NextResponse.json(await markNotificationsRead(user.id, input), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
