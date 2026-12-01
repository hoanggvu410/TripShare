import { NextResponse, type NextRequest } from "next/server";

// Plan 39 J-D2, J-D3. Every page lives under src/app/[lang]/ so each locale is its own static
// page, but the address bar never shows the locale: this proxy rewrites /x to /{lang}/x.
// J1 moves LOCALES and the cookie name into src/shared/i18n.
const LOCALES = ["en", "vi"] as const;
type Locale = (typeof LOCALES)[number];
const DEFAULT_LOCALE: Locale = "en";
const LOCALE_COOKIE = "tripshare-locale";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function isLocale(value: string | undefined): value is Locale {
  return value !== undefined && (LOCALES as readonly string[]).includes(value);
}

/** The first (most preferred) language decides: `vi`, `vi-VN` → vi; anything else → en. */
export function localeFromAcceptLanguage(header: string | null): Locale {
  const first = header?.split(",")[0]?.split(";")[0]?.trim().toLowerCase() ?? "";
  return first === "vi" || first.startsWith("vi-") ? "vi" : DEFAULT_LOCALE;
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // A typed /en/... or /vi/... URL: one public URL per page, so go to the bare path and remember
  // the locale it asked for. Only this redirect sets the cookie (plan 39 R6: a Set-Cookie on the
  // rewritten page response could make the CDN skip caching it).
  const prefix = pathname.match(/^\/(en|vi)(?=\/|$)/)?.[1];
  if (isLocale(prefix)) {
    const target = request.nextUrl.clone();
    target.pathname = pathname.slice(prefix.length + 1) || "/";
    const response = NextResponse.redirect(target, 308);
    response.cookies.set({
      name: LOCALE_COOKIE,
      value: prefix,
      path: "/",
      maxAge: ONE_YEAR_SECONDS,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
    });
    return response;
  }

  const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(cookie)
    ? cookie
    : localeFromAcceptLanguage(request.headers.get("accept-language"));
  const path = pathname === "/" ? "" : pathname;
  return NextResponse.rewrite(new URL(`/${locale}${path}${search}`, request.url));
}

export const config = {
  // Pages only: skip route handlers, build assets, image optimisation and any file with an
  // extension (icon.svg, public/ images, robots.txt). The matcher must be a literal.
  matcher: ["/((?!api/|api$|_next/static|_next/image|.*\\.[^/]+$).*)"],
};
