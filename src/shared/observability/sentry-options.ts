/**
 * Shared Sentry settings for the browser, Node and Edge runtimes (M9-B3).
 *
 * Errors only (no tracing, no replay). Nothing user-provided leaves the app: request bodies,
 * headers, cookies and query strings are dropped, because verify-email and reset-password
 * links carry one-time tokens in the query string.
 */

interface ScrubbableEvent {
  request?: {
    url?: string;
    query_string?: unknown;
    cookies?: unknown;
    headers?: unknown;
    data?: unknown;
  };
  breadcrumbs?: Array<{ data?: Record<string, unknown> }>;
}

const URL_FIELDS = ["url", "from", "to"] as const;

/** Bỏ phần tham số khỏi URL. */
export function stripQuery(url: string): string {
  return url.replace(/[?#].*$/, "");
}

/** Xóa dữ liệu riêng tư trước khi gửi lỗi lên Sentry. */
export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  if (event.request) {
    delete event.request.query_string;
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.data;
    if (event.request.url) event.request.url = stripQuery(event.request.url);
  }
  for (const breadcrumb of event.breadcrumbs ?? []) {
    if (!breadcrumb.data) continue;
    for (const field of URL_FIELDS) {
      const value = breadcrumb.data[field];
      if (typeof value === "string") breadcrumb.data[field] = stripQuery(value);
    }
  }
  return event;
}

/** Cấu hình Sentry. */
export function sentryOptions(dsn: string | undefined) {
  const value = dsn?.trim();
  return {
    dsn: value || undefined,
    // Only production reports; local runs, tests and CI never send events.
    enabled: Boolean(value) && process.env.NODE_ENV === "production",
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
  };
}
