// AI-01 provider layer (plan 29 §6.2). The only file that imports `openai`: every supported
// provider speaks the OpenAI-compatible Chat Completions API, so switching is env-only
// (AI_PROVIDER, AI_MODEL, AI_BASE_URL). Callers depend on `AiProvider`, never on the SDK.
import "server-only";

import OpenAI, { APIConnectionError, APIError, RateLimitError } from "openai";

import type { AiEnvironment, AiProviderName } from "@/shared/env/schema";
import { getAiEnvironment, getAuthEnvironment } from "@/shared/env/server";
import { AppError } from "@/shared/http/errors";

export interface AiJsonSchema {
  /** Sent as `json_schema.name`, e.g. "plan_draft". */
  name: string;
  /** JSON Schema of the expected object, e.g. from `z.toJSONSchema`. */
  schema: Record<string, unknown>;
}

/** Extra inputs for one `generateJson` call. */
export interface AiGenerateOptions {
  /** Images sent with the user message, as `data:image/...;base64,...` URLs (receipt scan). */
  images?: string[];
}

export interface AiProvider {
  /**
   * Returns the reply parsed as JSON, not yet checked with zod. Throws `AiInvalidJsonError` when
   * the reply is empty or not JSON (the caller may ask once more), `AppError` 502
   * `AI_DRAFT_FAILED` when it was cut off or refused, and `AppError` 503 `AI_UNAVAILABLE` when
   * the provider is rate-limited, unreachable or failing. Other errors (e.g. 400/401 from a wrong
   * configuration) propagate unchanged and become a logged 500.
   */
  generateJson(
    system: string,
    userJson: string,
    schema: AiJsonSchema,
    options?: AiGenerateOptions,
  ): Promise<unknown>;
  /**
   * Starts a streamed chat completion (Wave C, plan 32 §4.3). Resolves once the provider accepted
   * the request (HTTP headers received), so 429/5xx/connection failures reject here with AppError
   * 503 AI_UNAVAILABLE, before anything is sent to the browser. The returned iterable yields text
   * chunks; it throws AppError 503 AI_UNAVAILABLE if the stream breaks midway, and stops early
   * when `signal` aborts. Output is limited to `maxOutputTokens`.
   */
  streamChat(
    messages: AiChatMessage[],
    options: { maxOutputTokens: number; signal?: AbortSignal },
  ): Promise<AsyncIterable<string>>;
}

export interface AiChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** The reply could not be read as one JSON object. `issue` is safe to send back to the model. */
export class AiInvalidJsonError extends Error {
  readonly issue: string;

  constructor(issue: string) {
    super("The AI reply was not valid JSON.");
    this.name = "AiInvalidJsonError";
    this.issue = issue;
  }
}

/** Tạo lỗi AI không tạo được bản nháp. */
export function aiDraftFailedError(): AppError {
  return new AppError({
    code: "AI_DRAFT_FAILED",
    message: "The AI could not produce a usable draft. Try again.",
    status: 502,
  });
}

/** Tạo lỗi dịch vụ AI tạm thời không dùng được. */
export function aiUnavailableError(): AppError {
  return new AppError({
    code: "AI_UNAVAILABLE",
    message: "The AI planner is temporarily unavailable. Try again later.",
    status: 503,
  });
}

type CompletionParams = OpenAI.ChatCompletionCreateParamsNonStreaming;
type OutputParams = Pick<
  CompletionParams,
  "max_tokens" | "max_completion_tokens" | "temperature" | "reasoning_effort"
> & {
  /** OpenRouter's own body fields (plan 34 §4.4); other providers never send them. */
  reasoning?: { effort: "none" | "low" | "medium" | "high" };
  provider?: { require_parameters: boolean };
};

export type AiJsonMode = "json_schema" | "json_object";

export interface ProviderOptions {
  /** `null`: no default, AI_BASE_URL is required (the env schema enforces it). */
  defaultBaseUrl: string | null;
  /** `null`: no default, AI_MODEL is required (the env schema enforces it). */
  defaultModel: string | null;
  jsonMode: AiJsonMode;
  /** Output limit, temperature and lowest reasoning level in the provider's own parameter names. */
  requestParams(maxOutputTokens: number): OutputParams;
}

/** Output budget per call (plan §6.2); a 7-day packed draft must fit (checked in E1). */
export const AI_MAX_OUTPUT_TOKENS = 8_000;
/** Per call; two calls plus Photon stay inside the route's `maxDuration` (300 s). */
export const AI_REQUEST_TIMEOUT_MS = 90_000;
/** Wave C (plan 32 §4.3): one streamed chat call; the route's `maxDuration` is 120 s. */
export const ASSISTANT_REQUEST_TIMEOUT_MS = 60_000;
/**
 * No SDK retries: with one, a call could take 2 × 90 s and the service's JSON retry doubles that
 * (360 s > maxDuration 300 s); a retried 429 also spends free-tier RPM. 429/5xx/timeouts answer
 * 503 AI_UNAVAILABLE at once and the user can try again.
 */
export const AI_SDK_MAX_RETRIES = 0;
/**
 * Our own single retry for a provider server error (status >= 500; plan 29 §10, E1 run 2:
 * Gemini 503s came back within 1.5–5.3 s), `delayMs` after the failure. Timeouts, 429 and
 * connection errors are not retried. Only a failure that came back within `maxFailedAfterMs`
 * is retried, so a slow 5xx (e.g. a gateway timeout near 90 s) cannot push two calls plus the
 * JSON retry past maxDuration. Tests set `delayMs` to 0.
 */
export const AI_SERVER_ERROR_RETRY = { delayMs: 2_000, maxFailedAfterMs: 10_000 };
const AI_TEMPERATURE = 0.4;

/**
 * One row per AI_PROVIDER (plan §6.2 table, checked against the providers' pages 2026-10-25).
 * `gemini` was confirmed by a real call in O1; the other rows are confirmed in E1.
 */
export const PROVIDER_OPTIONS: Record<AiProviderName, ProviderOptions> = {
  gemini: {
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
    defaultModel: "gemini-3.5-flash-lite",
    jsonMode: "json_schema",
    // Gemini 3 cannot turn thinking off; "low" is accepted (O1 real call, HTTP 200).
    requestParams: (maxOutputTokens) => ({
      max_tokens: maxOutputTokens,
      temperature: AI_TEMPERATURE,
      reasoning_effort: "low",
    }),
  },
  openai: {
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-5.4-nano",
    jsonMode: "json_schema",
    // Reasoning models: `max_completion_tokens`, no `temperature`; "none" is the lowest level of
    // the GPT-5.1+ family (to confirm for gpt-5.4-nano in E1).
    requestParams: (maxOutputTokens) => ({
      max_completion_tokens: maxOutputTokens,
      reasoning_effort: "none",
    }),
  },
  deepseek: {
    defaultBaseUrl: "https://api.deepseek.com",
    defaultModel: "deepseek-flash",
    // `response_format` accepts only text/json_object; the prompt must contain the word "json".
    jsonMode: "json_object",
    requestParams: (maxOutputTokens) => ({
      max_tokens: maxOutputTokens,
      temperature: AI_TEMPERATURE,
      reasoning_effort: "none",
    }),
  },
  groq: {
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "openai/gpt-oss-20b",
    jsonMode: "json_schema",
    requestParams: (maxOutputTokens) => ({
      max_tokens: maxOutputTokens,
      temperature: AI_TEMPERATURE,
      reasoning_effort: "low",
    }),
  },
  // Wave E (plan 34 §4.4). The fallback `models` list and headers are added in WE-B2.
  openrouter: {
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-6-luna",
    jsonMode: "json_schema",
    requestParams: (maxOutputTokens) => ({
      max_tokens: maxOutputTokens,
      // No temperature: gpt-6-luna's endpoints do not accept it, and with require_parameters
      // OpenRouter then skips the model (404 "No endpoints found"; E1 2026-11-07).
      // "none" is refused with 400 "Reasoning is mandatory" (plan 34 E-D10).
      reasoning: { effort: "low" },
      provider: { require_parameters: true },
    }),
  },
  custom: {
    defaultBaseUrl: null,
    defaultModel: null,
    jsonMode: "json_object",
    requestParams: (maxOutputTokens) => ({
      max_tokens: maxOutputTokens,
      temperature: AI_TEMPERATURE,
    }),
  },
};

export interface AiProviderConfig {
  provider: AiProviderName;
  apiKey: string;
  baseUrl: string;
  model: string;
  /**
   * Tried in order when `model` is unavailable (plan 34 E-D5, revised 2026-11-07). OpenRouter
   * walks the list itself (`models` body field); every other provider is called again with the
   * next model by `withModelFallback`.
   */
  fallbackModels?: string[];
  /** OpenRouter only: sent as HTTP-Referer to identify the app. */
  appUrl?: string;
}

/** OpenRouter's app identification headers (plan 34 §4.4). */
export const OPENROUTER_APP_TITLE = "TripShare";

/** `null` without AI_API_KEY (feature disabled); otherwise the row defaults plus overrides. */
/** Đọc cấu hình nhà cung cấp AI từ biến môi trường. */
export function resolveAiProviderConfig(environment: AiEnvironment): AiProviderConfig | null {
  if (!environment.AI_API_KEY) return null;
  const options = PROVIDER_OPTIONS[environment.AI_PROVIDER];
  const baseUrl = environment.AI_BASE_URL ?? options.defaultBaseUrl;
  const model = environment.AI_MODEL ?? options.defaultModel;
  // Unreachable through the env schema, which requires both for the row without defaults.
  if (!baseUrl || !model) throw new Error("AI provider configuration is incomplete.");
  const config: AiProviderConfig = {
    provider: environment.AI_PROVIDER,
    apiKey: environment.AI_API_KEY,
    baseUrl,
    model,
  };
  if (environment.AI_FALLBACK_MODELS?.length)
    config.fallbackModels = environment.AI_FALLBACK_MODELS;
  return config;
}

/** OpenRouter body field: the model list it walks through when one fails (plan 34 E-D5). */
/** Tạo danh sách model dự phòng cho OpenRouter. */
function modelList(config: AiProviderConfig): { models?: string[] } {
  return config.provider === "openrouter" && config.fallbackModels?.length
    ? { models: [config.model, ...config.fallbackModels] }
    : {};
}

/** A 5xx answer from the provider; connection errors (status undefined) and 429 are not. */
/** Kiểm tra lỗi 5xx từ phía nhà cung cấp AI. */
function isServerError(error: unknown): boolean {
  return (
    error instanceof APIError &&
    !(error instanceof APIConnectionError) &&
    typeof error.status === "number" &&
    error.status >= 500
  );
}

/** Kiểm tra lỗi có phải do dịch vụ AI không phục vụ được. */
function isProviderUnavailable(error: unknown): boolean {
  // APIConnectionError includes APIConnectionTimeoutError.
  if (error instanceof RateLimitError || error instanceof APIConnectionError) return true;
  if (!(error instanceof APIError) || typeof error.status !== "number") return false;
  // 402: out of OpenRouter credit (plan 34 §5); not retried, the user sees 503 AI_UNAVAILABLE.
  return error.status >= 500 || error.status === 402;
}

/** Accepts a reply wrapped in one Markdown code fence, which some models add despite the rule. */
/** Bỏ khung markdown bao quanh câu trả lời JSON. */
function stripCodeFence(content: string): string {
  const fenced = content.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : content;
}

/** Ghi log thông tin gọi AI, không chứa nội dung. */
function logLine(level: "info" | "warn", fields: Record<string, unknown>): void {
  // Metadata only: never prompts, replies or anything the user typed.
  console[level](JSON.stringify({ level, ...fields }));
}

/** Tạo client gọi AI theo chuẩn OpenAI. */
export function createOpenAiCompatibleProvider(config: AiProviderConfig): AiProvider {
  const options = PROVIDER_OPTIONS[config.provider];
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseUrl,
    maxRetries: AI_SDK_MAX_RETRIES,
    ...(config.provider === "openrouter"
      ? {
          defaultHeaders: {
            ...(config.appUrl ? { "HTTP-Referer": config.appUrl } : {}),
            "X-Title": OPENROUTER_APP_TITLE,
          },
        }
      : {}),
  });

  // OpenRouter falls back inside one request; other providers get one call per model here.
  const chain =
    config.provider === "openrouter"
      ? [config.model]
      : [config.model, ...(config.fallbackModels ?? [])];

  /**
   * Calls `call(model)` for the first model, then the next one when a model is unavailable
   * (429, 402, 5xx, connection error) and failed fast (≤ `AI_SERVER_ERROR_RETRY.maxFailedAfterMs`),
   * so two models cannot push a draft past maxDuration. The last model keeps the single retry on
   * a fast 5xx. Anything else, or the last failure, throws 503 AI_UNAVAILABLE. An aborted call
   * (the user pressed Stop) is rethrown as is.
   */
  /** Gọi model chính, lỗi thì chuyển sang model dự phòng. */
  async function withModelFallback<T>(
    call: (model: string) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<{ result: T; model: string; attempts: number }> {
    let attempts = 0;
    let index = 0;
    let triesOnModel = 0;
    for (;;) {
      const model = chain[index];
      attempts += 1;
      triesOnModel += 1;
      const attemptStartedAt = Date.now();
      try {
        return { result: await call(model), model, attempts };
      } catch (error) {
        if (signal?.aborted || !isProviderUnavailable(error)) throw error;
        const failedAfterMs = Date.now() - attemptStartedAt;
        const fast = failedAfterMs <= AI_SERVER_ERROR_RETRY.maxFailedAfterMs;
        const hasNext = index < chain.length - 1;
        const fallback = hasNext && fast;
        const retrying =
          fallback || (!hasNext && triesOnModel === 1 && isServerError(error) && fast);
        logLine("warn", {
          event: "ai_provider_unavailable",
          provider: config.provider,
          model,
          attempt: attempts,
          durationMs: failedAfterMs,
          error: error instanceof Error ? error.name : typeof error,
          status: error instanceof APIError ? (error.status ?? null) : null,
          retrying,
          ...(fallback ? { nextModel: chain[index + 1] } : {}),
        });
        if (!retrying) throw aiUnavailableError();
        if (fallback) {
          index += 1;
          triesOnModel = 0;
        } else {
          await new Promise((resolve) => setTimeout(resolve, AI_SERVER_ERROR_RETRY.delayMs));
        }
      }
    }
  }

  return {
    async generateJson(system, userJson, schema, generateOptions) {
      const startedAt = Date.now();
      const images = generateOptions?.images ?? [];
      const userContent: OpenAI.ChatCompletionUserMessageParam["content"] =
        images.length === 0
          ? userJson
          : [
              { type: "text", text: userJson },
              ...images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
            ];
      const body: CompletionParams = {
        model: config.model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: userContent },
        ],
        response_format:
          options.jsonMode === "json_schema"
            ? {
                type: "json_schema",
                json_schema: { name: schema.name, schema: schema.schema, strict: true },
              }
            : { type: "json_object" },
        ...options.requestParams(AI_MAX_OUTPUT_TOKENS),
        ...modelList(config),
      };

      const {
        result: completion,
        model: usedModel,
        attempts,
      } = await withModelFallback((model) =>
        client.chat.completions.create({ ...body, model }, { timeout: AI_REQUEST_TIMEOUT_MS }),
      );

      const choice = completion.choices[0];
      logLine("info", {
        event: "ai_completion",
        provider: config.provider,
        model: config.model,
        // Differs from `model` when a fallback model answered.
        servedModel: completion.model ?? usedModel,
        attempts,
        durationMs: Date.now() - startedAt,
        finishReason: choice?.finish_reason ?? null,
        promptTokens: completion.usage?.prompt_tokens ?? null,
        completionTokens: completion.usage?.completion_tokens ?? null,
      });

      // Cut off by the output limit: asking again would be cut off the same way.
      if (choice?.finish_reason === "length") throw aiDraftFailedError();
      if (choice?.message.refusal || choice?.finish_reason === "content_filter") {
        throw aiDraftFailedError();
      }

      const content = choice?.message.content?.trim();
      if (!content) throw new AiInvalidJsonError("(root): the reply was empty.");
      try {
        return JSON.parse(stripCodeFence(content)) as unknown;
      } catch {
        throw new AiInvalidJsonError("(root): the reply was not one valid JSON object.");
      }
    },

    async streamChat(messages, { maxOutputTokens, signal }) {
      const startedAt = Date.now();
      const body: OpenAI.ChatCompletionCreateParamsStreaming = {
        model: config.model,
        messages,
        stream: true,
        ...options.requestParams(maxOutputTokens),
        ...modelList(config),
      };

      const {
        result: stream,
        model: usedModel,
        attempts,
      } = await withModelFallback(
        (model) =>
          client.chat.completions.create(
            { ...body, model },
            { timeout: ASSISTANT_REQUEST_TIMEOUT_MS, signal },
          ),
        signal,
      );

      return (async function* () {
        let finishReason: string | null = null;
        let characters = 0;
        let servedModel: string | null = null;
        try {
          for await (const chunk of stream) {
            servedModel ??= chunk.model ?? usedModel;
            const choice = chunk.choices[0];
            const text = choice?.delta?.content;
            if (text) {
              characters += text.length;
              yield text;
            }
            if (choice?.finish_reason) finishReason = choice.finish_reason;
            if (finishReason === "content_filter") break;
          }
        } catch (error) {
          if (signal?.aborted) return;
          logLine("warn", {
            event: "ai_stream_broken",
            provider: config.provider,
            model: config.model,
            error: error instanceof Error ? error.name : typeof error,
          });
          throw aiUnavailableError();
        } finally {
          // Metadata only: never the conversation or the reply.
          logLine("info", {
            event: "ai_stream",
            provider: config.provider,
            model: config.model,
            servedModel,
            attempts,
            durationMs: Date.now() - startedAt,
            finishReason,
            characters,
          });
        }
      })();
    },
  };
}

/** APP_URL for OpenRouter's HTTP-Referer; the header is optional, so a broken auth env omits it. */
/** Lấy địa chỉ ứng dụng nếu cấu hình hợp lệ. */
function appUrlOrNull(): string | null {
  try {
    return getAuthEnvironment().APP_URL;
  } catch {
    return null;
  }
}

/** Provider from AI_* variables; `AppError` 503 `AI_UNAVAILABLE` when AI_API_KEY is missing. */
/** Lấy nhà cung cấp AI đang được cấu hình. */
export function getAiProvider(): AiProvider {
  const config = resolveAiProviderConfig(getAiEnvironment());
  if (!config) throw aiUnavailableError();
  if (config.provider === "openrouter") config.appUrl = appUrlOrNull() ?? undefined;
  return createOpenAiCompatibleProvider(config);
}
