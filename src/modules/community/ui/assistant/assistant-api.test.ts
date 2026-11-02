import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AssistantStreamEvent } from "@/modules/community/domain/assistant";
import {
  AssistantApiError,
  parseAssistantStream,
  streamAssistantReply,
} from "@/modules/community/ui/assistant/assistant-api";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function ndjson(...parts: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "content-type": "application/x-ndjson" } });
}

describe("parseAssistantStream", () => {
  it("returns the complete events and keeps the unfinished tail", () => {
    const { events, rest } = parseAssistantStream(
      '{"type":"delta","text":"Hi"}\n{"type":"done"}\n{"type":"del',
    );
    expect(events).toEqual([{ type: "delta", text: "Hi" }, { type: "done" }]);
    expect(rest).toBe('{"type":"del');
  });

  it("skips empty, damaged and unknown lines", () => {
    const { events } = parseAssistantStream(
      '\nnot json\n{"type":"mystery"}\n{"type":"delta"}\n{"type":"error","code":"X","message":"m"}\n',
    );
    expect(events).toEqual([{ type: "error", code: "X", message: "m" }]);
  });
});

describe("streamAssistantReply", () => {
  const messages = [{ role: "user" as const, content: "Hi" }];

  it("posts the conversation (and the trip) and reports events even when a line is split", async () => {
    fetchMock.mockResolvedValue(
      ndjson(
        '{"type":"delta","text":"Hel"}\n{"type":"del',
        'ta","text":"lo"}\n{"type":"places","places":[]}\n',
        '{"type":"done"}',
      ),
    );
    const events: AssistantStreamEvent[] = [];
    const controller = new AbortController();

    await streamAssistantReply(
      messages,
      (event) => events.push(event),
      controller.signal,
      "trip-1",
    );

    expect(events.map((event) => event.type)).toEqual(["delta", "delta", "places", "done"]);
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/assistant/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tripId: "trip-1", messages }),
      signal: controller.signal,
    });
  });

  it("omits tripId when none is picked", async () => {
    fetchMock.mockResolvedValue(ndjson('{"type":"done"}\n'));
    await streamAssistantReply(messages, () => undefined, new AbortController().signal);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ messages });
  });

  it("throws AssistantApiError with the code, message and Retry-After of a failed answer", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "RATE_LIMITED", message: "Too many." } }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "1200" },
      }),
    );

    const error = await streamAssistantReply(
      messages,
      () => undefined,
      new AbortController().signal,
    )
      .then(() => null)
      .catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(AssistantApiError);
    expect(error).toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
      message: "Too many.",
      retryAfterSeconds: 1200,
    });
  });

  it("copes with a failed answer that is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 502 }));
    await expect(
      streamAssistantReply(messages, () => undefined, new AbortController().signal),
    ).rejects.toMatchObject({ status: 502, code: "UNKNOWN", retryAfterSeconds: null });
  });
});
