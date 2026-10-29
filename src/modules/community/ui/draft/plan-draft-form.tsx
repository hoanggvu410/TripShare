"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, Minus, Plus, Sparkles } from "lucide-react";

import {
  PLAN_DRAFT_BUDGETS,
  PLAN_DRAFT_GROUPS,
  PLAN_DRAFT_INTERESTS,
  PLAN_DRAFT_MAX_DAYS,
  PLAN_DRAFT_NOTE_MAX,
  PLAN_DRAFT_PACES,
  planDraftBudgetScope,
  planDraftDestinationPlaceSchema,
  planDraftRequestSchema,
  type PlanDraftDestinationPlace,
  type PlanDraftInterest,
  type PlanDraftRequest,
} from "@/modules/community/domain/plan-draft";
import {
  BUDGET_LABELS,
  budgetHint,
  budgetRangeText,
  GROUP_LABELS,
  INTEREST_LABELS,
  PACE_LABELS,
  paceHint,
  pluralize,
} from "@/modules/community/ui/draft/plan-draft-options";
import type { DestinationSuggestionDto } from "@/modules/planning/domain/dto";
import { DestinationCombobox } from "@/modules/planning/ui/destination-combobox";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/utils";

/** D9 (plan 29 §2), verbatim. Sits directly under the note field. */
export const PLAN_DRAFT_PRIVACY_NOTICE =
  "Your request is sent to a third-party AI provider (Google Gemini, free tier), which may use it to improve its models. Please don't enter personal information in the note.";

const MAX_INTERESTS = 5;
const NOTE_MAX = PLAN_DRAFT_NOTE_MAX;
const DESTINATION_MAX = 120;

type Field = "destination" | "days" | "interests" | "note";
const FIELD_ORDER: Field[] = ["destination", "days", "interests", "note"];
const FIELD_MESSAGES: Record<Field, string> = {
  destination: "Enter a destination of 2 to 120 characters.",
  days: `Choose 1 to ${PLAN_DRAFT_MAX_DAYS} days.`,
  interests: `Choose 1 to ${MAX_INTERESTS} interests.`,
  note: `Keep the note to ${NOTE_MAX} characters or fewer.`,
};

export interface PlanDraftFormNotice {
  message: string;
  /** Adds a sign-in link (the session ended). */
  signIn?: boolean;
  signInHref?: string;
}

export interface PlanDraftFormProps {
  initialRequest?: PlanDraftRequest | null;
  /** 422 DESTINATION_NOT_FOUND from the last attempt; cleared when the field changes. */
  destinationError?: string;
  /** A request-level problem (429, 401, 403, 400) shown above the submit button. */
  notice?: PlanDraftFormNotice;
  /** Polite status, e.g. after cancelling. */
  status?: string;
  /** Moves focus into the form on mount (after a phase change, not on first load). */
  autoFocus?: boolean;
  onSubmit: (request: PlanDraftRequest) => void;
  /** Shown when a previous draft exists. */
  onBackToDraft?: () => void;
}

const fieldClass = "grid gap-2 text-sm font-semibold";
const errorClass = "text-sm font-semibold text-stamp";
const hintClass = "text-[0.8125rem] font-normal text-muted-foreground";
const chipClass =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[0.9375rem] font-bold transition-colors has-checked:bg-foreground has-checked:text-background has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background has-disabled:cursor-not-allowed has-disabled:opacity-50 bg-surface-muted text-foreground hover:bg-surface-raised has-checked:hover:bg-foreground";
const segmentClass =
  "flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-[0.625rem] px-2 py-1.5 sm:px-3 text-center text-sm font-semibold text-secondary-foreground transition-colors hover:text-foreground has-checked:bg-surface has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-2 has-focus-visible:ring-ring";

function focusById(id: string) {
  document.getElementById(id)?.focus();
}

/** The picked suggestion as the request's `destinationPlace`, or undefined if it does not fit. */
function toDestinationPlace(
  suggestion: DestinationSuggestionDto,
): PlanDraftDestinationPlace | undefined {
  const parsed = planDraftDestinationPlaceSchema.safeParse({
    name: suggestion.name,
    countryCode: suggestion.countryCode,
    latitude: suggestion.latitude,
    longitude: suggestion.longitude,
    extent: suggestion.extent,
    kind: suggestion.kind,
  });
  return parsed.success ? parsed.data : undefined;
}

interface SegmentedProps<T extends string> {
  legend: string;
  name: string;
  values: readonly T[];
  value: T;
  labels: Record<T, string>;
  hint?: (value: T) => string;
  /** A line under the options, linked to the group with `aria-describedby`. */
  description?: { id: string; text: string };
  columns: string;
  onChange: (value: T) => void;
}

function Segmented<T extends string>({
  legend,
  name,
  values,
  value,
  labels,
  hint,
  description,
  columns,
  onChange,
}: SegmentedProps<T>) {
  return (
    <fieldset className="grid gap-2" aria-describedby={description?.id}>
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className={cn("grid gap-1 rounded-control bg-surface-muted p-1", columns)}>
        {values.map((option) => (
          <label key={option} className={segmentClass}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            <span className="whitespace-nowrap">{labels[option]}</span>
            {hint ? (
              <>
                {/* Keeps a space between label and hint in the radio's accessible name. */}{" "}
                <span className="text-xs font-medium text-muted-foreground">{hint(option)}</span>
              </>
            ) : null}
          </label>
        ))}
      </div>
      {description ? (
        <p id={description.id} className={hintClass}>
          {description.text}
        </p>
      ) : null}
    </fieldset>
  );
}

/** The structured AI request (plan 29 §5.1), validated with the frozen schema before sending. */
export function PlanDraftForm({
  initialRequest,
  destinationError,
  notice,
  status,
  autoFocus = false,
  onSubmit,
  onBackToDraft,
}: PlanDraftFormProps) {
  const [destination, setDestination] = React.useState(initialRequest?.destination ?? "");
  // Set only by picking a suggestion and cleared by any edit (plan 30 §4.4); it also decides
  // whether the budget ranges are domestic or international (A-D6).
  const [destinationPlace, setDestinationPlace] = React.useState<
    PlanDraftDestinationPlace | undefined
  >(initialRequest?.destinationPlace);
  const [days, setDays] = React.useState(String(initialRequest?.days ?? 3));
  const [interests, setInterests] = React.useState<PlanDraftInterest[]>(
    initialRequest?.interests ?? [],
  );
  const [pace, setPace] = React.useState<PlanDraftRequest["pace"]>(
    initialRequest?.pace ?? "balanced",
  );
  const [budget, setBudget] = React.useState<PlanDraftRequest["budget"]>(
    initialRequest?.budget ?? "moderate",
  );
  const [group, setGroup] = React.useState<PlanDraftRequest["group"]>(
    initialRequest?.group ?? "friends",
  );
  const [note, setNote] = React.useState(initialRequest?.note ?? "");
  const [errors, setErrors] = React.useState<Partial<Record<Field, string>>>(
    destinationError ? { destination: destinationError } : {},
  );

  const ids = {
    destination: React.useId(),
    destinationError: React.useId(),
    budgetRange: React.useId(),
    days: React.useId(),
    daysError: React.useId(),
    interestsHint: React.useId(),
    interestsError: React.useId(),
    note: React.useId(),
    noteCount: React.useId(),
    noteNotice: React.useId(),
    noteError: React.useId(),
    heading: React.useId(),
  };
  const interestsRef = React.useRef<HTMLFieldSetElement>(null);
  const noteRef = React.useRef<HTMLTextAreaElement>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const noticeRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!autoFocus) return;
    if (destinationError) focusById(ids.destination);
    else if (notice) noticeRef.current?.focus();
    else headingRef.current?.focus();
    // Only on mount: a phase change remounts the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dayCount = Number(days);
  const daysValid = Number.isInteger(dayCount) && dayCount >= 1 && dayCount <= PLAN_DRAFT_MAX_DAYS;
  const full = interests.length >= MAX_INTERESTS;

  function clearError(field: Field) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function stepDays(delta: number) {
    const base = daysValid ? dayCount : delta > 0 ? 0 : PLAN_DRAFT_MAX_DAYS + 1;
    setDays(String(Math.min(PLAN_DRAFT_MAX_DAYS, Math.max(1, base + delta))));
    clearError("days");
  }

  function toggleInterest(interest: PlanDraftInterest) {
    setInterests((current) =>
      current.includes(interest)
        ? current.filter((value) => value !== interest)
        : current.length >= MAX_INTERESTS
          ? current
          : [...current, interest],
    );
    clearError("interests");
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = planDraftRequestSchema.safeParse({
      destination,
      days: days.trim() === "" ? Number.NaN : Number(days),
      interests,
      pace,
      budget,
      group,
      note,
      ...(destinationPlace ? { destinationPlace } : {}),
    });
    if (!parsed.success) {
      const invalid = new Set(
        parsed.error.issues
          .map((issue) => issue.path[0])
          .filter((field): field is Field => FIELD_ORDER.includes(field as Field)),
      );
      const next: Partial<Record<Field, string>> = {};
      for (const field of FIELD_ORDER) if (invalid.has(field)) next[field] = FIELD_MESSAGES[field];
      setErrors(next);
      const first = FIELD_ORDER.find((field) => invalid.has(field));
      if (first === "destination") focusById(ids.destination);
      else if (first === "days") focusById(ids.days);
      else if (first === "interests")
        interestsRef.current?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus();
      else if (first === "note") noteRef.current?.focus();
      return;
    }
    setErrors({});
    onSubmit(parsed.data);
  }

  const budgetScope = planDraftBudgetScope(destinationPlace?.countryCode);
  const noteLength = note.trim().length;
  const describedBy = (...values: Array<string | false | undefined>) =>
    values.filter(Boolean).join(" ") || undefined;

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
      <form
        noValidate
        className="grid gap-6 rounded-card-lg bg-surface p-6 shadow-[inset_0_0_0_1px_var(--border)] sm:p-8"
        onSubmit={submit}
        aria-labelledby={ids.heading}
      >
        <div>
          <h1
            id={ids.heading}
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-4xl font-extrabold leading-none tracking-[-0.03em] outline-none sm:text-5xl"
          >
            Plan with AI
          </h1>
          <p className="mt-2.5 text-secondary-foreground">
            Tell us where and how you like to travel. You review the draft before anything is saved.
          </p>
        </div>

        {status ? (
          <p role="status" className="rounded-control bg-surface-muted px-3 py-2 text-sm">
            {status}
          </p>
        ) : null}

        <div className={fieldClass}>
          <label htmlFor={ids.destination}>Destination</label>
          <DestinationCombobox
            id={ids.destination}
            name="destination"
            required
            maxLength={DESTINATION_MAX}
            placeholder="For example: Đà Lạt"
            value={destination}
            invalid={Boolean(errors.destination)}
            aria-describedby={errors.destination ? ids.destinationError : undefined}
            onValueChange={(next, suggestion) => {
              setDestination(next);
              setDestinationPlace(suggestion ? toDestinationPlace(suggestion) : undefined);
              clearError("destination");
            }}
          />
          {errors.destination ? (
            <span id={ids.destinationError} className={errorClass}>
              {errors.destination}
            </span>
          ) : null}
        </div>

        <div className={fieldClass}>
          <label htmlFor={ids.days}>Days</label>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Fewer days"
              aria-controls={ids.days}
              disabled={daysValid && dayCount <= 1}
              onClick={() => stepDays(-1)}
            >
              <Minus aria-hidden="true" />
            </Button>
            <Input
              id={ids.days}
              name="days"
              type="number"
              inputMode="numeric"
              min={1}
              max={PLAN_DRAFT_MAX_DAYS}
              step={1}
              required
              value={days}
              invalid={Boolean(errors.days)}
              aria-describedby={describedBy(errors.days && ids.daysError)}
              className="w-20 text-center font-condensed text-2xl font-extrabold"
              onChange={(event) => {
                setDays(event.target.value);
                clearError("days");
              }}
            />
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="More days"
              aria-controls={ids.days}
              disabled={daysValid && dayCount >= PLAN_DRAFT_MAX_DAYS}
              onClick={() => stepDays(1)}
            >
              <Plus aria-hidden="true" />
            </Button>
            <span className={hintClass}>Up to {PLAN_DRAFT_MAX_DAYS} days</span>
          </div>
          {errors.days ? (
            <span id={ids.daysError} className={errorClass}>
              {errors.days}
            </span>
          ) : null}
        </div>

        <fieldset
          ref={interestsRef}
          className="grid gap-2"
          aria-describedby={describedBy(ids.interestsHint, errors.interests && ids.interestsError)}
        >
          <legend className="text-sm font-semibold">Interests</legend>
          <p id={ids.interestsHint} className={cn(hintClass, "-mt-1 mb-1")}>
            Choose 1 to {MAX_INTERESTS}. {interests.length} of {MAX_INTERESTS} chosen.
          </p>
          <div className="flex flex-wrap gap-2">
            {PLAN_DRAFT_INTERESTS.map((interest) => {
              const checked = interests.includes(interest);
              return (
                <label key={interest} className={chipClass}>
                  <input
                    type="checkbox"
                    name="interests"
                    value={interest}
                    checked={checked}
                    disabled={!checked && full}
                    onChange={() => toggleInterest(interest)}
                    className="sr-only"
                  />
                  {checked ? (
                    <Check aria-hidden="true" className="size-4" />
                  ) : (
                    <Plus aria-hidden="true" className="size-4" />
                  )}
                  {INTEREST_LABELS[interest]}
                </label>
              );
            })}
          </div>
          {errors.interests ? (
            <span id={ids.interestsError} className={errorClass}>
              {errors.interests}
            </span>
          ) : null}
        </fieldset>

        <Segmented
          legend="Pace"
          name="pace"
          values={PLAN_DRAFT_PACES}
          value={pace}
          labels={PACE_LABELS}
          hint={paceHint}
          columns="grid-cols-3"
          onChange={setPace}
        />

        <div className="grid gap-6">
          <Segmented
            legend="Budget"
            name="budget"
            values={PLAN_DRAFT_BUDGETS}
            value={budget}
            labels={BUDGET_LABELS}
            hint={(option) => budgetHint(budgetScope, option)}
            description={{ id: ids.budgetRange, text: budgetRangeText(budgetScope, budget) }}
            columns="grid-cols-3"
            onChange={setBudget}
          />
          <Segmented
            legend="Travelling as"
            name="group"
            values={PLAN_DRAFT_GROUPS}
            value={group}
            labels={GROUP_LABELS}
            columns="grid-cols-2 min-[420px]:grid-cols-4"
            onChange={setGroup}
          />
        </div>

        <div className={fieldClass}>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={ids.note}>
              Note <span className="font-medium text-muted-foreground">(optional)</span>
            </label>
            <span
              id={ids.noteCount}
              className={cn(hintClass, noteLength > NOTE_MAX && "font-semibold text-stamp")}
            >
              {noteLength}/{NOTE_MAX}
            </span>
          </div>
          <textarea
            id={ids.note}
            ref={noteRef}
            name="note"
            rows={3}
            autoComplete="off"
            placeholder="For example: no seafood, travelling with a toddler"
            value={note}
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={describedBy(
              ids.noteNotice,
              ids.noteCount,
              errors.note && ids.noteError,
            )}
            onChange={(event) => {
              setNote(event.target.value);
              clearError("note");
            }}
            className="w-full rounded-[0.75rem] border border-border-strong bg-surface px-3.5 py-3 text-[0.9375rem] font-normal outline-none placeholder:text-muted-foreground/80 hover:border-foreground/60 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary-soft aria-invalid:border-coral aria-invalid:ring-2 aria-invalid:ring-coral/20"
          />
          <p id={ids.noteNotice} className={hintClass}>
            {PLAN_DRAFT_PRIVACY_NOTICE}
          </p>
          {errors.note ? (
            <span id={ids.noteError} className={errorClass}>
              {errors.note}
            </span>
          ) : null}
        </div>

        {notice ? (
          <div
            ref={noticeRef}
            tabIndex={-1}
            role="alert"
            className="rounded-control border border-coral/40 bg-coral-soft px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {notice.message}
            {notice.signIn && notice.signInHref ? (
              <>
                {" "}
                <Link
                  href={notice.signInHref}
                  className="font-bold text-primary underline-offset-4 hover:underline"
                >
                  Sign in
                </Link>
              </>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
          {onBackToDraft ? (
            <Button type="button" variant="ghost" onClick={onBackToDraft}>
              Back to your draft
            </Button>
          ) : (
            <Link href="/trips/new" className={buttonVariants({ variant: "ghost" })}>
              Plan it myself
            </Link>
          )}
          <Button type="submit" size="lg">
            <Sparkles aria-hidden="true" />
            Draft my trip
          </Button>
        </div>
      </form>

      <aside className="lg:sticky lg:top-24" aria-label="Request preview">
        <p className="mb-3 text-sm font-semibold text-muted-foreground">Your request</p>
        <div
          className="grid grid-cols-[minmax(0,1fr)_9rem] rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] sm:grid-cols-[minmax(0,1fr)_12.5rem] lg:-rotate-1"
          aria-hidden="true"
        >
          <div className="min-w-0 p-5 sm:p-6">
            <p className="text-[0.8125rem] text-muted-foreground">To</p>
            <p className="break-words font-condensed text-[2.75rem] font-extrabold leading-[0.95]">
              {destination.trim() || "Somewhere new"}
            </p>
            <p className="mt-3.5 text-sm text-secondary-foreground">
              {interests.length > 0
                ? interests.map((interest) => INTEREST_LABELS[interest]).join(" · ")
                : "Pick what you enjoy"}
            </p>
            <p className="mt-1.5 text-sm text-secondary-foreground">
              {PACE_LABELS[pace]} · {BUDGET_LABELS[budget]} · {GROUP_LABELS[group]}
            </p>
          </div>
          <div className="ticket-stub relative grid place-content-center rounded-r-card-lg px-4 pr-10 text-center">
            <span className="absolute -left-3.5 -top-[13px] size-[26px] rounded-full bg-background" />
            <span className="absolute -bottom-[13px] -left-3.5 size-[26px] rounded-full bg-background" />
            <span className="font-condensed text-6xl font-extrabold leading-none">
              {daysValid ? dayCount : "–"}
            </span>
            <span className="font-condensed text-xl font-extrabold">
              {daysValid && dayCount === 1 ? "day" : "days"}
            </span>
          </div>
        </div>
        <p className="mt-5 flex max-w-[44ch] items-start gap-2 text-sm text-muted-foreground">
          <ArrowRight aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {daysValid
            ? `You get a ${pluralize(dayCount, "day")} draft with places checked on the map. Nothing is saved until you create the trip.`
            : "You get a draft with places checked on the map. Nothing is saved until you create the trip."}
        </p>
      </aside>
    </div>
  );
}
