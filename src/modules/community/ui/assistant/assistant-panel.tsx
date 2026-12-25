"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, History, RotateCcw, SendHorizontal, Square, X } from "lucide-react";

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
  fetchConversation,
  streamAssistantReply,
} from "@/modules/community/ui/assistant/assistant-api";
import { AssistantHistory } from "@/modules/community/ui/assistant/assistant-history";
import { AssistantPlaceCard } from "@/modules/community/ui/assistant/assistant-place-card";
import {
  AssistantTripPicker,
  type AssistantPickerTrip,
} from "@/modules/community/ui/assistant/assistant-trip-picker";
import { canWritePlan } from "@/modules/planning/domain/permissions";
import { apiErrorMessage } from "@/modules/community/ui/api-errors";
import { assistantMessages } from "@/modules/community/ui/assistant/messages";
import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import type { Locale } from "@/shared/i18n/locales";
import { BrandMark } from "@/shared/layout/brand-mark";
import { Button } from "@/shared/ui/button";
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
  /** Closes the chat window (the launcher unmounts the panel). */
  onClose: () => void;
}

const COUNTER_WARNING_FROM = 900;
const STICK_TO_BOTTOM_PX = 48;

type AssistantErrors = (typeof assistantMessages)["en"]["errors"];

/** Đổi lỗi của trợ lý thành thông báo cho người dùng. */
function describeError(
  error: unknown,
  t: AssistantErrors,
  locale: Locale,
): { message: string; signIn?: boolean } {
  const fallback = t.generic;
  if (!(error instanceof AssistantApiError)) return { message: fallback };
  if (error.status === 429) {
    const minutes = error.retryAfterSeconds ? Math.ceil(error.retryAfterSeconds / 60) : null;
    return { message: t.limit(minutes ? t.inMinutes(minutes) : t.later) };
  }
  if (error.status === 503) {
    return { message: t.unavailable };
  }
  if (error.status === 401) {
    return { message: t.session, signIn: true };
  }
  return { message: apiErrorMessage(locale, error.code, error.message || fallback) };
}

/** What goes to the server: the last messages that have text, ending with the user's question. */
/** Chọn các tin nhắn gần đây để gửi lên AI. */
function payloadFor(history: ChatMessage[]): AssistantMessage[] {
  return history
    .filter((message) => message.status !== "error" && message.content.trim().length > 0)
    .slice(-ASSISTANT_HISTORY_MAX_MESSAGES)
    .map(({ role, content }) => ({ role, content: content.trim() }));
}

/** Ba chấm động khi trợ lý đang trả lời. */
function TypingDots() {
  const t = useMessages(assistantMessages);
  return (
    <span role="status" aria-label={t.typing} className="inline-flex gap-1 py-1">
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

/** Bong bóng câu trả lời của trợ lý. */
function AssistantBubble({ message }: { message: ChatMessage }) {
  const streaming = message.status === "streaming";
  const text = renderAssistantText(message.content, streaming);
  if (!text && !streaming) return null;
  return (
    <div className="max-w-[92%] whitespace-pre-wrap wrap-break-word rounded-[1rem] rounded-bl-sm bg-surface-muted px-3.5 py-2.5 leading-6">
      {text || <TypingDots />}
    </div>
  );
}

/** Khung chat với trợ lý AI. */
export function AssistantPanel({ signInHref, onClose }: AssistantPanelProps) {
  const locale = useLocale();
  const t = assistantMessages[locale];
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [draft, setDraft] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [trips, setTrips] = React.useState<AssistantPickerTrip[] | null>(null);
  const [tripsFailed, setTripsFailed] = React.useState(false);
  const [tripId, setTripId] = React.useState("");
  const [view, setView] = React.useState<"chat" | "history">("chat");
  const [openError, setOpenError] = React.useState<string | null>(null);
  // The saved conversation the next question continues; null starts a new one (plan 41 L24).
  const conversationRef = React.useRef<string | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const idRef = React.useRef(0);
  const listRef = React.useRef<HTMLDivElement>(null);
  const stickRef = React.useRef(true);
  const inputId = React.useId();
  const inputRef = React.useRef<HTMLTextAreaElement>(null);

  // Ready to type as soon as the window opens.
  React.useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Closing the panel (or leaving the page) cancels a running request.
  React.useEffect(() => () => abortRef.current?.abort(), []);

  // The user's trips, once per time the panel opens (plan 32 §4.5, F2).
  React.useEffect(() => {
    const controller = new AbortController();
    // Gọi API GET /api/v1/trips: lấy chuyến đi để chọn.
    fetch("/api/v1/trips", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body: unknown = await response.json();
        if (!Array.isArray(body)) throw new Error("unexpected body");
        setTrips(
          body
            .filter(
              (item): item is AssistantPickerTrip =>
                typeof item?.id === "string" && typeof item?.name === "string",
            )
            .map((item) => ({
              id: item.id,
              name: item.name,
              destination: item.destination,
              role: item.role,
              planMode: item.planMode,
            })),
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setTripsFailed(true);
      });
    return () => controller.abort();
  }, []);

  React.useEffect(() => {
    const list = listRef.current;
    if (list && stickRef.current) list.scrollTop = list.scrollHeight;
  }, [messages]);

  /** Tạo id cho tin nhắn mới. */
  const nextId = () => `m${(idRef.current += 1)}`;

  /** Cập nhật một tin nhắn theo id. */
  const update = React.useCallback((id: string, change: (message: ChatMessage) => ChatMessage) => {
    setMessages((current) =>
      current.map((message) => (message.id === id ? change(message) : message)),
    );
  }, []);

  /** Áp một sự kiện nhận được vào tin nhắn đang trả lời. */
  function apply(id: string, event: AssistantStreamEvent) {
    if (event.type === "delta") {
      update(id, (message) => ({ ...message, content: message.content + event.text }));
    } else if (event.type === "places") {
      update(id, (message) => ({ ...message, places: event.places }));
    } else if (event.type === "saved") {
      conversationRef.current = event.conversationId;
    } else if (event.type === "done") {
      update(id, (message) => ({ ...message, status: "done" }));
    } else {
      const error = apiErrorMessage(locale, event.code, event.message);
      update(id, (message) => ({ ...message, status: "error", error }));
    }
  }

  /** Gửi lịch sử chat lên và nhận câu trả lời. */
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
        (event) => {
          // A late event of a conversation the person already left must not touch the new one.
          if (!controller.signal.aborted) apply(assistantId, event);
        },
        controller.signal,
        tripId || null,
        conversationRef.current,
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
        const { message, signIn } = describeError(error, t.errors, locale);
        update(assistantId, (current) => ({ ...current, status: "error", error: message, signIn }));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    }
  }

  /** Gửi tin nhắn mới của người dùng. */
  function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    setDraft("");
    void run([...messages, { id: nextId(), role: "user", content, places: [], status: "done" }]);
  }

  /** Gửi lại tin nhắn bị lỗi. */
  function retry(id: string) {
    if (busy) return;
    const index = messages.findIndex((message) => message.id === id);
    if (index <= 0) return;
    void run(messages.slice(0, index));
  }

  /** Dừng câu trả lời đang chạy. */
  function stop() {
    abortRef.current?.abort();
  }

  /** Bắt đầu cuộc trò chuyện mới. */
  function newChat() {
    abortRef.current?.abort();
    abortRef.current = null;
    conversationRef.current = null;
    setView("chat");
    setMessages([]);
    setDraft("");
    setBusy(false);
  }

  /** Đổi chuyến đi làm ngữ cảnh và mở cuộc chat mới. */
  function pickTrip(next: string) {
    // A different trip is a different conversation (C-D16).
    newChat();
    setTripId(next);
  }

  /** Mở lại một cuộc trò chuyện đã lưu. */
  async function openConversation(id: string) {
    setOpenError(null);
    try {
      const saved = await fetchConversation(id);
      newChat();
      conversationRef.current = saved.id;
      // The trip may be gone, or the person may have left it: then the chat goes on without it.
      setTripId(trips?.some((trip) => trip.id === saved.tripId) ? (saved.tripId ?? "") : "");
      stickRef.current = true;
      setMessages(
        saved.messages.map((message) => ({ ...message, id: nextId(), status: "done" as const })),
      );
      inputRef.current?.focus();
    } catch {
      setOpenError(t.history.openFailed);
    }
  }

  /** Đang xem cuộc vừa bị xóa thì bắt đầu cuộc mới, nhưng vẫn ở danh sách. */
  function onConversationDeleted(id?: string) {
    if (id && id !== conversationRef.current) return;
    newChat();
    setView("history");
  }

  /** Theo dõi cuộn để biết có tự cuộn xuống không. */
  function onScroll() {
    const list = listRef.current;
    if (!list) return;
    stickRef.current = list.scrollHeight - list.scrollTop - list.clientHeight <= STICK_TO_BOTTOM_PX;
  }

  const selected = trips?.find((trip) => trip.id === tripId) ?? null;
  const pickedTrip = selected
    ? {
        id: selected.id,
        name: selected.name,
        canEdit: canWritePlan(selected.role, selected.planMode),
      }
    : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Phần đầu khung chat */}
      <header className="border-b border-border">
        <div className="flex items-center gap-3 px-4 py-3">
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-muted ring-1 ring-border"
          >
            <BrandMark className="h-5 w-auto" />
          </span>
          <h2 className="min-w-0 flex-1 truncate text-base font-extrabold leading-tight">
            {t.title}
          </h2>
          {/* Nút mở hoặc đóng lịch sử trò chuyện */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              setOpenError(null);
              setView((current) => (current === "chat" ? "history" : "chat"));
            }}
            aria-label={view === "chat" ? t.history.open : t.history.back}
            title={view === "chat" ? t.history.open : t.history.back}
          >
            {view === "chat" ? <History aria-hidden="true" /> : <ArrowLeft aria-hidden="true" />}
          </Button>
          {/* Nút Cuộc trò chuyện mới */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={newChat}
            aria-label={t.newChat}
            title={t.newChat}
          >
            <RotateCcw aria-hidden="true" />
          </Button>
          {/* Nút đóng khung chat */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label={t.closePanel}
            title={t.close}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        {/* Ô chọn chuyến đi để hỏi */}
        <AssistantTripPicker
          trips={trips}
          loadFailed={tripsFailed}
          value={tripId}
          onChange={pickTrip}
          className="border-t border-border bg-surface-muted/50 px-4 py-2"
        />
      </header>

      {view === "history" ? (
        <AssistantHistory
          onOpen={(id) => void openConversation(id)}
          onDeleted={onConversationDeleted}
          openError={openError}
        />
      ) : null}

      <div
        hidden={view === "history"}
        ref={listRef}
        onScroll={onScroll}
        role="log"
        aria-label={t.conversation}
        aria-live="polite"
        aria-relevant="additions"
        className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4"
      >
        {messages.length === 0 ? (
          <div className="space-y-3">
            <p className="text-secondary-foreground">{t.intro}</p>
            <ul aria-label={t.suggestedQuestions} className="flex flex-col gap-2">
              {t.suggestions.map((suggestion) => (
                <li key={suggestion}>
                  {/* Nút câu hỏi gợi ý */}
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
              <p className="max-w-[85%] whitespace-pre-wrap wrap-break-word rounded-[1rem] rounded-br-sm bg-primary-fill px-3.5 py-2.5 text-primary-foreground">
                {message.content}
              </p>
            </div>
          ) : (
            <div key={message.id} className="flex flex-col items-start gap-2">
              <AssistantBubble message={message} />
              {message.places.length > 0 ? (
                <ul aria-label={t.placesMentioned} className="w-full max-w-[92%] space-y-2">
                  {message.places.map((place) => (
                    /* Thẻ địa điểm gợi ý */
                    <AssistantPlaceCard
                      key={`${place.latitude},${place.longitude}`}
                      place={place}
                      trip={pickedTrip}
                    />
                  ))}
                </ul>
              ) : null}
              {message.places.length > 0 ? (
                // Wave E (plan 34 E-D9): LocationIQ's free plan requires a visible link.
                <p className="text-xs text-muted-foreground">
                  {t.searchBy} {/* Link ghi nguồn bản đồ */}
                  <a
                    href="https://locationiq.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    LocationIQ.com
                  </a>{" "}
                  · © OpenStreetMap contributors
                </p>
              ) : null}
              {message.status === "stopped" ? (
                <p className="text-xs text-muted-foreground">{t.stopped}</p>
              ) : null}
              {message.status === "error" ? (
                <div role="alert" className="space-y-2 text-sm">
                  <p className="font-semibold text-coral">{message.error}</p>
                  <div className="flex flex-wrap gap-2">
                    {message.signIn ? (
                      /* Nút Đăng nhập */
                      <Button asChild size="sm" variant="secondary">
                        <Link href={signInHref}>{t.signIn}</Link>
                      </Button>
                    ) : null}
                    {/* Nút Thử lại câu trả lời */}
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => retry(message.id)}
                    >
                      {t.retry}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ),
        )}
      </div>

      {/* Form gửi tin nhắn cho trợ lý */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
        hidden={view === "history"}
        className="border-t border-border px-3 pb-3 pt-3"
      >
        <label htmlFor={inputId} className="sr-only">
          {t.message}
        </label>
        <div className="flex items-end gap-2">
          {/* Ô nhập tin nhắn */}
          <textarea
            id={inputId}
            ref={inputRef}
            rows={1}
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
            placeholder={t.placeholder}
            className="block max-h-32 min-h-11 flex-1 resize-none rounded-[1.375rem] border-[1.5px] border-border bg-surface-muted px-4 py-2.5 text-base leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {busy ? (
            /* Nút dừng trả lời */
            <Button
              type="button"
              variant="secondary"
              size="icon"
              onClick={stop}
              aria-label={t.stop}
              className="rounded-full"
            >
              <Square aria-hidden="true" className="fill-current" />
            </Button>
          ) : (
            /* Nút gửi tin nhắn */
            <Button
              type="submit"
              size="icon"
              aria-label={t.send}
              className="rounded-full"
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
        <p className="mt-2 text-center text-[0.6875rem] leading-4 text-muted-foreground">
          {t.disclaimer}
        </p>
      </form>
    </div>
  );
}
