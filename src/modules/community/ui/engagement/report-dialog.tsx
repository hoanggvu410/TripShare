"use client";

import * as React from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";

import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  type ReportReason,
} from "@/modules/community/domain/report";
import { apiErrorMessage } from "@/modules/community/ui/api-errors";
import { engagementMessages } from "@/modules/community/ui/engagement/messages";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

export interface ReportDialogProps {
  publicPlanId: string;
  /** Omitted: the plan itself is reported. */
  commentId?: string;
  /** The plan's public photos: the reader may report one of them instead of the whole plan. */
  photos?: ReadonlyArray<{ url: string; caption: string | null }>;
  /** Icon-only trigger, for a comment row. */
  compact?: boolean;
}

/** Plan 41 L14, L21: hộp thoại báo cáo một plan, một ảnh của plan hoặc một bình luận. */
export function ReportDialog({
  publicPlanId,
  commentId,
  photos = [],
  compact = false,
}: ReportDialogProps) {
  const locale = useLocale();
  const t = engagementMessages[locale].report;
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState<ReportReason>("spam");
  const [note, setNote] = React.useState("");
  /** Empty: the plan (or the comment) itself. */
  const [photoUrl, setPhotoUrl] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const baseId = React.useId();
  const label = commentId ? t.reportComment : t.reportPlan;

  /** Gửi báo cáo. */
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      // Gọi API POST /api/v1/public-plans/{id}/reports: báo cáo nội dung.
      const response = await fetch(
        `/api/v1/public-plans/${encodeURIComponent(publicPlanId)}/reports`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            commentId,
            photoUrl: photoUrl || undefined,
            reason,
            note: note.trim() || undefined,
          }),
        },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { code?: string; message?: string };
        } | null;
        setError(apiErrorMessage(locale, body?.error?.code, body?.error?.message ?? t.failed));
        return;
      }
      setOpen(false);
      setNote("");
      setPhotoUrl("");
      toast.success(t.thanks);
    } catch {
      setError(t.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {compact ? (
          /* Nút báo cáo bình luận */
          <Button type="button" variant="ghost" size="icon-sm" aria-label={label}>
            <Flag aria-hidden="true" />
          </Button>
        ) : (
          /* Nút báo cáo plan */
          <Button type="button" variant="link" size="sm" className="px-0 text-muted-foreground">
            <Flag aria-hidden="true" />
            {label}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>
        {/* Form chọn lý do báo cáo */}
        <form id={`${baseId}-form`} onSubmit={submit} className="grid gap-4">
          {!commentId && photos.length > 0 ? (
            <label className="grid gap-1.5 text-sm font-semibold">
              {t.about}
              {/* Ô chọn báo cáo cả plan hay một ảnh */}
              <select
                value={photoUrl}
                onChange={(event) => setPhotoUrl(event.target.value)}
                className="min-h-11 min-w-0 rounded-control border border-border bg-surface px-3 text-sm font-normal"
              >
                <option value="">{t.wholePlan}</option>
                {photos.map((photo, index) => (
                  <option key={photo.url} value={photo.url}>
                    {t.photo(index + 1, photo.caption)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">{t.reason}</legend>
            {REPORT_REASONS.map((value) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={`${baseId}-reason`}
                  value={value}
                  checked={reason === value}
                  onChange={() => setReason(value)}
                  className="size-4 accent-primary"
                />
                {t.reasons[value]}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-1.5 text-sm font-semibold">
            {t.note}
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={REPORT_NOTE_MAX}
              rows={3}
              className="rounded-control border border-border bg-surface px-3 py-2 text-sm font-normal"
            />
          </label>
          {error ? (
            <p role="alert" className="text-sm font-semibold text-coral">
              {error}
            </p>
          ) : null}
        </form>
        <DialogFooter>
          <DialogClose asChild>
            {/* Nút Hủy */}
            <Button type="button" variant="secondary">
              {t.cancel}
            </Button>
          </DialogClose>
          {/* Nút Gửi báo cáo */}
          <Button type="submit" form={`${baseId}-form`} disabled={pending}>
            {pending ? t.sending : t.send}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
