"use client";

import * as React from "react";
import Link from "next/link";

import { AssistantPanel } from "@/modules/community/ui/assistant/assistant-panel";
import { assistantMessages } from "@/modules/community/ui/assistant/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { BrandMark } from "@/shared/layout/brand-mark";
import { cn } from "@/shared/utils";

export interface AssistantLauncherProps {
  /** Signed-out visitors see the button too; it leads them to sign in (C-D6). */
  signedIn: boolean;
  signInHref: string;
}

const BUBBLE_CLASS =
  "fixed bottom-4 right-4 z-40 grid size-14 place-items-center rounded-full border border-border-strong bg-surface text-foreground shadow-elevated outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none motion-reduce:hover:scale-100 sm:bottom-5 sm:right-5";

/**
 * The round TripShare button and the chat window it opens, like a Messenger chat head: the window
 * floats at the bottom right and does not block the page, so the user keeps working underneath
 * (plan 32 §4.5, changed 2026-11-02 at the user's request). Closing unmounts the panel: the
 * conversation is gone and a running reply is cancelled.
 */
/** Nút mở khung chat trợ lý AI. */
export function AssistantLauncher({ signedIn, signInHref }: AssistantLauncherProps) {
  const t = useMessages(assistantMessages);
  const [open, setOpen] = React.useState(false);
  const bubbleRef = React.useRef<HTMLButtonElement>(null);
  const wasOpenRef = React.useRef(false);

  // Give focus back to the round button when the window closes.
  React.useEffect(() => {
    if (wasOpenRef.current && !open) bubbleRef.current?.focus();
    wasOpenRef.current = open;
  }, [open]);

  if (!signedIn) {
    return (
      /* Link mở trợ lý (yêu cầu đăng nhập) */
      <Link href={signInHref} aria-label={t.ask} title={t.ask} className={BUBBLE_CLASS}>
        <BrandMark className="h-7 w-auto" />
      </Link>
    );
  }

  if (open) {
    return (
      <div
        role="dialog"
        aria-label={t.dialog}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
        className={cn(
          "fixed inset-x-2 bottom-2 z-40 flex h-[min(40rem,calc(100dvh-5rem))] flex-col overflow-hidden",
          "rounded-[1.25rem] border border-border bg-surface shadow-elevated",
          "sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[25rem]",
        )}
      >
        {/* Khung chat trợ lý AI */}
        <AssistantPanel signInHref={signInHref} onClose={() => setOpen(false)} />
      </div>
    );
  }

  return (
    /* Nút mở trợ lý AI */
    <button
      ref={bubbleRef}
      type="button"
      aria-label={t.ask}
      title={t.ask}
      onClick={() => setOpen(true)}
      className={BUBBLE_CLASS}
    >
      <BrandMark className="h-7 w-auto" />
    </button>
  );
}
