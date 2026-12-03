"use client";

import * as React from "react";
import { Check, ImageIcon, RefreshCw, XCircle } from "lucide-react";

import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { tripApiErrorText } from "@/modules/trips/ui/messages";
import { COVER_GROUPS, COVERS, getCover, isCoverKey } from "@/shared/covers/catalog";
import { useLocale } from "@/shared/i18n/locale-provider";
import type { Locale } from "@/shared/i18n/locales";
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
import { TripCover } from "@/shared/ui/trip-cover";
import { cn } from "@/shared/utils";

// M9-F5 (plan 26 §3.4): curated cover picker in "Manage & share". The cover is read from and
// written to the trips API (`GET /trips/:tripId`, `PUT /trips/:tripId/cover`); the server stays
// authoritative for the OWNER-only rule, the UI only mirrors it.

export type TripCoverState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; coverKey: string | null; canEdit: boolean };

interface TripCoverDto {
  coverKey: string | null;
  currentUserRole?: "OWNER" | "MEMBER";
}

/** Đọc thông báo lỗi từ phản hồi API khi đổi ảnh bìa. */
async function readErrorMessage(response: Response, fallback: string, locale: Locale) {
  const body = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  return tripApiErrorText(locale, body?.error, fallback);
}

/** The catalog name in the page language; the catalog itself is English. */
/** Lấy tên ảnh bìa theo ngôn ngữ trang. */
function coverLabel(locale: Locale, key: string, label: string) {
  return tripPagesMessages[locale].cover.labels[key] ?? label;
}

/** Tạo địa chỉ API của một chuyến đi. */
function tripUrl(tripId: string) {
  return `/api/v1/trips/${encodeURIComponent(tripId)}`;
}

/** Loads the Trip's current cover and role when "Manage & share" opens. */
/** Hook tải ảnh bìa hiện tại và vai trò của người dùng. */
export function useTripCover(tripId: string) {
  const locale = useLocale();
  const t = tripPagesMessages[locale].cover;
  const [state, setState] = React.useState<TripCoverState>({ status: "loading" });
  const url = tripUrl(tripId);

  /** Gọi API lấy ảnh bìa của chuyến đi. */
  const load = React.useCallback(async () => {
    try {
      // Gọi API GET /api/v1/trips/{tripId}: lấy ảnh bìa hiện tại.
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, t.loadFailedStatus(response.status), locale),
        );
      }
      const trip = (await response.json()) as TripCoverDto;
      setState({
        status: "ready",
        coverKey: trip.coverKey ?? null,
        canEdit: trip.currentUserRole === "OWNER",
      });
    } catch (cause) {
      setState({
        status: "error",
        message: cause instanceof Error ? cause.message : t.loadFailed,
      });
    }
  }, [url, t, locale]);

  React.useEffect(() => {
    // The request reaches its first await before it can update component state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  /** Tải lại ảnh bìa sau khi lỗi. */
  const retry = React.useCallback(() => {
    setState({ status: "loading" });
    void load();
  }, [load]);

  /** Cập nhật khóa ảnh bìa trong state. */
  const setCoverKey = React.useCallback((coverKey: string | null) => {
    setState((current) => (current.status === "ready" ? { ...current, coverKey } : current));
  }, []);

  return { state, retry, setCoverKey };
}

/** Một lựa chọn ảnh bìa (radio kèm hình). */
function CoverOption({
  name,
  value,
  label,
  coverKey,
  destination,
  checked,
  disabled,
  onSelect,
}: {
  name: string;
  value: string;
  label: string;
  coverKey: string | null;
  destination: string;
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <label
      className={cn(
        "group relative grid cursor-pointer gap-2 rounded-control bg-surface p-1.5 shadow-[inset_0_0_0_1px_var(--border)] transition-shadow hover:shadow-[inset_0_0_0_1px_var(--border-strong)]",
        "has-[:checked]:bg-primary-soft has-[:checked]:shadow-[inset_0_0_0_2px_var(--primary)]",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        "has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60",
      )}
    >
      {/* Nút chọn một ảnh bìa */}
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        className="sr-only"
      />
      <TripCover
        coverKey={coverKey}
        destination={destination}
        size={800}
        sizes="(min-width: 640px) 14rem, 45vw"
        className="aspect-video w-full rounded-control"
      />
      <span className="flex min-h-6 items-center justify-between gap-2 px-1 pb-0.5 text-sm font-semibold leading-5">
        {label}
        <Check
          className="size-4 shrink-0 text-primary opacity-0 group-has-[:checked]:opacity-100"
          aria-hidden="true"
        />
      </span>
    </label>
  );
}

const NO_COVER_VALUE = "none";

export interface TripCoverSettingsProps {
  id?: string;
  tripId: string;
  destination: string;
  state: TripCoverState;
  onRetry: () => void;
  onCoverChange: (coverKey: string | null) => void;
}

/** Phần cài đặt đổi ảnh bìa chuyến đi. */
export function TripCoverSettings({
  id,
  tripId,
  destination,
  state,
  onRetry,
  onCoverChange,
}: TripCoverSettingsProps) {
  const headingId = React.useId();
  const radioName = React.useId();
  const locale = useLocale();
  const t = tripPagesMessages[locale].cover;
  const formRef = React.useRef<HTMLFormElement>(null);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const currentKey = state.status === "ready" ? state.coverKey : null;
  const currentCover = getCover(currentKey);
  const currentLabel = currentCover
    ? coverLabel(locale, currentCover.key, currentCover.label)
    : t.noCover;
  const unchanged = draft === currentKey;

  /** Mở hoặc đóng hộp chọn ảnh bìa. */
  const openChange = (nextOpen: boolean) => {
    if (saving) return;
    if (nextOpen) {
      // A key that left the catalog behaves like "No cover" (plan 26 §3.2).
      setDraft(isCoverKey(currentKey) ? currentKey : null);
      setSaveError(null);
      setNotice(null);
    }
    setPickerOpen(nextOpen);
  };

  /** Lưu ảnh bìa đã chọn lên server. */
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state.status !== "ready" || saving || unchanged) return;
    const previous = state.coverKey;
    const next = draft;

    setSaving(true);
    setSaveError(null);
    // Optimistic: the preview and the republish hint follow the choice while the request runs.
    onCoverChange(next);
    try {
      // Gọi API PUT /api/v1/trips/{tripId}/cover: lưu ảnh bìa.
      const response = await fetch(`${tripUrl(tripId)}/cover`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ coverKey: next }),
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, t.saveFailedStatus(response.status), locale),
        );
      }
      const trip = (await response.json()) as TripCoverDto;
      const saved = trip.coverKey ?? null;
      onCoverChange(saved);
      setPickerOpen(false);
      const savedCover = getCover(saved);
      setNotice(
        saved
          ? t.coverSet({
              label: savedCover ? coverLabel(locale, savedCover.key, savedCover.label) : t.aPhoto,
            })
          : t.removed,
      );
    } catch (cause) {
      onCoverChange(previous);
      setSaveError(cause instanceof Error ? cause.message : t.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    /* Khối đổi ảnh bìa */
    <section
      id={id}
      aria-labelledby={headingId}
      aria-busy={saving || undefined}
      className="min-w-0 scroll-mt-4"
    >
      <h2 id={headingId} className="font-display text-[1.375rem] font-extrabold tracking-[-0.02em]">
        {t.heading}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t.hint}</p>

      {state.status === "loading" ? (
        <div className="mt-4" role="status" aria-label={t.loadingLabel}>
          <span className="sr-only">{t.loadingText}</span>
          <div className="aspect-video w-full animate-pulse rounded-card bg-surface-muted" />
          <div className="mt-3 h-5 w-40 animate-pulse rounded bg-surface-muted" />
        </div>
      ) : state.status === "error" ? (
        <div className="mt-4 flex flex-col gap-3 rounded-card border border-coral/30 bg-coral-soft p-4 sm:flex-row sm:items-start">
          <XCircle className="size-5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-sm leading-6" role="alert">
            {state.message}
          </p>
          {/* Nút Thử lại */}
          <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
            <RefreshCw aria-hidden="true" />
            {t.retry}
          </Button>
        </div>
      ) : (
        <>
          <TripCover
            coverKey={state.coverKey}
            destination={destination}
            size={800}
            loading="eager"
            sizes="(min-width: 1024px) 30rem, 100vw"
            className="mt-4 aspect-[21/9] w-full rounded-control shadow-[inset_0_0_0_1px_var(--border)]"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              <span className="text-muted-foreground">{t.current}</span>
              <span className="font-semibold">{currentLabel}</span>
            </p>
            {state.canEdit ? (
              /* Hộp thoại chọn ảnh bìa */
              <Dialog open={pickerOpen} onOpenChange={openChange}>
                <DialogTrigger asChild>
                  {/* Nút Đổi ảnh bìa */}
                  <Button type="button" variant="secondary">
                    <ImageIcon aria-hidden="true" />
                    {t.change}
                  </Button>
                </DialogTrigger>
                <DialogContent
                  className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto overscroll-contain"
                  onOpenAutoFocus={(event) => {
                    // Land on the selected option so arrow keys move from the current cover.
                    const checked = formRef.current?.querySelector<HTMLInputElement>(
                      "input[type=radio]:checked",
                    );
                    if (checked) {
                      event.preventDefault();
                      checked.focus();
                    }
                  }}
                >
                  <DialogHeader>
                    <DialogTitle>{t.pickerTitle}</DialogTitle>
                    <DialogDescription>{t.pickerDescription}</DialogDescription>
                  </DialogHeader>
                  {/* Form chọn ảnh bìa */}
                  <form
                    ref={formRef}
                    onSubmit={save}
                    aria-busy={saving || undefined}
                    className="grid gap-5"
                  >
                    <fieldset className="min-w-0 space-y-5">
                      <legend className="sr-only">{t.heading}</legend>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <CoverOption
                          name={radioName}
                          value={NO_COVER_VALUE}
                          label={t.noCover}
                          coverKey={null}
                          destination={destination}
                          checked={draft === null}
                          disabled={saving}
                          onSelect={() => setDraft(null)}
                        />
                      </div>
                      {COVER_GROUPS.map((group) => (
                        <fieldset key={group.key} className="min-w-0">
                          <legend className="mb-3 text-sm font-semibold text-secondary-foreground">
                            {t.groups[group.key] ?? group.label}
                          </legend>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                            {COVERS.filter((cover) => cover.group === group.key).map((cover) => (
                              <CoverOption
                                key={cover.key}
                                name={radioName}
                                value={cover.key}
                                label={coverLabel(locale, cover.key, cover.label)}
                                coverKey={cover.key}
                                destination={destination}
                                checked={draft === cover.key}
                                disabled={saving}
                                onSelect={() => setDraft(cover.key)}
                              />
                            ))}
                          </div>
                        </fieldset>
                      ))}
                    </fieldset>

                    {saveError ? (
                      <p
                        className="rounded-control border border-coral/25 bg-coral-soft px-3 py-2 text-sm text-foreground"
                        role="alert"
                      >
                        {saveError}
                      </p>
                    ) : null}

                    <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 border-t border-border bg-surface px-6 py-4">
                      <DialogClose asChild>
                        {/* Nút Hủy */}
                        <Button type="button" variant="secondary" disabled={saving}>
                          {t.cancel}
                        </Button>
                      </DialogClose>
                      {/* Nút Lưu ảnh bìa */}
                      <Button type="submit" disabled={saving || unchanged}>
                        {saving ? <RefreshCw className="animate-spin" aria-hidden="true" /> : null}
                        {saving ? t.saving : t.save}
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            ) : (
              <p className="text-sm text-muted-foreground">{t.ownerOnly}</p>
            )}
          </div>
        </>
      )}
      <p role="status" className={cn("text-sm font-semibold text-primary", notice && "mt-3")}>
        {notice}
      </p>
    </section>
  );
}
