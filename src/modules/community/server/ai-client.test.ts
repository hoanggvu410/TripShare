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

let logs: Array<{ mock: { calls: unknown[][] } }>;

beforeEach(() => {
  constructed.length = 0;
  create.mockReset();
  setAiEnvironment({});
  logs = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => undefined),
  );
});

afterEach(() => {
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

  it("with AI_API_KEY: enabled, gemini by default with the SDK retrying once", async () => {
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

      expect(constructed).toEqual([{ apiKey: "k", baseURL: row.baseURL, maxRetries: 0 }]);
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

  it("rate limit, connection failure, timeout and status >= 500 are 503 AI_UNAVAILABLE", async () => {
    const failures = [
      new RateLimitError(429, undefined, "quota", new Headers()),
      new APIConnectionError({ message: "socket hang up" }),
      new APIConnectionTimeoutError(),
      new InternalServerError(500, undefined, "boom", new Headers()),
      new APIError(503, undefined, "overloaded", new Headers()),
    ];
    for (const failure of failures) {
      create.mockRejectedValueOnce(failure);
      await expect(provider().generateJson("s", "u", SCHEMA)).rejects.toMatchObject({
        code: "AI_UNAVAILABLE",
        status: 503,
      });
    }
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
    create.mockResolvedValueOnce(completion('{"secret":"reply-text"}'));
    create.mockRejectedValueOnce(new RateLimitError(429, undefined, "quota", new Headers()));
    await provider().generateJson("system-secret", "user-secret-note", SCHEMA);
    await provider()
      .generateJson("system-secret", "user-secret-note", SCHEMA)
      .catch(() => undefined);

    const lines = logs.flatMap((spy) => spy.mock.calls.map((call) => String(call[0])));
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0])).toEqual({
      level: "info",
      event: "ai_completion",
      provider: "gemini",
      model: "test-model",
      durationMs: expect.any(Number),
      finishReason: "stop",
      promptTokens: 120,
      completionTokens: 340,
    });
    expect(JSON.parse(lines[1])).toMatchObject({
      level: "warn",
      event: "ai_provider_unavailable",
      error: "Error",
      status: 429,
    });
    for (const line of lines) {
      for (const secret of ["system-secret", "user-secret-note", "reply-text", "test-key"]) {
        expect(line).not.toContain(secret);
      }
    }
  });
});
