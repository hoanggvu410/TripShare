"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { AuthSwitcher, AuthTicket, authHeadingClassName } from "@/modules/identity/ui/auth-shell";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog";

interface AuthModalProps {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Set when the popup is the page itself (a typed or redirected /login): closing goes here. */
  closeHref?: string;
  /** Shows the Sign in / Create account tabs with this one current, as on the canvas. */
  mode?: "login" | "register";
  callbackUrl?: string;
}

// The control that opened the popup, kept across the Sign in / Create account switch (which
// swaps one popup for another) so closing returns focus to it.
let returnFocusTo: HTMLElement | null = null;

/** Records the opener; ignores focus already inside a popup (the tab switch). */
/** Ghi nhớ phần tử đã mở hộp thoại để trả focus về sau. */
function rememberOpener() {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active !== document.body &&
    !active.closest('[role="dialog"]')
  ) {
    returnFocusTo = active;
  }
}

/**
 * Closing navigates, so the route change unmounts the popup and Radix cannot restore focus.
 * After it is gone, focus the opener, or on a direct /login the landing page's "Sign in".
 * Stops if another popup is open (tab switch, or React's development double mount).
 */
/** Trả focus về nút cũ sau khi hộp thoại đóng. */
function restoreFocusAfterClose(framesLeft = 60) {
  requestAnimationFrame(() => {
    if (document.querySelector('[role="dialog"]')) return;
    const target =
      returnFocusTo?.isConnected === true
        ? returnFocusTo
        : document.querySelector<HTMLElement>('header a[href="/login"]');
    if (target) {
      target.focus();
      returnFocusTo = null;
    } else if (framesLeft > 0) {
      restoreFocusAfterClose(framesLeft - 1);
    }
  });
}

/**
 * The landing page's sign-in popup. Opened from the landing page it is an intercepted route, so
 * closing it (X, Esc, or a click outside) goes back in history. Opened directly, there is no
 * landing entry behind it, so closing replaces the URL with `closeHref`.
 */
/** Khung hộp thoại đăng nhập, đăng ký trên landing page. */
export function AuthModal({
  title,
  description,
  children,
  footer,
  closeHref,
  mode,
  callbackUrl,
}: AuthModalProps) {
  const router = useRouter();
  React.useEffect(() => () => restoreFocusAfterClose(), []);
  return (
    /* Hộp thoại đăng nhập, đăng ký */
    <Dialog
      open
      onOpenChange={(open) => {
        if (open) return;
        if (closeHref) router.replace(closeHref);
        else router.back();
      }}
    >
      <DialogContent
        // The ticket has its own fixed frame (and a form column that scrolls only on a screen too
        // short for it), so the dialog itself never scrolls and never carries the photo with it.
        className="block max-w-[65rem] border-0 bg-transparent p-0 shadow-none"
        // Runs before Radix moves focus into the popup, so the opener still has it.
        onOpenAutoFocus={rememberOpener}
      >
        <AuthTicket
          size="account"
          switcher={mode ? <AuthSwitcher mode={mode} callbackUrl={callbackUrl} replace /> : null}
          heading={<DialogTitle className={authHeadingClassName}>{title}</DialogTitle>}
          description={
            // Not shown (WA-F1: the heading is enough), but Radix wants a description.
            <DialogDescription className="sr-only">{description}</DialogDescription>
          }
          footer={footer}
        >
          {children}
        </AuthTicket>
      </DialogContent>
    </Dialog>
  );
}
