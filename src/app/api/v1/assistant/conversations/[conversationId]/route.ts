import { NextResponse } from "next/server";

import { deleteAssistantConversation, getAssistantConversation } from "@/modules/community/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ conversationId: string }> };

/** API GET /api/v1/assistant/conversations/[conversationId]: đọc một cuộc trò chuyện của tôi. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { conversationId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await getAssistantConversation(user.id, conversationId), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/assistant/conversations/[conversationId]: xóa một cuộc trò chuyện của tôi. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { conversationId }] = await Promise.all([requireApiUser(), context.params]);
    await deleteAssistantConversation(user.id, conversationId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
