import { requireApiUser } from "@/modules/identity/session";
import { getTripCalendar } from "@/modules/planning/server";
import { planningMessages } from "@/modules/planning/ui/messages";
import { getAuthEnvironment } from "@/shared/env/server";
import { toLocale } from "@/shared/i18n/locales";
import { errorResponse } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/calendar?lang=vi: tải lịch trình dạng file .ics. */
export async function GET(request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    const locale = toLocale(new URL(request.url).searchParams.get("lang") ?? "en");
    const t = planningMessages[locale].calendar;
    const appUrl = getAuthEnvironment().APP_URL.replace(/\/+$/, "");
    const { fileName, body } = await getTripCalendar(user.id, tripId, {
      url: `${appUrl}/trips/${encodeURIComponent(tripId)}/plan`,
      labels: { day: t.day, noTime: t.noTime },
    });
    return new Response(body, {
      headers: {
        "content-type": "text/calendar; charset=utf-8",
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
