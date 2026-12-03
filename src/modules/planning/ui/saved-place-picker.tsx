"use client";

import { useEffect, useId, useState } from "react";
import { ChevronDown, MapPin, Plus, Search } from "lucide-react";

import type { PlaceDto } from "@/modules/planning/domain/dto";
import { planningMessages } from "@/modules/planning/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { cn } from "@/shared/utils";

/** Plan 38 I-D10: the last option of every saved-place picker (English; shown per locale). */
export const ADD_NEW_PLACE_LABEL = planningMessages.en.picker.addNew;

/** Case- and accent-insensitive text for matching ("ho hoan" finds "Hồ Hoàn Kiếm"). */
/** Bỏ dấu tiếng Việt để tìm kiếm. */
export function searchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

type PickerOption = { kind: "place"; place: PlaceDto } | { kind: "new" };

export interface SavedPlacePickerProps {
  /** Id of the input, for the parent's `<label htmlFor>`. */
  id: string;
  places: PlaceDto[];
  /**
   * The chosen place, for a picker that holds a value (the Edit form). Leave it out for an action
   * picker (the day's add row): picking then clears the text, ready for the next place.
   */
  value?: string | null;
  onSelect: (place: PlaceDto) => void;
  /** Shows the last option, "Add a new place…". */
  onAddNew?: () => void;
  /** What a screen reader hears after a pick; defaults to "Selected {name}." in the locale. */
  announceSelection?: (place: PlaceDto) => string;
  placeholder?: string;
  autoFocus?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  "aria-describedby"?: string;
}

/** Plan 38 §4.2: an ARIA combobox over the trip's saved places, built like `DestinationCombobox`. */
/** Ô chọn địa điểm đã lưu hoặc thêm mới. */
export function SavedPlacePicker({
  id,
  places,
  value,
  onSelect,
  onAddNew,
  announceSelection,
  placeholder,
  autoFocus,
  inputRef,
  "aria-describedby": describedBy,
}: SavedPlacePickerProps) {
  const t = useMessages(planningMessages).picker;
  const baseId = useId();
  const listId = `${baseId}-list`;
  const holdsValue = value !== undefined;
  const selected = holdsValue ? places.find((place) => place.id === value) : undefined;

  // `typing` is true once the person has changed the text; until then a value picker shows the
  // chosen place's name.
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [announcement, setAnnouncement] = useState("");

  const shownText = holdsValue && !typing ? (selected?.name ?? "") : text;
  const query = typing ? searchText(text) : "";
  const matches = query ? places.filter((place) => searchText(place.name).includes(query)) : places;
  const options: PickerOption[] = [
    ...matches.map((place) => ({ kind: "place" as const, place })),
    ...(onAddNew ? [{ kind: "new" as const }] : []),
  ];
  const expanded = open && options.length > 0;
  /** Tạo id cho từng lựa chọn. */
  const optionId = (option: PickerOption) =>
    option.kind === "new" ? `${baseId}-option-new` : `${baseId}-option-${option.place.id}`;
  const active = expanded && activeIndex >= 0 ? options[activeIndex] : undefined;
  const activeId = active ? optionId(active) : undefined;

  useEffect(() => {
    if (!activeId) return;
    // jsdom has no scrollIntoView; browsers keep the highlighted option visible.
    window.document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  /** Đóng danh sách. */
  function close() {
    setOpen(false);
    setActiveIndex(-1);
  }

  /** Chọn một lựa chọn. */
  function choose(option: PickerOption) {
    close();
    setTyping(false);
    setText("");
    if (option.kind === "new") {
      setAnnouncement("");
      onAddNew?.();
      return;
    }
    setAnnouncement(
      announceSelection ? announceSelection(option.place) : t.selected(option.place.name),
    );
    onSelect(option.place);
  }

  /** Di chuyển giữa các lựa chọn. */
  function move(step: 1 | -1) {
    if (!options.length) return;
    if (!expanded) {
      setOpen(true);
      setActiveIndex(step === 1 ? 0 : options.length - 1);
      return;
    }
    setActiveIndex((index) =>
      step === 1 ? (index + 1) % options.length : index <= 0 ? options.length - 1 : index - 1,
    );
  }

  /** Điều khiển danh sách bằng bàn phím. */
  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        move(event.key === "ArrowDown" ? 1 : -1);
        return;
      case "Enter":
        // With the list open, or a search typed, Enter only ever picks: it never submits the form
        // underneath with a half-typed search.
        if (!expanded && !typing) return;
        event.preventDefault();
        if (active) choose(active);
        return;
      case "Escape":
        // The first Escape closes the list, the next one undoes typing. Only then does Escape
        // reach the form around the picker (the Edit form cancels on it).
        if (expanded) {
          event.preventDefault();
          event.stopPropagation();
          close();
        } else if (typing || text) {
          event.preventDefault();
          event.stopPropagation();
          close();
          setTyping(false);
          setText("");
        }
        return;
    }
  }

  const noMatch = query && matches.length === 0 ? t.noMatch(text.trim()) : "";
  const status = !open
    ? announcement
    : noMatch
      ? noMatch
      : options.length === 0
        ? t.noSaved
        : t.count(matches.length);

  return (
    <div className="relative">
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-board-muted"
      />
      {/* Ô tìm địa điểm đã lưu */}
      <input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={activeId}
        aria-describedby={describedBy}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        placeholder={
          holdsValue && !selected && !typing ? t.choosePlaceholder : (placeholder ?? t.placeholder)
        }
        value={shownText}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          setTyping(true);
          setOpen(true);
          setAnnouncement("");
          // While searching, the first match is highlighted so Enter picks it at once.
          setActiveIndex(searchText(next) ? 0 : -1);
        }}
        onKeyDown={onKeyDown}
        onClick={() => setOpen(true)}
        onBlur={() => {
          close();
          // A value picker goes back to the chosen name; an add row keeps the search text.
          if (holdsValue) {
            setTyping(false);
            setText("");
          }
        }}
        className="h-12 w-full rounded-[0.75rem] bg-board-raised pl-10 pr-11 text-[0.9375rem] font-medium text-board-foreground shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] outline-none transition-shadow placeholder:text-board-muted hover:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.34)] focus-visible:ring-2 focus-visible:ring-board-accent"
      />
      {/* Nút mở danh sách địa điểm đã lưu */}
      <button
        type="button"
        tabIndex={-1}
        aria-label={t.showSaved}
        aria-controls={listId}
        aria-expanded={expanded}
        // Keep focus in the input, as the combobox pattern expects.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (expanded) close();
          else setOpen(true);
          window.document.getElementById(id)?.focus();
        }}
        className="absolute right-0.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-[0.7rem] text-board-muted outline-none hover:text-board-foreground"
      >
        <ChevronDown
          aria-hidden
          className={cn(
            "size-4 transition-transform motion-reduce:transition-none",
            expanded && "rotate-180",
          )}
        />
      </button>

      {open && (expanded || noMatch) ? (
        // Floats over what follows so the board does not jump while searching.
        <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-card bg-board-raised shadow-[0_18px_36px_-14px_rgb(0_0_0/0.7),inset_0_0_0_1px_rgb(255_255_255/0.16)]">
          {noMatch ? (
            <p aria-hidden className="px-4 pb-3 pt-3 text-sm text-board-muted">
              {noMatch}
            </p>
          ) : null}
          {expanded ? (
            <ul
              id={listId}
              role="listbox"
              aria-label={t.listLabel}
              className="max-h-72 overflow-y-auto overscroll-contain p-1.5"
            >
              {options.map((option, index) => {
                const isActive = index === activeIndex;
                const isNew = option.kind === "new";
                return [
                  // A ticket perforation between the saved places and the "new place" action.
                  isNew && index > 0 ? (
                    <li
                      key="separator"
                      role="none"
                      className="mx-2.5 my-1.5 border-t border-dashed border-white/20"
                    />
                  ) : null,
                  <li
                    key={optionId(option)}
                    id={optionId(option)}
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(option)}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[0.75rem] px-2.5 py-2 text-sm text-board-foreground transition-colors hover:bg-board-chip/70",
                      isNew && "font-semibold text-board-chip-foreground",
                      isActive && "bg-board-chip ring-2 ring-inset ring-board-accent",
                      !isNew && value === option.place.id && !isActive && "bg-board-chip/45",
                    )}
                  >
                    {isNew ? (
                      <>
                        <Plus aria-hidden className="size-4 shrink-0 text-board-accent" />
                        <span>{t.addNew}</span>
                      </>
                    ) : (
                      <>
                        <MapPin aria-hidden className="size-4 shrink-0 text-board-accent" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{option.place.name}</span>
                          {option.place.category || option.place.address ? (
                            <span className="block truncate text-[0.8125rem] text-board-muted">
                              {option.place.category ?? option.place.address}
                            </span>
                          ) : null}
                        </span>
                      </>
                    )}
                  </li>,
                ];
              })}
            </ul>
          ) : null}
        </div>
      ) : null}

      <p role="status" className="sr-only">
        {status}
      </p>
    </div>
  );
}
