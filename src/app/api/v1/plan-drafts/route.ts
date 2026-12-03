import { NextResponse } from "next/server";

import {
  PLAN_DRAFT_STREAM_CONTENT_TYPE,
  planDraftRequestSchema,
} from "@/modules/community/domain/plan-draft";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { generatePlanDraft, getAiProvider, streamPlanDraft } from "@/modules/community/server";

// AI-01 (plan 29 §6.3): up to two AI calls of at most 90 s each plus Photon lookups. 300 s is the
// Vercel Hobby maximum with Fluid compute, as for the Liveblocks routes (M9-B6).
export const maxDuration = 300;

// The only caller of the AI provider and, for drafts, of Photon: the browser contacts neither.
/** API POST /api/v1/plan-drafts: tạo bản nháp lịch trình bằng AI. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, input] = await Promise.all([
      requireApiUser(),
      parseJsonBody(request, planDraftRequestSchema),
    ]);
    // 503 AI_UNAVAILABLE without AI_API_KEY, before any limit is counted.
    const provider = getAiProvider();
    // One count per request before any upstream call (plan D2); a failed draft still counts.
    // The global day limit is counted only after the user's own limits pass, so one user's
    // blocked requests cannot use up everyone's quota (AI-01 V1 finding M1).
    await enforceRateLimits([
      { rule: RATE_LIMITS.planDraftHour, subject: user.id },
      { rule: RATE_LIMITS.planDraftDay, subject: user.id },
    ]);
    await enforceRateLimits([{ rule: RATE_LIMITS.planDraftGlobalDay, subject: "global" }]);
    // Plan 36 G4: progress as NDJSON when asked for; errors before this point stay JSON answers.
    if ((request.headers.get("accept") ?? "").includes(PLAN_DRAFT_STREAM_CONTENT_TYPE)) {
      return new Response(streamPlanDraft(user.id, input, provider), {
        headers: {
          "content-type": `${PLAN_DRAFT_STREAM_CONTENT_TYPE}; charset=utf-8`,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      });
    }
    return NextResponse.json(await generatePlanDraft(user.id, input, provider));
  } catch (error) {
    return errorResponse(error);
  }
}
