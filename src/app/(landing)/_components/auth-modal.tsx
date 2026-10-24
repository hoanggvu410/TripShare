"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import {
  AuthSwitcher,
  AuthTicket,
  authDescriptionClassName,
  authHeadingClassName,
} from "@/modules/identity/ui/auth-shell";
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

/**
 * The landing page's sign-in popup. Opened from the landing page it is an intercepted route, so
 * closing it (X, Esc, or a click outside) goes back in history. Opened directly, there is no
 * landing entry behind it, so closing replaces the URL with `closeHref`.
 */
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
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (open) return;
        if (closeHref) router.replace(closeHref);
        else router.back();
      }}
    >
      <DialogContent className="block max-h-[calc(100dvh-2rem)] max-w-[65rem] overflow-y-auto border-0 bg-transparent p-0 shadow-none">
        <AuthTicket
          switcher={mode ? <AuthSwitcher mode={mode} callbackUrl={callbackUrl} replace /> : null}
          heading={<DialogTitle className={authHeadingClassName}>{title}</DialogTitle>}
          description={
            <DialogDescription className={authDescriptionClassName}>
              {description}
            </DialogDescription>
          }
          footer={footer}
        >
          {children}
        </AuthTicket>
      </DialogContent>
    </Dialog>
  );
}
