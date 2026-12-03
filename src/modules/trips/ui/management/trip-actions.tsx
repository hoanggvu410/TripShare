"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";

import { tripApiErrorText, tripsMessages } from "@/modules/trips/ui/messages";
import { useLocale } from "@/shared/i18n/locale-provider";
import type { Locale } from "@/shared/i18n/locales";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils";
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

/** Gọi API thay đổi chuyến đi. */
async function mutate(locale: Locale, path: string, method: string, body?: unknown) {
  // Gọi API chung cho thao tác chuyến đi.
  const response = await fetch(path, {
    method,
    ...(body
      ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
      : {}),
  });
  const payload =
    response.status === 204
      ? null
      : ((await response.json()) as { error?: { code?: string; message?: string } });
  if (!response.ok)
    throw new Error(tripApiErrorText(locale, payload?.error, tripsMessages[locale].actions.failed));
}

const PLAN_MODES = ["EDIT", "VIEW"] as const;

const headingClass = "font-display text-[1.375rem] font-extrabold tracking-[-0.02em]";

/** Owner setting: who may edit the plan. Each option is a toggle button (`aria-pressed`). */
/** Cài đặt cho phép thành viên sửa lịch trình. */
export function PlanModeSettings({
  tripId,
  planMode,
  id,
}: {
  tripId: string;
  planMode: "VIEW" | "EDIT";
  id?: string;
}) {
  const router = useRouter();
  const locale = useLocale();
  const t = tripsMessages[locale].actions;
  const baseId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  /** Đổi chế độ xem hoặc sửa. */
  async function changeMode(mode: "VIEW" | "EDIT") {
    if (mode === planMode) return;
    setPending(true);
    setError(undefined);
    try {
      // Gọi API PATCH /api/v1/trips/{tripId}/plan-mode: đổi quyền sửa lịch trình.
      await mutate(locale, `/api/v1/trips/${tripId}/plan-mode`, "PATCH", { mode });
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t.failed);
    } finally {
      setPending(false);
    }
  }
  return (
    /* Khối quyền chỉnh sửa lịch trình */
    <section id={id} aria-labelledby={`${baseId}-heading`} className="min-w-0 scroll-mt-4">
      <h2 id={`${baseId}-heading`} className={headingClass}>
        {t.planHeading}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t.planHint}</p>
      {error ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-stamp">
          {error}
        </p>
      ) : null}
      <div role="group" aria-label={t.planGroup} className="mt-4 grid gap-2.5">
        {PLAN_MODES.map((mode) => {
          const option = { mode, ...t.modes[mode] };
          const current = option.mode === planMode;
          return (
            /* Nút chọn chế độ xem hoặc sửa */
            <button
              key={option.mode}
              type="button"
              aria-pressed={current}
              aria-labelledby={`${baseId}-${option.mode}`}
              aria-describedby={`${baseId}-${option.mode}-description`}
              disabled={pending}
              onClick={() => changeMode(option.mode)}
              className={cn(
                "flex w-full items-start gap-3 rounded-card px-4 py-3.5 text-left outline-none transition-[background-color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                current
                  ? "bg-primary-soft shadow-[inset_0_0_0_2px_var(--primary)]"
                  : "bg-surface shadow-[inset_0_0_0_1px_var(--border)] hover:shadow-[inset_0_0_0_1px_var(--border-strong)]",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 size-5 shrink-0 rounded-full",
                  current
                    ? "shadow-[inset_0_0_0_6px_var(--primary)]"
                    : "shadow-[inset_0_0_0_2px_var(--border-strong)]",
                )}
              />
              <span className="min-w-0">
                <span id={`${baseId}-${option.mode}`} className="block font-bold">
                  {option.label}
                </span>
                <span
                  id={`${baseId}-${option.mode}-description`}
                  className="block text-sm text-secondary-foreground"
                >
                  {option.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Owner action: delete the trip after a confirmation dialog. */
/** Phần xóa chuyến đi. */
export function DeleteTripSection({ tripId, id }: { tripId: string; id?: string }) {
  const router = useRouter();
  const locale = useLocale();
  const t = tripsMessages[locale].actions;
  const baseId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  /** Xác nhận xóa chuyến đi. */
  async function remove() {
    setPending(true);
    setError(undefined);
    try {
      // Gọi API DELETE /api/v1/trips/{tripId}: xóa chuyến đi.
      await mutate(locale, `/api/v1/trips/${tripId}`, "DELETE");
      router.push("/trips");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t.failed);
      setPending(false);
    }
  }
  return (
    /* Khối xóa chuyến đi */
    <section id={id} aria-labelledby={`${baseId}-heading`} className="min-w-0 scroll-mt-4">
      <h2 id={`${baseId}-heading`} className={headingClass}>
        {t.deleteHeading}
      </h2>
      <div className="mt-3.5 rounded-card bg-coral-soft/45 p-[1.125rem] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent-coral-text)_25%,transparent)]">
        <p className="text-sm leading-6">
          <span className="font-bold">{t.deleteWarning}</span> {t.deleteWarningRest}
        </p>
        {error ? (
          <p role="alert" className="mt-3 text-sm font-semibold text-stamp">
            {error}
          </p>
        ) : null}
        {/* Hộp thoại xác nhận xóa chuyến đi */}
        <Dialog>
          <DialogTrigger asChild>
            {/* Nút Xóa chuyến đi */}
            <Button variant="destructive" disabled={pending} className="mt-4">
              {t.deleteButton}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t.deleteTitle}</DialogTitle>
              <DialogDescription>{t.deleteDescription}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                {/* Nút Hủy */}
                <Button variant="secondary">{t.cancel}</Button>
              </DialogClose>
              {/* Nút xác nhận xóa */}
              <Button variant="destructive" onClick={remove} disabled={pending}>
                {pending ? t.deleting : t.deleteButton}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </section>
  );
}
