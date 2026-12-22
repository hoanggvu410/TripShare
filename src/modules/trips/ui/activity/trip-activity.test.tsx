import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ActivityDto, ActivityPage } from "@/modules/trips/domain/activity";
import { TripActivity } from "@/modules/trips/ui/activity/trip-activity";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

// Tạo một dòng nhật ký "đã vào nhóm".
function joined(index: number): ActivityDto {
  return {
    id: `a${index}`,
    type: "MEMBER_JOINED",
    actorId: `u${index}`,
    actorName: `Person ${index}`,
    actorImage: null,
    data: {},
    createdAt: `2026-12-${String(20 - (index % 10)).padStart(2, "0")}T08:00:00.000Z`,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("TripActivity", () => {
  it("writes each line in the reader's language, naming people by id", () => {
    const page: ActivityPage = {
      items: [
        {
          id: "x1",
          type: "PAYMENT_MARKED",
          actorId: "u1",
          actorName: "An",
          actorImage: null,
          data: { fromUserId: "u1", toUserId: "gone", amount: "150000", currency: "VND" },
          createdAt: "2026-12-20T08:00:00.000Z",
        },
        {
          id: "x2",
          type: "EXPENSE_DELETED",
          actorId: null,
          actorName: null,
          actorImage: null,
          data: { description: "Taxi", amount: "80000", currency: "VND" },
          createdAt: "2026-12-19T08:00:00.000Z",
        },
      ],
      nextCursor: null,
      people: { u1: "An" },
    };
    render(
      <LocaleProvider locale="vi">
        <TripActivity tripId="t1" initialPage={page} />
      </LocaleProvider>,
    );
    expect(screen.getByText(/An đã đánh dấu An → một thành viên cũ đã trả/)).toBeInTheDocument();
    expect(screen.getByText(/Ai đó đã xóa khoản chi “Taxi”/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows six lines, then the rest of the page, then asks for older ones", async () => {
    const first = Array.from({ length: 8 }, (_, index) => joined(index));
    const older = [joined(8)];
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ items: older, nextCursor: null, people: {} }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(
      <TripActivity tripId="t1" initialPage={{ items: first, nextCursor: "a7", people: {} }} />,
    );

    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    await user.click(screen.getByRole("button", { name: "Show older" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(8);
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Show older" }));
    expect(await screen.findByText("Person 8 joined the trip")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/t1/activity?cursor=a7");
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
  });

  it("says when nothing happened yet", () => {
    render(<TripActivity tripId="t1" initialPage={{ items: [], nextCursor: null, people: {} }} />);
    expect(screen.getByText("Nothing has happened yet.")).toBeInTheDocument();
  });
});
