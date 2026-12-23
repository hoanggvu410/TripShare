import "server-only";

import {
  foreignCurrencyDigits,
  normalizeRate,
  type ExchangeRateDto,
} from "@/modules/expenses/domain/foreign-amount";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

// Plan 41 L17: ExchangeRate-API's open endpoint needs no key, updates once a day and asks for a
// link back ("Rates By Exchange Rate API"). One cached response per base currency for 12 hours.
const RATES_URL = "https://open.er-api.com/v6/latest/";
const RATES_REVALIDATE_SECONDS = 12 * 60 * 60;
const UPSTREAM_TIMEOUT_MS = 5_000;

/** Lỗi khi không lấy được tỷ giá: giao diện cho người dùng tự nhập. */
function unavailable(): AppError {
  return new AppError({
    code: "EXCHANGE_RATE_UNAVAILABLE",
    message: "The exchange rate is not available right now. Enter it yourself.",
    status: 503,
  });
}

/** Gọi API tỷ giá cho một loại tiền gốc; lỗi mạng hoặc dữ liệu sai thì trả null. */
async function fetchRates(
  from: string,
): Promise<{ rates: Record<string, unknown>; updatedAt: string | null } | null> {
  try {
    const response = await fetch(`${RATES_URL}${encodeURIComponent(from)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      next: { revalidate: RATES_REVALIDATE_SECONDS },
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      result?: unknown;
      rates?: unknown;
      time_last_update_unix?: unknown;
    };
    if (body.result !== "success" || typeof body.rates !== "object" || body.rates === null)
      return null;
    const seconds = body.time_last_update_unix;
    return {
      rates: body.rates as Record<string, unknown>,
      updatedAt: typeof seconds === "number" ? new Date(seconds * 1_000).toISOString() : null,
    };
  } catch {
    return null;
  }
}

/** Plan 41 L17: tỷ giá một đơn vị `from` sang tiền của chuyến (chỉ thành viên). */
export async function getExchangeRate(
  userId: string,
  tripId: string,
  from: string,
): Promise<ExchangeRateDto> {
  const membership = await prisma.tripMember.findUnique({
    where: { tripId_userId: { tripId, userId } },
    select: { trip: { select: { currency: true } }, user: { select: { status: true } } },
  });
  if (!membership || membership.user.status !== "ACTIVE")
    throw new AppError({
      code: "FORBIDDEN",
      message: "You do not have access to this trip.",
      status: 403,
    });
  const to = membership.trip.currency;
  if (foreignCurrencyDigits(from) === null || from === to)
    throw new AppError({
      code: "VALIDATION_ERROR",
      message: "Use an ISO 4217 currency other than the Trip currency.",
      status: 400,
    });
  const body = await fetchRates(from);
  const rate = normalizeRate(body?.rates[to]);
  if (!body || rate === null) throw unavailable();
  return { from, to, rate, updatedAt: body.updatedAt };
}
