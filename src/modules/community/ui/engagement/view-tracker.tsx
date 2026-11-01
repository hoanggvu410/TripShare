"use client";

import * as React from "react";

/** Records one view per page load (plan 31 B-D2); renders nothing. */
export function ViewTracker({ publicPlanId }: { publicPlanId: string }) {
  // React Strict Mode runs effects twice on the same instance; the ref keeps it to one request.
  const sent = React.useRef(false);

  React.useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    fetch(`/api/v1/public-plans/${encodeURIComponent(publicPlanId)}/views`, {
      method: "POST",
      keepalive: true,
    }).catch(() => undefined);
  }, [publicPlanId]);

  return null;
}
