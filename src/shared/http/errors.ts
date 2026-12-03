import { ZodError } from "zod";

// 502: an upstream answered but its result was unusable (AI-01 `AI_DRAFT_FAILED`).
export type HttpErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 500 | 502 | 503;

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
  };
}

export interface SerializedHttpError {
  status: HttpErrorStatus;
  body: ErrorEnvelope;
}

interface AppErrorOptions {
  code: string;
  message: string;
  status: Exclude<HttpErrorStatus, 500>;
  /** Sent as the `Retry-After` header (seconds), e.g. for 429 RATE_LIMITED. */
  retryAfterSeconds?: number;
}

export class AppError extends Error {
  readonly code: string;
  readonly status: Exclude<HttpErrorStatus, 500>;
  readonly retryAfterSeconds?: number;

  constructor({ code, message, status, retryAfterSeconds }: AppErrorOptions) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Đổi lỗi thành mã trạng thái và nội dung trả về. */
export function serializeHttpError(error: unknown): SerializedHttpError {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.message,
        },
      },
    };
  }

  if (error instanceof ZodError) {
    return {
      status: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
        },
      },
    };
  }

  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
      },
    },
  };
}
