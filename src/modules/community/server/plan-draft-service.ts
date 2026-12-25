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
  type PlanDraftProgress,
  type PlanDraftStreamEvent,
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
  type GeocodeOutcome,
  type GeocodeSource,
} from "@/modules/planning/server";
import { AppError, serializeHttpError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";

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

/** The draft ran out of time. A class of its own so a stop lookup never absorbs it. */
class GeocodingTooSlowError extends AppError {
  constructor() {
    super({
      code: "GEOCODING_UNAVAILABLE",
      message: "Checking places on the map took too long.",
      status: 503,
    });
  }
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

/** Tạo lỗi dịch vụ bản đồ không dùng được. */
function photonUnavailableForStops(): AppError {
  return new AppError({
    code: "GEOCODING_UNAVAILABLE",
    message: "Map search is unavailable, so too few places could be checked.",
    status: 503,
  });
}

/** Waits for the next geocoder request slot; see `geocodePacer`. */
type Pace = () => Promise<void>;

/**
 * Hands out request slots at least `intervalMs` apart, one per geocoder request (a stop's second
 * LocationIQ query takes its own slot, plan 35 §4.3), and refuses one after `deadlineAt` with
 * `GeocodingTooSlowError` (503 GEOCODING_UNAVAILABLE), which no stop lookup absorbs.
 */
/** Giãn nhịp các lần gọi tìm tọa độ và giới hạn thời gian. */
function geocodePacer(intervalMs: number, deadlineAt: number): Pace {
  let nextStart = 0;
  return async () => {
    const wait = nextStart - Date.now();
    if (Date.now() + Math.max(wait, 0) > deadlineAt) throw new GeocodingTooSlowError();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    nextStart = Date.now() + intervalMs;
  };
}

/**
 * What `geocodeCandidates` throws when the lookup fails: Photon failed (network, timeout, non-2xx,
 * bad body) after LocationIQ was unavailable or was not used (plan 34 §4.3). Not the deadline.
 */
/** Kiểm tra lỗi có phải do dịch vụ bản đồ. */
function isPhotonFailure(error: unknown): boolean {
  return (
    error instanceof AppError &&
    error.code === "GEOCODING_UNAVAILABLE" &&
    !(error instanceof GeocodingTooSlowError)
  );
}

/** Tạo lỗi không tìm thấy điểm đến trên bản đồ. */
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

/** Kiểm tra kết quả là vùng hoặc thành phố. */
function isArea(candidate: GeocodeCandidate): boolean {
  return candidate.kind === "region" || candidate.kind === "city";
}

/**
 * The draft shows the user's own text (`name`), not the geocoder's local name ("東京都"), and is
 * checked against a radius that suits the place's kind.
 */
/** Tạo thông tin điểm đến đã chọn và bán kính vùng. */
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

/** Kiểm tra một điểm nằm trong khung tọa độ. */
function contains(extent: NonNullable<GeocodeCandidate["extent"]>, point: GeocodeCandidate) {
  const inLongitude =
    extent.west <= extent.east
      ? point.longitude >= extent.west && point.longitude <= extent.east
      : point.longitude >= extent.west || point.longitude <= extent.east;
  return inLongitude && point.latitude >= extent.south && point.latitude <= extent.north;
}

/**
 * The extent that gives `match` the widest radius, among its own and those of the other area
 * candidates that contain it (plan 35 F-D9). "Hà Giang" answers the city first (the floor) and the
 * province second; the loop people mean is 60–75 km out, so the province's extent is used. The
 * radius ceiling (150 km) still applies.
 */
/** Chọn khung vùng rộng nhất quanh điểm đến. */
function widestExtentAround(
  match: GeocodeCandidate,
  candidates: GeocodeCandidate[],
): GeocodeCandidate["extent"] {
  let widest = match.extent;
  for (const candidate of candidates) {
    if (candidate === match || !isArea(candidate) || !candidate.extent) continue;
    if (!contains(candidate.extent, match)) continue;
    if (regionRadiusKm(candidate.extent) > regionRadiusKm(widest)) widest = candidate.extent;
  }
  return widest;
}

/**
 * Picks the destination among Photon's candidates (plan 29 §10, E1 run 2: "Bangkok" first
 * matched an Indonesian village): the first region or city with an extent, else the first region
 * or city, else the first candidate. A Photon failure here still fails the draft (503, A-D9).
 */
/** Tìm điểm đến trên bản đồ. */
async function findDestination(
  pace: Pace,
  query: string,
  progress: DraftProgress,
): Promise<ChosenDestination> {
  await pace();
  const candidates = await geocodeCandidates(query, undefined, {
    onSource: countSource(progress),
  });
  const match =
    candidates.find((candidate) => isArea(candidate) && candidate.extent) ??
    candidates.find(isArea) ??
    candidates[0];
  if (!match) throw destinationNotFound();
  return chooseDestination(query, { ...match, extent: widestExtentAround(match, candidates) });
}

/**
 * The suggestion the user picked (wave A, plan 30 §4.3): its coordinates, extent and kind
 * replace the destination lookup; the name stays the user's text, as without a pick.
 */
/** Dùng điểm đến người dùng đã chọn từ gợi ý. */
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
  /** Stops asked of LocationIQ a second time, by local name (plan 35 F-D1). */
  nameLookups: number;
  /** Of those, the stops the local name found. */
  nameFound: number;
  /** Stops whose Photon fallback failed after LocationIQ had no usable answer. */
  photonFailed: number;
  /** Stops whose Photon fallback was skipped by the circuit breaker. */
  photonSkipped: number;
}

/** Gọi AI tạo bản nháp, sai định dạng thì gọi lại một lần. */
async function generateNormalizedDraft(
  provider: AiProvider,
  request: PlanDraftRequest,
  progress: DraftProgress,
): Promise<NormalizedAiPlanDraft> {
  const system = planDraftSystemPrompt(request.language);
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

/** Đếm nguồn tìm tọa độ đã dùng. */
function countSource(progress: DraftProgress): (source: GeocodeSource) => void {
  return (source) => {
    progress.geocodeSources[source] += 1;
  };
}

/** Đếm kết quả tìm tọa độ. */
function countOutcome(progress: DraftProgress): (outcome: GeocodeOutcome) => void {
  return (outcome) => {
    if (outcome.alternate) progress.nameLookups += 1;
    if (outcome.alternate === "found") progress.nameFound += 1;
    if (outcome.photon === "failed") progress.photonFailed += 1;
    if (outcome.photon === "skipped") progress.photonSkipped += 1;
  };
}

/**
 * A stop's local name with the destination, e.g. "Đồi chè Cầu Đất, Đà Lạt": what the map itself
 * calls the place, for when the translated `searchQuery` matches nothing (plan 35 F-D1).
 */
/** Ghép tên địa phương với tên điểm đến để tìm. */
function localNameQuery(name: string, destinationName: string): string {
  const place = name.trim();
  const destination = destinationName.trim();
  if (!destination || place.toLocaleLowerCase().includes(destination.toLocaleLowerCase())) {
    return place;
  }
  return `${place}, ${destination}`;
}

/** Đóng gói kết quả tìm được tọa độ. */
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
 * One lookup per stop, biased to the destination centre: `searchQuery` first, then the local
 * `name` on LocationIQ when that finds nothing usable (plan 35 F-D1, replacing A-D10), then
 * Photon. Takes the first candidate inside the destination radius (plan 29 §10, E1 run 2: the
 * right "Đại Nội Huế" was third); with none inside, the first candidate, so `buildPlanDraft`
 * reports `TOO_FAR`. A Photon failure drops only this stop as `NOT_FOUND` (A-D9); after
 * `PHOTON_ERROR_STREAK_LIMIT` failures in a row the stop is dropped without a lookup. The
 * deadline still fails the whole draft.
 */
/** Tìm tọa độ cho một điểm dừng. */
async function geocodeItem(
  pace: Pace,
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
  await pace();
  const candidates = await geocodeCandidates(item.searchQuery, near, {
    withinKm: radiusKm,
    onSource: countSource(progress),
    // With the destination first; then the bare name, because a destination the map no longer
    // uses in addresses ("Hà Giang" after the 2025 province merger) matches nothing (F-D8).
    alternateQueries: [localNameQuery(item.name, destination.name), item.name.trim()],
    beforeAlternate: pace,
    onOutcome: countOutcome(progress),
  }).catch((error: unknown) => {
    if (isPhotonFailure(error)) return null;
    throw error;
  });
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
/** Tìm tọa độ lần lượt cho tất cả điểm dừng. */
async function geocodeItems(
  pace: Pace,
  draft: NormalizedAiPlanDraft,
  chosen: ChosenDestination,
  progress: DraftProgress,
  report: (event: PlanDraftProgress) => void,
): Promise<ItemGeocode[][]> {
  const total = draft.days.reduce((sum, day) => sum + day.items.length, 0);
  let checked = 0;
  const results: ItemGeocode[][] = [];
  for (const day of draft.days) {
    const dayResults: ItemGeocode[] = [];
    for (const item of day.items) {
      dayResults.push(await geocodeItem(pace, item, chosen, progress));
      checked += 1;
      report({ type: "places", checked, total });
    }
    results.push(dayResults);
  }
  return results;
}

/** One line per request with counts only: never the destination, note or any generated text. */
/** Ghi log một lần tạo bản nháp (chỉ số đếm). */
function logDraft(fields: Record<string, unknown>): void {
  console.info(JSON.stringify({ level: "info", event: "plan_draft", ...fields }));
}

/**
 * Turns a validated request into a draft (plan §4 steps 2–6); nothing is stored. Without a
 * picked suggestion (`destinationPlace`) the destination is looked up first, so an unknown one
 * costs no AI call. `userId` identifies the caller like every service; access and limits are
 * checked by the route before this runs.
 */
export interface GeneratePlanDraftOptions {
  /** Plan 36 G4: told when each step is done; a failing listener never fails the draft. */
  onProgress?: (event: PlanDraftProgress) => void;
}

/** Tạo bản nháp lịch trình bằng AI từ đầu đến cuối. */
export async function generatePlanDraft(
  userId: string,
  input: PlanDraftRequest,
  provider: AiProvider = getAiProvider(),
  options: GeneratePlanDraftOptions = {},
): Promise<PlanDraftDto> {
  const startedAt = Date.now();
  /** Báo tiến độ tạo bản nháp. */
  const report = (event: PlanDraftProgress) => {
    try {
      options.onProgress?.(event);
    } catch {
      // The draft does not depend on who is listening.
    }
  };
  const progress: DraftProgress = {
    calls: 0,
    photonErrors: 0,
    photonErrorStreak: 0,
    skippedAfterPhotonErrors: 0,
    nameLookups: 0,
    nameFound: 0,
    photonFailed: 0,
    photonSkipped: 0,
    geocodeSources: { locationiq: 0, photon: 0, photon_fallback: 0 },
  };
  let logged = false;

  try {
    const pace = geocodePacer(GEOCODE_PACING.intervalMs, startedAt + DRAFT_DEADLINE.ms);
    const chosen = input.destinationPlace
      ? pickedDestination(input.destination, input.destinationPlace)
      : await findDestination(pace, input.destination, progress);
    const { destination } = chosen;
    report({ type: "destination" });
    // Where the time goes (plan 29 §5.5): destination lookup, AI calls, Photon lookups of the stops.
    const destinationDoneAt = Date.now();
    const ai = await generateNormalizedDraft(provider, input, progress);
    const aiDoneAt = Date.now();
    report({ type: "ai", stops: ai.days.reduce((sum, day) => sum + day.items.length, 0) });
    const geocodes = await geocodeItems(pace, ai, chosen, progress, report);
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
    // No place left while a geocoder was failing is a map outage (503), not a bad AI draft
    // (502). Plan 35 F-D3: a Photon fallback that failed or was skipped counts too.
    const photonCaused =
      progress.photonErrors > 0 || progress.photonFailed > 0 || progress.photonSkipped > 0;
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
      nameLookups: progress.nameLookups,
      nameFound: progress.nameFound,
      photonFailed: progress.photonFailed,
      photonSkipped: progress.photonSkipped,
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

/**
 * Plan 36 G4, G-D8: the draft as an NDJSON stream of `PlanDraftStreamEvent`s: progress events,
 * then `done` with the draft or `error` with the same status, code and message as the JSON error
 * answer. The route checks the user, origin and rate limits before calling this. Unexpected
 * errors are logged as `errorResponse` does.
 */
/** Tạo bản nháp và gửi tiến độ về trình duyệt theo luồng. */
export function streamPlanDraft(
  userId: string,
  input: PlanDraftRequest,
  provider: AiProvider,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      /** Gửi một sự kiện vào luồng nếu còn mở. */
      const send = (event: PlanDraftStreamEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The browser went away (Cancel); the draft still finishes and is logged.
          open = false;
        }
      };
      try {
        const draft = await generatePlanDraft(userId, input, provider, { onProgress: send });
        send({ type: "done", draft });
      } catch (error) {
        const serialized = serializeHttpError(error);
        if (serialized.status === 500) logUnexpectedError(error);
        send({
          type: "error",
          status: serialized.status,
          code: serialized.body.error.code,
          message: serialized.body.error.message,
        });
      }
      if (open) controller.close();
    },
  });
}
