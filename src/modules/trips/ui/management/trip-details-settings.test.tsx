import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  changedTripDetails,
  TripDetailsSettings,
} from "@/modules/trips/ui/management/trip-details-settings";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));

const trip = {
  name: "Huế",
  destination: "Huế",
  description: null,
  startDate: "2026-06-10",
  endDate: "2026-06-12",
  currency: "VND",
};

afterEach(() => {
  vi.unstubAllGlobals();
  refresh.mockClear();
});

describe("changedTripDetails", () => {
  it("sends only what changed, and both dates when one changed", () => {
    expect(changedTripDetails(trip, { ...trip, name: " Huế ", description: "  " })).toEqual({});
    expect(changedTripDetails(trip, { ...trip, endDate: "2026-06-13" })).toEqual({
      startDate: "2026-06-10",
      endDate: "2026-06-13",
    });
    expect(changedTripDetails(trip, { ...trip, name: "Huế 2", description: "Vui" })).toEqual({
      name: "Huế 2",
      description: "Vui",
    });
  });
});

describe("TripDetailsSettings", () => {
  it("saves the changed fields and confirms", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<TripDetailsSettings tripId="t1" trip={trip} />);
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Trip name"), { target: { value: "Huế mùa hè" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(await screen.findByText("Trip details saved.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/t1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ name: "Huế mùa hè" }) }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("blocks an end date before the start date", () => {
    render(<TripDetailsSettings tripId="t1" trip={trip} />);
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2026-06-09" } });
    expect(screen.getByText("The trip has to end on or after it starts.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
  });

  it("shows why a shorter trip was refused and keeps the typed dates", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ error: { code: "DATE_SHRINK_CONFLICT", message: "Move content." } }),
            { status: 409 },
          ),
      ),
    );
    render(<TripDetailsSettings tripId="t1" trip={trip} />);
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2026-06-11" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Move content."));
    expect(screen.getByLabelText("End date")).toHaveValue("2026-06-11");
  });
});
