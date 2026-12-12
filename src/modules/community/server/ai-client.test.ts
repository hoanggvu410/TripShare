// @vitest-environment node
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  BadRequestError,
  InternalServerError,
  RateLimitError,
} from "openai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AI_PROVIDERS } from "@/shared/env/schema";
import { isPlanDraftEnabled } from "@/shared/env/server";

// A fake `openai` client: records constructor options and `chat.completions.create` calls. The
// real error classes stay, so `instanceof` checks in ai-client.ts run against the SDK's own.
const { constructed, create } = vi.hoisted(() => ({
  constructed: [] as unknown[],
  create: vi.fn(),
}));
vi.mock("openai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("openai")>();
  class FakeOpenAI {
    chat = { completions: { create } };
    constructor(options: unknown) {
      constructed.push(options);
    }
  }
  return { ...actual, default: FakeOpenAI, OpenAI: FakeOpenAI };
});

import {
  AI_MAX_OUTPUT_TOKENS,
  AI_REQUEST_TIMEOUT_MS,
  AI_SERVER_ERROR_RETRY,
  ASSISTANT_REQUEST_TIMEOUT_MS,
  AiInvalidJsonError,
  createOpenAiCompatibleProvider,
  getAiProvider,
  PROVIDER_OPTIONS,
  resolveAiProviderConfig,
  type AiJsonSchema,
} from "@/modules/community/server/ai-client";

const SCHEMA: AiJsonSchema = {
  name: "plan_draft",
  schema: { type: "object", properties: {}, required: [], additionalProperties: false },
};

function completion(
  content: string | null,
  overrides: { finish_reason?: string; refusal?: string | null } = {},
) {
  return {
    id: "c1",
    object: "chat.completion",
    created: 0,
    model: "m",
    choices: [
      {
        index: 0,
        finish_reason: overrides.finish_reason ?? "stop",
        logprobs: null,
        message: { role: "assistant", content, refusal: overrides.refusal ?? null },
      },
    ],
    usage: { prompt_tokens: 120, completion_tokens: 340, total_tokens: 460 },
  };
}

const AI_VARIABLES = ["AI_API_KEY", "AI_PROVIDER", "AI_BASE_URL", "AI_MODEL"] as const;

function setAiEnvironment(values: Partial<Record<(typeof AI_VARIABLES)[number], string>>) {
  for (const variable of AI_VARIABLES) vi.stubEnv(variable, values[variable] ?? "");
}

function provider() {
  return createOpenAiCompatibleProvider({
    provider: "gemini",
    apiKey: "test-key",
    baseUrl: "https://ai.example/v1",
    model: "test-model",
  });
}

function lastBody(): Record<string, unknown> {
  return create.mock.calls.at(-1)?.[0] as Record<string, unknown>;
}

let logs: Array<{ mock: { calls: unknown[][]; invocationCallOrder: number[] } }>;
const RETRY_DEFAULTS = { ...AI_SERVER_ERROR_RETRY };

beforeEach(() => {
  constructed.length = 0;
  create.mockReset();
  setAiEnvironment({});
  logs = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => undefined),
  );
});

afterEach(() => {
  Object.assign(AI_SERVER_ERROR_RETRY, RETRY_DEFAULTS);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("getAiProvider and isPlanDraftEnabled", () => {
  it("without AI_API_KEY: feature disabled and 503 AI_UNAVAILABLE, no client created", () => {
    expect(isPlanDraftEnabled()).toBe(false);
    expect(() => getAiProvider()).toThrow(
      expect.objectContaining({ code: "AI_UNAVAILABLE", status: 503 }),
    );
    expect(constructed).toHaveLength(0);
  });

  it("with AI_API_KEY: enabled, gemini by default, no SDK retries", async () => {
    setAiEnvironment({ AI_API_KEY: "secret-key" });
    expect(isPlanDraftEnabled()).toBe(true);
    create.mockResolvedValue(completion("{}"));
    await getAiProvider().generateJson("sys", "{}", SCHEMA);
    expect(constructed).toEqual([
      {
        apiKey: "secret-key",
        baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
        maxRetries: 0,
      },
    ]);
    expect(lastBody().model).toBe("gemini-3.5-flash-lite");
  });

  it("AI_BASE_URL and AI_MODEL override the provider defaults", async () => {
    setAiEnvironment({
      AI_API_KEY: "k",
      AI_PROVIDER: "groq",
      AI_BASE_URL: "https://proxy.example/openai/v1",
      AI_MODEL: "llama-x",
    });
    create.mockResolvedValue(completion("{}"));
    await getAiProvider().generateJson("sys", "{}", SCHEMA);
    expect(constructed[0]).toMatchObject({ baseURL: "https://proxy.example/openai/v1" });
    expect(lastBody().model).toBe("llama-x");
  });

  it("custom without AI_BASE_URL or AI_MODEL is a configuration error when the env is read", () => {
    setAiEnvironment({ AI_API_KEY: "k", AI_PROVIDER: "custom", AI_MODEL: "local" });
    expect(() => getAiProvider()).toThrow(/AI_BASE_URL/);
    // The flag hides the feature instead of throwing (src/shared/env/server.test.ts).
    expect(isPlanDraftEnabled()).toBe(false);
    setAiEnvironment({ AI_API_KEY: "k", AI_PROVIDER: "custom", AI_BASE_URL: "http://local:1/v1" });
    expect(() => getAiProvider()).toThrow(/AI_MODEL/);
  });
});

describe("PROVIDER_OPTIONS (plan 29 §6.2)", () => {
  const expected = {
    gemini: {
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
      model: "gemini-3.5-flash-lite",
      jsonMode: "json_schema",
      params: { max_tokens: 8000, temperature: 0.4, reasoning_effort: "low" },
    },
    openai: {
      baseURL: "https://api.openai.com/v1",
      model: "gpt-5.4-nano",
      jsonMode: "json_schema",
      params: { max_completion_tokens: 8000, reasoning_effort: "none" },
    },
    deepseek: {
      baseURL: "https://api.deepseek.com",
      model: "deepseek-flash",
      jsonMode: "json_object",
      params: { max_tokens: 8000, temperature: 0.4, reasoning_effort: "none" },
    },
    groq: {
      baseURL: "https://api.groq.com/openai/v1",
      model: "openai/gpt-oss-20b",
      jsonMode: "json_schema",
      params: { max_tokens: 8000, temperature: 0.4, reasoning_effort: "low" },
    },
    openrouter: {
      baseURL: "https://openrouter.ai/api/v1",
      model: "openai/gpt-6-luna",
      jsonMode: "json_schema",
      params: {
        max_tokens: 8000,
        reasoning: { effort: "low" },
        provider: { require_parameters: true },
      },
    },
    custom: {
      baseURL: "http://localhost:11434/v1",
      model: "local-model",
      jsonMode: "json_object",
      params: { max_tokens: 8000, temperature: 0.4 },
    },
  } as const;

  it("has exactly one row per AI_PROVIDER value", () => {
    expect(Object.keys(PROVIDER_OPTIONS).sort()).toEqual([...AI_PROVIDERS].sort());
    expect(AI_MAX_OUTPUT_TOKENS).toBe(8000);
    expect(PROVIDER_OPTIONS.custom).toMatchObject({ defaultBaseUrl: null, defaultModel: null });
  });

  for (const name of AI_PROVIDERS) {
    it(`${name}: base URL, model, response_format and parameters`, async () => {
      const row = expected[name];
      setAiEnvironment({
        AI_API_KEY: "k",
        AI_PROVIDER: name,
        ...(name === "custom" ? { AI_BASE_URL: row.baseURL, AI_MODEL: row.model } : {}),
      });
      create.mockResolvedValue(completion('{"ok":true}'));
      await expect(getAiProvider().generateJson("system text", '{"a":1}', SCHEMA)).resolves.toEqual(
        { ok: true },
      );

      expect(constructed).toEqual([
        {
          apiKey: "k",
          baseURL: row.baseURL,
          maxRetries: 0,
          // OpenRouter app identification; HTTP-Referer is added only when APP_URL parses.
          ...(name === "openrouter"
            ? { defaultHeaders: expect.objectContaining({ "X-Title": "TripShare" }) }
            : {}),
        },
      ]);
      expect(create).toHaveBeenCalledTimes(1);
      const [body, requestOptions] = create.mock.calls[0];
      expect(requestOptions).toEqual({ timeout: AI_REQUEST_TIMEOUT_MS });
      expect(AI_REQUEST_TIMEOUT_MS).toBe(90_000);
      expect(body).toEqual({
        model: row.model,
        messages: [
          { role: "system", content: "system text" },
          { role: "user", content: '{"a":1}' },
        ],
        response_format:
          row.jsonMode === "json_schema"
            ? {
                type: "json_schema",
                json_schema: { name: "plan_draft", schema: SCHEMA.schema, strict: true },
              }
            : { type: "json_object" },
        ...row.params,
      });
      if (!("temperature" in row.params)) expect(body).not.toHaveProperty("temperature");
      if ("max_completion_tokens" in row.params) expect(body).not.toHaveProperty("max_tokens");
      if (name === "custom") expect(body).not.toHaveProperty("reasoning_effort");
    });
  }

  it("resolveAiProviderConfig returns null without a key", () => {
    expect(resolveAiProviderConfig({ AI_PROVIDER: "gemini" })).toBeNull();
  });
});

describe("reply handling", () => {
  it("sends images as image_url parts after the text", async () => {
    create.mockResolvedValueOnce(completion('{"ok":true}'));
    const image = "data:image/webp;base64,AAAA";
    await expect(provider().generateJson("s", "u", SCHEMA, { images: [image] })).resolves.toEqual({
      ok: true,
    });
    const [body] = create.mock.calls.at(-1)!;
    expect(body.messages[1]).toEqual({
      role: "user",
      content: [
        { type: "text", text: "u" },
        { type: "image_url", image_url: { url: image } },
      ],
    });
  });

  it("parses the JSON reply, also inside one code fence", async () => {
    create.mockResolvedValueOnce(completion('  {"title":"x"}  '));
    create.mockResolvedValueOnce(completion('```json\n{"title":"y"}\n```'));
    await expect(provider().generateJson("s", "u", SCHEMA)).resolves.toEqual({ title: "x" });
    await expect(provider().generateJson("s", "u", SCHEMA)).resolves.toEqual({ title: "y" });
  });

  it("finish_reason length is 502 AI_DRAFT_FAILED, even with content", async () => {
    create.mockResolvedValue(completion('{"title":"cut', { finish_reason: "length" }));
    await expect(provider().generateJson("s", "u", SCHEMA)).rejects.toMatchObject({
      code: "AI_DRAFT_FAILED",
      status: 502,
    });
  });

  it("a refusal or content_filter is 502 AI_DRAFT_FAILED", async () => {
    create.mockResolvedValueOnce(completion(null, { refusal: "I can't help with that." }));
    create.mockResolvedValueOnce(completion("{}", { finish_reason: "content_filter" }));
    for (let call = 0; call < 2; call += 1) {
      await expect(provider().generateJson("s", "u", SCHEMA)).rejects.toMatchObject({
        code: "AI_DRAFT_FAILED",
        status: 502,
      });
    }
  });

  it("empty content, no choice or non-JSON text is an AiInvalidJsonError (retryable)", async () => {
    create.mockResolvedValueOnce(completion(null));
    create.mockResolvedValueOnce(completion("   "));
    create.mockResolvedValueOnce({ ...completion("{}"), choices: [] });
    create.mockResolvedValueOnce(completion("Here is your plan: {"));
    for (let call = 0; call < 4; call += 1) {
      const error = await provider()
        .generateJson("s", "u", SCHEMA)
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(AiInvalidJsonError);
      expect((error as AiInvalidJsonError).issue).toMatch(/^\(root\): /);
    }
  });

  it("rate limit, connection failure and timeout are 503 AI_UNAVAILABLE without a retry", async () => {
    const failures = [
      new RateLimitError(429, undefined, "quota", new Headers()),
      new APIConnectionError({ message: "socket hang up" }),
      new APIConnectionTimeoutError(),
    ];
    for (const failure of failures) {
      create.mockReset();
      create.mockRejectedValueOnce(failure).mockResolvedValueOnce(completion("{}"));
      await expect(provider().generateJson("s", "u", SCHEMA)).rejects.toMatchObject({
        code: "AI_UNAVAILABLE",
        status: 503,
      });
      expect(create).toHaveBeenCalledTimes(1);
    }
  });

  it("a fast 5xx is retried once after the delay; a second 5xx is 503 AI_UNAVAILABLE", async () => {
    expect(AI_SERVER_ERROR_RETRY).toEqual({ delayMs: 2_000, maxFailedAfterMs: 10_000 });
    AI_SERVER_ERROR_RETRY.delayMs = 0;
    for (const failure of [
      new InternalServerError(500, undefined, "boom", new Headers()),
      new APIError(503, undefined, "overloaded", new Headers()),
    ]) {
      create.mockReset();
      create.mockRejectedValueOnce(failure).mockResolvedValueOnce(completion('{"ok":1}'));
      await expect(provider().generateJson("s", "u", SCHEMA)).resolves.toEqual({ ok: 1 });
      expect(create).toHaveBeenCalledTimes(2);
      // Same request both times.
      expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);

      create.mockReset();
      create.mockRejectedValueOnce(failure).mockRejectedValueOnce(failure);
      create.mockResolvedValueOnce(completion("{}"));
      await expect(provider().generateJson("s", "u", SCHEMA)).rejects.toMatchObject({
        code: "AI_UNAVAILABLE",
        status: 503,
      });
      expect(create).toHaveBeenCalledTimes(2);
    }
  });

  it("waits 2 s before the 5xx retry", async () => {
    vi.useFakeTimers();
    try {
      create.mockRejectedValueOnce(new APIError(503, undefined, "overloaded", new Headers()));
      create.mockResolvedValueOnce(completion('{"ok":2}'));
      const result = provider().generateJson("s", "u", SCHEMA);
      await vi.advanceTimersByTimeAsync(1_999);
      expect(create).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(result).resolves.toEqual({ ok: 2 });
      expect(create).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a slow 5xx (after maxFailedAfterMs) is not retried", async () => {
    AI_SERVER_ERROR_RETRY.delayMs = 0;
    AI_SERVER_ERROR_RETRY.maxFailedAfterMs = -1;
    create.mockRejectedValueOnce(new APIError(504, undefined, "gateway timeout", new Headers()));
    create.mockResolvedValueOnce(completion("{}"));
    await expect(provider().generateJson("s", "u", SCHEMA)).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
    });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("other errors (bad request, bad key) propagate unchanged for a logged 500", async () => {
    const failures = [
      new BadRequestError(400, undefined, "bad param", new Headers()),
      new AuthenticationError(401, undefined, "bad key", new Headers()),
      new TypeError("unexpected"),
    ];
    for (const failure of failures) {
      create.mockRejectedValueOnce(failure);
      await expect(provider().generateJson("s", "u", SCHEMA)).rejects.toBe(failure);
    }
  });

  it("logs model, usage and timing only, never the prompt, request or reply", async () => {
    AI_SERVER_ERROR_RETRY.delayMs = 0;
    create.mockResolvedValueOnce(completion('{"secret":"reply-text"}'));
    create.mockRejectedValueOnce(new RateLimitError(429, undefined, "quota", new Headers()));
    create.mockRejectedValueOnce(new APIError(503, undefined, "overloaded", new Headers()));
    create.mockResolvedValueOnce(completion('{"secret":"reply-text"}'));
    await provider().generateJson("system-secret", "user-secret-note", SCHEMA);
    await provider()
      .generateJson("system-secret", "user-secret-note", SCHEMA)
      .catch(() => undefined);
    await provider().generateJson("system-secret", "user-secret-note", SCHEMA);

    // In call order across console methods.
    const lines = logs
      .flatMap((spy) =>
        spy.mock.calls.map((call, index) => ({
          order: spy.mock.invocationCallOrder[index],
          line: String(call[0]),
        })),
      )
      .sort((left, right) => left.order - right.order)
      .map(({ line }) => line);
    expect(lines.map((line) => JSON.parse(line).event)).toEqual([
      "ai_completion",
      "ai_provider_unavailable",
      "ai_provider_unavailable",
      "ai_completion",
    ]);
    expect(JSON.parse(lines[0])).toEqual({
      level: "info",
      event: "ai_completion",
      provider: "gemini",
      model: "test-model",
      servedModel: "m",
      attempts: 1,
      durationMs: expect.any(Number),
      finishReason: "stop",
      promptTokens: 120,
      completionTokens: 340,
    });
    expect(JSON.parse(lines[1])).toEqual({
      level: "warn",
      event: "ai_provider_unavailable",
      provider: "gemini",
      model: "test-model",
      attempt: 1,
      durationMs: expect.any(Number),
      error: "Error",
      status: 429,
      retrying: false,
    });
    expect(JSON.parse(lines[2])).toMatchObject({ attempt: 1, status: 503, retrying: true });
    expect(JSON.parse(lines[3])).toMatchObject({ event: "ai_completion", attempts: 2 });
    for (const line of lines) {
      for (const secret of ["system-secret", "user-secret-note", "reply-text", "test-key"]) {
        expect(line).not.toContain(secret);
      }
    }
  });
});

function chunk(text: string | null, finish: string | null = null) {
  return {
    id: "c1",
    object: "chat.completion.chunk",
    created: 0,
    model: "m",
    choices: [{ index: 0, finish_reason: finish, delta: text === null ? {} : { content: text } }],
  };
}

async function* chunks(...items: Array<ReturnType<typeof chunk> | Error>) {
  for (const item of items) {
    if (item instanceof Error) throw item;
    yield item;
  }
}

async function collect(iterable: AsyncIterable<string>): Promise<string[]> {
  const parts: string[] = [];
  for await (const part of iterable) parts.push(part);
  return parts;
}

const CHAT = [
  { role: "system" as const, content: "system-secret" },
  { role: "user" as const, content: "user-secret" },
];

describe("streamChat (plan 32 §4.3)", () => {
  it("streams with the provider's own output parameters and yields the text chunks", async () => {
    create.mockResolvedValueOnce(chunks(chunk("Hel"), chunk(""), chunk(null), chunk("lo", "stop")));
    const controller = new AbortController();

    const stream = await provider().streamChat(CHAT, {
      maxOutputTokens: 1200,
      signal: controller.signal,
    });

    expect(await collect(stream)).toEqual(["Hel", "lo"]);
    expect(lastBody()).toMatchObject({
      model: "test-model",
      stream: true,
      messages: CHAT,
      max_tokens: 1200,
      temperature: 0.4,
      reasoning_effort: "low",
    });
    expect(lastBody()).not.toHaveProperty("response_format");
    expect(create.mock.calls.at(-1)?.[1]).toEqual({
      timeout: ASSISTANT_REQUEST_TIMEOUT_MS,
      signal: controller.signal,
    });
    expect(ASSISTANT_REQUEST_TIMEOUT_MS).toBe(60_000);
  });

  it("rate limit, connection failure and timeout reject before any text, as 503", async () => {
    const failures = [
      new RateLimitError(429, undefined, "quota", new Headers()),
      new APIConnectionError({ message: "socket hang up" }),
      new APIConnectionTimeoutError(),
    ];
    for (const failure of failures) {
      create.mockReset();
      create.mockRejectedValueOnce(failure);
      await expect(provider().streamChat(CHAT, { maxOutputTokens: 100 })).rejects.toMatchObject({
        code: "AI_UNAVAILABLE",
        status: 503,
      });
      expect(create).toHaveBeenCalledTimes(1);
    }
  });

  it("retries a fast 5xx once; a second 5xx is 503", async () => {
    AI_SERVER_ERROR_RETRY.delayMs = 0;
    create
      .mockRejectedValueOnce(new InternalServerError(503, undefined, "overloaded", new Headers()))
      .mockResolvedValueOnce(chunks(chunk("ok", "stop")));
    expect(await collect(await provider().streamChat(CHAT, { maxOutputTokens: 100 }))).toEqual([
      "ok",
    ]);
    expect(create).toHaveBeenCalledTimes(2);

    create.mockReset();
    create.mockRejectedValue(new InternalServerError(503, undefined, "overloaded", new Headers()));
    await expect(provider().streamChat(CHAT, { maxOutputTokens: 100 })).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
    });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("other errors (bad key) propagate unchanged", async () => {
    create.mockRejectedValueOnce(new AuthenticationError(401, undefined, "bad key", new Headers()));
    await expect(provider().streamChat(CHAT, { maxOutputTokens: 100 })).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });

  it("a stream that breaks midway throws 503 after the chunks already delivered", async () => {
    create.mockResolvedValueOnce(chunks(chunk("a"), chunk("b"), new Error("connection reset")));
    const seen: string[] = [];
    const run = async () => {
      for await (const part of await provider().streamChat(CHAT, { maxOutputTokens: 100 })) {
        seen.push(part);
      }
    };
    await expect(run()).rejects.toMatchObject({ code: "AI_UNAVAILABLE", status: 503 });
    expect(seen).toEqual(["a", "b"]);
  });

  it("stops quietly when the caller aborts", async () => {
    const controller = new AbortController();
    async function* aborted() {
      yield chunk("partial");
      controller.abort();
      throw new Error("The operation was aborted.");
    }
    create.mockResolvedValueOnce(aborted());

    const stream = await provider().streamChat(CHAT, {
      maxOutputTokens: 100,
      signal: controller.signal,
    });

    expect(await collect(stream)).toEqual(["partial"]);
  });

  it("stops at a content filter", async () => {
    create.mockResolvedValueOnce(
      chunks(chunk("fine"), chunk("", "content_filter"), chunk("never")),
    );
    expect(await collect(await provider().streamChat(CHAT, { maxOutputTokens: 100 }))).toEqual([
      "fine",
    ]);
  });

  it("logs metadata only, never the conversation or the reply", async () => {
    create.mockResolvedValueOnce(chunks(chunk("reply-secret", "stop")));
    await collect(await provider().streamChat(CHAT, { maxOutputTokens: 100 }));

    const lines = logs.flatMap((spy) => spy.mock.calls.map((call) => String(call[0])));
    const stream = lines.map((line) => JSON.parse(line)).find((log) => log.event === "ai_stream");
    expect(stream).toEqual({
      level: "info",
      event: "ai_stream",
      provider: "gemini",
      model: "test-model",
      servedModel: "m",
      attempts: 1,
      durationMs: expect.any(Number),
      finishReason: "stop",
      characters: "reply-secret".length,
    });
    for (const line of lines) {
      expect(line).not.toContain("system-secret");
      expect(line).not.toContain("user-secret");
      expect(line).not.toContain("reply-secret");
    }
  });
});

describe("OpenRouter fallback models and headers (Wave E, plan 34 §4.4)", () => {
  function openRouter(fallbackModels?: string[]) {
    return createOpenAiCompatibleProvider({
      provider: "openrouter",
      apiKey: "k",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "openai/gpt-6-luna",
      fallbackModels,
      appUrl: "https://www.tripshare.tech",
    });
  }

  it("sends models = [AI_MODEL, ...fallbacks] in generateJson and streamChat, with headers", async () => {
    create.mockResolvedValueOnce({ ...completion("{}"), model: "google/gemini-3.5-flash-lite" });
    const json = openRouter(["google/gemini-3.5-flash-lite"]);
    await json.generateJson("s", "{}", SCHEMA);
    expect(constructed[0]).toEqual({
      apiKey: "k",
      baseURL: "https://openrouter.ai/api/v1",
      maxRetries: 0,
      defaultHeaders: { "HTTP-Referer": "https://www.tripshare.tech", "X-Title": "TripShare" },
    });
    expect(create.mock.calls[0][0]).toMatchObject({
      model: "openai/gpt-6-luna",
      models: ["openai/gpt-6-luna", "google/gemini-3.5-flash-lite"],
      reasoning: { effort: "low" },
      provider: { require_parameters: true },
      response_format: { type: "json_schema", json_schema: { strict: true } },
    });

    create.mockResolvedValueOnce(chunks({ ...chunk("hi", "stop"), model: "openai/gpt-6-luna" }));
    await collect(await json.streamChat(CHAT, { maxOutputTokens: 100 }));
    expect(create.mock.calls[1][0]).toMatchObject({
      stream: true,
      models: ["openai/gpt-6-luna", "google/gemini-3.5-flash-lite"],
    });

    const lines = logs.flatMap((spy) => spy.mock.calls.map((call) => JSON.parse(String(call[0]))));
    expect(lines.find((line) => line.event === "ai_completion")).toMatchObject({
      model: "openai/gpt-6-luna",
      servedModel: "google/gemini-3.5-flash-lite",
    });
    expect(lines.find((line) => line.event === "ai_stream")).toMatchObject({
      servedModel: "openai/gpt-6-luna",
    });
  });

  it("sends no models list without fallbacks, and never for other providers", async () => {
    create.mockResolvedValue(completion("{}"));
    await openRouter().generateJson("s", "{}", SCHEMA);
    expect(create.mock.calls[0][0]).not.toHaveProperty("models");

    await createOpenAiCompatibleProvider({
      provider: "gemini",
      apiKey: "k",
      baseUrl: "https://g.example/v1",
      model: "gemini-3.5-flash-lite",
      fallbackModels: ["x/y"],
    }).generateJson("s", "{}", SCHEMA);
    expect(create.mock.calls[1][0]).not.toHaveProperty("models");
    expect(constructed[1]).not.toHaveProperty("defaultHeaders");
  });

  it("resolveAiProviderConfig keeps AI_FALLBACK_MODELS for every provider", () => {
    expect(
      resolveAiProviderConfig({
        AI_API_KEY: "k",
        AI_PROVIDER: "openrouter",
        AI_FALLBACK_MODELS: ["google/gemini-3.5-flash-lite"],
      }),
    ).toEqual({
      provider: "openrouter",
      apiKey: "k",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "openai/gpt-6-luna",
      fallbackModels: ["google/gemini-3.5-flash-lite"],
    });
    expect(
      resolveAiProviderConfig({
        AI_API_KEY: "k",
        AI_PROVIDER: "gemini",
        AI_FALLBACK_MODELS: ["x/y"],
      }),
    ).toMatchObject({ provider: "gemini", fallbackModels: ["x/y"] });
    expect(resolveAiProviderConfig({ AI_API_KEY: "k", AI_PROVIDER: "gemini" })).not.toHaveProperty(
      "fallbackModels",
    );
  });

  it("maps 402 (no credit) to 503 AI_UNAVAILABLE without a retry", async () => {
    create.mockRejectedValueOnce(
      APIError.generate(
        402,
        { error: { message: "Insufficient credits" } },
        undefined,
        new Headers(),
      ),
    );
    await expect(openRouter().generateJson("s", "{}", SCHEMA)).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
      status: 503,
    });
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe("model fallback for direct providers (Wave E, free Gemini, 2026-11-07)", () => {
  const overloaded = () => new InternalServerError(503, undefined, "overloaded", new Headers());

  function gemini(fallbackModels: string[] = ["gemini-3.1-flash-lite"]) {
    return createOpenAiCompatibleProvider({
      provider: "gemini",
      apiKey: "k",
      baseUrl: "https://g.example/v1",
      model: "gemini-3.5-flash-lite",
      fallbackModels,
    });
  }

  function warnings() {
    return logs
      .flatMap((spy) => spy.mock.calls.map((call) => JSON.parse(String(call[0]))))
      .filter((line) => line.event === "ai_provider_unavailable");
  }

  beforeEach(() => {
    AI_SERVER_ERROR_RETRY.delayMs = 0;
  });

  it("calls the next model at once when the first is overloaded (503) or out of quota (429)", async () => {
    for (const failure of [
      overloaded(),
      new RateLimitError(429, undefined, "quota", new Headers()),
    ]) {
      create.mockReset();
      create.mockRejectedValueOnce(failure).mockResolvedValueOnce({
        ...completion('{"ok":true}'),
        model: "gemini-3.1-flash-lite",
      });
      await expect(gemini().generateJson("s", "{}", SCHEMA)).resolves.toEqual({ ok: true });
      expect(create.mock.calls.map(([body]) => body.model)).toEqual([
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
      ]);
      // Same request otherwise, and no OpenRouter field.
      expect(create.mock.calls[1][0]).toMatchObject({ response_format: { type: "json_schema" } });
      expect(create.mock.calls[1][0]).not.toHaveProperty("models");
    }
    expect(warnings().at(-1)).toMatchObject({
      model: "gemini-3.5-flash-lite",
      status: 429,
      retrying: true,
      nextModel: "gemini-3.1-flash-lite",
    });
    const lines = logs.flatMap((spy) => spy.mock.calls.map((call) => JSON.parse(String(call[0]))));
    expect(lines.filter((line) => line.event === "ai_completion").at(-1)).toMatchObject({
      model: "gemini-3.5-flash-lite",
      servedModel: "gemini-3.1-flash-lite",
      attempts: 2,
    });
  });

  it("gives up after the last model's single retry: three calls, then 503 AI_UNAVAILABLE", async () => {
    create.mockRejectedValue(overloaded());
    await expect(gemini().generateJson("s", "{}", SCHEMA)).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
      status: 503,
    });
    expect(create.mock.calls.map(([body]) => body.model)).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-3.1-flash-lite",
    ]);
  });

  it("does not try the next model after a slow failure, so a draft stays inside maxDuration", async () => {
    AI_SERVER_ERROR_RETRY.maxFailedAfterMs = -1; // every failure counts as slow
    create.mockRejectedValue(overloaded());
    await expect(gemini().generateJson("s", "{}", SCHEMA)).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(warnings().at(-1)).toMatchObject({ retrying: false });
    expect(warnings().at(-1)).not.toHaveProperty("nextModel");
  });

  it("does not fall back on a request error (400) and keeps the old single retry without fallbacks", async () => {
    create.mockRejectedValueOnce(new BadRequestError(400, undefined, "bad request", new Headers()));
    await expect(gemini().generateJson("s", "{}", SCHEMA)).rejects.toBeInstanceOf(BadRequestError);
    expect(create).toHaveBeenCalledTimes(1);

    create.mockReset();
    create.mockRejectedValue(overloaded());
    await expect(gemini([]).generateJson("s", "{}", SCHEMA)).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
    });
    expect(create.mock.calls.map(([body]) => body.model)).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash-lite",
    ]);
  });

  it("streamChat falls back the same way and logs the served model", async () => {
    create
      .mockRejectedValueOnce(overloaded())
      .mockResolvedValueOnce(chunks({ ...chunk("hi", "stop"), model: "gemini-3.1-flash-lite" }));
    expect(await collect(await gemini().streamChat(CHAT, { maxOutputTokens: 100 }))).toEqual([
      "hi",
    ]);
    expect(create.mock.calls.map(([body]) => body.model)).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ]);
    const lines = logs.flatMap((spy) => spy.mock.calls.map((call) => JSON.parse(String(call[0]))));
    expect(lines.find((line) => line.event === "ai_stream")).toMatchObject({
      servedModel: "gemini-3.1-flash-lite",
      attempts: 2,
    });
  });

  it("OpenRouter keeps one call: its own models list does the fallback", async () => {
    create.mockRejectedValue(overloaded());
    const openRouter = createOpenAiCompatibleProvider({
      provider: "openrouter",
      apiKey: "k",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "google/gemini-3.5-flash-lite",
      fallbackModels: ["openai/gpt-6-luna"],
    });
    await expect(openRouter.generateJson("s", "{}", SCHEMA)).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
    });
    // One call plus the existing single retry, both with the full models list.
    expect(create).toHaveBeenCalledTimes(2);
    for (const [body] of create.mock.calls) {
      expect(body).toMatchObject({
        model: "google/gemini-3.5-flash-lite",
        models: ["google/gemini-3.5-flash-lite", "openai/gpt-6-luna"],
      });
    }
  });
});
