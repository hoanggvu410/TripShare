import { ZodError } from "zod";

export type HttpErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 422 | 500 | 503;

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
}

export class AppError extends Error {
  readonly code: string;
  readonly status: Exclude<HttpErrorStatus, 500>;

  constructor({ code, message, status }: AppErrorOptions) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
  }
}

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
