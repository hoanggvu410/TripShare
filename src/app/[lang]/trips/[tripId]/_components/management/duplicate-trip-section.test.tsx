import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

import { DuplicateTripSection } from "@/app/[lang]/trips/[tripId]/_components/management/duplicate-trip-section";

afterEach(() => {
  vi.unstubAllGlobals();
  push.mockReset();
});

describe("DuplicateTripSection", () => {
  it("duplicates with the chosen name and date, then opens the copy", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({
        id: "copy-1",
        name: "x",
        startDate: "2027-01-05",
        endDate: "2027-01-07",
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<DuplicateTripSection tripId="t1" tripName="Ninh Bình" />);

    const name = screen.getByLabelText("Name of the copy");
    expect(name).toHaveValue("Ninh Bình (copy)");
    await user.clear(name);
    await user.type(name, "Round two");
    const date = screen.getByLabelText("Starts on");
    await user.clear(date);
    await user.type(date, "2027-01-05");
    await user.click(screen.getByRole("button", { name: "Duplicate" }));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/t1/duplicate",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "Round two", startDate: "2027-01-05" }),
      }),
    );
    expect(push).toHaveBeenCalledWith("/trips/copy-1");
  });

  it("says so when the copy fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 403, json: async () => ({}) })),
    );
    const user = userEvent.setup();
    render(<DuplicateTripSection tripId="t1" tripName="Huế" />);
    await user.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not duplicate the trip.");
    expect(push).not.toHaveBeenCalled();
  });
});
