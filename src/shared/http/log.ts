import { captureException } from "@sentry/nextjs";

const MAX_STACK_LINES = 12;

/**
 * One structured line for an unexpected server error (M9-B1). It carries the error's own name,
 * message and a short stack only: never request bodies, headers, cookies, tokens or user input.
 */
/** Ghi log lỗi ngoài dự kiến. */
export function logUnexpectedError(error: unknown, context?: { route?: string }): void {
  const details =
    error instanceof Error
      ? {
          name: error.name,
          message: error.message,
          stack: error.stack?.split("\n").slice(0, MAX_STACK_LINES).join("\n"),
        }
      : { name: typeof error, message: String(error) };
  console.error(
    JSON.stringify({
      level: "error",
      event: "unexpected_server_error",
      ...(context?.route ? { route: context.route } : {}),
      ...details,
    }),
  );
  // Route handlers turn these into 500 responses, so Sentry would not see them otherwise.
  captureException(error, context?.route ? { tags: { route: context.route } } : undefined);
}
