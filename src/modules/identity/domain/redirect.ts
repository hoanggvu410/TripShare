const DEFAULT_AUTH_REDIRECT = "/discover";
const ALLOWED_AUTH_PATHS = [
  "/discover",
  "/trips",
  "/profile",
  "/invites/accept",
  "/plans",
] as const;

function isAllowedPath(pathname: string): boolean {
  // The landing page, for sign-out (UI-02). Exactly "/": a "/" prefix would allow every path.
  if (pathname === "/") return true;
  return ALLOWED_AUTH_PATHS.some(
    (allowedPath) => pathname === allowedPath || pathname.startsWith(`${allowedPath}/`),
  );
}

export function getSafeAuthRedirect(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return DEFAULT_AUTH_REDIRECT;
  }

  try {
    const url = new URL(value, "https://tripshare.local");
    if (url.origin !== "https://tripshare.local") return DEFAULT_AUTH_REDIRECT;
    if (!isAllowedPath(url.pathname)) return DEFAULT_AUTH_REDIRECT;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_AUTH_REDIRECT;
  }
}
