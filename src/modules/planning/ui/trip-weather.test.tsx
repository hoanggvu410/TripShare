import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TripWeather } from "@/modules/planning/ui/trip-weather";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const trip = {
  tripId: "t1",
  destination: "Đà Lạt",
  startDate: "2027-05-02",
  endDate: "2027-05-03",
};

// Giả lập phản hồi của API thời tiết.
function respond(body: unknown, ok = true) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok, json: async () => body })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("TripWeather", () => {
  it("shows one card per forecast day", async () => {
    respond({
      status: "ok",
      place: "Đà Lạt",
      days: [
        { date: "2027-05-02", kind: "rain", max: 22, min: 15, rainChance: 80 },
        { date: "2027-05-03", kind: "clear", max: 25, min: 14, rainChance: null },
      ],
    });
    render(<TripWeather {...trip} />);
    expect(await screen.findByText("Forecast near Đà Lạt")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("80% rain")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Weather data by Open-Meteo.com" }),
    ).toBeInTheDocument();
  });

  it("asks again under a new address when the trip dates change", async () => {
    respond({ status: "too-early", availableFrom: "2027-04-17" });
    const { rerender } = render(<TripWeather {...trip} />);
    await screen.findByText(/The forecast appears from/);
    rerender(<TripWeather {...trip} endDate="2027-05-04" />);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(new Set(urls).size).toBe(2);
  });

  it("explains when the forecast is not out yet, in Vietnamese", async () => {
    respond({ status: "too-early", availableFrom: "2027-06-16" });
    render(
      <LocaleProvider locale="vi">
        <TripWeather {...trip} />
      </LocaleProvider>,
    );
    expect(await screen.findByText(/Dự báo có từ ngày/)).toBeInTheDocument();
  });

  it("hides itself for a finished trip and says so when the request fails", async () => {
    respond({ status: "past" });
    const { container, unmount } = render(<TripWeather {...trip} />);
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
    unmount();
    respond({}, false);
    render(<TripWeather {...trip} />);
    expect(await screen.findByText("The forecast is not available right now.")).toBeInTheDocument();
  });
});
