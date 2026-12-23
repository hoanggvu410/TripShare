import { resolveReportsSchema } from "@/modules/community/domain/moderation";
import { resolveReports } from "@/modules/community/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

/** API POST /api/v1/admin/reports/resolve: bỏ qua báo cáo hoặc gỡ nội dung bị báo cáo. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, input] = await Promise.all([
      requireApiUser(),
      parseJsonBody(request, resolveReportsSchema),
    ]);
    await resolveReports(user.id, input);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
