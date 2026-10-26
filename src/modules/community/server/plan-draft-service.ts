// AI-01 draft generation (plan 29 §4 steps 2–6). Knows only `AiProvider`, never the SDK. The
// route checks the user, origin and rate limits (step 1) before calling this, exactly once per
// request: the retry below is not counted again.
import "server-only";

import {
  buildPlanDraft,
  DEFAULT_REGION_RADIUS,
  distanceKm,
  isPlanDraftUsable,
  parseAiPlanDraft,
  regionRadiusKm,
  type DraftDestination,
  type ItemGeocode,
  type NormalizedAiItem,
  type NormalizedAiPlanDraft,
  type PlanDraftDto,
  type PlanDraftRequest,
  type RegionRadiusConfig,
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
import { geocodeCandidates, type GeocodeCandidate } from "@/modules/planning/server";
import { AppError } from "@/shared/http/errors";

// The route resolves the provider before counting rate limits, so a missing AI_API_KEY answers
// 503 without using up the user's quota.
export { getAiProvider } from "@/modules/community/server/ai-client";

/** First call plus at most one retry after a JSON or schema failure (plan §5.2). */
const MAX_PROVIDER_CALLS = 2;
/**
 * Photon pacing per draft (plan 29 §10, E1 run 1): the public instance is shared and has no SLA,
 * so a draft sends one request at a time, starts at least `intervalMs` apart. Tests set it to 0.
 */
export const GEOCODE_PACING = { intervalMs: 500 };
/**
 * Whole-draft budget (AI-01 V1 finding m1): no Photon request starts later than this after the
 * draft began, so a slow Photon cannot push the request past the route's `maxDuration` (300 s).
 * The AI part is bounded separately (≤ ~204 s). Tests may lower it.
 */
export const DRAFT_DEADLINE = { ms: 270_000 };

function geocodingTooSlow(): AppError {
  return new AppError({
    code: "GEOCODING_UNAVAILABLE",
    message: "Checking places on the map took too long.",
    status: 503,
  });
}
/**
 * Radius floor for a region (province, state, boundary) that Photon returns without `extent`
 * (plan 29 §10, E1 run 2: Hà Giang). Equal to the default ceiling, so such trips get 150 km.
 */
export const REGION_WITHOUT_EXTENT_FLOOR_KM = 150;

type Geocode = typeof geocodeCandidates;

/**
 * A `geocodeCandidates` that waits so consecutive calls start at least `intervalMs` apart and
 * refuses to start a call after `deadlineAt` (503 GEOCODING_UNAVAILABLE).
 */
function pacedGeocoder(intervalMs: number, deadlineAt: number): Geocode {
  let nextStart = 0;
  return async (...args) => {
    const wait = nextStart - Date.now();
    if (Date.now() + Math.max(wait, 0) > deadlineAt) throw geocodingTooSlow();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    nextStart = Date.now() + intervalMs;
    return geocodeCandidates(...args);
  };
}

function destinationNotFound(): AppError {
  return new AppError({
    code: "DESTINATION_NOT_FOUND",
    message: "We couldn't find that destination on the map.",
    status: 422,
  });
}

interface ChosenDestination {
  destination: DraftDestination;
  radius: RegionRadiusConfig;
  /** `regionRadiusKm(destination.extent, radius)`: the same limit `buildPlanDraft` applies. */
  radiusKm: number;
}

function isArea(candidate: GeocodeCandidate): boolean {
  return candidate.kind === "region" || candidate.kind === "city";
}

/**
 * Picks the destination among Photon's candidates (plan 29 §10, E1 run 2: "Bangkok" first
 * matched an Indonesian village): the first region or city with an extent, else the first region
 * or city, else the first candidate. The draft shows the user's own text, not the geocoder's
 * local name ("東京都"), and is checked against a radius that suits the candidate's kind.
 */
async function findDestination(geocode: Geocode, query: string): Promise<ChosenDestination> {
  const candidates = await geocode(query);
  const match =
    candidates.find((candidate) => isArea(candidate) && candidate.extent) ??
    candidates.find(isArea) ??
    candidates[0];
  if (!match) throw destinationNotFound();
  const destination: DraftDestination = {
    name: query,
    latitude: match.latitude,
    longitude: match.longitude,
    extent: match.extent,
  };
  const radius =
    match.extent === null && match.kind === "region"
      ? { ...DEFAULT_REGION_RADIUS, floorKm: REGION_WITHOUT_EXTENT_FLOOR_KM }
      : DEFAULT_REGION_RADIUS;
  return { destination, radius, radiusKm: regionRadiusKm(destination.extent, radius) };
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

function found(candidate: GeocodeCandidate): ItemGeocode {
  return {
    status: "FOUND",
    place: {
      latitude: candidate.latitude,
      longitude: candidate.longitude,
      address: candidate.address,
      category: candidate.category,
    },
  };
}

/**
 * The first candidate inside the destination radius (plan 29 §10, E1 run 2: the right "Đại Nội
 * Huế" was third). The `name` lookup runs only when `searchQuery` found nothing inside. With no
 * candidate inside, the first one found is returned so `buildPlanDraft` reports `TOO_FAR`.
 */
async function geocodeItem(
  geocode: Geocode,
  item: NormalizedAiItem,
  chosen: ChosenDestination,
): Promise<ItemGeocode> {
  const { destination, radiusKm } = chosen;
  const near = { latitude: destination.latitude, longitude: destination.longitude };
  const inside = (candidates: GeocodeCandidate[]) =>
    candidates.find((candidate) => distanceKm(destination, candidate) <= radiusKm);

  const byQuery = await geocode(item.searchQuery, near);
  const queryMatch = inside(byQuery);
  if (queryMatch) return found(queryMatch);

  let byName: GeocodeCandidate[] = [];
  if (item.name.toLocaleLowerCase() !== item.searchQuery.toLocaleLowerCase()) {
    byName = await geocode(item.name, near);
    const nameMatch = inside(byName);
    if (nameMatch) return found(nameMatch);
  }

  const outside = byQuery[0] ?? byName[0];
  return outside ? found(outside) : { status: "NOT_FOUND" };
}

/**
 * One geocode per item, same day/item positions, one request at a time through the paced
 * geocoder. A Photon failure (GEOCODING_UNAVAILABLE) stops the loop and fails the request.
 */
async function geocodeItems(
  geocode: Geocode,
  draft: NormalizedAiPlanDraft,
  chosen: ChosenDestination,
): Promise<ItemGeocode[][]> {
  const results: ItemGeocode[][] = [];
  for (const day of draft.days) {
    const dayResults: ItemGeocode[] = [];
    for (const item of day.items) dayResults.push(await geocodeItem(geocode, item, chosen));
    results.push(dayResults);
  }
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
    const geocode = pacedGeocoder(GEOCODE_PACING.intervalMs, startedAt + DRAFT_DEADLINE.ms);
    const chosen = await findDestination(geocode, input.destination);
    const { destination } = chosen;
    const ai = await generateNormalizedDraft(provider, input, progress);
    const geocodes = await geocodeItems(geocode, ai, chosen);
    const result = buildPlanDraft({
      request: input,
      destination,
      ai,
      geocodes,
      generatedAt: new Date(),
      radius: chosen.radius,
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
