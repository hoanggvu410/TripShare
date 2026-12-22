"use client";

import * as React from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { PublicCommentDto, PublicCommentListDto } from "@/modules/community/domain/dto";
import { PUBLIC_COMMENT_MAX_LENGTH } from "@/modules/community/domain/engagement";
import { apiErrorMessage } from "@/modules/community/ui/api-errors";
import { engagementMessages } from "@/modules/community/ui/engagement/messages";
import { ReportDialog } from "@/modules/community/ui/engagement/report-dialog";
import { LocalTime } from "@/shared/format/local-time";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { cn } from "@/shared/utils";

export interface CommentsSectionProps {
  publicPlanId: string;
  initialPage: PublicCommentListDto;
  initialCount: number;
  /** null for signed-out viewers: they see a sign-in prompt instead of the form. */
  viewer: { name: string } | null;
  signInHref: string;
}

interface ErrorBody {
  error?: { code?: string; message?: string };
}

const COUNTER_WARNING_FROM = 900;

/** Đọc JSON từ phản hồi, lỗi thì trả null. */
async function readJson<T>(response: Response): Promise<(T & ErrorBody) | null> {
  return (await response.json().catch(() => null)) as (T & ErrorBody) | null;
}

/** Phần bình luận của plan công khai. */
export function CommentsSection({
  publicPlanId,
  initialPage,
  initialCount,
  viewer,
  signInHref,
}: CommentsSectionProps) {
  const base = `/api/v1/public-plans/${encodeURIComponent(publicPlanId)}/comments`;
  const locale = useLocale();
  const t = engagementMessages[locale].comments;
  /** Lấy thông báo lỗi theo ngôn ngữ. */
  const errorText = (body: ErrorBody | null, fallback: string) =>
    apiErrorMessage(locale, body?.error?.code, body?.error?.message ?? fallback);
  const [items, setItems] = React.useState(initialPage.items);
  const [nextCursor, setNextCursor] = React.useState(initialPage.nextCursor);
  const [count, setCount] = React.useState(initialCount);
  const [content, setContent] = React.useState("");
  const [posting, setPosting] = React.useState(false);
  const [postError, setPostError] = React.useState<string | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = React.useState<PublicCommentDto | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const focusHeadingOnClose = React.useRef(false);
  const textareaId = React.useId();
  const errorId = React.useId();

  const trimmedLength = content.trim().length;

  /** Gửi bình luận mới. */
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (posting || trimmedLength === 0) return;
    setPosting(true);
    setPostError(null);
    try {
      // Gọi API POST /api/v1/public-plans/{id}/comments: đăng bình luận.
      const response = await fetch(base, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const body = await readJson<PublicCommentDto>(response);
      if (!response.ok || !body?.id) {
        setPostError(response.status === 429 ? t.tooFast : errorText(body, t.postFailed));
        return;
      }
      setItems((current) => [body as PublicCommentDto, ...current]);
      setCount((current) => current + 1);
      setContent("");
    } catch {
      setPostError(t.postFailed);
    } finally {
      setPosting(false);
    }
  }

  /** Tải thêm bình luận. */
  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadError(null);
    try {
      // Gọi API GET /api/v1/public-plans/{id}/comments: tải thêm bình luận.
      const response = await fetch(`${base}?cursor=${encodeURIComponent(nextCursor)}`);
      const body = await readJson<PublicCommentListDto>(response);
      if (!response.ok || !body?.items) {
        setLoadError(errorText(body, t.loadFailed));
        return;
      }
      setItems((current) => [...current, ...body.items]);
      setNextCursor(body.nextCursor);
    } catch {
      setLoadError(t.loadFailed);
    } finally {
      setLoadingMore(false);
    }
  }

  /** Xác nhận xóa bình luận. */
  async function confirmDelete() {
    const target = pendingDelete;
    if (!target || deleting) return;
    setDeleting(true);
    try {
      // Gọi API DELETE /api/v1/public-plans/{id}/comments/{commentId}: xóa bình luận.
      const response = await fetch(`${base}/${encodeURIComponent(target.id)}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const body = await readJson<unknown>(response);
        toast.error(errorText(body, t.deleteFailed));
        return;
      }
      setItems((current) => current.filter((item) => item.id !== target.id));
      setCount((current) => Math.max(0, current - 1));
      focusHeadingOnClose.current = true;
      setPendingDelete(null);
    } catch {
      toast.error(t.deleteFailed);
    } finally {
      setDeleting(false);
    }
  }

  return (
    /* Khối bình luận */
    <section aria-labelledby="comments-heading" className="mt-14 max-w-3xl">
      <h2
        ref={headingRef}
        tabIndex={-1}
        id="comments-heading"
        className="font-display text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em]"
      >
        {t.heading} <span className="text-muted-foreground tabular-nums">({count})</span>
      </h2>

      {viewer ? (
        /* Form viết bình luận */
        <form onSubmit={submit} className="mt-5" noValidate>
          <label htmlFor={textareaId} className="sr-only">
            {t.add}
          </label>
          {/* Ô nhập bình luận */}
          <textarea
            id={textareaId}
            name="content"
            rows={3}
            required
            maxLength={PUBLIC_COMMENT_MAX_LENGTH}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder={t.placeholder}
            aria-describedby={postError ? errorId : undefined}
            aria-invalid={postError ? true : undefined}
            className="block w-full resize-y rounded-control border-[1.5px] border-border bg-surface px-3.5 py-3 text-base leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-[0.8125rem] text-muted-foreground">{t.publicNote}</p>
            <p
              className={cn(
                "text-[0.8125rem] tabular-nums text-muted-foreground",
                content.length >= COUNTER_WARNING_FROM && "font-semibold text-foreground",
              )}
              aria-live={content.length >= COUNTER_WARNING_FROM ? "polite" : "off"}
            >
              {content.length}/{PUBLIC_COMMENT_MAX_LENGTH}
            </p>
          </div>
          {postError ? (
            <p id={errorId} role="alert" className="mt-2 text-sm font-semibold text-coral">
              {postError}
            </p>
          ) : null}
          {/* Nút đăng bình luận */}
          <Button
            type="submit"
            className="mt-3 w-full sm:w-auto"
            disabled={posting || trimmedLength === 0}
            aria-busy={posting || undefined}
          >
            {posting ? t.posting : t.post}
          </Button>
        </form>
      ) : (
        <p className="mt-5 text-secondary-foreground">
          {t.signInPrompt} {/* Link đăng nhập để bình luận */}
          <Link
            href={signInHref}
            className="font-bold text-primary underline-offset-4 hover:underline"
          >
            {t.signIn}
          </Link>
        </p>
      )}

      {items.length === 0 ? (
        <p className="mt-8 text-secondary-foreground">{t.empty}</p>
      ) : (
        <ol aria-label={t.list} className="mt-8 space-y-6">
          {items.map((comment) => (
            <li key={comment.id} className="flex gap-3">
              <Avatar
                name={comment.author.name}
                seed={comment.author.avatarSeed}
                size="sm"
                aria-hidden="true"
                className="mt-0.5"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2.5">
                  <p
                    className={cn(
                      "font-bold",
                      comment.author.deleted && "font-normal italic text-muted-foreground",
                    )}
                  >
                    {comment.author.name}
                  </p>
                  <LocalTime
                    value={comment.createdAt}
                    className="text-[0.8125rem] text-muted-foreground"
                  />
                </div>
                <p className="mt-1 whitespace-pre-wrap wrap-break-word leading-7 text-secondary-foreground">
                  {comment.content}
                </p>
              </div>
              {comment.canDelete ? (
                /* Nút xóa bình luận */
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t.delete}
                  onClick={() => setPendingDelete(comment)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              ) : null}
              {/* Báo cáo bình luận của người khác */}
              {viewer && !comment.isMine ? (
                <ReportDialog publicPlanId={publicPlanId} commentId={comment.id} compact />
              ) : null}
            </li>
          ))}
        </ol>
      )}

      {nextCursor ? (
        <div className="mt-6">
          {loadError ? (
            <p role="alert" className="mb-2 text-sm font-semibold text-coral">
              {loadError}
            </p>
          ) : null}
          {/* Nút tải thêm bình luận */}
          <Button
            type="button"
            variant="secondary"
            onClick={loadMore}
            disabled={loadingMore}
            aria-busy={loadingMore || undefined}
          >
            {loadError ? t.retry : loadingMore ? t.loading : t.loadMore}
          </Button>
        </div>
      ) : null}

      {/* Hộp thoại xác nhận xóa bình luận */}
      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            // The Delete button that opened the dialog was removed with its comment.
            if (!focusHeadingOnClose.current) return;
            focusHeadingOnClose.current = false;
            event.preventDefault();
            headingRef.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t.confirmTitle}</DialogTitle>
            <DialogDescription>{t.confirmBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            {/* Nút Hủy */}
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPendingDelete(null)}
              disabled={deleting}
            >
              {t.cancel}
            </Button>
            {/* Nút xác nhận xóa */}
            <Button type="button" variant="destructive" onClick={confirmDelete} disabled={deleting}>
              {deleting ? t.deleting : t.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
