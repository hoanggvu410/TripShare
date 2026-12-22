"use client";

import * as React from "react";
import { Check, Plus, Trash2, Vote, X } from "lucide-react";

import {
  leadingOptionIds,
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
  POLL_OPTION_MAX,
  POLL_QUESTION_MAX,
  pollVoterCount,
  type PollDto,
} from "@/modules/trips/domain/poll";
import { tripApiErrorText, tripsMessages } from "@/modules/trips/ui/messages";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/utils";

export interface TripPollsProps {
  tripId: string;
  currentUserId: string;
  isOwner: boolean;
  members: Array<{ userId: string; name: string }>;
  initialPolls: PollDto[];
}

const panel = "rounded-card-lg bg-surface p-5 shadow-[inset_0_0_0_1px_var(--border)] sm:p-6";

/** Plan 41 L4: các bình chọn của chuyến đi trên trang Tổng quan. */
export function TripPolls({
  tripId,
  currentUserId,
  isOwner,
  members,
  initialPolls,
}: TripPollsProps) {
  const locale = useLocale();
  const t = tripsMessages[locale].polls;
  const [polls, setPolls] = React.useState(initialPolls);
  const [creating, setCreating] = React.useState(false);
  const [question, setQuestion] = React.useState("");
  const [options, setOptions] = React.useState(["", ""]);
  const [multiple, setMultiple] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const formId = React.useId();
  const base = `/api/v1/trips/${encodeURIComponent(tripId)}/polls`;
  const nameOf = (userId: string) =>
    members.find((member) => member.userId === userId)?.name ?? null;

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

  /** Thay một bình chọn bằng bản máy chủ trả về. */
  const replace = (poll: PollDto) =>
    setPolls((current) => current.map((entry) => (entry.id === poll.id ? poll : entry)));

  /** Tạo bình chọn mới. */
  async function create(event: React.FormEvent) {
    event.preventDefault();
    const labels = options.map((option) => option.trim()).filter(Boolean);
    if (!question.trim() || labels.length < POLL_MIN_OPTIONS) return;
    // Gọi API POST /api/v1/trips/[tripId]/polls: tạo bình chọn.
    const poll = (await send("new", base, {
      method: "POST",
      body: JSON.stringify({ question, options: labels, multiple }),
    })) as PollDto | null;
    if (poll) {
      setPolls((current) => [poll, ...current]);
      setCreating(false);
      setQuestion("");
      setOptions(["", ""]);
      setMultiple(false);
    }
  }

  /** Bấm một lựa chọn: chọn hoặc bỏ chọn. */
  async function toggle(poll: PollDto, optionId: string) {
    const chosen = poll.myOptionIds.includes(optionId);
    const next = poll.multiple
      ? chosen
        ? poll.myOptionIds.filter((id) => id !== optionId)
        : [...poll.myOptionIds, optionId]
      : chosen
        ? []
        : [optionId];
    // Gọi API PUT /api/v1/trips/[tripId]/polls/[pollId]/vote: đặt lựa chọn của mình.
    const updated = (await send(poll.id, `${base}/${encodeURIComponent(poll.id)}/vote`, {
      method: "PUT",
      body: JSON.stringify({ optionIds: next }),
    })) as PollDto | null;
    if (updated) replace(updated);
  }

  /** Đóng hoặc mở lại một bình chọn. */
  async function setClosed(poll: PollDto, closed: boolean) {
    // Gọi API PATCH /api/v1/trips/[tripId]/polls/[pollId]: đóng hoặc mở lại.
    const updated = (await send(poll.id, `${base}/${encodeURIComponent(poll.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ closed }),
    })) as PollDto | null;
    if (updated) replace(updated);
  }

  /** Xóa một bình chọn. */
  async function remove(poll: PollDto) {
    // Gọi API DELETE /api/v1/trips/[tripId]/polls/[pollId]: xóa bình chọn.
    if (await send(poll.id, `${base}/${encodeURIComponent(poll.id)}`, { method: "DELETE" })) {
      setPolls((current) => current.filter((entry) => entry.id !== poll.id));
    }
  }

  return (
    <section className={`${panel} mt-6`} aria-labelledby="trip-polls-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="trip-polls-heading"
          className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-[-0.02em]"
        >
          <Vote aria-hidden="true" className="size-6" />
          {t.heading}
        </h2>
        {!creating ? (
          /* Nút Tạo bình chọn */
          <Button variant="secondary" size="sm" onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" /> {t.start}
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t.intro}</p>

      {creating ? (
        /* Form tạo bình chọn */
        <form onSubmit={create} className="mt-4 grid gap-3 rounded-control bg-surface-muted p-4">
          <label htmlFor={`${formId}-question`} className="text-sm font-semibold">
            {t.question}
          </label>
          <Input
            id={`${formId}-question`}
            value={question}
            maxLength={POLL_QUESTION_MAX}
            placeholder={t.questionPlaceholder}
            onChange={(event) => setQuestion(event.target.value)}
            required
          />
          {options.map((option, index) => (
            <div key={index} className="flex items-center gap-2">
              <label htmlFor={`${formId}-option-${index}`} className="sr-only">
                {t.option(index + 1)}
              </label>
              <Input
                id={`${formId}-option-${index}`}
                value={option}
                maxLength={POLL_OPTION_MAX}
                placeholder={t.option(index + 1)}
                onChange={(event) =>
                  setOptions((current) =>
                    current.map((entry, position) =>
                      position === index ? event.target.value : entry,
                    ),
                  )
                }
              />
              {options.length > POLL_MIN_OPTIONS ? (
                /* Nút bỏ một lựa chọn */
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t.removeOption(index + 1)}
                  onClick={() =>
                    setOptions((current) => current.filter((_, position) => position !== index))
                  }
                >
                  <X aria-hidden="true" />
                </Button>
              ) : null}
            </div>
          ))}
          {options.length < POLL_MAX_OPTIONS ? (
            /* Nút thêm lựa chọn */
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="justify-self-start"
              onClick={() => setOptions((current) => [...current, ""])}
            >
              <Plus aria-hidden="true" /> {t.addOption}
            </Button>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={multiple}
              onChange={(event) => setMultiple(event.target.checked)}
              className="size-4 accent-[var(--primary)]"
            />
            {t.multiple}
          </label>
          <div className="flex flex-wrap gap-2">
            {/* Nút Tạo bình chọn trong form */}
            <Button type="submit" size="sm" disabled={busy === "new"}>
              {t.create}
            </Button>
            {/* Nút Hủy */}
            <Button type="button" variant="ghost" size="sm" onClick={() => setCreating(false)}>
              {t.cancel}
            </Button>
          </div>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-foreground">
          {error}
        </p>
      ) : null}

      {polls.length === 0 && !creating ? (
        <p className="mt-4 text-sm text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="mt-4 grid gap-4">
          {polls.map((poll) => {
            const voters = pollVoterCount(poll);
            const leading = poll.closed || voters > 0 ? leadingOptionIds(poll) : [];
            const canManage = poll.createdBy === currentUserId || isOwner;
            const author = nameOf(poll.createdBy);
            return (
              <li key={poll.id} className="rounded-control bg-surface-muted p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold">{poll.question}</h3>
                    <p className="text-xs text-muted-foreground">
                      {author ? `${t.by(author)} · ` : ""}
                      {poll.multiple ? t.pickMany : t.pickOne} · {t.voters(voters)}
                    </p>
                  </div>
                  {poll.closed ? <Badge>{t.closed}</Badge> : null}
                </div>
                <ul className="mt-3 grid gap-2" aria-label={poll.question}>
                  {poll.options.map((option) => {
                    const chosen = poll.myOptionIds.includes(option.id);
                    const percent = voters
                      ? Math.round((option.voterIds.length / voters) * 100)
                      : 0;
                    const names = option.voterIds
                      .map((userId) => nameOf(userId))
                      .filter((name): name is string => Boolean(name));
                    return (
                      <li key={option.id}>
                        {/* Nút chọn một lựa chọn của bình chọn */}
                        <button
                          type="button"
                          aria-pressed={chosen}
                          disabled={poll.closed || busy === poll.id}
                          onClick={() => void toggle(poll, option.id)}
                          title={names.join(", ") || undefined}
                          className={cn(
                            "relative flex w-full items-center gap-3 overflow-hidden rounded-control bg-surface px-3 py-2.5 text-left text-sm shadow-[inset_0_0_0_1px_var(--border)] transition-colors enabled:hover:shadow-[inset_0_0_0_1px_var(--primary)] disabled:cursor-default",
                            chosen && "shadow-[inset_0_0_0_2px_var(--primary)]",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="absolute inset-y-0 left-0 bg-primary-soft"
                            style={{ width: `${percent}%` }}
                          />
                          <span
                            aria-hidden="true"
                            className={cn(
                              "relative grid size-5 shrink-0 place-items-center border border-border",
                              poll.multiple ? "rounded" : "rounded-full",
                              chosen && "border-primary bg-primary text-primary-foreground",
                            )}
                          >
                            {chosen ? <Check className="size-3.5" /> : null}
                          </span>
                          <span className="relative min-w-0 flex-1 font-semibold">
                            {option.label}
                            {leading.includes(option.id) ? (
                              <span className="ml-2 text-xs font-bold text-primary">
                                {t.leading}
                              </span>
                            ) : null}
                          </span>
                          <span className="relative shrink-0 text-xs text-muted-foreground">
                            {t.votes(option.voterIds.length)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {canManage ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {/* Nút đóng hoặc mở lại bình chọn */}
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy === poll.id}
                      onClick={() => void setClosed(poll, !poll.closed)}
                    >
                      {poll.closed ? t.reopen : t.close}
                    </Button>
                    {/* Nút xóa bình chọn */}
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy === poll.id}
                      aria-label={t.remove(poll.question)}
                      onClick={() => void remove(poll)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
