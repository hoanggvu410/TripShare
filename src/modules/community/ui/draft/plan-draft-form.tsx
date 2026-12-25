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
import { draftMessages } from "@/modules/community/ui/draft/messages";
import {
  budgetHint,
  budgetRangeText,
  paceHint,
} from "@/modules/community/ui/draft/plan-draft-options";
import type { DestinationSuggestionDto } from "@/modules/planning/domain/dto";
import { DestinationCombobox } from "@/modules/planning/ui/destination-combobox";
import { Button, buttonVariants } from "@/shared/ui/button";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/utils";

/** D9 (plan 29 §2), verbatim. Sits directly under the note field. */
export const PLAN_DRAFT_PRIVACY_NOTICE = draftMessages.en.form.privacy;

const MAX_INTERESTS = 5;
const NOTE_MAX = PLAN_DRAFT_NOTE_MAX;
const DESTINATION_MAX = 120;

type Field = "destination" | "days" | "interests" | "note";
const FIELD_ORDER: Field[] = ["destination", "days", "interests", "note"];
/** Thông báo lỗi cho từng ô trong form. */
function fieldMessages(t: (typeof draftMessages)["en"]["form"]): Record<Field, string> {
  return {
    destination: t.destinationError,
    days: t.daysError(PLAN_DRAFT_MAX_DAYS),
    interests: t.interestsError(MAX_INTERESTS),
    note: t.noteError(NOTE_MAX),
  };
}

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

/** Đưa con trỏ vào phần tử theo id. */
function focusById(id: string) {
  document.getElementById(id)?.focus();
}

/** The picked suggestion as the request's `destinationPlace`, or undefined if it does not fit. */
/** Đổi gợi ý điểm đến thành dữ liệu gửi đi. */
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

/** Nhóm nút chọn một trong nhiều. */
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
            {/* Nút chọn một lựa chọn trong nhóm */}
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
/** Form nhập yêu cầu lập lịch trình bằng AI. */
export function PlanDraftForm({
  initialRequest,
  destinationError,
  notice,
  status,
  autoFocus = false,
  onSubmit,
  onBackToDraft,
}: PlanDraftFormProps) {
  const locale = useLocale();
  const messages = draftMessages[locale];
  const t = messages.form;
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

  /** Xóa lỗi của một ô. */
  function clearError(field: Field) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  /** Tăng giảm số ngày. */
  function stepDays(delta: number) {
    const base = daysValid ? dayCount : delta > 0 ? 0 : PLAN_DRAFT_MAX_DAYS + 1;
    setDays(String(Math.min(PLAN_DRAFT_MAX_DAYS, Math.max(1, base + delta))));
    clearError("days");
  }

  /** Bật tắt một sở thích. */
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

  /** Kiểm tra và gửi form. */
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
      // The plan is written in the language of the page.
      language: locale,
    });
    if (!parsed.success) {
      const invalid = new Set(
        parsed.error.issues
          .map((issue) => issue.path[0])
          .filter((field): field is Field => FIELD_ORDER.includes(field as Field)),
      );
      const next: Partial<Record<Field, string>> = {};
      const texts = fieldMessages(t);
      for (const field of FIELD_ORDER) if (invalid.has(field)) next[field] = texts[field];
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
  /** Ghép các id mô tả cho ô nhập (trợ năng). */
  const describedBy = (...values: Array<string | false | undefined>) =>
    values.filter(Boolean).join(" ") || undefined;

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
      {/* Form lập kế hoạch bằng AI */}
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
            {t.title}
          </h1>
          <p className="mt-2.5 text-secondary-foreground">{t.lead}</p>
        </div>

        {status ? (
          <p role="status" className="rounded-control bg-surface-muted px-3 py-2 text-sm">
            {status}
          </p>
        ) : null}

        <div className={fieldClass}>
          <label htmlFor={ids.destination}>{t.destination}</label>
          {/* Ô nhập điểm đến có gợi ý */}
          <DestinationCombobox
            id={ids.destination}
            name="destination"
            required
            maxLength={DESTINATION_MAX}
            placeholder={t.destinationPlaceholder}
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
          <label htmlFor={ids.days}>{t.daysLabel}</label>
          <div className="flex items-center gap-2">
            {/* Nút giảm số ngày */}
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label={t.fewerDays}
              aria-controls={ids.days}
              disabled={daysValid && dayCount <= 1}
              onClick={() => stepDays(-1)}
            >
              <Minus aria-hidden="true" />
            </Button>
            {/* Ô nhập số ngày */}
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
            {/* Nút tăng số ngày */}
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label={t.moreDays}
              aria-controls={ids.days}
              disabled={daysValid && dayCount >= PLAN_DRAFT_MAX_DAYS}
              onClick={() => stepDays(1)}
            >
              <Plus aria-hidden="true" />
            </Button>
            <span className={hintClass}>{t.upTo(PLAN_DRAFT_MAX_DAYS)}</span>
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
          <legend className="text-sm font-semibold">{t.interests}</legend>
          <p id={ids.interestsHint} className={cn(hintClass, "-mt-1 mb-1")}>
            {t.interestsHint({ max: MAX_INTERESTS, chosen: interests.length })}
          </p>
          <div className="flex flex-wrap gap-2">
            {PLAN_DRAFT_INTERESTS.map((interest) => {
              const checked = interests.includes(interest);
              return (
                <label key={interest} className={chipClass}>
                  {/* Ô chọn sở thích */}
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
                  {messages.interests[interest]}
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
          legend={t.pace}
          name="pace"
          values={PLAN_DRAFT_PACES}
          value={pace}
          labels={messages.paces}
          hint={(option) => paceHint(option, locale)}
          columns="grid-cols-3"
          onChange={setPace}
        />

        <div className="grid gap-6">
          <Segmented
            legend={t.budget}
            name="budget"
            values={PLAN_DRAFT_BUDGETS}
            value={budget}
            labels={messages.budgets}
            hint={(option) => budgetHint(budgetScope, option, locale)}
            description={{
              id: ids.budgetRange,
              text: budgetRangeText(budgetScope, budget, locale),
            }}
            columns="grid-cols-3"
            onChange={setBudget}
          />
          <Segmented
            legend={t.group}
            name="group"
            values={PLAN_DRAFT_GROUPS}
            value={group}
            labels={messages.groups}
            columns="grid-cols-2 min-[420px]:grid-cols-4"
            onChange={setGroup}
          />
        </div>

        <div className={fieldClass}>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={ids.note}>
              {t.note} <span className="font-medium text-muted-foreground">{t.optional}</span>
            </label>
            <span
              id={ids.noteCount}
              className={cn(hintClass, noteLength > NOTE_MAX && "font-semibold text-stamp")}
            >
              {noteLength}/{NOTE_MAX}
            </span>
          </div>
          {/* Ô ghi chú thêm cho AI */}
          <textarea
            id={ids.note}
            ref={noteRef}
            name="note"
            rows={3}
            autoComplete="off"
            placeholder={t.notePlaceholder}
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
            {t.privacy}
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
                {/* Link Đăng nhập */}
                <Link
                  href={notice.signInHref}
                  className="font-bold text-primary underline-offset-4 hover:underline"
                >
                  {t.signIn}
                </Link>
              </>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
          {onBackToDraft ? (
            /* Nút quay lại bản nháp */
            <Button type="button" variant="ghost" onClick={onBackToDraft}>
              {t.backToDraft}
            </Button>
          ) : (
            /* Link tự tạo chuyến đi */
            <Link href="/trips/new" className={buttonVariants({ variant: "ghost" })}>
              {t.myself}
            </Link>
          )}
          {/* Nút tạo bản nháp bằng AI */}
          <Button type="submit" size="lg">
            <Sparkles aria-hidden="true" />
            {t.submit}
          </Button>
        </div>
      </form>

      {/* Cột xem trước yêu cầu */}
      <aside className="lg:sticky lg:top-24" aria-label={t.requestPreview}>
        <p className="mb-3 text-sm font-semibold text-muted-foreground">{t.yourRequest}</p>
        <div
          className="grid grid-cols-[minmax(0,1fr)_9rem] rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] sm:grid-cols-[minmax(0,1fr)_12.5rem] lg:-rotate-1"
          aria-hidden="true"
        >
          <div className="min-w-0 p-5 sm:p-6">
            <p className="text-[0.8125rem] text-muted-foreground">{t.to}</p>
            <p className="wrap-break-word font-condensed text-[length:clamp(1.75rem,8.5vw,2.75rem)] font-extrabold leading-[0.95]">
              {destination.trim() || t.somewhere}
            </p>
            <p className="mt-3.5 text-sm text-secondary-foreground">
              {interests.length > 0
                ? interests.map((interest) => messages.interests[interest]).join(" · ")
                : t.pickInterests}
            </p>
            <p className="mt-1.5 text-sm text-secondary-foreground">
              {messages.paces[pace]} · {messages.budgets[budget]} · {messages.groups[group]}
            </p>
          </div>
          <div className="ticket-stub relative grid place-content-center rounded-r-card-lg px-4 pr-10 text-center">
            <span className="absolute -left-3.5 -top-[13px] size-[26px] rounded-full bg-background" />
            <span className="absolute -bottom-[13px] -left-3.5 size-[26px] rounded-full bg-background" />
            <span className="font-condensed text-6xl font-extrabold leading-none">
              {daysValid ? dayCount : "–"}
            </span>
            <span className="font-condensed text-xl font-extrabold">
              {daysValid && dayCount === 1 ? t.stubDay : t.stubDays}
            </span>
          </div>
        </div>
        <p className="mt-5 flex max-w-[44ch] items-start gap-2 text-sm text-muted-foreground">
          <ArrowRight aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {daysValid ? t.outcome(messages.days(dayCount)) : t.outcomeNoDays}
        </p>
      </aside>
    </div>
  );
}
