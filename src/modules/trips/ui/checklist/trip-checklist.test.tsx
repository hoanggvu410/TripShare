import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ChecklistItemDto } from "@/modules/trips/domain/checklist";
import { TripChecklist } from "@/modules/trips/ui/checklist/trip-checklist";

const members = [
  { userId: "u1", name: "Linh" },
  { userId: "u2", name: "Mai" },
];

/** Tạo việc mẫu. */
function item(overrides: Partial<ChecklistItemDto>): ChecklistItemDto {
  return {
    id: "i1",
    text: "Áo mưa",
    assigneeId: null,
    done: false,
    createdBy: "u2",
    createdAt: "2026-12-13T00:00:00.000Z",
    ...overrides,
  };
}

/** Trả về Response JSON cho fetch giả. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Vẽ danh sách với Linh (u1) đang xem. */
function renderChecklist(initialItems: ChecklistItemDto[], isOwner = false) {
  render(
    <TripChecklist
      tripId="trip 1"
      currentUserId="u1"
      isOwner={isOwner}
      members={members}
      initialItems={initialItems}
    />,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("TripChecklist", () => {
  it("adds a whole template list and says how many items were new", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(json([item({ id: "i2", text: "Swimsuit", createdBy: "u1" })], 201));
    vi.stubGlobal("fetch", fetchMock);
    renderChecklist([item({})]);

    await user.click(screen.getByRole("button", { name: "Add the Beach list" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/trip%201/checklist/bulk",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.texts).toContain("Sunscreen");
    expect(await screen.findByText("Added 1 item.")).toBeVisible();
    expect(screen.getByText("Swimsuit")).toBeVisible();
  });

  it("adds an item and shows the progress", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(json(item({ id: "i2", text: "Sạc dự phòng", createdBy: "u1" }), 201));
    vi.stubGlobal("fetch", fetchMock);
    renderChecklist([item({ done: true })]);

    expect(screen.getByRole("region", { name: "Checklist" })).toBeVisible();
    expect(screen.getByText("1 of 1 done")).toBeVisible();
    await user.type(screen.getByRole("textbox", { name: "New item" }), "Sạc dự phòng");
    await user.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Sạc dự phòng" })).toBeVisible(),
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip%201/checklist", {
      method: "POST",
      body: JSON.stringify({ text: "Sạc dự phòng" }),
      headers: { "content-type": "application/json" },
    });
    expect(screen.getByText("1 of 2 done")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "New item" })).toHaveValue("");
  });

  it("ticks and assigns with what the server answers", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(item({ done: true })))
      .mockResolvedValueOnce(json(item({ done: true, assigneeId: "u1" })));
    vi.stubGlobal("fetch", fetchMock);
    renderChecklist([item({})]);

    await user.click(screen.getByRole("checkbox", { name: "Áo mưa" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Áo mưa" })).toBeChecked());
    expect(fetchMock.mock.calls[0]).toEqual([
      "/api/v1/trips/trip%201/checklist/i1",
      {
        method: "PATCH",
        body: JSON.stringify({ done: true }),
        headers: { "content-type": "application/json" },
      },
    ]);

    const select = screen.getByRole("combobox", { name: "Who takes care of “Áo mưa”" });
    expect(within(select).getByRole("option", { name: "Linh (you)" })).toBeInTheDocument();
    await user.selectOptions(select, "u1");
    await waitFor(() => expect(select).toHaveValue("u1"));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ assigneeId: "u1" });
  });

  it("offers edit and delete only on the viewer's own items, or every item for the owner", () => {
    renderChecklist([
      item({ id: "a", text: "Mine", createdBy: "u1" }),
      item({ id: "b", text: "Hers" }),
    ]);
    expect(screen.getByRole("button", { name: "Delete “Mine”" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Delete “Hers”" })).toBeNull();
  });

  it("edits the text and deletes an item as the owner", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(item({ text: "Áo mưa bộ" })))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    renderChecklist([item({})], true);

    await user.click(screen.getByRole("button", { name: "Edit “Áo mưa”" }));
    const field = screen.getByRole("textbox", { name: "Item" });
    await user.clear(field);
    await user.type(field, "Áo mưa bộ");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Áo mưa bộ" })).toBeVisible());

    await user.click(screen.getByRole("button", { name: "Delete “Áo mưa bộ”" }));
    await waitFor(() => expect(screen.getByText("Nothing on the list yet.")).toBeVisible());
  });

  it("shows the server's error and keeps the list", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        json(
          {
            error: {
              code: "CHECKLIST_FULL",
              message: "A trip checklist holds at most 100 items.",
            },
          },
          422,
        ),
      ),
    );
    renderChecklist([]);
    await user.type(screen.getByRole("textbox", { name: "New item" }), "One more");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("at most 100 items");
    expect(screen.getByRole("textbox", { name: "New item" })).toHaveValue("One more");
  });
});
