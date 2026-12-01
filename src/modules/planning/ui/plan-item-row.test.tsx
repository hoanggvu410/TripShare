import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";

import {
  decodePlanSnapshot,
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import type { PlaceDto } from "@/modules/planning/domain/dto";
import { removePlanItem } from "@/modules/planning/domain/yjs-mutations";
import {
  CollaborativePlanWorkspace,
  STOP_REMOVED_MESSAGE,
  type PendingPlaceAddition,
} from "@/modules/planning/ui/collaborative-plan-workspace";
import { PLAN_TIME_ERROR } from "@/modules/planning/ui/plan-time-field";
import { PlanItemRow } from "@/modules/planning/ui/plan-item-row";

function place(id: string, name: string): PlaceDto {
  return {
    id,
    tripId: "trip-1",
    name,
    address: null,
    category: "Sightseeing",
    latitude: 21,
    longitude: 105,
    addedBy: "user-1",
    createdAt: "2026-12-01T00:00:00.000Z",
  };
}

const lake = place("p1", "Hồ Hoàn Kiếm");
const temple = place("p2", "Đền Ngọc Sơn");
const market = place("p3", "Chợ Đồng Xuân");
const places = [lake, temple, market];

const source: PlanDocumentSnapshot = {
  schemaVersion: 1,
  days: [
    {
      id: "day-1",
      dayIndex: 1,
      date: "2026-12-08",
      items: [
        { id: "a", placeId: "p1", order: 0, startTime: "07:00", notes: "Morning walk" },
        { id: "b", placeId: "p2", order: 1 },
      ],
    },
    { id: "day-2", dayIndex: 2, date: "2026-12-09", items: [] },
  ],
};

const read = (document: Y.Doc) => decodePlanSnapshot(Y.encodeStateAsUpdate(document));

/** The workspace over a real Yjs document, re-rendered on every change like the live plan. */
function Live({
  document,
  canWrite = true,
  pendingAddition = null,
  onPendingAdditionHandled,
  onRequestNewPlace,
}: {
  document: Y.Doc;
  canWrite?: boolean;
  pendingAddition?: PendingPlaceAddition | null;
  onPendingAdditionHandled?: () => void;
  onRequestNewPlace?: (dayId: string, itemId?: string) => void;
}) {
  const [snapshot, setSnapshot] = useState(() => read(document));
  useEffect(() => {
    const update = () => setSnapshot(read(document));
    document.on("update", update);
    return () => document.off("update", update);
  }, [document]);
  return (
    <CollaborativePlanWorkspace
      document={document}
      snapshot={snapshot}
      places={places}
      canWrite={canWrite}
      onPlaceSelect={vi.fn()}
      onRouteChange={vi.fn()}
      onRequestNewPlace={onRequestNewPlace}
      pendingAddition={pendingAddition}
      onPendingAdditionHandled={onPendingAdditionHandled}
    />
  );
}

function setup(props: Omit<React.ComponentProps<typeof Live>, "document"> = {}) {
  const document = new Y.Doc();
  Y.applyUpdate(document, encodePlanDocument(source));
  const user = userEvent.setup();
  const view = render(<Live document={document} {...props} />);
  return { document, user, view };
}

describe("PlanItemRow", () => {
  it("shows time, place and note as text, with no editing controls when read-only", () => {
    const onPlaceSelect = vi.fn();
    render(
      <ol>
        <li>
          <PlanItemRow
            item={source.days[0].items[0]}
            place={lake}
            dayIndex={1}
            canWrite={false}
            onPlaceSelect={onPlaceSelect}
          />
        </li>
      </ol>,
    );
    expect(screen.getByText("07:00")).toBeInTheDocument();
    expect(screen.getByText("Morning walk")).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Hồ Hoàn Kiếm" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});

describe("Plan stop Edit form", () => {
  it("has no Edit, time shortcut or remove for a read-only plan", () => {
    setup({ canWrite: false });
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /change time/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("saves place, time, note, day and position at once, then follows the stop", async () => {
    const { document, user } = setup();
    let transactions = 0;
    document.on("afterTransaction", () => {
      transactions += 1;
    });

    await user.click(screen.getByRole("button", { name: "Edit Hồ Hoàn Kiếm" }));
    const form = screen.getByRole("form", { name: "Edit Hồ Hoàn Kiếm" });
    const placeField = within(form).getByRole("combobox", { name: "Place" });
    expect(placeField).toHaveFocus();
    expect(placeField).toHaveValue("Hồ Hoàn Kiếm");

    await user.clear(placeField);
    await user.type(placeField, "cho dong{Enter}");
    const time = within(form).getByLabelText("Time");
    await user.clear(time);
    await user.type(time, "1930");
    expect(time).toHaveValue("19:30");
    const note = within(form).getByLabelText("Note");
    await user.clear(note);
    await user.type(note, "Night market");
    await user.selectOptions(within(form).getByLabelText("Day"), "day-2");
    expect(within(form).getByLabelText("Position")).toHaveValue("0");
    // Nothing reaches the shared plan before Save.
    expect(transactions).toBe(0);

    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(transactions).toBe(1);
    const snapshot = read(document);
    expect(snapshot.days[0].items.map((item) => item.id)).toEqual(["b"]);
    expect(snapshot.days[1].items[0]).toMatchObject({
      id: "a",
      placeId: "p3",
      startTime: "19:30",
      notes: "Night market",
    });
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Day 2/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Edit Chợ Đồng Xuân" })).toHaveFocus();
  });

  it("reorders within the day with Position", async () => {
    const { document, user } = setup();
    await user.click(screen.getByRole("button", { name: "Edit Đền Ngọc Sơn" }));
    const form = screen.getByRole("form", { name: "Edit Đền Ngọc Sơn" });
    expect(
      within(within(form).getByLabelText("Position"))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["1 of 2", "2 of 2"]);
    await user.selectOptions(within(form).getByLabelText("Position"), "0");
    await user.click(within(form).getByRole("button", { name: "Save" }));
    expect(read(document).days[0].items.map((item) => item.id)).toEqual(["b", "a"]);
  });

  it("drops the draft on Cancel and on Escape, and returns focus to Edit", async () => {
    const { document, user } = setup();
    const before = read(document);

    await user.click(screen.getByRole("button", { name: "Edit Hồ Hoàn Kiếm" }));
    await user.type(screen.getByLabelText("Note"), " and coffee");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Hồ Hoàn Kiếm" })).toHaveFocus();

    await user.keyboard("{Enter}");
    await user.type(screen.getByLabelText("Note"), " again");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Hồ Hoàn Kiếm" })).toHaveFocus();
    expect(read(document)).toEqual(before);
    expect(screen.getByText("Morning walk")).toBeInTheDocument();
  });

  it("opens Edit on the time field from the time, or from Add time", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "07:00, change time for Hồ Hoàn Kiếm" }));
    expect(screen.getByLabelText("Time")).toHaveFocus();
    expect(screen.getByLabelText("Time")).toHaveValue("07:00");

    // Opening another stop closes the first form: one stop in Edit at a time.
    await user.click(screen.getByRole("button", { name: "Add time for Đền Ngọc Sơn" }));
    expect(screen.getAllByRole("form")).toHaveLength(1);
    expect(screen.getByRole("form", { name: "Edit Đền Ngọc Sơn" })).toBeInTheDocument();
    expect(screen.getByLabelText("Time")).toHaveFocus();
    expect(screen.getByLabelText("Time")).toHaveValue("");
  });

  it("blocks Save while the time cannot be read", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Add time for Đền Ngọc Sơn" }));
    await user.type(screen.getByLabelText("Time"), "2400");
    expect(screen.getByLabelText("Time")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(PLAN_TIME_ERROR)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    await user.clear(screen.getByLabelText("Time"));
    await user.type(screen.getByLabelText("Time"), "7");
    await user.tab();
    expect(screen.getByLabelText("Time")).toHaveValue("07:00");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("closes the form with a message when someone else removes the stop", async () => {
    const { document, user } = setup();
    await user.click(screen.getByRole("button", { name: "Edit Hồ Hoàn Kiếm" }));
    act(() => removePlanItem(document, "a"));
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(STOP_REMOVED_MESSAGE);
  });

  it("adds a place from the day's picker at once", async () => {
    const { document, user } = setup();
    const picker = screen.getByRole("combobox", { name: "Add a place to Day 1" });
    await user.type(picker, "cho{Enter}");
    expect(read(document).days[0].items.map((item) => item.placeId)).toEqual(["p1", "p2", "p3"]);
    expect(picker).toHaveValue("");
  });

  it("asks for a new place for the day, then adds the created place once", async () => {
    const onRequestNewPlace = vi.fn();
    const onPendingAdditionHandled = vi.fn();
    const { document, user, view } = setup({ onRequestNewPlace, onPendingAdditionHandled });
    await user.click(screen.getByRole("combobox", { name: "Add a place to Day 1" }));
    await user.click(screen.getByRole("option", { name: "Add a new place…" }));
    expect(onRequestNewPlace).toHaveBeenCalledWith("day-1");

    const addition = { dayId: "day-1", placeId: "p3" };
    view.rerender(
      <Live
        document={document}
        onRequestNewPlace={onRequestNewPlace}
        pendingAddition={addition}
        onPendingAdditionHandled={onPendingAdditionHandled}
      />,
    );
    view.rerender(
      <Live
        document={document}
        onRequestNewPlace={onRequestNewPlace}
        pendingAddition={addition}
        onPendingAdditionHandled={onPendingAdditionHandled}
      />,
    );
    expect(read(document).days[0].items.map((item) => item.placeId)).toEqual(["p1", "p2", "p3"]);
    expect(onPendingAdditionHandled).toHaveBeenCalledTimes(1);
  });

  it("fills the Edit form's Place with a place created from it, without adding a stop", async () => {
    const onRequestNewPlace = vi.fn();
    const { document, user, view } = setup({ onRequestNewPlace });
    await user.click(screen.getByRole("button", { name: "Edit Hồ Hoàn Kiếm" }));
    const form = screen.getByRole("form", { name: "Edit Hồ Hoàn Kiếm" });
    await user.click(within(form).getByRole("button", { name: "Show saved places" }));
    await user.click(screen.getByRole("option", { name: "Add a new place…" }));
    expect(onRequestNewPlace).toHaveBeenCalledWith("day-1", "a");

    view.rerender(
      <Live
        document={document}
        onRequestNewPlace={onRequestNewPlace}
        pendingAddition={{ dayId: "day-1", itemId: "a", placeId: "p3" }}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Place" })).toHaveValue("Chợ Đồng Xuân");
    expect(read(document).days[0].items).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(read(document).days[0].items[0]).toMatchObject({ id: "a", placeId: "p3" });
  });
});
