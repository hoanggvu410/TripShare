import "server-only";

import {
  ASSISTANT_SAME_PLACE_METERS,
  distanceMeters,
  extractPlaceMentions,
  normalizePlaceName,
  openStreetMapUrl,
  placeNamesMatch,
  type AssistantChatRequest,
  type AssistantPlaceDto,
  type AssistantStreamEvent,
  type AssistantTripContext,
} from "@/modules/community/domain/assistant";
import type { AiChatMessage, AiProvider } from "@/modules/community/server/ai-client";
import type { AssistantTurn } from "@/modules/community/server/assistant-history-service";
import { assistantSystemPrompt } from "@/modules/community/server/assistant-prompt";
import { GEOCODE_PACING } from "@/modules/community/server/plan-draft-service";
import { geocodeCandidates, type GeocodeCandidate } from "@/modules/planning/server";

/** Plan 32 §4.3, §4.4. */
export const ASSISTANT_MAX_OUTPUT_TOKENS = 1_200;
export const ASSISTANT_GEOCODE_BUDGET_MS = 8_000;

export interface AssistantDependencies {
  provider: AiProvider;
  /** Defaults to geocodeCandidates from @/modules/planning/server. */
  geocode?: (query: string) => Promise<GeocodeCandidate[]>;
  now?: () => Date;
  /** Defaults to GEOCODE_PACING.intervalMs; tests pass 0. */
  geocodeIntervalMs?: number;
  /** The picked trip, already loaded and access-checked by the route (WC-B2); null otherwise. */
  trip?: AssistantTripContext | null;
  /** Stores a finished turn and returns the conversation id (plan 41 L24). */
  save?: (turn: AssistantTurn) => Promise<string>;
}

/** Ghi log lượt chat, không chứa nội dung. */
function logLine(fields: Record<string, unknown>): void {
  // Metadata only: never the conversation, the reply or trip content.
  console.info(JSON.stringify({ level: "info", ...fields }));
}

/** Chờ một khoảng thời gian. */
function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

/** The trip already has this place: same normalised name, or within ASSISTANT_SAME_PLACE_METERS (C-D17). */
/** Kiểm tra địa điểm đã có trong chuyến đi chưa. */
function isInTrip(
  trip: AssistantTripContext,
  name: string,
  point: { latitude: number; longitude: number },
): boolean {
  const normalised = normalizePlaceName(name);
  return trip.places.some(
    (place) =>
      normalizePlaceName(place.name) === normalised ||
      distanceMeters(place, point) <= ASSISTANT_SAME_PLACE_METERS,
  );
}

/** Tìm tọa độ các địa điểm AI nhắc tới để làm thẻ. */
async function findPlaces(
  text: string,
  dependencies: AssistantDependencies,
  signal: AbortSignal | undefined,
): Promise<{ places: AssistantPlaceDto[]; mentions: number }> {
  const geocode = dependencies.geocode ?? ((query: string) => geocodeCandidates(query));
  const now = dependencies.now ?? (() => new Date());
  const interval = dependencies.geocodeIntervalMs ?? GEOCODE_PACING.intervalMs;
  const mentions = extractPlaceMentions(text);
  const deadline = now().getTime() + ASSISTANT_GEOCODE_BUDGET_MS;
  const places: AssistantPlaceDto[] = [];
  const seen = new Set<string>();

  for (const [index, mention] of mentions.entries()) {
    if (signal?.aborted || now().getTime() >= deadline) break;
    if (index > 0) await sleep(interval);
    try {
      const candidates = await geocode(
        mention.area ? `${mention.name}, ${mention.area}` : mention.name,
      );
      // Photon returns the nearest thing even when it is another place: keep only a name match.
      const candidate = candidates.find((item) => placeNamesMatch(mention.name, item.name));
      if (!candidate) continue;
      const key = `${candidate.latitude.toFixed(4)},${candidate.longitude.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      places.push({
        name: candidate.name,
        address: candidate.address,
        latitude: candidate.latitude,
        longitude: candidate.longitude,
        category: candidate.category ? candidate.category.slice(0, 80) : null,
        mapUrl: openStreetMapUrl(candidate.latitude, candidate.longitude),
        ...(dependencies.trip
          ? { alreadyInTrip: isInTrip(dependencies.trip, candidate.name, candidate) }
          : {}),
      });
    } catch {
      // A failed lookup only drops this card (C-D11).
      logLine({ event: "assistant_geocode_failed" });
    }
  }
  return { places, mentions: mentions.length };
}

/**
 * Starts the reply (rejects with AppError 503 before streaming when the provider refuses) and
 * returns the events to send: text deltas as they arrive, then the found places, then done. A
 * failure after the first event becomes one `error` event (code AI_UNAVAILABLE) and ends the stream.
 */
/** Gọi AI và phát câu trả lời của trợ lý theo từng phần. */
export async function startAssistantReply(
  input: AssistantChatRequest,
  dependencies: AssistantDependencies,
  signal?: AbortSignal,
): Promise<AsyncIterable<AssistantStreamEvent>> {
  const startedAt = Date.now();
  const now = dependencies.now ?? (() => new Date());
  const messages: AiChatMessage[] = [
    {
      role: "system",
      content: assistantSystemPrompt(now().toISOString().slice(0, 10), dependencies.trip ?? null),
    },
    ...input.messages,
  ];
  const chunks = await dependencies.provider.streamChat(messages, {
    maxOutputTokens: ASSISTANT_MAX_OUTPUT_TOKENS,
    signal,
  });

  return (async function* (): AsyncGenerator<AssistantStreamEvent> {
    let full = "";
    let outcome: "done" | "error" | "aborted" | "empty" = "done";
    let mentions = 0;
    let placesFound = 0;
    try {
      try {
        for await (const text of chunks) {
          full += text;
          yield { type: "delta", text };
        }
      } catch {
        outcome = "error";
        yield {
          type: "error",
          code: "AI_UNAVAILABLE",
          message: "The assistant stopped unexpectedly. Try again.",
        };
        return;
      }
      if (signal?.aborted) {
        outcome = "aborted";
        return;
      }
      if (full.trim().length === 0) {
        // The provider ended the stream without text (for example a content filter).
        outcome = "empty";
        yield {
          type: "error",
          code: "AI_UNAVAILABLE",
          message: "The assistant could not answer that. Try rephrasing your question.",
        };
        return;
      }
      const found = await findPlaces(full, dependencies, signal);
      mentions = found.mentions;
      placesFound = found.places.length;
      if (found.places.length > 0) yield { type: "places", places: found.places };
      if (dependencies.save && !signal?.aborted) {
        try {
          const conversationId = await dependencies.save({
            question: input.messages.at(-1)?.content ?? "",
            reply: full.trim(),
            places: found.places,
          });
          yield { type: "saved", conversationId };
        } catch {
          // The person has their answer; only the history misses this turn.
          logLine({ event: "assistant_save_failed" });
        }
      }
      yield { type: "done" };
    } finally {
      logLine({
        event: "assistant_reply",
        durationMs: Date.now() - startedAt,
        messages: input.messages.length,
        withTrip: Boolean(dependencies.trip),
        mentions,
        placesFound,
        outcome,
      });
    }
  })();
}

/** NDJSON body for the route: one JSON event per line; cancelling stops the underlying stream. */
/** Đổi các sự kiện thành luồng NDJSON gửi về trình duyệt. */
export function toNdjsonStream(
  events: AsyncIterable<AssistantStreamEvent>,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const iterator = events[Symbol.asyncIterator]();
  /** Mã hóa một sự kiện thành một dòng JSON. */
  const line = (event: AssistantStreamEvent) => encoder.encode(`${JSON.stringify(event)}\n`);
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await iterator.next();
        if (done) controller.close();
        else controller.enqueue(line(value));
      } catch {
        controller.enqueue(
          line({
            type: "error",
            code: "AI_UNAVAILABLE",
            message: "The assistant stopped unexpectedly. Try again.",
          }),
        );
        controller.close();
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}
