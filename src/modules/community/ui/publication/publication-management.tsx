"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  ImageIcon,
  RefreshCw,
  ShieldCheck,
  Upload,
  ShieldAlert,
  XCircle,
} from "lucide-react";

import { LocalTime } from "@/shared/format/local-time";
import { useLocale } from "@/shared/i18n/locale-provider";
import type { Locale } from "@/shared/i18n/locales";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import type { PublicPlanManagementDto } from "@/modules/community/domain/dto";
import { apiErrorMessage } from "@/modules/community/ui/api-errors";
import { publicationMessages } from "@/modules/community/ui/publication/messages";
import { spendTierLabel, spendTotalLabel } from "@/modules/community/ui/spend-label";
import { cn } from "@/shared/utils";

export interface PublicationManagementProps extends React.HTMLAttributes<HTMLElement> {
  tripId: string;
  tripName: string;
  destination: string;
  description?: string | null;
  /**
   * The Trip's current cover key (M9-F5). `undefined` while it is unknown, which hides the
   * republish hint; the public cover only changes when the owner republishes.
   */
  tripCoverKey?: string | null;
  /**
   * Wave D: ids of the Trip's photos now, in order. `undefined` while they are unknown, which
   * hides the photo lines. Public photos only change when the owner republishes (D-D8).
   */
  tripPhotoIds?: string[];
}

interface PublicationFields {
  title: string;
  destination: string;
  description: string;
}

type LoadState = "loading" | "ready" | "never-published" | "error";
type PendingAction = "publish" | "unpublish" | null;

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
}

/** Lấy giá trị ban đầu cho form xuất bản. */
function fieldsFromPublication(publication: PublicPlanManagementDto): PublicationFields {
  return {
    title: publication.title,
    destination: publication.destination,
    description: publication.description ?? "",
  };
}

/** Đọc thông tin lỗi từ phản hồi API. */
async function readApiError(response: Response): Promise<ApiErrorBody> {
  const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
  return body ?? {};
}

/** Chọn thông báo lỗi để hiển thị. */
function errorMessage(response: Response, body: ApiErrorBody, locale: Locale): string {
  return apiErrorMessage(
    locale,
    body.error?.code,
    body.error?.message ?? publicationMessages[locale].requestFailed(response.status),
  );
}

/** Hiển thị ngày xuất bản. */
function PublicationDate({ value }: { value: string }) {
  const t = publicationMessages[useLocale()];
  if (Number.isNaN(Date.parse(value))) return <>{t.unknownDate}</>;
  return <LocalTime value={value} format="datetime" />;
}

/** Phần xuất bản chuyến đi thành plan công khai. */
export function PublicationManagement({
  tripId,
  tripName,
  destination,
  description = null,
  tripCoverKey,
  tripPhotoIds,
  className,
  ...props
}: PublicationManagementProps) {
  const locale = useLocale();
  const t = publicationMessages[locale];
  const initialFields = React.useMemo<PublicationFields>(
    () => ({ title: tripName, destination, description: description ?? "" }),
    [description, destination, tripName],
  );
  const [loadState, setLoadState] = React.useState<LoadState>("loading");
  const [publication, setPublication] = React.useState<PublicPlanManagementDto | null>(null);
  const [fields, setFields] = React.useState<PublicationFields>(initialFields);
  // Wave I (I-D3): on for a first publish; afterwards the choice stored at the last publish.
  const [showSpend, setShowSpend] = React.useState(true);
  const [pendingAction, setPendingAction] = React.useState<PendingAction>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [mutationError, setMutationError] = React.useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const titleId = React.useId();
  const destinationId = React.useId();
  const descriptionId = React.useId();
  const showSpendId = React.useId();
  const baseUrl = `/api/v1/trips/${encodeURIComponent(tripId)}/publication`;
  const busy = pendingAction !== null;

  /** Tải trạng thái xuất bản hiện tại. */
  const fetchPublication = React.useCallback(async () => {
    try {
      // Gọi API GET /api/v1/trips/{tripId}/publication: lấy trạng thái xuất bản.
      const response = await fetch(baseUrl, { cache: "no-store" });
      if (response.ok) {
        const nextPublication = (await response.json()) as PublicPlanManagementDto;
        setPublication(nextPublication);
        setFields(fieldsFromPublication(nextPublication));
        setShowSpend(nextPublication.showSpend);
        setLoadState("ready");
        return;
      }

      const body = await readApiError(response);
      if (response.status === 404 && body.error?.code === "PUBLICATION_NOT_FOUND") {
        setPublication(null);
        setFields(initialFields);
        setShowSpend(true);
        setLoadState("never-published");
        return;
      }

      throw new Error(errorMessage(response, body, locale));
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : publicationMessages[locale].loadFailed);
      setLoadState("error");
    }
  }, [baseUrl, initialFields, locale]);

  React.useEffect(() => {
    // The request reaches its first await before it can update component state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchPublication();
  }, [fetchPublication]);

  /** Gửi yêu cầu xuất bản. */
  const publish = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMutationError(null);
    setPendingAction("publish");

    try {
      // Gọi API POST /api/v1/trips/{tripId}/publication: xuất bản.
      const response = await fetch(baseUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: fields.title.trim(),
          destination: fields.destination.trim(),
          description: fields.description.trim() || null,
          showSpend,
        }),
      });
      if (!response.ok) {
        const body = await readApiError(response);
        throw new Error(errorMessage(response, body, locale));
      }

      const nextPublication = (await response.json()) as PublicPlanManagementDto;
      setPublication(nextPublication);
      setFields(fieldsFromPublication(nextPublication));
      setShowSpend(nextPublication.showSpend);
      setLoadState("ready");
    } catch (cause) {
      setMutationError(cause instanceof Error ? cause.message : t.publishFailed);
    } finally {
      setPendingAction(null);
    }
  };

  /** Gỡ plan công khai. */
  const unpublish = async () => {
    setMutationError(null);
    setPendingAction("unpublish");

    try {
      // Gọi API DELETE /api/v1/trips/{tripId}/publication: gỡ công khai.
      const response = await fetch(baseUrl, { method: "DELETE" });
      if (!response.ok) {
        const body = await readApiError(response);
        throw new Error(errorMessage(response, body, locale));
      }

      setPublication((current) =>
        current === null ? current : { ...current, status: "UNPUBLISHED" },
      );
      setConfirmOpen(false);
    } catch (cause) {
      setMutationError(cause instanceof Error ? cause.message : t.unpublishFailed);
    } finally {
      setPendingAction(null);
    }
  };

  if (loadState === "loading") {
    return (
      <Card
        className={cn("overflow-hidden", className)}
        aria-busy="true"
        aria-label={t.loading}
        {...props}
      >
        <div className="animate-pulse space-y-5" role="status">
          <span className="sr-only">{t.loading}</span>
          <div className="h-10 w-10 rounded-control bg-primary-soft" />
          <div className="h-5 w-48 rounded bg-surface-muted" />
          <div className="h-4 w-full max-w-xl rounded bg-surface-muted" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="h-10 rounded-control bg-surface-muted" />
            <div className="h-10 rounded-control bg-surface-muted" />
          </div>
        </div>
      </Card>
    );
  }

  if (loadState === "error") {
    return (
      <Card className={cn("border-coral/30", className)} {...props}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-coral-soft text-foreground">
            <XCircle aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{t.loadFailedTitle}</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground" role="alert">
              {loadError}
            </p>
          </div>
          {/* Nút Thử lại */}
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setLoadError(null);
              setLoadState("loading");
              void fetchPublication();
            }}
          >
            <RefreshCw aria-hidden="true" />
            {t.retry}
          </Button>
        </div>
      </Card>
    );
  }

  const isPublished = publication?.status === "PUBLISHED";
  const hasPublication = publication !== null;
  // Plan 41 L14c: an admin removed the plan; the server refuses to publish it again.
  const removed = publication?.removed === true;
  const submitLabel = hasPublication ? t.update : t.publish;
  const pendingLabel = hasPublication ? t.updating : t.publishing;
  // What the last publish made public; nothing when the owner hid the cost (I-D3).
  const publishedSpend = !publication?.showSpend
    ? null
    : publication.spend
      ? t.lastShared(
          `${spendTotalLabel(publication.spend, locale)}${
            publication.spend.tier ? ` · ${spendTierLabel(publication.spend.tier, locale)}` : ""
          }`,
        )
      : t.noExpenses;
  const coverOutdated =
    publication !== null &&
    tripCoverKey !== undefined &&
    (tripCoverKey ?? null) !== (publication.coverKey ?? null);
  // The public photos are the ones copied at the last publish, in that order.
  const photosOutdated =
    publication !== null &&
    tripPhotoIds !== undefined &&
    (tripPhotoIds.length !== publication.publishedPhotoIds.length ||
      tripPhotoIds.some((id, index) => id !== publication.publishedPhotoIds[index]));

  return (
    /* Khối xuất bản chuyến đi */
    <section
      className={cn("min-w-0 scroll-mt-4", className)}
      aria-labelledby={`${titleId}-heading`}
      aria-busy={busy || undefined}
      {...props}
    >
      <div>
        <div className="mb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h2
                id={`${titleId}-heading`}
                className="font-display text-[1.375rem] font-extrabold tracking-[-0.02em]"
              >
                {t.heading}
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t.lead}</p>
            </div>
            <Badge
              variant={
                isPublished ? "primary" : removed ? "coral" : hasPublication ? "outline" : "neutral"
              }
              className="shrink-0 whitespace-nowrap"
            >
              {isPublished
                ? t.shared
                : removed
                  ? t.removed
                  : hasPublication
                    ? t.stopped
                    : t.notShared}
            </Badge>
          </div>
        </div>

        <div>
          {publication ? (
            <div className="mb-5 flex flex-col gap-2 rounded-control bg-primary-soft p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span className="inline-flex items-center gap-2 font-semibold">
                <CalendarClock className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  {isPublished ? t.sharedOn : t.lastSharedOn}{" "}
                  <span className="whitespace-nowrap">
                    <PublicationDate value={publication.publishedAt} />
                  </span>
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                <span>
                  {t.days(publication.durationDays)} · {t.sharedBy(publication.author.name)}
                </span>
                {isPublished ? (
                  /* Link xem bản công khai */
                  <Link
                    href={`/plans/${publication.id}`}
                    className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t.viewPublic}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                ) : null}
              </span>
            </div>
          ) : (
            <div className="mb-5 flex items-start gap-3 rounded-control bg-surface-muted p-4 text-sm leading-6">
              <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <p>{t.checkNames}</p>
            </div>
          )}

          {removed ? (
            <p
              role="status"
              className="flex items-start gap-3 rounded-control border border-coral/25 bg-coral-soft p-4 text-sm leading-6"
            >
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-coral" aria-hidden="true" />
              <span>{t.removedBody}</span>
            </p>
          ) : (
            <>
              {coverOutdated ? (
                <p className="mb-5 flex items-start gap-3 rounded-control bg-surface-muted p-4 text-sm leading-6">
                  <ImageIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    <span className="font-semibold">{t.coverOutdated}</span>
                  </span>
                </p>
              ) : null}

              {photosOutdated ? (
                <p className="mb-5 flex items-start gap-3 rounded-control bg-surface-muted p-4 text-sm leading-6">
                  <ImageIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="font-semibold">{t.photosOutdated}</span>
                </p>
              ) : null}
              {tripPhotoIds !== undefined && tripPhotoIds.length > 0 ? (
                <p className="mb-4 text-sm text-secondary-foreground">
                  {t.photosPublic(tripPhotoIds.length)}
                </p>
              ) : null}

              {/* Form xuất bản plan */}
              <form onSubmit={publish} className="grid gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-sm font-semibold" htmlFor={titleId}>
                    {t.name}
                    {/* Ô nhập tiêu đề công khai */}
                    <Input
                      id={titleId}
                      name="title"
                      value={fields.title}
                      onChange={(event) =>
                        setFields((current) => ({ ...current, title: event.target.value }))
                      }
                      required
                      disabled={busy}
                      autoComplete="off"
                    />
                  </label>
                  <label className="grid gap-1.5 text-sm font-semibold" htmlFor={destinationId}>
                    {t.destination}
                    {/* Ô nhập điểm đến công khai */}
                    <Input
                      id={destinationId}
                      name="destination"
                      value={fields.destination}
                      onChange={(event) =>
                        setFields((current) => ({ ...current, destination: event.target.value }))
                      }
                      required
                      disabled={busy}
                      autoComplete="off"
                    />
                  </label>
                </div>

                <label className="grid gap-1.5 text-sm font-semibold" htmlFor={descriptionId}>
                  {t.description}{" "}
                  <span className="font-normal text-muted-foreground">{t.optional}</span>
                  {/* Ô nhập mô tả */}
                  <textarea
                    id={descriptionId}
                    name="description"
                    value={fields.description}
                    onChange={(event) =>
                      setFields((current) => ({ ...current, description: event.target.value }))
                    }
                    disabled={busy}
                    rows={3}
                    className="min-h-24 w-full resize-y rounded-[0.75rem] border border-border-strong bg-surface px-3.5 py-3 text-[0.9375rem] font-normal text-foreground outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/80 hover:border-foreground/60 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-60"
                  />
                </label>

                <div className="grid gap-1">
                  <label
                    htmlFor={showSpendId}
                    className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold has-disabled:cursor-not-allowed has-disabled:opacity-60"
                  >
                    {/* Ô chọn hiện tổng chi phí */}
                    <input
                      id={showSpendId}
                      type="checkbox"
                      name="showSpend"
                      checked={showSpend}
                      onChange={(event) => setShowSpend(event.target.checked)}
                      disabled={busy}
                      aria-describedby={`${showSpendId}-hint${publishedSpend ? ` ${showSpendId}-shared` : ""}`}
                      className="size-5 shrink-0 accent-primary"
                    />
                    {t.showSpend}
                  </label>
                  <p
                    id={`${showSpendId}-hint`}
                    className="pl-8 text-sm leading-6 text-muted-foreground"
                  >
                    {t.showSpendHint}
                  </p>
                  {publishedSpend ? (
                    <p
                      id={`${showSpendId}-shared`}
                      className="pl-8 text-sm font-semibold leading-6 text-secondary-foreground"
                    >
                      {publishedSpend}
                    </p>
                  ) : null}
                </div>

                {mutationError ? (
                  <p
                    className="rounded-control border border-coral/25 bg-coral-soft px-3 py-2 text-sm text-foreground"
                    role="alert"
                  >
                    {mutationError}
                  </p>
                ) : null}

                <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-end">
                  {isPublished ? (
                    /* Nút Gỡ công khai */
                    <Button
                      type="button"
                      variant="ghost"
                      className="text-stamp"
                      disabled={busy}
                      onClick={() => {
                        setMutationError(null);
                        setConfirmOpen(true);
                      }}
                    >
                      {t.stop}
                    </Button>
                  ) : null}
                  {/* Nút Xuất bản */}
                  <Button type="submit" disabled={busy}>
                    {pendingAction === "publish" ? (
                      <RefreshCw className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload aria-hidden="true" />
                    )}
                    {pendingAction === "publish" ? pendingLabel : submitLabel}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Hộp thoại xác nhận gỡ công khai */}
      <Dialog
        open={confirmOpen}
        onOpenChange={(nextOpen) => {
          if (!busy) setConfirmOpen(nextOpen);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.confirmTitle}</DialogTitle>
            <DialogDescription>{t.confirmBody}</DialogDescription>
          </DialogHeader>
          {mutationError ? (
            <p
              className="rounded-control border border-coral/25 bg-coral-soft px-3 py-2 text-sm text-foreground"
              role="alert"
            >
              {mutationError}
            </p>
          ) : null}
          <DialogFooter>
            {/* Nút giữ lại bản công khai */}
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirmOpen(false)}
            >
              {t.keep}
            </Button>
            {/* Nút xác nhận gỡ */}
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void unpublish()}
            >
              {pendingAction === "unpublish" ? (
                <RefreshCw className="animate-spin" aria-hidden="true" />
              ) : null}
              {pendingAction === "unpublish" ? t.stopping : t.confirmStop}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
