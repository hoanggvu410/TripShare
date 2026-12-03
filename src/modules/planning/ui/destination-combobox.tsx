"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, MapPin } from "lucide-react";

import type {
  DestinationSuggestionDto,
  DestinationSuggestResponseDto,
} from "@/modules/planning/domain/dto";
import { planningMessages } from "@/modules/planning/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/utils";

/** Wave A (plan 30 §4.4): suggestions as the user types a destination; free text stays valid. */
export const DESTINATION_SUGGEST_PATH = "/api/v1/destinations/suggest";
export const DESTINATION_SUGGEST_DEBOUNCE_MS = 300;
/** Same bounds as `destinationSuggestQuerySchema` (q 2–80), so the route never answers 400. */
export const DESTINATION_SUGGEST_MIN_LENGTH = 2;
export const DESTINATION_SUGGEST_MAX_LENGTH = 80;
const MAX_SUGGESTIONS = 5;

/** English status texts (tests); the component shows the current locale's. */
export const DESTINATION_SUGGEST_MESSAGES = {
  searching: planningMessages.en.destination.searching,
  empty: planningMessages.en.destination.empty,
  unavailable: planningMessages.en.destination.unavailable,
} as const;

type SuggestStatus = "idle" | "loading" | "done" | "unavailable";

export interface DestinationComboboxProps {
  /** Id of the input, for the parent's `<label htmlFor>`. */
  id?: string;
  name?: string;
  /** Controlled text. Without it the combobox keeps its own text, starting at `defaultValue`. */
  value?: string;
  defaultValue?: string;
  /**
   * Every text change: typing passes `null`; picking a suggestion passes it, with its `name`
   * as the new text. A parent that keeps the suggestion clears it when `suggestion` is null.
   */
  onValueChange?: (value: string, suggestion: DestinationSuggestionDto | null) => void;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
  invalid?: boolean;
  "aria-describedby"?: string;
  autoFocus?: boolean;
  className?: string;
}

/** Kiểm tra lỗi do hủy yêu cầu. */
function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

/** The label with its leading place name in bold, e.g. **Hà Giang** · Tuyên Quang, Việt Nam. */
/** Hiển thị một dòng gợi ý điểm đến. */
function SuggestionLabel({ suggestion }: { suggestion: DestinationSuggestionDto }) {
  const { name, label } = suggestion;
  if (!label.startsWith(name) || label === name) {
    return <span className="block truncate font-bold text-foreground">{label || name}</span>;
  }
  return (
    <span className="block truncate">
      <span className="font-bold text-foreground">{name}</span>
      <span className="text-muted-foreground">{label.slice(name.length)}</span>
    </span>
  );
}

/** Ô nhập điểm đến có gợi ý tự động. */
export function DestinationCombobox({
  id,
  name,
  value: controlledValue,
  defaultValue = "",
  onValueChange,
  placeholder,
  required,
  maxLength,
  invalid,
  "aria-describedby": describedBy,
  autoFocus,
  className,
}: DestinationComboboxProps) {
  const t = useMessages(planningMessages).destination;
  const baseId = useId();
  const inputId = id ?? `${baseId}-input`;
  const listId = `${baseId}-list`;
  /** Tạo id cho từng gợi ý. */
  const optionId = (index: number) => `${baseId}-option-${index}`;

  // `value` is what the input shows; `term` is what the user typed. Picking a suggestion changes
  // only `value`, so it never starts a new request.
  const [ownValue, setOwnValue] = useState(defaultValue);
  const value = controlledValue ?? ownValue;
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<DestinationSuggestionDto[]>([]);
  const [status, setStatus] = useState<SuggestStatus>("idle");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [announcement, setAnnouncement] = useState("");
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const query = term.trim();
    // Out-of-range text is reset in `onChange`; the previous effect's cleanup already aborted.
    if (query.length < DESTINATION_SUGGEST_MIN_LENGTH) return;
    if (query.length > DESTINATION_SUGGEST_MAX_LENGTH) return;

    const timer = window.setTimeout(() => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setStatus("loading");
      void (async () => {
        try {
          // Gọi API GET /api/v1/destinations/suggest: gợi ý điểm đến.
          const response = await fetch(
            `${DESTINATION_SUGGEST_PATH}?${new URLSearchParams({ q: query })}`,
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          if (!response.ok) {
            // 503 (map search down), 429 and the rest: typing keeps working, the hint stays quiet.
            setResults([]);
            setStatus("unavailable");
            return;
          }
          const payload = (await response.json()) as DestinationSuggestResponseDto;
          if (controller.signal.aborted) return;
          setResults(
            Array.isArray(payload.results) ? payload.results.slice(0, MAX_SUGGESTIONS) : [],
          );
          setActiveIndex(-1);
          setStatus("done");
        } catch (error) {
          if (isAbortError(error) || controller.signal.aborted) return;
          setResults([]);
          setStatus("unavailable");
        }
      })();
    }, DESTINATION_SUGGEST_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      // Typing again cancels the request for the previous text, so a slow answer can never
      // replace newer suggestions.
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [term]);

  // Earlier suggestions stay visible while the next request runs, to avoid flicker.
  const expanded = open && results.length > 0 && (status === "done" || status === "loading");

  /** Cập nhật chữ trong ô. */
  function setText(next: string, suggestion: DestinationSuggestionDto | null) {
    if (controlledValue === undefined) setOwnValue(next);
    onValueChange?.(next, suggestion);
  }

  /** Chọn một gợi ý. */
  function select(suggestion: DestinationSuggestionDto) {
    setText(suggestion.name, suggestion);
    setOpen(false);
    setActiveIndex(-1);
    setAnnouncement(t.selected(suggestion.label || suggestion.name));
  }

  /** Điều khiển danh sách gợi ý bằng bàn phím. */
  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown": {
        if (!results.length) return;
        event.preventDefault();
        if (!expanded) {
          setOpen(true);
          setActiveIndex(0);
        } else {
          setActiveIndex((index) => (index + 1) % results.length);
        }
        return;
      }
      case "ArrowUp": {
        if (!results.length) return;
        event.preventDefault();
        if (!expanded) {
          setOpen(true);
          setActiveIndex(results.length - 1);
        } else {
          setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
        }
        return;
      }
      case "Enter": {
        // Enter picks the highlighted suggestion; otherwise it submits the form with free text.
        if (expanded && activeIndex >= 0) {
          event.preventDefault();
          select(results[activeIndex]);
        }
        return;
      }
      case "Escape": {
        if (!expanded) return;
        event.preventDefault();
        setOpen(false);
        setActiveIndex(-1);
        return;
      }
    }
  }

  const message =
    !open || status === "idle"
      ? ""
      : status === "loading"
        ? results.length
          ? ""
          : t.searching
        : status === "unavailable"
          ? t.unavailable
          : results.length === 0
            ? t.empty
            : "";
  const resultsSummary = expanded ? t.summary(results.length) : "";

  return (
    <div className={cn("relative", className)}>
      <div className="relative">
        {/* Ô nhập điểm đến có gợi ý */}
        <Input
          id={inputId}
          name={name}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          required={required}
          maxLength={maxLength}
          placeholder={placeholder}
          invalid={invalid}
          className="pr-10"
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            setText(next, null);
            setTerm(next);
            const length = next.trim().length;
            if (
              length < DESTINATION_SUGGEST_MIN_LENGTH ||
              length > DESTINATION_SUGGEST_MAX_LENGTH
            ) {
              setResults([]);
              setStatus("idle");
            }
            setActiveIndex(-1);
            setAnnouncement("");
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          onFocus={() => {
            if (results.length) setOpen(true);
          }}
          onBlur={() => {
            setOpen(false);
            setActiveIndex(-1);
          }}
        />
        {status === "loading" ? (
          <Loader2
            className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground motion-reduce:animate-none"
            aria-hidden
          />
        ) : null}
      </div>

      {expanded ? (
        // Floats over the fields below so the form does not jump while typing.
        <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-card bg-surface shadow-[inset_0_0_0_1px_var(--border),var(--shadow-card)]">
          <ul id={listId} role="listbox" aria-label={t.listLabel} className="p-1.5">
            {results.map((suggestion, index) => (
              <li
                key={`${suggestion.label}-${suggestion.latitude}-${suggestion.longitude}`}
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                // Keep focus in the input so the list does not close before the click lands.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(suggestion)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[0.75rem] px-2.5 py-2 text-sm font-medium transition-colors hover:bg-surface-muted",
                  index === activeIndex && "bg-primary-soft ring-2 ring-inset ring-ring",
                )}
              >
                <MapPin aria-hidden className="size-4 shrink-0 text-stamp" />
                <span className="min-w-0 flex-1">
                  <SuggestionLabel suggestion={suggestion} />
                </span>
              </li>
            ))}
          </ul>
          <p className="px-4 pb-2.5 pt-1 text-xs font-normal text-muted-foreground">
            {t.attribution}
          </p>
        </div>
      ) : null}

      <p
        role="status"
        className={cn("text-xs font-normal text-muted-foreground", message ? "mt-2" : "sr-only")}
      >
        {message ? message : expanded ? resultsSummary : announcement}
      </p>
    </div>
  );
}
