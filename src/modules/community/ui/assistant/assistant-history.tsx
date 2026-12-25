"use client";

import * as React from "react";
import { MessageSquareText, Trash2 } from "lucide-react";

import type { AssistantConversationSummaryDto } from "@/modules/community/domain/assistant";
import {
  deleteConversations,
  fetchConversations,
} from "@/modules/community/ui/assistant/assistant-api";
import { assistantMessages } from "@/modules/community/ui/assistant/messages";
import { formatTimestamp } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";

export interface AssistantHistoryProps {
  onOpen: (id: string) => void;
  /** A conversation was deleted (undefined: all of them). */
  onDeleted: (id?: string) => void;
  /** Opening a conversation failed: shown above the list. */
  openError: string | null;
}

/** Danh sách các cuộc trò chuyện đã lưu của tôi (plan 41 L24). */
export function AssistantHistory({ onOpen, onDeleted, openError }: AssistantHistoryProps) {
  const locale = useLocale();
  const t = assistantMessages[locale].history;
  const [items, setItems] = React.useState<AssistantConversationSummaryDto[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  // The list replaces the conversation: keyboard and screen-reader users start at its title.
  React.useEffect(() => {
    headingRef.current?.focus();
    const controller = new AbortController();
    fetchConversations(controller.signal)
      .then(setItems)
      .catch(() => {
        if (!controller.signal.aborted) setError(t.loadFailed);
      });
    return () => controller.abort();
  }, [t.loadFailed]);

  /** Xóa một cuộc trò chuyện, hoặc tất cả khi không có id. */
  async function remove(id?: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteConversations(id);
      setItems((current) => (id ? (current ?? []).filter((item) => item.id !== id) : []));
      setConfirming(false);
      onDeleted(id);
      headingRef.current?.focus();
    } catch {
      setError(t.deleteFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
      <h3 ref={headingRef} tabIndex={-1} className="font-extrabold outline-none">
        {t.title}
      </h3>
      <p className="text-sm text-muted-foreground">{t.privacy}</p>
      {(error ?? openError) ? (
        <p role="alert" className="text-sm font-semibold text-coral">
          {error ?? openError}
        </p>
      ) : null}
      {items === null && !error ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t.loading}
        </p>
      ) : null}
      {items?.length === 0 ? <p className="text-sm">{t.empty}</p> : null}
      {items && items.length > 0 ? (
        <>
          <ul aria-label={t.title} className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center gap-1 rounded-card border border-border pr-1"
              >
                {/* Nút mở lại cuộc trò chuyện */}
                <button
                  type="button"
                  onClick={() => onOpen(item.id)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-card px-3 py-2 text-left outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MessageSquareText
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{item.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatTimestamp(locale, item.updatedAt, "datetime")}
                    </span>
                  </span>
                </button>
                {/* Nút xóa cuộc trò chuyện */}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={busy}
                  aria-label={t.deleteOne(item.title)}
                  title={t.delete}
                  onClick={() => void remove(item.id)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          {confirming ? (
            <div role="group" aria-label={t.confirmAll} className="space-y-2">
              <p className="text-sm font-semibold">{t.confirmAll}</p>
              <div className="flex gap-2">
                {/* Nút xác nhận xóa tất cả */}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  {t.deleteAll}
                </Button>
                {/* Nút hủy xóa tất cả */}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfirming(false)}
                >
                  {t.cancel}
                </Button>
              </div>
            </div>
          ) : (
            /* Nút xóa tất cả cuộc trò chuyện */
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              {t.deleteAll}
            </Button>
          )}
        </>
      ) : null}
    </div>
  );
}
