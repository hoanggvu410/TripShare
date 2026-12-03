import * as Sentry from "@sentry/nextjs";

import { sentryOptions } from "@/shared/observability/sentry-options";

/**
 * Runs once per server instance (Next.js instrumentation). M9-B1: warn loudly when a
 * production server starts without the configuration that realtime planning needs, instead
 * of failing only when a user opens the Plan tab.
 */
/** Khởi tạo theo dõi lỗi và kiểm tra cấu hình khi server chạy. */
export function register() {
  // M9-B3: server and edge error reporting; disabled unless the DSN is set in production.
  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    const options = sentryOptions(process.env.NEXT_PUBLIC_SENTRY_DSN);
    // Skip init entirely when reporting is off, so dev, tests and CI run without the SDK's hooks.
    if (options.enabled) Sentry.init(options);
  }
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const missing = ["LIVEBLOCKS_SECRET_KEY", "LIVEBLOCKS_WEBHOOK_SECRET"].filter(
    (name) => !process.env[name],
  );
  if (missing.length) {
    console.warn(
      JSON.stringify({
        level: "warn",
        event: "missing_server_configuration",
        missing,
        effect: "Realtime Plan editing or its recovery webhook will return 503.",
      }),
    );
  }
}

// Errors thrown while rendering pages or running route handlers that nothing else caught.
export const onRequestError = Sentry.captureRequestError;
