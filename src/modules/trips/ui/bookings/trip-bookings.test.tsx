import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BookingDto } from "@/modules/trips/domain/booking";
import { TripBookings } from "@/modules/trips/ui/bookings/trip-bookings";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

// Tạo đặt chỗ mẫu.
function booking(overrides: Partial<BookingDto> = {}): BookingDto {
  return {
    id: "b1",
    kind: "flight",
    title: "VN 213 Hà Nội – Đà Nẵng",
    confirmationCode: "ABC123",
    startsAt: "2027-05-01T07:30",
    endsAt: null,
    address: null,
    url: "https://example.com/ticket",
    notes: null,
    createdBy: "other",
    createdAt: "2026-12-22T00:00:00.000Z",
    ...overrides,
  };
}

// Giả lập fetch trả về một JSON.
function respondWith(body: unknown, status = 200) {
  const mock = vi.fn(async () => ({ ok: status < 400, status, json: async () => body }));
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => vi.unstubAllGlobals());

describe("TripBookings", () => {
  it("shows a booking with its code and a safe link, without edit buttons for others", () => {
    render(
      <TripBookings tripId="t1" currentUserId="me" isOwner={false} initialBookings={[booking()]} />,
    );
    expect(screen.getByRole("heading", { name: "VN 213 Hà Nội – Đà Nẵng" })).toBeInTheDocument();
    expect(screen.getByText("ABC123")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /open link/i });
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.queryByRole("button", { name: /edit/i })).not.toBeInTheDocument();
  });

  it("adds a booking and lists it in time order", async () => {
    const created = booking({
      id: "b2",
      kind: "stay",
      title: "Sea view hotel",
      confirmationCode: null,
      startsAt: null,
      url: null,
      createdBy: "me",
      createdAt: "2026-12-22T01:00:00.000Z",
    });
    const fetchMock = respondWith(created, 201);
    const user = userEvent.setup();
    render(
      <TripBookings tripId="t1" currentUserId="me" isOwner={false} initialBookings={[booking()]} />,
    );
    await user.click(screen.getByRole("button", { name: /add booking/i }));
    await user.selectOptions(screen.getByLabelText("Type"), "stay");
    await user.type(screen.getByLabelText("Name"), "Sea view hotel");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Sea view hotel" })).toBeInTheDocument(),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/t1/bookings",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(body).toMatchObject({ kind: "stay", title: "Sea view hotel", url: null });
    const titles = screen
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual(["VN 213 Hà Nội – Đà Nẵng", "Sea view hotel"]);
    expect(screen.getByRole("button", { name: /edit “sea view hotel”/i })).toBeInTheDocument();
  });

  it("lets the owner delete any booking and shows Vietnamese errors", async () => {
    respondWith({ error: { code: "BOOKING_NOT_FOUND", message: "gone" } }, 404);
    const user = userEvent.setup();
    render(
      <LocaleProvider locale="vi">
        <TripBookings tripId="t1" currentUserId="me" isOwner initialBookings={[booking()]} />
      </LocaleProvider>,
    );
    await user.click(screen.getByRole("button", { name: /xóa/i }));
    expect(await screen.findByRole("alert")).not.toHaveTextContent("gone");
  });

  it("copies the confirmation code", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    render(
      <TripBookings tripId="t1" currentUserId="me" isOwner={false} initialBookings={[booking()]} />,
    );
    await user.click(screen.getByRole("button", { name: "Copy code ABC123" }));
    expect(writeText).toHaveBeenCalledWith("ABC123");
    expect(await screen.findByRole("status")).toHaveTextContent("Copied");
  });
});
