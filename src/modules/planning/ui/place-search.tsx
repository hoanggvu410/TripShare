"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, MapPin, Search } from "lucide-react";

import { Input } from "@/shared/ui/input";
import type { PlaceSearchResponseDto, PlaceSearchResultDto } from "@/modules/planning/domain/dto";
import { GeocoderAttribution } from "@/modules/planning/ui/geocoder-attribution";
import { planningMessages } from "@/modules/planning/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { cn } from "@/shared/utils";

export const PLACE_SEARCH_DEBOUNCE_MS = 350;
export const PLACE_SEARCH_MIN_LENGTH = 3;
const PLACE_SEARCH_MAX_LENGTH = 200;

/** English status texts (tests); the component shows the current locale's. */
export const PLACE_SEARCH_MESSAGES = {
  searching: planningMessages.en.search.searching,
  empty: planningMessages.en.search.empty,
  unavailable: planningMessages.en.search.unavailable,
  failed: planningMessages.en.search.failed,
} as const;

type SearchStatus = "idle" | "loading" | "done" | "unavailable" | "failed";

export interface PlaceSearchProps {
  tripId: string;
  /** Location bias: the centroid of the trip's saved places. Omitted when there are none. */
  bias?: { latitude: number; longitude: number };
  onSelect: (result: PlaceSearchResultDto) => void;
  autoFocus?: boolean;
}

/** Kiểm tra lỗi do hủy yêu cầu. */
function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

/** Ô tìm địa điểm có gợi ý. */
export function PlaceSearch({ tripId, bias, onSelect, autoFocus }: PlaceSearchProps) {
  const t = useMessages(planningMessages).search;
  const baseId = useId();
  const inputId = `${baseId}-input`;
  const listId = `${baseId}-list`;
  const hintId = `${baseId}-hint`;
  /** Tạo id cho từng kết quả. */
  const optionId = (index: number) => `${baseId}-option-${index}`;

  // `value` is what the input shows; `term` is what the user typed. Selecting a
  // suggestion changes only `value`, so it never triggers a new search.
  const [value, setValue] = useState("");
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<PlaceSearchResultDto[]>([]);
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [announcement, setAnnouncement] = useState("");
  const controllerRef = useRef<AbortController | null>(null);

  const biasLatitude = bias?.latitude;
  const biasLongitude = bias?.longitude;

  useEffect(() => {
    const query = term.trim();
    // Short text is reset in `onChange`; the previous effect's cleanup already aborted.
    if (query.length < PLACE_SEARCH_MIN_LENGTH) return;

    const timer = window.setTimeout(() => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const params = new URLSearchParams({ q: query });
      if (biasLatitude !== undefined && biasLongitude !== undefined) {
        // Four decimals (about 11 m) is plenty for a bias and keeps the server cache key stable.
        params.set("lat", biasLatitude.toFixed(4));
        params.set("lon", biasLongitude.toFixed(4));
      }
      setStatus("loading");
      void (async () => {
        try {
          // Gọi API GET /api/v1/trips/{tripId}/place-search: tìm địa điểm.
          const response = await fetch(
            `/api/v1/trips/${encodeURIComponent(tripId)}/place-search?${params}`,
            {
              signal: controller.signal,
            },
          );
          if (!response.ok) {
            if (controller.signal.aborted) return;
            setResults([]);
            setStatus(response.status === 503 ? "unavailable" : "failed");
            return;
          }
          const payload = (await response.json()) as PlaceSearchResponseDto;
          if (controller.signal.aborted) return;
          setResults(payload.results.slice(0, 5));
          setActiveIndex(-1);
          setStatus("done");
        } catch (error) {
          if (isAbortError(error) || controller.signal.aborted) return;
          setResults([]);
          setStatus("unavailable");
        }
      })();
    }, PLACE_SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      // Typing again cancels the request for the previous text, so a slow
      // response can never overwrite newer suggestions.
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [term, tripId, biasLatitude, biasLongitude]);

  // Earlier suggestions stay visible while the next request runs, to avoid flicker.
  const expanded = open && results.length > 0 && (status === "done" || status === "loading");

  /** Chọn một kết quả tìm kiếm. */
  function select(result: PlaceSearchResultDto) {
    setValue(result.name);
    setOpen(false);
    setActiveIndex(-1);
    setAnnouncement(t.filledIn(result.name));
    onSelect(result);
  }

  /** Điều khiển kết quả bằng bàn phím. */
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
        // The search field never submits the Place form.
        event.preventDefault();
        if (expanded && activeIndex >= 0) select(results[activeIndex]);
        return;
      }
      case "Escape": {
        if (!open) return;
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
        ? t.searching
        : status === "unavailable"
          ? t.unavailable
          : status === "failed"
            ? t.failed
            : results.length === 0
              ? t.empty
              : "";
  const resultsSummary = expanded ? t.summary(results.length) : "";

  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-semibold">
        {t.label}
      </label>
      <p id={hintId} className="mt-0.5 text-[0.8125rem] text-muted-foreground">
        {t.hint}
      </p>
      <div className="relative mt-2">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 size-[1.125rem] -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        {/* Ô tìm kiếm địa điểm */}
        <Input
          id={inputId}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-describedby={hintId}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          maxLength={PLACE_SEARCH_MAX_LENGTH}
          placeholder={t.placeholder}
          className="h-13 rounded-full pl-11 pr-10 text-base"
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            setValue(next);
            setTerm(next);
            if (next.trim().length < PLACE_SEARCH_MIN_LENGTH) {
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
            className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground motion-reduce:animate-none"
            aria-hidden
          />
        ) : null}
      </div>

      {expanded ? (
        <div className="mt-2.5 overflow-hidden rounded-card bg-surface shadow-[inset_0_0_0_1px_var(--border),var(--shadow-card)]">
          <ul id={listId} role="listbox" aria-label={t.listLabel} className="p-1.5">
            {results.map((result, index) => (
              <li
                key={`${result.name}-${result.latitude}-${result.longitude}`}
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                // Keep focus in the input so the list does not close before the click lands.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(result)}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center gap-3 rounded-[0.75rem] px-2.5 py-2 text-sm transition-colors hover:bg-surface-muted",
                  index === activeIndex && "bg-primary-soft ring-2 ring-inset ring-ring",
                )}
              >
                <span
                  aria-hidden
                  className="grid size-10 shrink-0 place-items-center rounded-[0.75rem] bg-surface-muted"
                >
                  <MapPin className="size-[1.125rem] text-stamp" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-foreground">{result.name}</span>
                  {result.address ? (
                    <span className="block truncate text-[0.8125rem] text-muted-foreground">
                      {result.address}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          <GeocoderAttribution />
        </div>
      ) : null}

      <p
        role="status"
        className={cn(
          "text-xs",
          message ? "mt-2" : "sr-only",
          status === "unavailable" || status === "failed"
            ? "text-foreground"
            : "text-muted-foreground",
        )}
      >
        {message ? message : expanded ? resultsSummary : announcement}
      </p>
    </div>
  );
}
