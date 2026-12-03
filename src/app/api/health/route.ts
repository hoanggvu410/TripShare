import { NextResponse } from "next/server";

/**
 * Liveness check for uptime monitors (docs/10 §13, M9-B1). No database call and no
 * configuration details, so it cannot leak secrets or overload a sleeping database.
 */
/** API GET /api/health: kiểm tra ứng dụng còn sống. */
export function GET() {
  return NextResponse.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
}
