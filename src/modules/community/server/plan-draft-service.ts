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
  type PlanDraftDestinationPlace,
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
import {
  geocodeCandidates,
  type GeocodeCandidate,
  type GeocodeSource,
} from "@/modules/planning/server";
import { AppError } from "@/shared/http/errors";

// The route resolves the provider before counting rate limits, so a missing AI_API_KEY answers
// 503 without using up the user's quota.
export { getAiProvider } from "@/modules/community/server/ai-client";

/** First call plus at most one retry after a JSON or schema failure (plan §5.2). */
const MAX_PROVIDER_CALLS = 2;
/**
 * Geocoder pacing per draft (plan 29 §10, E1 run 1; plan 34 E-D7): one request at a time, starts
 * at least `intervalMs` apart, under LocationIQ's free 2 requests/second and gentle on the shared
 * public Photon. Tests set it to 0.
 */
export const GEOCODE_PACING = { intervalMs: 550 };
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
/**
 * After this many Photon failures in a row on stops, the remaining stops are marked NOT_FOUND
 * without calling Photon, so a Photon outage fails the draft fast instead of waiting for every
 * stop's timeout. A successful lookup resets the streak.
 */
export const PHOTON_ERROR_STREAK_LIMIT = 3;

function photonUnavailableForStops(): AppError {
  return new AppError({
    code: "GEOCODING_UNAVAILABLE",
    message: "Map search is unavailable, so too few places could be checked.",
    status: 503,
  });
}

/** Runs one geocoder call in its turn; see `geocodePacer`. */
type Paced = <T>(call: () => Promise<T>) => Promise<T>;

/**
 * Starts consecutive geocoder calls at least `intervalMs` apart and refuses to start one after
 * `deadlineAt` (503 GEOCODING_UNAVAILABLE). The deadline error is thrown here, never by `call`,
 * so a stop lookup can absorb geocoder failures and still stop at the deadline.
 */
function geocodePacer(intervalMs: number, deadlineAt: number): Paced {
  let nextStart = 0;
  return async (call) => {
    const wait = nextStart - Date.now();
    if (Date.now() + Math.max(wait, 0) > deadlineAt) throw geocodingTooSlow();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    nextStart = Date.now() + intervalMs;
    return call();
  };
}

/**
 * What `geocodeCandidates` throws when the lookup fails: Photon failed (network, timeout, non-2xx,
 * bad body) after LocationIQ was unavailable or was not used (plan 34 §4.3).
 */
function isPhotonFailure(error: unknown): boolean {
  return error instanceof AppError && error.code === "GEOCODING_UNAVAILABLE";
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
 * The draft shows the user's own text (`name`), not the geocoder's local name ("東京都"), and is
 * checked against a radius that suits the place's kind.
 */
function chooseDestination(
  name: string,
  place: Pick<GeocodeCandidate, "latitude" | "longitude" | "extent" | "kind">,
): ChosenDestination {
  const destination: DraftDestination = {
    name,
    latitude: place.latitude,
    longitude: place.longitude,
    extent: place.extent,
  };
  const radius =
    place.extent === null && place.kind === "region"
      ? { ...DEFAULT_REGION_RADIUS, floorKm: REGION_WITHOUT_EXTENT_FLOOR_KM }
      : DEFAULT_REGION_RADIUS;
  return { destination, radius, radiusKm: regionRadiusKm(destination.extent, radius) };
}

/**
 * Picks the destination among Photon's candidates (plan 29 §10, E1 run 2: "Bangkok" first
 * matched an Indonesian village): the first region or city with an extent, else the first region
 * or city, else the first candidate. A Photon failure here still fails the draft (503, A-D9).
 */
async function findDestination(
  paced: Paced,
  query: string,
  progress: DraftProgress,
): Promise<ChosenDestination> {
  const candidates = await paced(() =>
    geocodeCandidates(query, undefined, { onSource: countSource(progress) }),
  );
  const match =
    candidates.find((candidate) => isArea(candidate) && candidate.extent) ??
    candidates.find(isArea) ??
    candidates[0];
  if (!match) throw destinationNotFound();
  return chooseDestination(query, match);
}

/**
 * The suggestion the user picked (wave A, plan 30 §4.3): its coordinates, extent and kind
 * replace the destination lookup; the name stays the user's text, as without a pick.
 */
function pickedDestination(name: string, place: PlanDraftDestinationPlace): ChosenDestination {
  return chooseDestination(name, place);
}

interface DraftProgress {
  /** Lookups (destination and stops) by the source that answered (plan 34 §4.3). */
  geocodeSources: Record<GeocodeSource, number>;
  /** Provider calls made so far (1 or 2). */
  calls: number;
  /** Stops dropped as NOT_FOUND because their Photon lookup failed (A-D9). */
  photonErrors: number;
  /** Photon failures in a row on stops; reset by a successful lookup. */
  photonErrorStreak: number;
  /** Stops marked NOT_FOUND without a lookup after `PHOTON_ERROR_STREAK_LIMIT` failures. */
  skippedAfterPhotonErrors: number;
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

function countSource(progress: DraftProgress): (source: GeocodeSource) => void {
  return (source) => {
    progress.geocodeSources[source] += 1;
  };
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
 * One Photon lookup per stop, by `searchQuery` (A-D10: no second lookup by `name`), biased to
 * the destination centre. Takes the first candidate inside the destination radius (plan 29 §10,
 * E1 run 2: the right "Đại Nội Huế" was third); with none inside, the first candidate, so
 * `buildPlanDraft` reports `TOO_FAR`. A Photon failure drops only this stop as `NOT_FOUND`
 * (A-D9); after `PHOTON_ERROR_STREAK_LIMIT` failures in a row the stop is dropped without a
 * lookup. The deadline still fails the whole draft.
 */
async function geocodeItem(
  paced: Paced,
  item: NormalizedAiItem,
  chosen: ChosenDestination,
  progress: DraftProgress,
): Promise<ItemGeocode> {
  if (progress.photonErrorStreak >= PHOTON_ERROR_STREAK_LIMIT) {
    progress.skippedAfterPhotonErrors += 1;
    return { status: "NOT_FOUND" };
  }
  const { destination, radiusKm } = chosen;
  const near = { latitude: destination.latitude, longitude: destination.longitude };
  const candidates = await paced(() =>
    geocodeCandidates(item.searchQuery, near, {
      withinKm: radiusKm,
      onSource: countSource(progress),
    }).catch((error: unknown) => {
      if (isPhotonFailure(error)) return null;
      throw error;
    }),
  );
  if (candidates === null) {
    progress.photonErrors += 1;
    progress.photonErrorStreak += 1;
    return { status: "NOT_FOUND" };
  }
  progress.photonErrorStreak = 0;
  const match =
    candidates.find((candidate) => distanceKm(destination, candidate) <= radiusKm) ?? candidates[0];
  return match ? found(match) : { status: "NOT_FOUND" };
}

/** One geocode per item, same day/item positions, one request at a time through the pacer. */
async function geocodeItems(
  paced: Paced,
  draft: NormalizedAiPlanDraft,
  chosen: ChosenDestination,
  progress: DraftProgress,
): Promise<ItemGeocode[][]> {
  const results: ItemGeocode[][] = [];
  for (const day of draft.days) {
    const dayResults: ItemGeocode[] = [];
    for (const item of day.items) {
      dayResults.push(await geocodeItem(paced, item, chosen, progress));
    }
    results.push(dayResults);
  }
  return results;
}

/** One line per request with counts only: never the destination, note or any generated text. */
function logDraft(fields: Record<string, unknown>): void {
  console.info(JSON.stringify({ level: "info", event: "plan_draft", ...fields }));
}

/**
 * Turns a validated request into a draft (plan §4 steps 2–6); nothing is stored. Without a
 * picked suggestion (`destinationPlace`) the destination is looked up first, so an unknown one
 * costs no AI call. `userId` identifies the caller like every service; access and limits are
 * checked by the route before this runs.
 */
export async function generatePlanDraft(
  userId: string,
  input: PlanDraftRequest,
  provider: AiProvider = getAiProvider(),
): Promise<PlanDraftDto> {
  const startedAt = Date.now();
  const progress: DraftProgress = {
    calls: 0,
    photonErrors: 0,
    photonErrorStreak: 0,
    skippedAfterPhotonErrors: 0,
    geocodeSources: { locationiq: 0, photon: 0, photon_fallback: 0 },
  };
  let logged = false;

  try {
    const paced = geocodePacer(GEOCODE_PACING.intervalMs, startedAt + DRAFT_DEADLINE.ms);
    const chosen = input.destinationPlace
      ? pickedDestination(input.destination, input.destinationPlace)
      : await findDestination(paced, input.destination, progress);
    const { destination } = chosen;
    // Where the time goes (plan 29 §5.5): destination lookup, AI calls, Photon lookups of the stops.
    const destinationDoneAt = Date.now();
    const ai = await generateNormalizedDraft(provider, input, progress);
    const aiDoneAt = Date.now();
    const geocodes = await geocodeItems(paced, ai, chosen, progress);
    const geocodeDoneAt = Date.now();
    const result = buildPlanDraft({
      request: input,
      destination,
      ai,
      geocodes,
      generatedAt: new Date(),
      radius: chosen.radius,
    });
    const usable = isPlanDraftUsable(result);
    // Too few places because Photon failed is a map outage (503), not a bad AI draft (502).
    const photonCaused = progress.photonErrors > 0;
    const dropped = result.draft.dropped;
    logDraft({
      outcome: usable ? "OK" : photonCaused ? "GEOCODING_UNAVAILABLE" : "TOO_FEW_PLACES",
      calls: progress.calls,
      durationMs: Date.now() - startedAt,
      destinationMs: destinationDoneAt - startedAt,
      aiMs: aiDoneAt - destinationDoneAt,
      geocodeMs: geocodeDoneAt - aiDoneAt,
      days: result.draft.durationDays,
      proposedItems: result.proposedItemCount,
      keptItems: result.keptItemCount,
      droppedNotFound: dropped.filter((item) => item.reason === "NOT_FOUND").length,
      droppedTooFar: dropped.filter((item) => item.reason === "TOO_FAR").length,
      // Included in droppedNotFound: stops whose Photon lookup failed (A-D9).
      droppedPhotonError: progress.photonErrors,
      // Also included in droppedNotFound: stops not looked up after the error streak.
      skippedAfterPhotonErrors: progress.skippedAfterPhotonErrors,
      emptyDays: result.draft.emptyDays.length,
      destinationHasExtent: destination.extent !== null,
      destinationPicked: input.destinationPlace !== undefined,
      geocodeSources: progress.geocodeSources,
    });
    logged = true;
    if (!usable) throw photonCaused ? photonUnavailableForStops() : aiDraftFailedError();
    return result.draft;
  } catch (error) {
    if (!logged) {
      logDraft({
        outcome: error instanceof AppError ? error.code : "ERROR",
        calls: progress.calls,
        durationMs: Date.now() - startedAt,
        droppedPhotonError: progress.photonErrors,
        skippedAfterPhotonErrors: progress.skippedAfterPhotonErrors,
        geocodeSources: progress.geocodeSources,
      });
    }
    throw error;
  }
}
