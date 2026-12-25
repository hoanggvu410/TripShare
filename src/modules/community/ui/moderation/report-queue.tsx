"use client";

import * as React from "react";
import Image from "next/image";
import { ExternalLink, Flag, ImageIcon, MessageSquare, Route } from "lucide-react";
import { toast } from "sonner";

import type {
  ReportQueueDto,
  ReportQueueItemDto,
  ReportQueueStatus,
} from "@/modules/community/domain/moderation";
import { REPORT_REASONS } from "@/modules/community/domain/report";
import { apiErrorMessage } from "@/modules/community/ui/api-errors";
import { moderationMessages } from "@/modules/community/ui/moderation/messages";
import { LocalTime } from "@/shared/format/local-time";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { cn } from "@/shared/utils";

export interface ReportQueueProps {
  initial: ReportQueueDto;
}

/** Khóa nhận diện một nhóm báo cáo (plan, một ảnh hoặc một bình luận). */
function itemKey(item: ReportQueueItemDto): string {
  return `${item.publicPlanId}:${item.comment?.id ?? item.photo?.id ?? "PLAN"}`;
}

/** Đọc thông báo lỗi từ phản hồi API theo ngôn ngữ. */
async function readError(
  response: Response,
  locale: "en" | "vi",
  fallback: string,
): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  return apiErrorMessage(locale, body?.error?.code, body?.error?.message ?? fallback);
}

/** Plan 41 L14b: hàng đợi báo cáo cho quản trị viên, có tab Đang mở / Đã xử lý. */
export function ReportQueue({ initial }: ReportQueueProps) {
  const locale = useLocale();
  const t = moderationMessages[locale];
  const [status, setStatus] = React.useState<ReportQueueStatus>(initial.status);
  const [items, setItems] = React.useState(initial.items);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  /** Tải lại hàng đợi theo trạng thái. */
  const load = async (next: ReportQueueStatus) => {
    setStatus(next);
    setConfirming(null);
    setLoading(true);
    setError(null);
    try {
      // Gọi API GET /api/v1/admin/reports?status=: lấy hàng đợi báo cáo.
      const response = await fetch(`/api/v1/admin/reports?status=${next}`, { cache: "no-store" });
      if (!response.ok) throw new Error(await readError(response, locale, t.failed));
      setItems(((await response.json()) as ReportQueueDto).items);
    } catch (cause) {
      setItems([]);
      setError(cause instanceof Error ? cause.message : t.failed);
    } finally {
      setLoading(false);
    }
  };

  /** Bỏ qua hoặc gỡ nội dung của một nhóm báo cáo. */
  const resolve = async (item: ReportQueueItemDto, action: "DISMISS" | "REMOVE") => {
    const key = itemKey(item);
    setBusy(key);
    try {
      // Gọi API POST /api/v1/admin/reports/resolve: đóng nhóm báo cáo.
      const response = await fetch("/api/v1/admin/reports/resolve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          publicPlanId: item.publicPlanId,
          commentId: item.comment?.id ?? null,
          photoId: item.photo?.id,
          action,
        }),
      });
      if (!response.ok) throw new Error(await readError(response, locale, t.failed));
      // Gỡ cả plan cũng đóng các báo cáo về ảnh và bình luận của plan đó.
      setItems((current) =>
        current.filter((other) =>
          action === "REMOVE" && !item.comment && !item.photo
            ? other.publicPlanId !== item.publicPlanId
            : itemKey(other) !== key,
        ),
      );
      setConfirming(null);
      toast.success(action === "REMOVE" ? t.doneRemoved : t.doneDismissed);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : t.failed);
    } finally {
      setBusy(null);
    }
  };

  /** Cho tác giả chia sẻ lại một plan đã bị gỡ. */
  const reinstate = async (item: ReportQueueItemDto) => {
    setBusy(itemKey(item));
    try {
      // Gọi API POST /api/v1/admin/public-plans/{publicPlanId}/reinstate: bỏ chặn chia sẻ lại.
      const response = await fetch(
        `/api/v1/admin/public-plans/${encodeURIComponent(item.publicPlanId)}/reinstate`,
        { method: "POST" },
      );
      if (!response.ok) throw new Error(await readError(response, locale, t.failed));
      setItems((current) =>
        current.map((other) =>
          other.publicPlanId === item.publicPlanId ? { ...other, planRemoved: false } : other,
        ),
      );
      toast.success(t.doneReinstated);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : t.failed);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-5">
      <div role="group" aria-label={t.tabs} className="flex gap-2">
        {(["open", "resolved"] as const).map((value) => (
          /* Nút chọn tab trạng thái báo cáo */
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            disabled={loading}
            onClick={() => void load(value)}
            className={cn(
              "min-h-10 rounded-full px-4 text-[0.9375rem] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              status === value
                ? "bg-foreground text-background"
                : "bg-surface-muted text-foreground hover:bg-surface-raised",
            )}
          >
            {value === "open" ? t.open : t.resolved}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground" role="status">
          {t.loading}
        </p>
      ) : error ? (
        <Card className="grid justify-items-start gap-3">
          <p role="alert">{error}</p>
          {/* Nút tải lại hàng đợi */}
          <Button variant="outline" size="sm" onClick={() => void load(status)}>
            {t.retry}
          </Button>
        </Card>
      ) : items.length === 0 ? (
        <Card variant="dashed" className="text-center text-muted-foreground">
          {status === "open" ? t.emptyOpen : t.emptyResolved}
        </Card>
      ) : (
        <ul className="grid gap-4" aria-label={status === "open" ? t.open : t.resolved}>
          {items.map((item) => {
            const key = itemKey(item);
            const isComment = item.comment !== null;
            const isPhoto = item.photo !== null;
            const removeLabel = isComment
              ? t.removeComment
              : isPhoto
                ? t.removePhoto
                : t.removePlan;
            return (
              <li key={key}>
                <Card className="grid gap-4" aria-label={item.planTitle}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={isComment || isPhoto ? "yellow" : "primary"}>
                      {isComment ? (
                        <MessageSquare className="mr-1 size-3.5" aria-hidden="true" />
                      ) : isPhoto ? (
                        <ImageIcon className="mr-1 size-3.5" aria-hidden="true" />
                      ) : (
                        <Route className="mr-1 size-3.5" aria-hidden="true" />
                      )}
                      {isComment ? t.comment : isPhoto ? t.photo : t.plan}
                    </Badge>
                    <Badge variant="coral">
                      <Flag className="mr-1 size-3.5" aria-hidden="true" />
                      {t.reports(item.reportCount)}
                    </Badge>
                    {REPORT_REASONS.filter((reason) => item.reasons[reason]).map((reason) => (
                      <Badge key={reason} variant="outline">
                        {t.reasons[reason]} × {item.reasons[reason]}
                      </Badge>
                    ))}
                    {item.planRemoved ? (
                      <Badge variant="outline">{t.blocked}</Badge>
                    ) : item.planStatus === "UNPUBLISHED" ? (
                      <Badge variant="outline">{t.unpublished}</Badge>
                    ) : null}
                  </div>

                  <div className="grid gap-1">
                    <h2 className="font-display text-xl font-extrabold leading-tight">
                      {item.planTitle}
                    </h2>
                    <p className="text-sm text-muted-foreground">{t.by(item.planAuthorName)}</p>
                  </div>

                  {item.comment ? (
                    <blockquote className="rounded-[0.75rem] bg-surface-muted px-4 py-3 text-[0.9375rem]">
                      {item.comment.deleted ? (
                        <span className="italic text-muted-foreground">{t.commentHidden}</span>
                      ) : (
                        <>
                          <span className="whitespace-pre-wrap break-words">
                            {item.comment.content}
                          </span>
                          {item.comment.authorName ? (
                            <span className="mt-1 block text-xs text-muted-foreground">
                              — {item.comment.authorName}
                            </span>
                          ) : null}
                        </>
                      )}
                    </blockquote>
                  ) : null}

                  {item.photo ? (
                    item.photo.url ? (
                      <figure className="grid justify-items-start gap-1.5">
                        <span className="relative block aspect-[4/3] w-full max-w-xs overflow-hidden rounded-[0.75rem] bg-surface-muted">
                          <Image
                            src={item.photo.url}
                            alt={t.photoAlt}
                            fill
                            sizes="20rem"
                            className="object-contain"
                            unoptimized
                          />
                        </span>
                        {item.photo.hidden ? (
                          <figcaption className="text-xs text-muted-foreground">
                            {t.photoHidden}
                          </figcaption>
                        ) : null}
                      </figure>
                    ) : (
                      <p className="text-sm italic text-muted-foreground">{t.photoGone}</p>
                    )
                  ) : null}

                  {item.notes.length ? (
                    <div className="grid gap-1.5">
                      <h3 className="text-sm font-bold">{t.notes}</h3>
                      <ul className="grid gap-1 text-sm text-muted-foreground">
                        {item.notes.map((note, index) => (
                          <li key={index} className="whitespace-pre-wrap break-words">
                            “{note}”
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <dl className="grid gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-flow-col sm:justify-start">
                    <div className="flex gap-1">
                      <dt>{t.first}:</dt>
                      <dd>
                        <LocalTime value={item.firstReportedAt} format="datetime" />
                      </dd>
                    </div>
                    <div className="flex gap-1">
                      <dt>{t.last}:</dt>
                      <dd>
                        <LocalTime value={item.lastReportedAt} format="datetime" />
                      </dd>
                    </div>
                    {item.resolution ? (
                      <div className="flex gap-1">
                        <dt>{t.resolvedOn}:</dt>
                        <dd>
                          {item.resolution.action === "REMOVED" ? t.removed : t.dismissed} ·{" "}
                          <LocalTime value={item.resolution.resolvedAt} format="datetime" />
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Liên kết mở lịch trình ở tab mới */}
                    <a
                      href={`/plans/${encodeURIComponent(item.publicPlanId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-primary hover:underline"
                    >
                      {t.openPlan}
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                    {status === "open" && confirming !== key ? (
                      <>
                        {/* Nút bỏ qua báo cáo */}
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => void resolve(item, "DISMISS")}
                        >
                          {t.dismiss}
                        </Button>
                        {/* Nút gỡ nội dung (cần xác nhận) */}
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => setConfirming(key)}
                        >
                          {removeLabel}
                        </Button>
                      </>
                    ) : null}
                    {status === "resolved" && !isComment && !isPhoto && item.planRemoved ? (
                      /* Nút cho tác giả chia sẻ lại plan đã bị gỡ */
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() => void reinstate(item)}
                      >
                        {t.reinstate}
                      </Button>
                    ) : null}
                  </div>

                  {status === "open" && confirming === key ? (
                    <div
                      role="alertdialog"
                      aria-label={removeLabel}
                      className="grid gap-3 rounded-[0.75rem] border border-crab/40 p-3"
                    >
                      <p className="text-sm font-semibold">
                        {isComment
                          ? t.confirmRemoveComment
                          : isPhoto
                            ? t.confirmRemovePhoto
                            : t.confirmRemovePlan}
                      </p>
                      <div className="flex gap-2">
                        {/* Nút xác nhận gỡ nội dung */}
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => void resolve(item, "REMOVE")}
                        >
                          {t.confirm}
                        </Button>
                        {/* Nút hủy gỡ nội dung */}
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => setConfirming(null)}
                        >
                          {t.cancel}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
