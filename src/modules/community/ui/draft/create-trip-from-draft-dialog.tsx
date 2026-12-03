"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, TicketCheck } from "lucide-react";

import type {
  CreateTripFromDraftRequest,
  PlanDraftDto,
} from "@/modules/community/domain/plan-draft";
import {
  createTripFromDraft,
  describeCreateTripError,
} from "@/modules/community/ui/draft/plan-draft-api";
import { draftMessages } from "@/modules/community/ui/draft/messages";
import { draftTripCurrencies } from "@/modules/community/ui/draft/plan-draft-options";
import { useLocale } from "@/shared/i18n/locale-provider";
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

export interface CreateTripFromDraftDialogProps {
  draft: PlanDraftDto;
  /** Runs after the Trip exists and before the redirect (clears the saved draft). */
  onCreated?: () => void;
}

/** Start date, name and currency for a Trip made from a draft (after `ClonePlanDialog`). */
/** Hộp thoại tạo chuyến đi từ bản nháp AI. */
export function CreateTripFromDraftDialog({ draft, onCreated }: CreateTripFromDraftDialogProps) {
  const router = useRouter();
  const locale = useLocale();
  const messages = draftMessages[locale];
  const t = messages.create;
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const nameId = React.useId();
  const startDateId = React.useId();
  const currencyId = React.useId();
  const errorId = React.useId();

  /** Gửi form tạo chuyến đi từ bản nháp. */
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const body: CreateTripFromDraftRequest = {
      title: draft.title,
      destination: draft.destination,
      snapshot: draft.snapshot,
      startDate: String(form.get("startDate") ?? ""),
      ...(name ? { name } : {}),
      currency: String(form.get("currency") ?? "VND"),
    };

    setPending(true);
    setError(null);
    try {
      const tripId = await createTripFromDraft(body);
      onCreated?.();
      router.push(`/trips/${encodeURIComponent(tripId)}/plan`);
      router.refresh();
    } catch (cause) {
      setError(describeCreateTripError(cause, locale));
      setPending(false);
    }
  }

  const describedBy = error ? errorId : undefined;

  return (
    /* Hộp thoại tạo chuyến đi từ bản nháp */
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (pending) return;
        setOpen(nextOpen);
        if (!nextOpen) setError(null);
      }}
    >
      <DialogTrigger asChild>
        {/* Nút tạo chuyến đi */}
        <Button size="lg" className="w-full sm:w-auto">
          <TicketCheck aria-hidden="true" />
          {t.open}
        </Button>
      </DialogTrigger>
      <DialogContent aria-busy={pending || undefined}>
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)]">
          <div className="min-w-0 px-5 py-4">
            <p className="text-sm text-muted-foreground">{t.to}</p>
            <p className="wrap-break-word font-condensed text-3xl font-extrabold leading-none">
              {draft.destination}
            </p>
            <p className="mt-2 text-[0.8125rem] text-muted-foreground">{t.body}</p>
          </div>
          <div className="ticket-stub grid place-content-center px-6 pr-12 text-center">
            <p className="whitespace-nowrap font-condensed text-3xl font-extrabold leading-none">
              {messages.days(draft.snapshot.days.length)}
            </p>
          </div>
        </div>

        {/* Form tạo chuyến đi từ bản nháp */}
        <form className="grid gap-4" onSubmit={submit}>
          <label className="grid gap-1.5 text-sm font-semibold" htmlFor={nameId}>
            {t.name}
            {/* Ô nhập tên chuyến đi */}
            <Input
              id={nameId}
              name="name"
              defaultValue={draft.title}
              required
              maxLength={160}
              disabled={pending}
              autoComplete="off"
              aria-describedby={describedBy}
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
                aria-describedby={describedBy}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold" htmlFor={currencyId}>
              {t.currency}
              {/* Ô chọn loại tiền */}
              <select
                id={currencyId}
                name="currency"
                defaultValue="VND"
                disabled={pending}
                aria-describedby={describedBy}
                className="h-12 rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-foreground text-[0.9375rem] font-medium outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft disabled:cursor-not-allowed disabled:opacity-60"
              >
                {draftTripCurrencies(locale).map(([code, label]) => (
                  <option key={code} value={code}>
                    {code} · {label}
                  </option>
                ))}
              </select>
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
            {/* Nút xác nhận tạo chuyến đi */}
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? (
                <LoaderCircle
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <TicketCheck aria-hidden="true" />
              )}
              {pending ? t.creating : t.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
