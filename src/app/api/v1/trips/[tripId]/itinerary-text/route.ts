import { requireApiUser } from "@/modules/identity/session";
import { getItineraryText } from "@/modules/planning/server";
import { planningMessages } from "@/modules/planning/ui/messages";
import { getAuthEnvironment } from "@/shared/env/server";
import { formatCalendarDate } from "@/shared/format/date";
import { toLocale } from "@/shared/i18n/locales";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/itinerary-text?lang=vi: lịch trình dạng chữ để chia sẻ. */
export async function GET(request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    const locale = toLocale(new URL(request.url).searchParams.get("lang") ?? "en");
    const messages = planningMessages[locale];
    const appUrl = getAuthEnvironment().APP_URL.replace(/\/+$/, "");
    const body = await getItineraryText(user.id, tripId, {
      url: `${appUrl}/trips/${encodeURIComponent(tripId)}/plan`,
      formatDate: (date) => formatCalendarDate(date, { year: false }, locale),
      labels: { day: messages.calendar.day, ...messages.shareText },
    });
    return new Response(body, {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
