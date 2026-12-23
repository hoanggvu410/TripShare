import { NextResponse } from "next/server";

import { listReportQueue } from "@/modules/community/server";
import { requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";

/** API GET /api/v1/admin/reports?status=open|resolved: hàng đợi báo cáo cho quản trị viên. */
export async function GET(request: Request) {
  try {
    const user = await requireApiUser();
    const status =
      new URL(request.url).searchParams.get("status") === "resolved" ? "resolved" : "open";
    return NextResponse.json(await listReportQueue(user.id, status), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
