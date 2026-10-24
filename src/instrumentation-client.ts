import * as Sentry from "@sentry/nextjs";

import { publicEnvironment } from "@/shared/env/public";
import { sentryOptions } from "@/shared/observability/sentry-options";

// Browser error reporting (M9-B3). Disabled unless NEXT_PUBLIC_SENTRY_DSN is set in production.
const options = sentryOptions(publicEnvironment.sentryDsn);
if (options.enabled) Sentry.init(options);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
