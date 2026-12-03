"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, LoaderCircle } from "lucide-react";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import type { ClonePublicPlanRequest, CloneTripDto } from "@/modules/community/domain/dto";
import { apiErrorMessage } from "@/modules/community/ui/api-errors";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { useLocale } from "@/shared/i18n/locale-provider";

export interface ClonePlanDialogProps {
  publicPlanId: string;
  title: string;
  destination: string;
  durationDays: number;
  isAuthenticated: boolean;
}

/** Controlled variant for callers that open the dialog themselves (e.g. the Explore card menu). */
export interface ControlledClonePlanDialogProps extends Omit<
  ClonePlanDialogProps,
  "isAuthenticated"
> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ApiErrorBody {
  error?: { code?: string; message?: string };
}

/** Đọc phản hồi API sao chép plan. */
async function readResponse(response: Response): Promise<ApiErrorBody & Partial<CloneTripDto>> {
  return ((await response.json().catch(() => null)) ?? {}) as ApiErrorBody & Partial<CloneTripDto>;
}

/** Hộp thoại sao chép plan thành chuyến đi. */
export function ClonePlanDialog({
  publicPlanId,
  title,
  destination,
  durationDays,
  isAuthenticated,
}: ClonePlanDialogProps) {
  const publicDetailPath = `/plans/${encodeURIComponent(publicPlanId)}`;
  const t = detailMessages[useLocale()].clone;

  if (!isAuthenticated) {
    return (
      /* Nút đăng nhập để sao chép plan */
      <Button asChild size="lg" className="w-full sm:w-auto">
        <Link href={`/login?callbackUrl=${encodeURIComponent(publicDetailPath)}`}>
          <Copy aria-hidden="true" />
          {t.use}
        </Link>
      </Button>
    );
  }

  return (
    /* Hộp thoại sao chép plan */
    <AuthenticatedClonePlanDialog
      publicPlanId={publicPlanId}
      title={title}
      destination={destination}
      durationDays={durationDays}
    />
  );
}

/** Hộp thoại sao chép được điều khiển mở đóng từ bên ngoài. */
export function ControlledClonePlanDialog(props: ControlledClonePlanDialogProps) {
  return <AuthenticatedClonePlanDialog {...props} />;
}

/** Hộp thoại sao chép dành cho người đã đăng nhập. */
function AuthenticatedClonePlanDialog({
  publicPlanId,
  title,
  destination,
  durationDays,
  open: controlledOpen,
  onOpenChange,
}: Omit<ClonePlanDialogProps, "isAuthenticated"> & {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const locale = useLocale();
  const t = detailMessages[locale].clone;
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const controlled = controlledOpen !== undefined;
  const open = controlled ? controlledOpen : uncontrolledOpen;
  /** Mở hoặc đóng hộp thoại. */
  const setOpen = (next: boolean) =>
    controlled ? onOpenChange?.(next) : setUncontrolledOpen(next);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const nameId = React.useId();
  const startDateId = React.useId();
  const currencyId = React.useId();
  const errorId = React.useId();

  /** Gửi yêu cầu sao chép plan. */
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const payload: ClonePublicPlanRequest = {
      startDate: String(form.get("startDate") ?? ""),
      name,
      currency: String(form.get("currency") ?? "VND"),
    };

    setPending(true);
    setError(null);

    try {
      // Gọi API POST /api/v1/public-plans/{id}/clone: sao chép plan.
      const response = await fetch(
        `/api/v1/public-plans/${encodeURIComponent(publicPlanId)}/clone`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const body = await readResponse(response);
      if (!response.ok || !body.id) {
        throw new Error(apiErrorMessage(locale, body.error?.code, body.error?.message ?? t.failed));
      }

      router.push(`/trips/${body.id}`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t.failed);
      setPending(false);
    }
  }

  return (
    /* Hộp thoại sao chép plan */
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (pending) return;
        setOpen(nextOpen);
        if (!nextOpen) setError(null);
      }}
    >
      {controlled ? null : (
        <DialogTrigger asChild>
          {/* Nút Dùng plan này */}
          <Button size="lg" className="w-full sm:w-auto">
            <Copy aria-hidden="true" />
            {t.use}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent aria-busy={pending || undefined}>
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>

        {/* A small ticket: what gets copied. */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)]">
          <div className="min-w-0 px-5 py-4">
            <p className="text-sm text-muted-foreground">{t.to}</p>
            <p className="wrap-break-word font-condensed text-3xl font-extrabold leading-none">
              {destination}
            </p>
            <p className="mt-2 text-[0.8125rem] text-muted-foreground">{t.copied}</p>
          </div>
          <div className="ticket-stub grid place-content-center px-6 pr-12 text-center">
            <p className="whitespace-nowrap font-condensed text-3xl font-extrabold leading-none">
              {detailMessages[locale].days(durationDays)}
            </p>
          </div>
        </div>

        {/* Form sao chép plan thành chuyến đi */}
        <form className="grid gap-4" onSubmit={submit}>
          <label className="grid gap-1.5 text-sm font-semibold" htmlFor={nameId}>
            {t.tripName}
            {/* Ô nhập tên chuyến đi */}
            <Input
              id={nameId}
              name="name"
              defaultValue={title}
              required
              disabled={pending}
              autoComplete="off"
              aria-describedby={error ? errorId : undefined}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-semibold" htmlFor={startDateId}>
              {t.departure}
              {/* Ô chọn ngày bắt đầu */}
              <Input
                id={startDateId}
                name="startDate"
                type="date"
                required
                disabled={pending}
                aria-describedby={error ? errorId : undefined}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold" htmlFor={currencyId}>
              {t.currency}
              {/* Ô nhập loại tiền */}
              <Input
                id={currencyId}
                name="currency"
                defaultValue="VND"
                minLength={3}
                maxLength={3}
                pattern="[A-Za-z]{3}"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                title={t.currencyHint}
                disabled={pending}
                aria-describedby={error ? errorId : undefined}
              />
            </label>
          </div>

          {error ? (
            <p
              id={errorId}
              role="alert"
              className="rounded-control border border-coral/30 bg-coral-soft px-3 py-2 text-sm text-foreground"
            >
              {error}
            </p>
          ) : null}

          <DialogFooter className="border-t border-border pt-5">
            {/* Nút Hủy */}
            <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
              {t.cancel}
            </Button>
            {/* Nút tạo chuyến đi từ plan */}
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? (
                <LoaderCircle
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Copy aria-hidden="true" />
              )}
              {pending ? t.creating : t.create}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
