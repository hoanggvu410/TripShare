"use client";

import { cloneElement, isValidElement, useState, type FormEvent, type ReactElement } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";

import { formatCalendarRange } from "@/shared/format/date";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/utils";

const CURRENCIES: Array<[string, string]> = [
  ["VND", "Vietnamese đồng"],
  ["USD", "US dollar"],
  ["EUR", "Euro"],
  ["JPY", "Japanese yen"],
];

function tripDays(startDate: string, endDate: string): number | null {
  if (!startDate || !endDate) return null;
  const days =
    Math.round(
      (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000,
    ) + 1;
  return Number.isFinite(days) ? days : null;
}

/**
 * Props the form sets on a `destinationInput` element (wave A). The element must render one text
 * input with this `id` and `name`, show `value` and report every change through `onValueChange`.
 */
export interface TripDestinationInputProps {
  id: string;
  name: string;
  value: string;
  onValueChange: (value: string) => void;
  required: boolean;
  placeholder: string;
}

const DESTINATION_INPUT_ID = "new-trip-destination";

export interface CreateTripFormProps {
  /** AI-01: shows the "Plan with AI" link; the page passes the server flag. */
  planDraftEnabled?: boolean;
  /**
   * Wave A: replaces the plain destination input, e.g. with the destination suggestions from
   * planning (trips does not import planning). The form adds `TripDestinationInputProps`.
   */
  destinationInput?: ReactElement<Partial<TripDestinationInputProps>>;
}

/** The new-trip form with a live ticket preview (UI-02). Field names match the API. */
export function CreateTripForm({
  planDraftEnabled = false,
  destinationInput,
}: CreateTripFormProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [name, setName] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currency, setCurrency] = useState("VND");
  const days = tripDays(startDate, endDate);
  const datesWrong = days !== null && days < 1;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (datesWrong) return;
    setPending(true);
    setError(undefined);
    const form = new FormData(event.currentTarget);
    try {
      const description = String(form.get("description") ?? "").trim();
      const response = await fetch("/api/v1/trips", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          destination: form.get("destination"),
          startDate: form.get("startDate"),
          endDate: form.get("endDate"),
          description: description || null,
          currency: form.get("currency"),
        }),
      });
      const payload = (await response.json()) as { id?: string; error?: { message?: string } };
      if (!response.ok || !payload.id)
        throw new Error(payload.error?.message ?? "Could not create this trip. Please try again.");
      router.push(`/trips/${payload.id}`);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not create this trip. Please try again.",
      );
      setPending(false);
    }
  }

  const fieldClass = "grid gap-2 text-sm font-semibold";
  const destinationProps: TripDestinationInputProps = {
    id: DESTINATION_INPUT_ID,
    name: "destination",
    value: destination,
    onValueChange: setDestination,
    required: true,
    placeholder: "For example: Đà Lạt",
  };
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
      <form
        className="grid gap-5 rounded-card-lg bg-surface p-6 shadow-[inset_0_0_0_1px_var(--border)] sm:p-8"
        onSubmit={onSubmit}
        aria-labelledby="new-trip-heading"
      >
        <div>
          <h1
            id="new-trip-heading"
            className="font-display text-4xl font-extrabold leading-none tracking-[-0.03em] sm:text-5xl"
          >
            Start a trip
          </h1>
          <p className="mt-2.5 text-secondary-foreground">
            You can invite friends and add a plan right after.
          </p>
          {planDraftEnabled ? (
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-secondary-foreground">
              <Link
                href="/trips/new/draft"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Sparkles aria-hidden="true" />
                Plan with AI
              </Link>
              Get a day-by-day draft to review first.
            </p>
          ) : null}
        </div>
        <label className={fieldClass}>
          Trip name
          <Input
            name="name"
            required
            placeholder="For example: A weekend in Đà Lạt"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className={fieldClass}>
          <label htmlFor={DESTINATION_INPUT_ID}>Destination</label>
          {isValidElement(destinationInput) ? (
            cloneElement(destinationInput, destinationProps)
          ) : (
            <Input
              id={destinationProps.id}
              name={destinationProps.name}
              required
              placeholder={destinationProps.placeholder}
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            />
          )}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <label className={fieldClass}>
            Start date
            <Input
              name="startDate"
              type="date"
              required
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </label>
          <label className={fieldClass}>
            End date
            <Input
              name="endDate"
              type="date"
              required
              value={endDate}
              invalid={datesWrong}
              aria-describedby={datesWrong ? "new-trip-dates-error" : undefined}
              onChange={(event) => setEndDate(event.target.value)}
            />
            {datesWrong ? (
              <span id="new-trip-dates-error" className="text-sm font-semibold text-stamp">
                The trip has to end on or after it starts.
              </span>
            ) : null}
          </label>
        </div>
        <label className={fieldClass}>
          <span>
            Description <span className="font-medium text-muted-foreground">(optional)</span>
          </span>
          <textarea
            name="description"
            rows={4}
            placeholder="What is this trip about?"
            className="w-full rounded-[0.75rem] border border-border-strong bg-surface px-3.5 py-3 text-[0.9375rem] outline-none placeholder:text-muted-foreground/80 hover:border-foreground/60 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft"
          />
        </label>
        <label className={cn(fieldClass, "sm:max-w-72")}>
          Currency
          <select
            name="currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className="h-12 rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-[0.9375rem] font-medium outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft"
          >
            {CURRENCIES.map(([code, label]) => (
              <option key={code} value={code}>
                {code} · {label}
              </option>
            ))}
          </select>
          <span className="text-[0.8125rem] font-normal text-muted-foreground">
            Expenses are logged in this currency.
          </span>
        </label>
        {error ? (
          <p
            role="alert"
            className="rounded-control border border-coral/40 bg-coral-soft px-3 py-2 text-sm"
          >
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-between">
          <Link href="/trips" className={buttonVariants({ variant: "ghost" })}>
            Cancel
          </Link>
          <Button type="submit" size="lg" disabled={pending || datesWrong}>
            {pending ? "Creating…" : "Create trip"}
          </Button>
        </div>
      </form>

      <aside className="order-first lg:sticky lg:top-24 lg:order-none" aria-label="Ticket preview">
        <p className="mb-3 text-sm font-semibold text-muted-foreground">Your ticket</p>
        <div
          className="grid grid-cols-[minmax(0,1fr)_9rem] rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] sm:grid-cols-[minmax(0,1fr)_12.5rem] lg:-rotate-1"
          aria-hidden="true"
        >
          <div className="min-w-0 p-5 sm:p-6">
            <p className="text-[0.8125rem] text-muted-foreground">Trip</p>
            <p className="break-words font-display text-2xl font-extrabold leading-tight tracking-tight">
              {name.trim() || "Your next trip"}
            </p>
            <p className="mt-3.5 text-[0.8125rem] text-muted-foreground">To</p>
            <p className="break-words font-condensed text-[2.75rem] font-extrabold leading-[0.95]">
              {destination.trim() || "Somewhere new"}
            </p>
            <p className="mt-3.5 text-sm text-secondary-foreground">
              {days !== null && !datesWrong
                ? `${formatCalendarRange(startDate, endDate)} · ${currency}`
                : "Pick your dates"}
            </p>
          </div>
          <div className="ticket-stub relative grid place-content-center rounded-r-card-lg px-4 pr-10 text-center">
            <span className="absolute -left-3.5 -top-[13px] size-[26px] rounded-full bg-background" />
            <span className="absolute -bottom-[13px] -left-3.5 size-[26px] rounded-full bg-background" />
            <span className="font-condensed text-6xl font-extrabold leading-none">
              {days !== null && !datesWrong ? days : "–"}
            </span>
            <span className="font-condensed text-xl font-extrabold">
              {days === 1 ? "day" : "days"}
            </span>
          </div>
        </div>
        <p className="mt-5 max-w-[40ch] text-sm text-muted-foreground">
          The trip starts private. Only people you invite see the plan and the expenses.
        </p>
      </aside>
    </div>
  );
}
