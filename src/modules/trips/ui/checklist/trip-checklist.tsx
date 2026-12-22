"use client";

import * as React from "react";
import { ListChecks, Pencil, Trash2 } from "lucide-react";

import {
  CHECKLIST_TEXT_MAX,
  checklistProgress,
  type ChecklistItemDto,
} from "@/modules/trips/domain/checklist";
import { tripApiErrorText, tripsMessages } from "@/modules/trips/ui/messages";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

export interface TripChecklistProps {
  tripId: string;
  currentUserId: string;
  isOwner: boolean;
  members: Array<{ userId: string; name: string }>;
  initialItems: ChecklistItemDto[];
}

const TEMPLATE_KEYS = ["beach", "mountain", "abroad", "camping"] as const;
type TemplateKey = (typeof TEMPLATE_KEYS)[number];

const panel = "rounded-card-lg bg-surface p-5 shadow-[inset_0_0_0_1px_var(--border)] sm:p-6";

// Trip checklist (2026-12-13) on the Overview. Changes are sent one at a time; the list shows what
// the server answered, so two members never see a change that was not saved.
/** Danh sách việc cần chuẩn bị của chuyến đi. */
export function TripChecklist({
  tripId,
  currentUserId,
  isOwner,
  members,
  initialItems,
}: TripChecklistProps) {
  const locale = useLocale();
  const t = tripsMessages[locale].checklist;
  const [items, setItems] = React.useState(initialItems);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<{ id: string; text: string } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const headingId = React.useId();
  const inputId = React.useId();
  const base = `/api/v1/trips/${encodeURIComponent(tripId)}/checklist`;
  const progress = checklistProgress(items);

  /** Gửi một yêu cầu và trả về JSON, hoặc báo lỗi rồi trả null. */
  async function send(key: string, url: string, init: RequestInit): Promise<unknown | null> {
    setBusy(key);
    setError(null);
    try {
      const response = await fetch(url, {
        ...init,
        headers: init.body ? { "content-type": "application/json" } : undefined,
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { code?: string; message?: string };
        } | null;
        setError(tripApiErrorText(locale, body?.error, t.failed));
        return null;
      }
      return response.status === 204 ? true : await response.json();
    } catch {
      setError(t.failed);
      return null;
    } finally {
      setBusy(null);
    }
  }

  /** Thay một việc bằng bản máy chủ trả về. */
  const replace = (item: ChecklistItemDto) =>
    setItems((current) => current.map((entry) => (entry.id === item.id ? item : entry)));

  /** Thêm việc mới. */
  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    const item = (await send("new", base, {
      method: "POST",
      body: JSON.stringify({ text }),
    })) as ChecklistItemDto | null;
    if (item) {
      setItems((current) => [...current, item]);
      setText("");
    }
  }

  /** Thêm cả một danh sách mẫu; máy chủ bỏ qua các mục đã có. */
  async function addTemplate(key: TemplateKey) {
    setNotice(null);
    const added = (await send(`template-${key}`, `${base}/bulk`, {
      method: "POST",
      body: JSON.stringify({ texts: t.templates[key].items }),
    })) as ChecklistItemDto[] | null;
    if (added) {
      setItems((current) => [...current, ...added]);
      setNotice(t.added(added.length));
    }
  }

  /** Sửa một việc (xong, người lo, nội dung). */
  async function update(id: string, change: Record<string, unknown>) {
    const item = (await send(id, `${base}/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(change),
    })) as ChecklistItemDto | null;
    if (item) replace(item);
    return item;
  }

  /** Xoá một việc. */
  async function remove(id: string) {
    if (await send(id, `${base}/${encodeURIComponent(id)}`, { method: "DELETE" })) {
      setItems((current) => current.filter((entry) => entry.id !== id));
    }
  }

  return (
    <section className={`${panel} mt-6`} aria-labelledby={headingId}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id={headingId}
          className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.02em]"
        >
          <ListChecks aria-hidden="true" className="size-6" />
          {t.heading}
        </h2>
        {items.length > 0 ? (
          <span className="text-sm font-semibold text-muted-foreground">
            {t.progress(progress.done, progress.total)}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t.intro}</p>

      {/* Ô thêm việc mới */}
      <form onSubmit={add} className="mt-4 flex gap-2">
        <label htmlFor={inputId} className="sr-only">
          {t.newItem}
        </label>
        <Input
          id={inputId}
          value={text}
          maxLength={CHECKLIST_TEXT_MAX}
          placeholder={t.newItemPlaceholder}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" disabled={busy === "new" || !text.trim()}>
          {t.add}
        </Button>
      </form>

      {/* Các danh sách mẫu: thêm nhiều mục một lần */}
      <div
        className="mt-3 flex flex-wrap items-center gap-2"
        role="group"
        aria-label={t.templatesLabel}
      >
        <span className="text-sm font-semibold text-muted-foreground">{t.templatesLabel}:</span>
        {TEMPLATE_KEYS.map((key) => (
          /* Nút thêm một danh sách mẫu */
          <Button
            key={key}
            type="button"
            variant="outline"
            size="sm"
            title={t.templatesHint}
            aria-label={t.useTemplate(t.templates[key].name)}
            disabled={busy !== null}
            onClick={() => void addTemplate(key)}
          >
            {t.templates[key].name}
          </Button>
        ))}
      </div>
      <p role="status" className={notice ? "mt-2 text-sm text-muted-foreground" : "sr-only"}>
        {notice}
      </p>

      {error ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-foreground">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="mt-4 grid gap-2">
          {items.map((item) => {
            const canEdit = item.createdBy === currentUserId || isOwner;
            const isEditing = editing?.id === item.id;
            const checkboxId = `checklist-${item.id}`;
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control bg-surface-muted px-3 py-2"
              >
                {isEditing ? (
                  /* Ô sửa nội dung việc */
                  <form
                    className="flex min-w-0 flex-1 gap-2"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      if (await update(item.id, { text: editing.text })) setEditing(null);
                    }}
                  >
                    <Input
                      aria-label={t.editLabel}
                      value={editing.text}
                      maxLength={CHECKLIST_TEXT_MAX}
                      autoFocus
                      onChange={(event) => setEditing({ id: item.id, text: event.target.value })}
                    />
                    <Button type="submit" size="sm" disabled={busy === item.id}>
                      {t.save}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditing(null)}
                    >
                      {t.cancel}
                    </Button>
                  </form>
                ) : (
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {/* Ô đánh dấu đã xong */}
                    <input
                      id={checkboxId}
                      type="checkbox"
                      className="size-5 shrink-0 accent-primary"
                      checked={item.done}
                      disabled={busy === item.id}
                      onChange={(event) => void update(item.id, { done: event.target.checked })}
                    />
                    <label
                      htmlFor={checkboxId}
                      className={
                        item.done
                          ? "min-w-0 break-words text-muted-foreground line-through"
                          : "min-w-0 break-words font-semibold"
                      }
                    >
                      {item.text}
                    </label>
                  </div>
                )}
                {isEditing ? null : (
                  <div className="flex items-center gap-1">
                    {/* Ô chọn người lo việc */}
                    <select
                      aria-label={t.assignee(item.text)}
                      className="min-h-10 max-w-[10rem] rounded-[0.75rem] border border-border-strong bg-surface px-2 text-sm font-semibold focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-soft"
                      value={item.assigneeId ?? ""}
                      disabled={busy === item.id}
                      onChange={(event) =>
                        void update(item.id, { assigneeId: event.target.value || null })
                      }
                    >
                      <option value="">{t.nobody}</option>
                      {members.map((member) => (
                        <option key={member.userId} value={member.userId}>
                          {member.userId === currentUserId ? t.you(member.name) : member.name}
                        </option>
                      ))}
                    </select>
                    {canEdit ? (
                      <>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t.edit(item.text)}
                          disabled={busy === item.id}
                          onClick={() => setEditing({ id: item.id, text: item.text })}
                        >
                          <Pencil aria-hidden="true" className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t.remove(item.text)}
                          disabled={busy === item.id}
                          onClick={() => void remove(item.id)}
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </Button>
                      </>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
