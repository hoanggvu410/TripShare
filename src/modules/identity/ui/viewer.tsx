"use client";

import * as React from "react";

import { JWT_MAX_AGE_SECONDS } from "@/modules/identity/domain/constants";
import { identityMessages } from "@/modules/identity/ui/messages";
import { toLocale } from "@/shared/i18n/locales";

// Plan 36 G-D5: static pages (landing, public plans) do not read the session on the server, so
// the browser works out who is viewing. A non-secret hint cookie set at sign-in lets the first
// paint show the signed-in buttons; the session endpoint then confirms it and gives the name and
// avatar. The hint only chooses what to show: every action is still authorised on the server.

export const SIGNED_IN_HINT_COOKIE = "ts_signed_in";

/** Đọc cookie gợi ý đã đăng nhập. */
export function readSignedInHint(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(/;\s*/).includes(`${SIGNED_IN_HINT_COOKIE}=1`);
}

/** Ghi cookie gợi ý đã đăng nhập. */
export function writeSignedInHint(signedIn: boolean): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = signedIn
    ? `${SIGNED_IN_HINT_COOKIE}=1; Path=/; Max-Age=${JWT_MAX_AGE_SECONDS}; SameSite=Lax${secure}`
    : `${SIGNED_IN_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

export interface ViewerUser {
  id: string;
  name: string;
  image: string | null;
}

export interface Viewer {
  /** From the hint before the session answers, then from the session. */
  signedIn: boolean;
  /** The session answered (signed in or not), or could not be asked. */
  confirmed: boolean;
  user: ViewerUser | null;
}

const SIGNED_OUT: Viewer = { signedIn: false, confirmed: false, user: null };

interface SessionBody {
  user?: { id?: unknown; name?: unknown; image?: unknown } | null;
}

let sessionRequest: Promise<ViewerUser | null> | null = null;

/** One session request per page load, shared by every component that asks. */
/** Tải thông tin phiên đăng nhập (một lần). */
function loadSessionUser(): Promise<ViewerUser | null> {
  // Gọi API GET /api/auth/session: lấy phiên đăng nhập.
  sessionRequest ??= fetch("/api/auth/session", { headers: { accept: "application/json" } })
    .then(async (response) => {
      if (!response.ok) throw new Error(`session ${response.status}`);
      const body = (await response.json().catch(() => null)) as SessionBody | null;
      const user = body?.user;
      if (!user || typeof user.id !== "string") return null;
      return {
        id: user.id,
        name:
          typeof user.name === "string" && user.name.trim()
            ? user.name
            : // The root layout sets <html lang> from the page's locale.
              identityMessages[toLocale(document.documentElement.lang)].traveler,
        image: typeof user.image === "string" ? user.image : null,
      };
    })
    .catch((error: unknown) => {
      // A failed request is retried by the next page that asks; the hint stays as it is.
      sessionRequest = null;
      throw error;
    });
  return sessionRequest;
}

/** For tests. */
/** Xóa phiên đã nhớ (dùng cho test). */
export function resetViewerSession(): void {
  sessionRequest = null;
}

// useLayoutEffect runs before the browser paints, so a signed-in visitor never sees the
// signed-out buttons that the static HTML (and hydration) start with.
const useBeforePaint = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/** Who is viewing a static page; signed out during server rendering and hydration. */
/** Hook biết người xem đã đăng nhập hay chưa. */
export function useViewer(): Viewer {
  const [viewer, setViewer] = React.useState<Viewer>(SIGNED_OUT);

  useBeforePaint(() => {
    if (readSignedInHint()) setViewer({ signedIn: true, confirmed: false, user: null });
  }, []);

  React.useEffect(() => {
    let active = true;
    loadSessionUser().then(
      (user) => {
        if (!active) return;
        writeSignedInHint(user !== null);
        setViewer({ signedIn: user !== null, confirmed: true, user });
      },
      // The hint stays as it is; the page stops waiting so it can load its fresh data.
      () => {
        if (active) setViewer((current) => ({ ...current, confirmed: true }));
      },
    );
    return () => {
      active = false;
    };
  }, []);

  return viewer;
}

/** Renders `signedIn` or `signedOut` for the current viewer of a static page. */
/** Hiển thị nội dung theo trạng thái đăng nhập. */
export function ViewerSwitch({
  signedIn,
  signedOut,
}: {
  signedIn: React.ReactNode;
  signedOut: React.ReactNode;
}) {
  return <>{useViewer().signedIn ? signedIn : signedOut}</>;
}
