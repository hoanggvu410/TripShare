import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PlanDay } from "@/modules/collaboration/domain/yjs-document";
import type { PlaceDto } from "@/modules/planning/domain/dto";
import { DayRouteSummary, TravelLeg } from "@/modules/planning/ui/day-route";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

// Tạo địa điểm mẫu.
function place(id: string, latitude: number, longitude: number): PlaceDto {
  return {
    id,
    tripId: "t1",
    name: id,
    address: null,
    category: null,
    latitude,
    longitude,
    addedBy: "u1",
    createdAt: "2026-12-01T00:00:00.000Z",
  };
}

const hoanKiem = place("hoan-kiem", 21.0287, 105.8524);
const opera = place("opera", 21.0243, 105.8575);
const westLake = place("west-lake", 21.0545, 105.8233);
const noiBai = place("noi-bai", 21.2187, 105.8042);
const placeById = new Map([hoanKiem, opera, westLake, noiBai].map((item) => [item.id, item]));

// Tạo một ngày với các điểm dừng theo thứ tự.
function day(placeIds: string[], startTime: string | null = null): PlanDay {
  return {
    id: "day-1",
    dayIndex: 1,
    date: "2027-05-01",
    items: placeIds.map((placeId, order) => ({
      id: `item-${placeId}`,
      placeId,
      order,
      startTime: order === 1 ? startTime : null,
    })),
  };
}

describe("TravelLeg", () => {
  it("says walk for a short hop and road for a long one", () => {
    const { rerender } = render(<TravelLeg from={hoanKiem} to={opera} />);
    expect(screen.getByText(/min on foot/)).toBeInTheDocument();
    rerender(<TravelLeg from={hoanKiem} to={noiBai} />);
    expect(screen.getByText(/km · \d+ min by road/)).toBeInTheDocument();
    rerender(<TravelLeg from={hoanKiem} to={undefined} />);
    expect(screen.queryByText(/min/)).not.toBeInTheDocument();
  });

  it("speaks Vietnamese", () => {
    render(
      <LocaleProvider locale="vi">
        <TravelLeg from={hoanKiem} to={noiBai} />
      </LocaleProvider>,
    );
    expect(screen.getByText(/Khoảng .* km · đi xe \d+ phút/)).toBeInTheDocument();
  });
});

describe("DayRouteSummary", () => {
  it("offers to sort a zig-zag day nearest first, keeping the first stop", async () => {
    const onSort = vi.fn();
    render(
      <DayRouteSummary
        day={day(["hoan-kiem", "noi-bai", "opera", "west-lake"])}
        placeById={placeById}
        canWrite
        countText="4 places"
        onSort={onSort}
      />,
    );
    expect(screen.getByText(/About .* km between stops/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sort by distance" }));
    expect(onSort).toHaveBeenCalledWith([
      "item-hoan-kiem",
      "item-opera",
      "item-west-lake",
      "item-noi-bai",
    ]);
  });

  it("does not offer sorting when it saves nothing, a stop has a time, or for viewers", () => {
    const sorted = day(["hoan-kiem", "opera", "west-lake", "noi-bai"]);
    const zigzag = ["hoan-kiem", "noi-bai", "opera", "west-lake"];
    const { rerender } = render(
      <DayRouteSummary day={sorted} placeById={placeById} canWrite countText="" onSort={vi.fn()} />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    rerender(
      <DayRouteSummary
        day={day(zigzag, "09:00")}
        placeById={placeById}
        canWrite
        countText=""
        onSort={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    rerender(
      <DayRouteSummary
        day={day(zigzag)}
        placeById={placeById}
        canWrite={false}
        countText=""
        onSort={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
