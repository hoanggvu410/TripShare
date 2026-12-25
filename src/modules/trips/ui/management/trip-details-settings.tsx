"use client";

import {
  cloneElement,
  isValidElement,
  useId,
  useState,
  type FormEvent,
  type ReactElement,
} from "react";
import { useRouter } from "next/navigation";

import { tripApiErrorText, tripsMessages } from "@/modules/trips/ui/messages";
import type { TripDestinationInputProps } from "@/modules/trips/ui/management/trip-form";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/utils";

const CURRENCIES = ["VND", "USD", "EUR", "JPY"] as const;

export interface TripDetails {
  name: string;
  destination: string;
  description: string | null;
  startDate: string;
  endDate: string;
  currency: string;
}

/**
 * The fields that differ from the saved trip. Both dates are sent when one changed, so the server
 * always gets the whole range. Unchanged dates stay out: a date change waits for the live plan.
 */
/** Lấy các thông tin đã sửa để gửi lên. */
export function changedTripDetails(saved: TripDetails, next: TripDetails): Partial<TripDetails> {
  const name = next.name.trim();
  const destination = next.destination.trim();
  const description = next.description?.trim() || null;
  const datesChanged = next.startDate !== saved.startDate || next.endDate !== saved.endDate;
  return {
    ...(name !== saved.name ? { name } : {}),
    ...(destination !== saved.destination ? { destination } : {}),
    ...(description !== (saved.description?.trim() || null) ? { description } : {}),
    ...(datesChanged ? { startDate: next.startDate, endDate: next.endDate } : {}),
    ...(next.currency !== saved.currency ? { currency: next.currency } : {}),
  };
}

/** Owner setting: name, destination, dates, description and currency of an existing trip. */
/** Phần sửa thông tin chuyến đi. */
export function TripDetailsSettings({
  id,
  tripId,
  trip,
  destinationInput,
}: {
  id?: string;
  tripId: string;
  trip: TripDetails;
  /** Same slot as in CreateTripForm: planning's destination suggestions, passed by `src/app`. */
  destinationInput?: ReactElement<Partial<TripDestinationInputProps>>;
}) {
  const router = useRouter();
  const locale = useLocale();
  const t = tripsMessages[locale].details;
  const form = tripsMessages[locale].form;
  const baseId = useId();
  const [draft, setDraft] = useState<TripDetails>(trip);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string>();
  const changes = changedTripDetails(trip, draft);
  const datesWrong = Boolean(draft.startDate && draft.endDate && draft.startDate > draft.endDate);
  const datesChanged = changes.startDate !== undefined;

  /** Cập nhật một ô trong form. */
  function update(patch: Partial<TripDetails>) {
    setDraft((current) => ({ ...current, ...patch }));
    setSaved(false);
  }

  /** Lưu thông tin chuyến đi. */
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || datesWrong || Object.keys(changes).length === 0) return;
    setPending(true);
    setSaved(false);
    setError(undefined);
    try {
      // Gọi API PATCH /api/v1/trips/{tripId}: sửa thông tin chuyến đi.
      const response = await fetch(`/api/v1/trips/${tripId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(changes),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { code?: string; message?: string };
        } | null;
        throw new Error(tripApiErrorText(locale, payload?.error, t.failed));
      }
      setSaved(true);
    } catch (caught) {
      // A network failure has the browser's own English text; show ours instead.
      setError(
        caught instanceof Error && !(caught instanceof TypeError) ? caught.message : t.failed,
      );
    } finally {
      setPending(false);
      // Also after a failure: moving and resizing a trip runs in two steps, and one may be done.
      router.refresh();
    }
  }

  const fieldClass = "grid gap-2 text-sm font-semibold";
  const destinationProps: TripDestinationInputProps = {
    id: `${baseId}-destination`,
    name: "destination",
    value: draft.destination,
    onValueChange: (value) => update({ destination: value }),
    required: true,
    placeholder: form.destinationPlaceholder,
  };
  return (
    /* Khối sửa thông tin chuyến đi */
    <section id={id} aria-labelledby={`${baseId}-heading`} className="min-w-0 scroll-mt-4">
      <h2
        id={`${baseId}-heading`}
        className="font-display text-[1.375rem] font-extrabold tracking-[-0.02em]"
      >
        {t.heading}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t.hint}</p>
      {/* Form sửa thông tin chuyến đi */}
      <form
        onSubmit={onSubmit}
        aria-labelledby={`${baseId}-heading`}
        aria-busy={pending}
        className="mt-4 grid gap-4"
      >
        <label className={fieldClass}>
          {form.name}
          {/* Ô sửa tên chuyến đi */}
          <Input
            name="name"
            required
            value={draft.name}
            onChange={(event) => update({ name: event.target.value })}
          />
        </label>
        <div className={fieldClass}>
          <label htmlFor={destinationProps.id}>{form.destination}</label>
          {isValidElement(destinationInput) ? (
            cloneElement(destinationInput, destinationProps)
          ) : (
            /* Ô sửa điểm đến */
            <Input
              id={destinationProps.id}
              name="destination"
              required
              placeholder={destinationProps.placeholder}
              value={draft.destination}
              onChange={(event) => update({ destination: event.target.value })}
            />
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={fieldClass}>
            {form.startDate}
            {/* Ô sửa ngày đi */}
            <Input
              name="startDate"
              type="date"
              required
              value={draft.startDate}
              aria-describedby={`${baseId}-dates`}
              onChange={(event) => update({ startDate: event.target.value })}
            />
          </label>
          <label className={fieldClass}>
            {form.endDate}
            {/* Ô sửa ngày về */}
            <Input
              name="endDate"
              type="date"
              required
              value={draft.endDate}
              invalid={datesWrong}
              aria-describedby={`${baseId}-dates`}
              onChange={(event) => update({ endDate: event.target.value })}
            />
          </label>
          <p
            id={`${baseId}-dates`}
            className={cn(
              "text-[0.8125rem] sm:col-span-2",
              datesWrong ? "font-semibold text-stamp" : "text-muted-foreground",
            )}
          >
            {datesWrong ? form.datesWrong : t.datesHint}
          </p>
        </div>
        <label className={fieldClass}>
          <span>
            {form.description}{" "}
            <span className="font-medium text-muted-foreground">{form.optional}</span>
          </span>
          {/* Ô sửa mô tả */}
          <textarea
            name="description"
            rows={3}
            placeholder={form.descriptionPlaceholder}
            value={draft.description ?? ""}
            onChange={(event) => update({ description: event.target.value })}
            className="w-full rounded-[0.75rem] border border-border-strong bg-surface px-3.5 py-3 text-[0.9375rem] font-normal outline-none placeholder:text-muted-foreground/80 hover:border-foreground/60 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft"
          />
        </label>
        <label className={cn(fieldClass, "sm:max-w-72")}>
          {form.currency}
          {/* Ô chọn loại tiền */}
          <select
            name="currency"
            value={draft.currency}
            aria-describedby={`${baseId}-currency`}
            onChange={(event) => update({ currency: event.target.value })}
            className="h-12 rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-[0.9375rem] font-medium outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft"
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code} · {form.currencies[code]}
              </option>
            ))}
          </select>
        </label>
        <p id={`${baseId}-currency`} className="-mt-2 text-[0.8125rem] text-muted-foreground">
          {t.currencyHint}
        </p>
        {error ? (
          <p role="alert" className="text-sm font-semibold text-stamp">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          {/* Nút Lưu thông tin chuyến đi */}
          <Button
            type="submit"
            disabled={pending || datesWrong || Object.keys(changes).length === 0}
          >
            {pending ? t.saving : t.save}
          </Button>
          <p role="status" className="text-sm text-secondary-foreground">
            {pending && datesChanged ? t.savingDates : saved ? t.saved : ""}
          </p>
        </div>
      </form>
    </section>
  );
}
