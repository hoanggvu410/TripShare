import { NextResponse } from "next/server";

import { countUnreadNotifications } from "@/modules/identity/server";
import { requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";

/** API GET /api/v1/notifications/unread-count: số thông báo chưa đọc (chuông trên navbar). */
export async function GET() {
  try {
    const user = await requireApiUser();
    return NextResponse.json(
      { unreadCount: await countUnreadNotifications(user.id) },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
