/**
 * Runs once per server instance (Next.js instrumentation). M9-B1: warn loudly when a
 * production server starts without the configuration that realtime planning needs, instead
 * of failing only when a user opens the Plan tab.
 */
export function register() {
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
