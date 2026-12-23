import { NextResponse } from "next/server";

import { getPushConfig } from "@/modules/identity/server";

/** API GET /api/v1/push/config: khóa công khai VAPID để bật thông báo đẩy (null nếu chưa cấu hình). */
export function GET() {
  return NextResponse.json(getPushConfig(), { headers: { "cache-control": "no-store" } });
}
