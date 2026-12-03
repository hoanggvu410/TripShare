import type { AssistantMessage, AssistantStreamEvent } from "@/modules/community/domain/assistant";

export class AssistantApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds: number | null,
  ) {
    super(message);
    this.name = "AssistantApiError";
  }
}

/** Kiểm tra dữ liệu nhận về có đúng là sự kiện của trợ lý. */
function isEvent(value: unknown): value is AssistantStreamEvent {
  if (!value || typeof value !== "object") return false;
  const event = value as Record<string, unknown>;
  switch (event.type) {
    case "delta":
      return typeof event.text === "string";
    case "places":
      return Array.isArray(event.places);
    case "done":
      return true;
    case "error":
      return typeof event.code === "string" && typeof event.message === "string";
    default:
      return false;
  }
}

/** Splits NDJSON text into events; returns the events and the unfinished tail to keep. */
/** Tách luồng chữ nhận về thành các sự kiện. */
export function parseAssistantStream(buffer: string): {
  events: AssistantStreamEvent[];
  rest: string;
} {
  const lines = buffer.split("\n");
  const rest = lines.pop() ?? "";
  const events: AssistantStreamEvent[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const value: unknown = JSON.parse(line);
      if (isEvent(value)) events.push(value);
    } catch {
      // A damaged line is skipped; the next ones still arrive.
    }
  }
  return { events, rest };
}

interface ErrorBody {
  error?: { code?: string; message?: string };
}

/**
 * POSTs the conversation and calls `onEvent` for every streamed event, in order. Throws
 * `AssistantApiError` for a non-2xx answer (before any event); network failures and aborts
 * propagate as the browser raises them.
 */
/** Gọi API trợ lý và đọc câu trả lời theo từng phần. */
export async function streamAssistantReply(
  messages: AssistantMessage[],
  onEvent: (event: AssistantStreamEvent) => void,
  signal: AbortSignal,
  tripId?: string | null,
): Promise<void> {
  // Gọi API POST /api/v1/assistant/chat: hỏi trợ lý AI.
  const response = await fetch("/api/v1/assistant/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(tripId ? { tripId, messages } : { messages }),
    signal,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ErrorBody | null;
    const retryAfter = Number(response.headers.get("retry-after"));
    throw new AssistantApiError(
      response.status,
      body?.error?.code ?? "UNKNOWN",
      body?.error?.message ?? "The assistant could not answer.",
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    );
  }
  if (!response.body) throw new AssistantApiError(502, "EMPTY_RESPONSE", "Empty answer.", null);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseAssistantStream(buffer);
    buffer = parsed.rest;
    for (const event of parsed.events) onEvent(event);
  }
  buffer += decoder.decode();
  for (const event of parseAssistantStream(`${buffer}\n`).events) onEvent(event);
}
