// Browser adapter for the two AI-01 routes (plan 29 §6.3). The draft is only ever sent back to
// POST /api/v1/plan-drafts/trips; the browser never calls the AI provider or the geocoder.
import { z } from "zod";

import {
  PLAN_DRAFT_STREAM_CONTENT_TYPE,
  planDraftSnapshotSchema,
  type CreateTripFromDraftRequest,
  type PlanDraftDto,
  type PlanDraftProgress,
  type PlanDraftRequest,
  type PlanDraftStreamEvent,
} from "@/modules/community/domain/plan-draft";
import type { ErrorEnvelope } from "@/shared/http/errors";

export const PLAN_DRAFTS_PATH = "/api/v1/plan-drafts";
export const PLAN_DRAFT_TRIPS_PATH = "/api/v1/plan-drafts/trips";

/** A failed call: HTTP status (0 when the network failed), API error code and Retry-After. */
export class PlanDraftApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSeconds: number | null;

  constructor(status: number, code: string, message: string, retryAfterSeconds: number | null) {
    super(message);
    this.name = "PlanDraftApiError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const planDraftDtoSchema = z.object({
  title: z.string().min(1),
  destination: z.string().min(1),
  durationDays: z.number().int().positive(),
  snapshot: planDraftSnapshotSchema,
  dropped: z.array(
    z.object({
      dayIndex: z.number().int(),
      name: z.string(),
      reason: z.enum(["NOT_FOUND", "TOO_FAR"]),
    }),
  ),
  emptyDays: z.array(z.number().int()),
  interestCoverage: z.record(z.string(), z.number()),
  generatedAt: z.string(),
});

/** True when `value` has the frozen `PlanDraftDto` shape (API answers and restored drafts). */
export function isPlanDraftDto(value: unknown): value is PlanDraftDto {
  return planDraftDtoSchema.safeParse(value).success;
}

/** Seconds from a `Retry-After` header (delta seconds or an HTTP date), or null. */
export function parseRetryAfter(header: string | null, now = Date.now()): number | null {
  const value = header?.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value);
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - now) / 1000));
}

/** "in about 12 minutes", "in about 3 hours"; "later" when the wait is unknown. */
export function formatRetryAfter(seconds: number | null): string {
  if (seconds === null) return "later";
  if (seconds <= 60) return "in about a minute";
  if (seconds < 60 * 60) return `in about ${Math.ceil(seconds / 60)} minutes`;
  const hours = Math.ceil(seconds / (60 * 60));
  return `in about ${hours} ${hours === 1 ? "hour" : "hours"}`;
}

const NETWORK_MESSAGE = "Couldn't reach TripShare. Check your connection and try again.";

async function postJson(path: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new PlanDraftApiError(0, "NETWORK_ERROR", NETWORK_MESSAGE, null);
  }

  const payload: unknown = await response.json().catch(() => null);
  if (signal?.aborted) throw new DOMException("The request was cancelled.", "AbortError");
  if (!response.ok) {
    const error = (payload as Partial<ErrorEnvelope> | null)?.error;
    throw new PlanDraftApiError(
      response.status,
      typeof error?.code === "string" ? error.code : "UNKNOWN_ERROR",
      typeof error?.message === "string" ? error.message : "The request failed.",
      parseRetryAfter(response.headers.get("retry-after")),
    );
  }
  return payload;
}

function incompleteDraft(): PlanDraftApiError {
  return new PlanDraftApiError(502, "INVALID_RESPONSE", "The draft came back incomplete.", null);
}

/** Reads the NDJSON progress stream (plan 36 G4) up to its `done` or `error` event. */
async function readDraftStream(
  response: Response,
  onProgress: (event: PlanDraftProgress) => void,
  signal?: AbortSignal,
): Promise<PlanDraftDto> {
  const reader = response.body?.getReader();
  if (!reader) throw incompleteDraft();
  const decoder = new TextDecoder();
  let buffered = "";
  const handle = (line: string): PlanDraftDto | null => {
    if (!line.trim()) return null;
    let event: PlanDraftStreamEvent;
    try {
      event = JSON.parse(line) as PlanDraftStreamEvent;
    } catch {
      throw incompleteDraft();
    }
    if (event.type === "done") {
      if (!isPlanDraftDto(event.draft)) throw incompleteDraft();
      return event.draft;
    }
    if (event.type === "error") {
      throw new PlanDraftApiError(event.status, event.code, event.message, null);
    }
    onProgress(event);
    return null;
  };
  try {
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (cause) {
        if (signal?.aborted) throw cause;
        throw new PlanDraftApiError(0, "NETWORK_ERROR", NETWORK_MESSAGE, null);
      }
      buffered += decoder.decode(chunk.value ?? new Uint8Array(), { stream: !chunk.done });
      const lines = buffered.split("\n");
      buffered = chunk.done ? "" : (lines.pop() ?? "");
      for (const line of lines) {
        const draft = handle(line);
        if (draft) return draft;
      }
      if (chunk.done) throw incompleteDraft();
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * POST /api/v1/plan-drafts. Rejects with `PlanDraftApiError`, or the abort reason if cancelled.
 * With `onProgress`, asks for the NDJSON progress stream (plan 36 G4); errors raised before the
 * draft starts (sign-in, validation, rate limits) still come back as JSON answers.
 */
export async function requestPlanDraft(
  request: PlanDraftRequest,
  signal?: AbortSignal,
  onProgress?: (event: PlanDraftProgress) => void,
): Promise<PlanDraftDto> {
  if (!onProgress) {
    const payload = await postJson(PLAN_DRAFTS_PATH, request, signal);
    if (!isPlanDraftDto(payload)) throw incompleteDraft();
    return payload;
  }
  let response: Response;
  try {
    response = await fetch(PLAN_DRAFTS_PATH, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: `${PLAN_DRAFT_STREAM_CONTENT_TYPE}, application/json`,
      },
      body: JSON.stringify(request),
      signal,
    });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new PlanDraftApiError(0, "NETWORK_ERROR", NETWORK_MESSAGE, null);
  }
  if (
    response.ok &&
    (response.headers.get("content-type") ?? "").includes(PLAN_DRAFT_STREAM_CONTENT_TYPE)
  ) {
    return readDraftStream(response, onProgress, signal);
  }
  const payload: unknown = await response.json().catch(() => null);
  if (signal?.aborted) throw new DOMException("The request was cancelled.", "AbortError");
  if (!response.ok) {
    const error = (payload as Partial<ErrorEnvelope> | null)?.error;
    throw new PlanDraftApiError(
      response.status,
      typeof error?.code === "string" ? error.code : "UNKNOWN_ERROR",
      typeof error?.message === "string" ? error.message : "The request failed.",
      parseRetryAfter(response.headers.get("retry-after")),
    );
  }
  if (!isPlanDraftDto(payload)) throw incompleteDraft();
  return payload;
}

/** POST /api/v1/plan-drafts/trips; resolves with the new Trip's id. */
export async function createTripFromDraft(body: CreateTripFromDraftRequest): Promise<string> {
  const payload = (await postJson(PLAN_DRAFT_TRIPS_PATH, body)) as { id?: unknown } | null;
  if (typeof payload?.id !== "string" || payload.id === "") {
    throw new PlanDraftApiError(500, "INVALID_RESPONSE", "The trip was not created.", null);
  }
  return payload.id;
}

export type PlanDraftErrorView =
  | { kind: "destination"; message: string }
  | { kind: "form"; message: string; signIn?: boolean }
  | { kind: "failed"; title: string; message: string };

const DRAFT_PATH = "/trips/new/draft";
export const PLAN_DRAFT_SIGN_IN_HREF = `/login?callbackUrl=${encodeURIComponent(DRAFT_PATH)}`;

/** Where and how the draft page shows an error from `requestPlanDraft`. */
export function describePlanDraftError(error: unknown): PlanDraftErrorView {
  if (!(error instanceof PlanDraftApiError)) {
    return {
      kind: "failed",
      title: "Something went wrong",
      message: "We couldn't draft this trip. Try again.",
    };
  }
  switch (error.status) {
    case 0:
      return { kind: "failed", title: "Couldn't reach TripShare", message: NETWORK_MESSAGE };
    case 400:
      return { kind: "form", message: "Some answers aren't valid. Check the form and try again." };
    case 401:
      return {
        kind: "form",
        message: "Your session has ended. Sign in again to draft a trip.",
        signIn: true,
      };
    case 403:
      return { kind: "form", message: error.message };
    case 422:
      return {
        kind: "destination",
        message: "We couldn't find this place on the map. Try a city or province name.",
      };
    case 429:
      return {
        kind: "form",
        message: `You've used all your AI drafts for now. Try again ${formatRetryAfter(error.retryAfterSeconds)}.`,
      };
    case 502:
      return {
        kind: "failed",
        title: "This draft didn't work out",
        // 502 covers too few places on the map, unusable JSON, a cut-off answer and a refusal.
        message:
          "We couldn't turn the AI's answer into a usable plan this time. Trying again usually helps.",
      };
    case 503:
      return error.code === "GEOCODING_UNAVAILABLE"
        ? {
            kind: "failed",
            title: "Map search is unavailable",
            message: "We couldn't check places on the map. Try again in a few minutes.",
          }
        : {
            kind: "failed",
            title: "The AI planner is unavailable",
            message: "It's busy or has reached its free quota for now. Try again in a few minutes.",
          };
    default:
      return {
        kind: "failed",
        title: "Something went wrong",
        message: "We couldn't draft this trip. Try again.",
      };
  }
}

/** Message for a failed `createTripFromDraft`, shown inside the dialog. */
export function describeCreateTripError(error: unknown): string {
  if (!(error instanceof PlanDraftApiError)) return "Couldn't create the trip. Try again.";
  if (error.status === 0) return NETWORK_MESSAGE;
  if (error.status === 401) return "Your session has ended. Sign in again, then create the trip.";
  if (error.status === 429) {
    return `You've created many trips in a short time. Try again ${formatRetryAfter(error.retryAfterSeconds)}.`;
  }
  if (error.status === 400) {
    return "This draft can't be saved as it is. Generate it again, then create the trip.";
  }
  if (error.status === 403) return error.message;
  return "Couldn't create the trip. Try again.";
}
