// AI-01 draft generation (plan 29 §4 steps 2–6). Knows only `AiProvider`, never the SDK. The
// route checks the user, origin and rate limits (step 1) before calling this, exactly once per
// request: the retry below is not counted again.
import "server-only";

import {
  buildPlanDraft,
  isPlanDraftUsable,
  parseAiPlanDraft,
  type DraftDestination,
  type ItemGeocode,
  type NormalizedAiItem,
  type NormalizedAiPlanDraft,
  type PlanDraftDto,
  type PlanDraftRequest,
} from "@/modules/community/domain/plan-draft";
import {
  aiDraftFailedError,
  AiInvalidJsonError,
  getAiProvider,
  type AiProvider,
} from "@/modules/community/server/ai-client";
import {
  buildPlanDraftRetryMessage,
  buildPlanDraftUserMessage,
  planDraftJsonSchema,
  planDraftSystemPrompt,
} from "@/modules/community/server/plan-draft-prompt";
import { geocodeQuery } from "@/modules/planning/server";
import { AppError } from "@/shared/http/errors";

// The route resolves the provider before counting rate limits, so a missing AI_API_KEY answers
// 503 without using up the user's quota.
export { getAiProvider } from "@/modules/community/server/ai-client";

/** First call plus at most one retry after a JSON or schema failure (plan §5.2). */
const MAX_PROVIDER_CALLS = 2;
/** Parallel Photon lookups for the stops (plan §4 step 4). */
const GEOCODE_CONCURRENCY = 3;

function destinationNotFound(): AppError {
  return new AppError({
    code: "DESTINATION_NOT_FOUND",
    message: "We couldn't find that destination on the map.",
    status: 422,
  });
}

async function findDestination(query: string): Promise<DraftDestination> {
  const match = await geocodeQuery(query);
  if (!match) throw destinationNotFound();
  return {
    name: match.name,
    latitude: match.latitude,
    longitude: match.longitude,
    extent: match.extent,
  };
}

interface DraftProgress {
  /** Provider calls made so far (1 or 2). */
  calls: number;
}

async function generateNormalizedDraft(
  provider: AiProvider,
  request: PlanDraftRequest,
  progress: DraftProgress,
): Promise<NormalizedAiPlanDraft> {
  const system = planDraftSystemPrompt();
  const schema = planDraftJsonSchema();
  let issue: string | null = null;

  for (let call = 1; call <= MAX_PROVIDER_CALLS; call += 1) {
    progress.calls = call;
    const user =
      issue === null
        ? buildPlanDraftUserMessage(request)
        : buildPlanDraftRetryMessage(request, issue);
    let value: unknown;
    try {
      value = await provider.generateJson(system, user, schema);
    } catch (error) {
      if (!(error instanceof AiInvalidJsonError)) throw error;
      issue = error.issue;
      continue;
    }
    const parsed = parseAiPlanDraft(value, request);
    if (parsed.ok) return parsed.draft;
    issue = parsed.issue;
  }
  throw aiDraftFailedError();
}

async function geocodeItem(item: NormalizedAiItem, bias: DraftDestination): Promise<ItemGeocode> {
  const near = { latitude: bias.latitude, longitude: bias.longitude };
  let match = await geocodeQuery(item.searchQuery, near);
  if (!match && item.name.toLocaleLowerCase() !== item.searchQuery.toLocaleLowerCase()) {
    match = await geocodeQuery(item.name, near);
  }
  if (!match) return { status: "NOT_FOUND" };
  return {
    status: "FOUND",
    place: {
      latitude: match.latitude,
      longitude: match.longitude,
      address: match.address,
      category: match.category,
    },
  };
}

/** One geocode per item, same day/item positions, at most `GEOCODE_CONCURRENCY` at a time. */
async function geocodeItems(
  draft: NormalizedAiPlanDraft,
  destination: DraftDestination,
): Promise<ItemGeocode[][]> {
  const results: ItemGeocode[][] = draft.days.map((day) =>
    day.items.map((): ItemGeocode => ({ status: "NOT_FOUND" })),
  );
  const queue = draft.days.flatMap((day, dayPosition) =>
    day.items.map((item, itemPosition) => ({ item, dayPosition, itemPosition })),
  );
  let next = 0;
  let failed = false;
  async function worker(): Promise<void> {
    while (!failed && next < queue.length) {
      const { item, dayPosition, itemPosition } = queue[next];
      next += 1;
      try {
        results[dayPosition][itemPosition] = await geocodeItem(item, destination);
      } catch (error) {
        // Photon is down (GEOCODING_UNAVAILABLE): stop the other workers and fail the request.
        failed = true;
        throw error;
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(GEOCODE_CONCURRENCY, queue.length) }, () => worker()),
  );
  return results;
}

/** One line per request with counts only: never the destination, note or any generated text. */
function logDraft(fields: Record<string, unknown>): void {
  console.info(JSON.stringify({ level: "info", event: "plan_draft", ...fields }));
}

/**
 * Turns a validated request into a draft (plan §4 steps 2–6); nothing is stored. The
 * destination is looked up first, so an unknown one costs no AI call. `userId` identifies the
 * caller like every service; access and limits are checked by the route before this runs.
 */
export async function generatePlanDraft(
  userId: string,
  input: PlanDraftRequest,
  provider: AiProvider = getAiProvider(),
): Promise<PlanDraftDto> {
  const startedAt = Date.now();
  const progress: DraftProgress = { calls: 0 };
  let logged = false;

  try {
    const destination = await findDestination(input.destination);
    const ai = await generateNormalizedDraft(provider, input, progress);
    const geocodes = await geocodeItems(ai, destination);
    const result = buildPlanDraft({
      request: input,
      destination,
      ai,
      geocodes,
      generatedAt: new Date(),
    });
    const usable = isPlanDraftUsable(result);
    const dropped = result.draft.dropped;
    logDraft({
      outcome: usable ? "OK" : "TOO_FEW_PLACES",
      calls: progress.calls,
      durationMs: Date.now() - startedAt,
      days: result.draft.durationDays,
      proposedItems: result.proposedItemCount,
      keptItems: result.keptItemCount,
      droppedNotFound: dropped.filter((item) => item.reason === "NOT_FOUND").length,
      droppedTooFar: dropped.filter((item) => item.reason === "TOO_FAR").length,
      emptyDays: result.draft.emptyDays.length,
      destinationHasExtent: destination.extent !== null,
    });
    logged = true;
    if (!usable) throw aiDraftFailedError();
    return result.draft;
  } catch (error) {
    if (!logged) {
      logDraft({
        outcome: error instanceof AppError ? error.code : "ERROR",
        calls: progress.calls,
        durationMs: Date.now() - startedAt,
      });
    }
    throw error;
  }
}
