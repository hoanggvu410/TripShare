import { assistantChatRequestSchema } from "@/modules/community/domain/assistant";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { AppError } from "@/shared/http/errors";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import {
  getAiProvider,
  loadAssistantTripContext,
  saveAssistantTurn,
  startAssistantReply,
  toNdjsonStream,
} from "@/modules/community/server";

// Wave C (plan 32 §4.4): one streamed AI call (60 s timeout) plus at most 8 s of Photon lookups.
export const maxDuration = 120;

// Plan with AI words its 503 for drafts; the assistant says it its own way (same code).
/** Đổi thông báo lỗi AI không khả dụng cho phần trợ lý. */
function assistantUnavailable(error: unknown): unknown {
  return error instanceof AppError && error.code === "AI_UNAVAILABLE"
    ? new AppError({
        code: "AI_UNAVAILABLE",
        message: "The assistant is temporarily unavailable. Try again later.",
        status: 503,
      })
    : error;
}

// The only caller of the AI provider for chat and, for place cards, of Photon: the browser
// contacts neither.
/** API POST /api/v1/assistant/chat: chat với trợ lý AI, trả lời kèm thẻ địa điểm. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, input] = await Promise.all([
      requireApiUser(),
      parseJsonBody(request, assistantChatRequestSchema, { maxBytes: 96 * 1024 }),
    ]);
    // 503 AI_UNAVAILABLE without AI_API_KEY, before any limit is counted.
    let provider;
    try {
      provider = getAiProvider();
    } catch (error) {
      throw assistantUnavailable(error);
    }
    // The picked trip: access is checked here, so 403/404 cost no AI call and no quota.
    const trip = input.tripId ? await loadAssistantTripContext(user.id, input.tripId) : null;
    // One count per message before any upstream call (plan C-D5). The global day limit is counted
    // only after the user's own limits pass, so one user's blocked requests cannot use it up.
    await enforceRateLimits([
      { rule: RATE_LIMITS.assistantHour, subject: user.id },
      { rule: RATE_LIMITS.assistantDay, subject: user.id },
    ]);
    await enforceRateLimits([{ rule: RATE_LIMITS.assistantGlobalDay, subject: "global" }]);
    let events;
    try {
      events = await startAssistantReply(
        input,
        {
          provider,
          trip,
          save: (turn) =>
            saveAssistantTurn(
              user.id,
              { conversationId: input.conversationId, tripId: trip?.tripId ?? null },
              turn,
            ),
        },
        request.signal,
      );
    } catch (error) {
      throw assistantUnavailable(error);
    }
    return new Response(toNdjsonStream(events), {
      headers: {
        "content-type": "application/x-ndjson; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
