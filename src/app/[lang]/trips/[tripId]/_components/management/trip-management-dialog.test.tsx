import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TripManagementDialog } from "@/app/[lang]/trips/[tripId]/_components/management/trip-management-dialog";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const props = {
  tripId: "trip-1",
  planMode: "EDIT" as const,
  tripName: "Hà Giang",
  destination: "Hà Giang",
  description: null,
  startDate: "2026-06-10",
  endDate: "2026-06-12",
  currency: "VND",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/v1/trips/trip-1" && (init?.method ?? "GET") === "GET") {
        return jsonResponse({ id: "trip-1", coverKey: null, currentUserRole: "OWNER" });
      }
      if (url === "/api/v1/trips/trip-1/publication") {
        return jsonResponse(
          { error: { code: "PUBLICATION_NOT_FOUND", message: "Publication not found." } },
          404,
        );
      }
      return jsonResponse({});
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TripManagementDialog", () => {
  it("keeps settings and publication behind one accessible action", async () => {
    const user = userEvent.setup();
    render(<TripManagementDialog {...props} />);

    expect(
      screen.queryByRole("heading", { name: "Who can edit the plan" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Share this plan" })).not.toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: "Manage & share" });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Manage trip" });
    expect(
      within(dialog).getByRole("heading", { name: "Who can edit the plan" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "Cover photo" })).toBeInTheDocument();
    expect(
      await within(dialog).findByRole("heading", { name: "Share this plan" }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Manage trip" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("opens with focus on the dialog, not on a control that changes the trip", async () => {
    const user = userEvent.setup();
    render(<TripManagementDialog {...props} />);
    await user.click(screen.getByRole("button", { name: "Manage & share" }));
    const dialog = screen.getByRole("dialog", { name: "Manage trip" });

    expect(dialog).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(fetch).not.toHaveBeenCalledWith("/api/v1/trips/trip-1/plan-mode", expect.anything());
  });

  it("shows the current edit mode and switches with the existing plan-mode API", async () => {
    const user = userEvent.setup();
    render(<TripManagementDialog {...props} />);
    await user.click(screen.getByRole("button", { name: "Manage & share" }));
    const dialog = screen.getByRole("dialog", { name: "Manage trip" });
    const modes = within(dialog).getByRole("group", { name: "Plan editing" });

    expect(within(modes).getByRole("button", { name: "Everyone can edit" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(modes).getByRole("button", { name: "View-only" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await user.click(within(modes).getByRole("button", { name: "Everyone can edit" }));
    expect(fetch).not.toHaveBeenCalledWith("/api/v1/trips/trip-1/plan-mode", expect.anything());

    await user.click(within(modes).getByRole("button", { name: "View-only" }));
    expect(fetch).toHaveBeenCalledWith(
      "/api/v1/trips/trip-1/plan-mode",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ mode: "VIEW" }) }),
    );
  });

  it("keeps the nested delete confirmation reachable without deleting on open", async () => {
    const user = userEvent.setup();
    render(<TripManagementDialog {...props} />);
    await user.click(screen.getByRole("button", { name: "Manage & share" }));
    const outer = screen.getByRole("dialog", { name: "Manage trip" });
    await user.click(within(outer).getByRole("button", { name: "Delete trip" }));
    expect(screen.getByRole("dialog", { name: "Delete this trip?" })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/v1/trips/trip-1/publication", expect.anything());
    expect(fetch).not.toHaveBeenCalledWith(
      "/api/v1/trips/trip-1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("counts only the shared photos of the Trip as public", async () => {
    const user = userEvent.setup();
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input) === "/api/v1/trips/trip-1/photos"
          ? jsonResponse([
              { id: "p1", shareable: true },
              { id: "p2", shareable: true },
              { id: "p3", shareable: false },
            ])
          : base(input, init),
      ),
    );
    render(<TripManagementDialog {...props} />);

    await user.click(screen.getByRole("button", { name: "Manage & share" }));

    expect(await screen.findByText("2 photos will be public on Explore.")).toBeVisible();
  });
});
