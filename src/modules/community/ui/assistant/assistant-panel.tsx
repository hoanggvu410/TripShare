"use client";

import * as React from "react";
import Link from "next/link";
import { ExternalLink, MapPin, RotateCcw, SendHorizontal, Square } from "lucide-react";

import {
  ASSISTANT_HISTORY_MAX_MESSAGES,
  ASSISTANT_MESSAGE_MAX_LENGTH,
  renderAssistantText,
  type AssistantMessage,
  type AssistantPlaceDto,
  type AssistantStreamEvent,
} from "@/modules/community/domain/assistant";
import {
  AssistantApiError,
  streamAssistantReply,
} from "@/modules/community/ui/assistant/assistant-api";
import { Button } from "@/shared/ui/button";
import { SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { cn } from "@/shared/utils";

type ChatStatus = "streaming" | "done" | "error" | "stopped";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  places: AssistantPlaceDto[];
  status: ChatStatus;
  error?: string;
  /** The error is a sign-in problem: show a link. */
  signIn?: boolean;
}

export interface AssistantPanelProps {
  /** Where "Sign in again" leads when the session has ended. */
  signInHref: string;
}

const SUGGESTIONS = [
  "What should I eat in Hội An?",
  "When is the best time to visit Sa Pa?",
  "How do I invite friends to a trip?",
  "How does splitting expenses work?",
];

const COUNTER_WARNING_FROM = 900;
const STICK_TO_BOTTOM_PX = 48;

function describeError(
  error: unknown,
  fallback = "Something went wrong. Try again.",
): { message: string; signIn?: boolean } {
  if (!(error instanceof AssistantApiError)) return { message: fallback };
  if (error.status === 429) {
    const minutes = error.retryAfterSeconds ? Math.ceil(error.retryAfterSeconds / 60) : null;
    return {
      message: `You've reached the assistant limit. Try again ${
        minutes ? `in ${minutes} ${minutes === 1 ? "minute" : "minutes"}` : "later"
      }.`,
    };
  }
  if (error.status === 503) {
    return { message: "The assistant is unavailable right now. Try again later." };
  }
  if (error.status === 401) {
    return { message: "Your session has ended. Sign in again.", signIn: true };
  }
  return { message: error.message || fallback };
}

/** What goes to the server: the last messages that have text, ending with the user's question. */
function payloadFor(history: ChatMessage[]): AssistantMessage[] {
  return history
    .filter((message) => message.status !== "error" && message.content.trim().length > 0)
    .slice(-ASSISTANT_HISTORY_MAX_MESSAGES)
    .map(({ role, content }) => ({ role, content: content.trim() }));
}

function PlaceCard({ place }: { place: AssistantPlaceDto }) {
  return (
    <li className="flex items-start gap-3 rounded-control bg-surface-muted p-3">
      <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-stamp" />
      <div className="min-w-0 flex-1">
        <p className="font-bold leading-snug">{place.name}</p>
        {place.address ? (
          <p className="text-[0.8125rem] leading-snug text-muted-foreground">{place.address}</p>
        ) : null}
        <a
          href={place.mapUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${place.name} on the map`}
          className="mt-1 inline-flex min-h-8 items-center gap-1 rounded-sm text-[0.8125rem] font-bold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          Open map
          <ExternalLink aria-hidden="true" className="size-3" />
        </a>
      </div>
    </li>
  );
}

function TypingDots() {
  return (
    <span role="status" aria-label="Assistant is typing" className="inline-flex gap-1 py-1">
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          aria-hidden="true"
          className="size-1.5 animate-pulse rounded-full bg-muted-foreground motion-reduce:animate-none"
          style={{ animationDelay: `${index * 150}ms` }}
        />
      ))}
    </span>
  );
}

function AssistantBubble({ message }: { message: ChatMessage }) {
  const streaming = message.status === "streaming";
  const text = renderAssistantText(message.content, streaming);
  if (!text && !streaming) return null;
  return (
    <div className="max-w-[92%] whitespace-pre-wrap break-words rounded-[1rem] rounded-bl-sm bg-surface-muted px-3.5 py-2.5 leading-6">
      {text || <TypingDots />}
    </div>
  );
}

export function AssistantPanel({ signInHref }: AssistantPanelProps) {
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [draft, setDraft] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const abortRef = React.useRef<AbortController | null>(null);
  const idRef = React.useRef(0);
  const listRef = React.useRef<HTMLDivElement>(null);
  const stickRef = React.useRef(true);
  const inputId = React.useId();

  // Closing the panel (or leaving the page) cancels a running request; nothing is kept (C-D4).
  React.useEffect(() => () => abortRef.current?.abort(), []);

  React.useEffect(() => {
    const list = listRef.current;
    if (list && stickRef.current) list.scrollTop = list.scrollHeight;
  }, [messages]);

  const nextId = () => `m${(idRef.current += 1)}`;

  const update = React.useCallback((id: string, change: (message: ChatMessage) => ChatMessage) => {
    setMessages((current) =>
      current.map((message) => (message.id === id ? change(message) : message)),
    );
  }, []);

  function apply(id: string, event: AssistantStreamEvent) {
    if (event.type === "delta") {
      update(id, (message) => ({ ...message, content: message.content + event.text }));
    } else if (event.type === "places") {
      update(id, (message) => ({ ...message, places: event.places }));
    } else if (event.type === "done") {
      update(id, (message) => ({ ...message, status: "done" }));
    } else {
      update(id, (message) => ({ ...message, status: "error", error: event.message }));
    }
  }

  async function run(history: ChatMessage[]) {
    const controller = new AbortController();
    abortRef.current = controller;
    const assistantId = nextId();
    stickRef.current = true;
    setMessages([
      ...history,
      { id: assistantId, role: "assistant", content: "", places: [], status: "streaming" },
    ]);
    setBusy(true);
    try {
      await streamAssistantReply(
        payloadFor(history),
        (event) => apply(assistantId, event),
        controller.signal,
      );
      update(assistantId, (message) =>
        message.status === "streaming" ? { ...message, status: "done" } : message,
      );
    } catch (error) {
      if (controller.signal.aborted) {
        update(assistantId, (message) =>
          message.status === "streaming" ? { ...message, status: "stopped" } : message,
        );
      } else {
        const { message, signIn } = describeError(error);
        update(assistantId, (current) => ({ ...current, status: "error", error: message, signIn }));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    }
  }

  function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    setDraft("");
    void run([...messages, { id: nextId(), role: "user", content, places: [], status: "done" }]);
  }

  function retry(id: string) {
    if (busy) return;
    const index = messages.findIndex((message) => message.id === id);
    if (index <= 0) return;
    void run(messages.slice(0, index));
  }

  function stop() {
    abortRef.current?.abort();
  }

  function newChat() {
    abortRef.current?.abort();
    abortRef.current = null;
    setMessages([]);
    setDraft("");
    setBusy(false);
  }

  function onScroll() {
    const list = listRef.current;
    if (!list) return;
    stickRef.current = list.scrollHeight - list.scrollTop - list.clientHeight <= STICK_TO_BOTTOM_PX;
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SheetHeader className="border-b border-border px-5 pb-4 pt-5">
        <SheetTitle className="text-xl">TripShare assistant</SheetTitle>
        <SheetDescription className="text-[0.8125rem] leading-5 text-muted-foreground">
          AI can make mistakes. Check opening hours and prices before you go.
        </SheetDescription>
        <div>
          <Button type="button" variant="ghost" size="sm" onClick={newChat} className="-ml-3">
            <RotateCcw aria-hidden="true" />
            New chat
          </Button>
        </div>
      </SheetHeader>

      <div
        ref={listRef}
        onScroll={onScroll}
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        aria-relevant="additions"
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4"
      >
        {messages.length === 0 ? (
          <div className="space-y-3">
            <p className="text-secondary-foreground">
              Ask about places to go, what to eat, when to travel, or how TripShare works.
            </p>
            <ul aria-label="Suggested questions" className="flex flex-col gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <li key={suggestion}>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left"
                    onClick={() => send(suggestion)}
                  >
                    {suggestion}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {messages.map((message) =>
          message.role === "user" ? (
            <div key={message.id} className="flex justify-end">
              <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-[1rem] rounded-br-sm bg-primary-fill px-3.5 py-2.5 text-primary-foreground">
                {message.content}
              </p>
            </div>
          ) : (
            <div key={message.id} className="flex flex-col items-start gap-2">
              <AssistantBubble message={message} />
              {message.places.length > 0 ? (
                <ul aria-label="Places mentioned" className="w-full max-w-[92%] space-y-2">
                  {message.places.map((place) => (
                    <PlaceCard key={`${place.latitude},${place.longitude}`} place={place} />
                  ))}
                </ul>
              ) : null}
              {message.status === "stopped" ? (
                <p className="text-xs text-muted-foreground">Stopped</p>
              ) : null}
              {message.status === "error" ? (
                <div role="alert" className="space-y-2 text-sm">
                  <p className="font-semibold text-coral">{message.error}</p>
                  <div className="flex flex-wrap gap-2">
                    {message.signIn ? (
                      <Button asChild size="sm" variant="secondary">
                        <Link href={signInHref}>Sign in</Link>
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => retry(message.id)}
                    >
                      Retry
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ),
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
        className="border-t border-border px-5 pb-5 pt-3"
      >
        <label htmlFor={inputId} className="sr-only">
          Message
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id={inputId}
            rows={2}
            value={draft}
            maxLength={ASSISTANT_MESSAGE_MAX_LENGTH}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // Enter sends, Shift+Enter breaks the line; never while an IME is composing.
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send(draft);
              }
            }}
            placeholder="Ask anything about travel or TripShare"
            className="block max-h-40 min-h-12 flex-1 resize-none rounded-control border-[1.5px] border-border bg-surface px-3 py-2.5 text-base leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {busy ? (
            <Button type="button" variant="secondary" size="icon" onClick={stop} aria-label="Stop">
              <Square aria-hidden="true" className="fill-current" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              aria-label="Send"
              disabled={draft.trim().length === 0}
            >
              <SendHorizontal aria-hidden="true" />
            </Button>
          )}
        </div>
        <p
          className={cn(
            "mt-1.5 text-right text-xs tabular-nums text-muted-foreground",
            draft.length < COUNTER_WARNING_FROM && "sr-only",
          )}
          aria-live={draft.length >= COUNTER_WARNING_FROM ? "polite" : "off"}
        >
          {draft.length}/{ASSISTANT_MESSAGE_MAX_LENGTH}
        </p>
      </form>
    </div>
  );
}
