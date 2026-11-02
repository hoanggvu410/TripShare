"use client";

import * as React from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";

import { AssistantPanel } from "@/modules/community/ui/assistant/assistant-panel";
import { Button } from "@/shared/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/shared/ui/sheet";

export interface AssistantLauncherProps {
  /** Signed-out visitors see the button too; it leads them to sign in (C-D6). */
  signedIn: boolean;
  signInHref: string;
}

const BUTTON_CLASS =
  "fixed bottom-4 right-4 z-40 rounded-full px-4 shadow-elevated sm:bottom-5 sm:right-5 sm:px-5";

/** The floating "Ask TripShare" button and the chat panel it opens (plan 32 §4.5). */
export function AssistantLauncher({ signedIn, signInHref }: AssistantLauncherProps) {
  const [open, setOpen] = React.useState(false);

  const label = (
    <>
      <Sparkles aria-hidden="true" />
      <span className="hidden sm:inline">Ask TripShare</span>
    </>
  );

  if (!signedIn) {
    return (
      <Button asChild size="lg" className={BUTTON_CLASS}>
        <Link href={signInHref} aria-label="Ask TripShare">
          {label}
        </Link>
      </Button>
    );
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" size="lg" aria-label="Ask TripShare" className={BUTTON_CLASS}>
          {label}
        </Button>
      </SheetTrigger>
      {/* Closing unmounts the panel: the conversation is gone and a running reply is cancelled. */}
      <SheetContent side="right" className="w-screen max-w-none gap-0 p-0 sm:w-[min(90vw,28rem)]">
        {open ? <AssistantPanel signInHref={signInHref} /> : null}
      </SheetContent>
    </Sheet>
  );
}
