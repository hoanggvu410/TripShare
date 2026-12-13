import { NextResponse } from "next/server";

import { listNotifications } from "@/modules/identity/server";
import { requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";

/** API GET /api/v1/notifications?cursor=: một trang thông báo của người đang đăng nhập. */
export async function GET(request: Request) {
  try {
    const user = await requireApiUser();
    const cursor = new URL(request.url).searchParams.get("cursor");
    return NextResponse.json(await listNotifications(user.id, cursor?.slice(0, 64) || null), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
