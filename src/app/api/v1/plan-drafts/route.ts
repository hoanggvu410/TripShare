import { NextResponse } from "next/server";

import { planDraftRequestSchema } from "@/modules/community/domain/plan-draft";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";
import { generatePlanDraft, getAiProvider } from "@/modules/community/server";

// AI-01 (plan 29 §6.3): up to two AI calls of at most 90 s each plus Photon lookups. 300 s is the
// Vercel Hobby maximum with Fluid compute, as for the Liveblocks routes (M9-B6).
export const maxDuration = 300;

// The only caller of the AI provider and, for drafts, of Photon: the browser contacts neither.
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
    await enforceRateLimits([
      { rule: RATE_LIMITS.planDraftHour, subject: user.id },
      { rule: RATE_LIMITS.planDraftDay, subject: user.id },
      { rule: RATE_LIMITS.planDraftGlobalDay, subject: "global" },
    ]);
    return NextResponse.json(await generatePlanDraft(user.id, input, provider));
  } catch (error) {
    return errorResponse(error);
  }
}
