import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PlaceDto } from "@/modules/planning/domain/dto";
import {
  ADD_NEW_PLACE_LABEL,
  SavedPlacePicker,
  searchText,
} from "@/modules/planning/ui/saved-place-picker";

function place(id: string, name: string, category: string | null = null): PlaceDto {
  return {
    id,
    tripId: "trip-1",
    name,
    address: null,
    category,
    latitude: 21,
    longitude: 105,
    addedBy: "user-1",
    createdAt: "2026-12-01T00:00:00.000Z",
  };
}

const places = [
  place("p1", "Hồ Hoàn Kiếm", "Lake"),
  place("p2", "Đền Ngọc Sơn", "Temple"),
  place("p3", "Phố cổ"),
];

function renderPicker(props: Partial<React.ComponentProps<typeof SavedPlacePicker>> = {}) {
  const onSelect = vi.fn();
  const onAddNew = vi.fn();
  const user = userEvent.setup();
  render(
    <>
      <label htmlFor="picker">Add a place to Day 1</label>
      <SavedPlacePicker
        id="picker"
        places={places}
        onSelect={onSelect}
        onAddNew={onAddNew}
        {...props}
      />
    </>,
  );
  const input = screen.getByRole("combobox", { name: "Add a place to Day 1" });
  return { user, input, onSelect, onAddNew };
}

describe("searchText", () => {
  it("ignores case and Vietnamese accents", () => {
    expect(searchText("Hồ Hoàn Kiếm")).toBe("ho hoan kiem");
    expect(searchText("Đền")).toBe("den");
  });
});

describe("SavedPlacePicker", () => {
  it("opens with ArrowDown, moves with the arrows and picks with Enter", async () => {
    const { user, input, onSelect } = renderPicker();
    expect(input).toHaveAttribute("aria-expanded", "false");

    await user.click(input);
    await user.keyboard("{Escape}");
    await user.keyboard("{ArrowDown}");
    expect(input).toHaveAttribute("aria-expanded", "true");
    const options = screen.getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Hồ Hoàn KiếmLake",
      "Đền Ngọc SơnTemple",
      "Phố cổ",
      ADD_NEW_PLACE_LABEL,
    ]);
    expect(input).toHaveAttribute("aria-activedescendant", options[0].id);
    expect(options[0]).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}");
    expect(input).toHaveAttribute("aria-activedescendant", options[1].id);
    // Up from the first option wraps to the last one.
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(input).toHaveAttribute("aria-activedescendant", options[3].id);
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

    expect(onSelect).toHaveBeenCalledWith(places[1]);
    expect(input).toHaveAttribute("aria-expanded", "false");
    // An add row clears itself, ready for the next place.
    expect(input).toHaveValue("");
    expect(screen.getByRole("status")).toHaveTextContent("Selected Đền Ngọc Sơn.");
  });

  it("filters by name without accents and highlights the first match", async () => {
    const { user, input, onSelect } = renderPicker();
    await user.type(input, "ngoc");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Đền Ngọc SơnTemple",
      ADD_NEW_PLACE_LABEL,
    ]);
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith(places[1]);
  });

  it("keeps Add a new place… as the last option, also when nothing matches", async () => {
    const { user, input, onSelect, onAddNew } = renderPicker();
    await user.type(input, "zzz");
    expect(
      screen.getByText("No saved place matches “zzz”.", { selector: "p[aria-hidden]" }),
    ).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("No saved place matches “zzz”.");
    const [option] = screen.getAllByRole("option");
    expect(option).toHaveTextContent(ADD_NEW_PLACE_LABEL);

    await user.keyboard("{ArrowDown}{Enter}");
    expect(onAddNew).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("offers only Add a new place… when the trip has no saved places", async () => {
    const { user, input, onAddNew } = renderPicker({ places: [] });
    await user.click(input);
    await user.click(screen.getByRole("option", { name: ADD_NEW_PLACE_LABEL }));
    expect(onAddNew).toHaveBeenCalledTimes(1);
  });

  it("closes the list on Escape without letting the key reach the form around it", async () => {
    const onFormKey = vi.fn();
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(
      <form onKeyDown={(event) => onFormKey(event.key)}>
        <label htmlFor="picker">Place</label>
        <SavedPlacePicker id="picker" places={places} value="p1" onSelect={onSelect} />
      </form>,
    );
    const input = screen.getByRole("combobox", { name: "Place" });
    expect(input).toHaveValue("Hồ Hoàn Kiếm");

    await user.clear(input);
    await user.type(input, "pho");
    await user.keyboard("{Escape}");
    expect(input).toHaveAttribute("aria-expanded", "false");
    // The second Escape undoes the typing; the chosen place shows again.
    await user.keyboard("{Escape}");
    expect(input).toHaveValue("Hồ Hoàn Kiếm");
    expect(onFormKey).not.toHaveBeenCalledWith("Escape");
    // With nothing left to undo, Escape reaches the form (the Edit form cancels on it).
    await user.keyboard("{Escape}");
    expect(onFormKey).toHaveBeenCalledWith("Escape");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("does not submit the form with Enter while the list is open", async () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const user = userEvent.setup();
    render(
      <form onSubmit={onSubmit}>
        <label htmlFor="picker">Place</label>
        <SavedPlacePicker id="picker" places={places} value="p1" onSelect={() => {}} />
      </form>,
    );
    const input = screen.getByRole("combobox", { name: "Place" });
    await user.clear(input);
    await user.type(input, "zzz{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
