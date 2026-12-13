import { NextResponse } from "next/server";

import { getAiProvider, scanReceipt } from "@/modules/community/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { TRIP_PHOTO_MAX_BYTES } from "@/modules/trips/domain/photos";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, readLimitedBytes } from "@/shared/http/route";

// Up to two AI calls of at most 90 s each (AI_REQUEST_TIMEOUT_MS), as for plan drafts.
export const maxDuration = 300;

type Context = { params: Promise<{ tripId: string }> };

// The body is the receipt photo itself, resized in the browser like a trip photo (≤ 1.5 MB).
/** API POST /api/v1/trips/[tripId]/expenses/receipt-scan: đọc ảnh hoá đơn bằng AI. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    // 503 AI_UNAVAILABLE without AI_API_KEY, before any limit is counted.
    const provider = getAiProvider();
    // 413 for an oversized body before any limit is counted.
    const bytes = await readLimitedBytes(request, TRIP_PHOTO_MAX_BYTES);
    await enforceRateLimits([
      { rule: RATE_LIMITS.receiptScanHour, subject: user.id },
      { rule: RATE_LIMITS.receiptScanDay, subject: user.id },
    ]);
    const result = await scanReceipt(user.id, tripId, bytes, provider, {
      // The shared day quota is counted only for a member's valid photo, right before the AI.
      beforeAiCall: () =>
        enforceRateLimits([{ rule: RATE_LIMITS.receiptScanGlobalDay, subject: "global" }]),
    });
    return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
