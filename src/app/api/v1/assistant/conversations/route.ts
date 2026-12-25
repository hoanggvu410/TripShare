import { NextResponse } from "next/server";

import {
  deleteAllAssistantConversations,
  listAssistantConversations,
} from "@/modules/community/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";

/** API GET /api/v1/assistant/conversations: lịch sử trò chuyện với trợ lý của tôi. */
export async function GET() {
  try {
    const user = await requireApiUser();
    return NextResponse.json(
      { conversations: await listAssistantConversations(user.id) },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/assistant/conversations: xóa toàn bộ lịch sử trò chuyện của tôi. */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    await deleteAllAssistantConversations(user.id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
