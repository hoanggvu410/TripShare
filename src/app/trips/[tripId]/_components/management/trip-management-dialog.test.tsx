import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TripManagementDialog } from "@/app/trips/[tripId]/_components/management/trip-management-dialog";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const props = {
  tripId: "trip-1",
  planMode: "EDIT" as const,
  tripName: "Hà Giang",
  destination: "Hà Giang",
  description: null,
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "PUBLICATION_NOT_FOUND", message: "Publication not found." },
        }),
        { status: 404, headers: { "content-type": "application/json" } },
      ),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TripManagementDialog", () => {
  it("keeps settings and publication behind one accessible action", async () => {
    const user = userEvent.setup();
    render(<TripManagementDialog {...props} />);

    expect(screen.queryByRole("heading", { name: "Trip settings" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Share this plan" })).not.toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: "Manage & share" });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Manage trip" });
    expect(within(dialog).getByRole("heading", { name: "Trip settings" })).toBeInTheDocument();
    expect(
      await within(dialog).findByRole("heading", { name: "Share this plan" }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Manage trip" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("keeps the nested delete confirmation reachable without deleting on open", async () => {
    const user = userEvent.setup();
    render(<TripManagementDialog {...props} />);
    await user.click(screen.getByRole("button", { name: "Manage & share" }));
    const outer = screen.getByRole("dialog", { name: "Manage trip" });
    await user.click(within(outer).getByRole("button", { name: "Delete trip" }));
    expect(screen.getByRole("dialog", { name: "Delete this trip?" })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/v1/trips/trip-1/publication", expect.anything());
    expect(fetch).not.toHaveBeenCalledWith("/api/v1/trips/trip-1", expect.anything());
  });
});
