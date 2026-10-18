import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ExpenseTripPicker } from "@/shared/layout/expense-trip-picker";

function apiResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ExpenseTripPicker", () => {
  it("announces a loading state while the trip request is pending", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => new Promise(() => undefined)),
    );
    const user = userEvent.setup();
    render(<ExpenseTripPicker />);
    await user.click(screen.getByRole("button", { name: "Expenses" }));
    expect(screen.getByRole("status")).toHaveTextContent("Loading trips");
  });

  it("loads only API trips and links to their real Expenses routes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      apiResponse(200, [
        { id: "trip-a", name: "Hà Giang", destination: "Hà Giang", role: "OWNER" },
        { id: "trip-b", name: "Đà Lạt", destination: "Đà Lạt", role: "MEMBER" },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<ExpenseTripPicker />);

    const trigger = screen.getByRole("button", { name: "Expenses" });
    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    const dialog = screen.getByRole("dialog", { name: "Trip expenses" });
    const haGiang = await within(dialog).findByRole("link", { name: /Hà Giang/ });
    expect(haGiang).toHaveAttribute("href", "/trips/trip-a/expenses");
    expect(within(dialog).getByRole("link", { name: /Đà Lạt/ })).toHaveAttribute(
      "href",
      "/trips/trip-b/expenses",
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips",
      expect.objectContaining({ cache: "no-store" }),
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("shows a useful empty state without inventing trips", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(apiResponse(200, [])));
    const user = userEvent.setup();
    render(<ExpenseTripPicker />);
    await user.click(screen.getByRole("button", { name: "Expenses" }));
    expect(await screen.findByText("You do not have any trips yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New Trip" })).toHaveAttribute("href", "/trips/new");
    expect(screen.queryByRole("link", { name: /expenses/ })).not.toBeInTheDocument();
  });

  it("uses a sign-in action for 401 instead of exposing trip links", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(apiResponse(401, { error: { code: "AUTH_REQUIRED" } })),
    );
    const user = userEvent.setup();
    render(<ExpenseTripPicker />);
    await user.click(screen.getByRole("button", { name: "Expenses" }));
    expect(await screen.findByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(
      screen.queryByRole("list", { name: "Choose a trip to view expenses" }),
    ).not.toBeInTheDocument();
  });

  it("shows an error and retries the same API after a failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(apiResponse(500, { error: { code: "INTERNAL_ERROR" } }))
      .mockResolvedValueOnce(
        apiResponse(200, [{ id: "trip-a", name: "Hà Giang", destination: "Hà Giang" }]),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<ExpenseTripPicker />);
    await user.click(screen.getByRole("button", { name: "Expenses" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your trips");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: /Hà Giang/ })).toHaveAttribute(
      "href",
      "/trips/trip-a/expenses",
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the mobile picker inline and keyboard reachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          apiResponse(200, [{ id: "trip-a", name: "Hà Giang", destination: "Hà Giang" }]),
        ),
    );
    const user = userEvent.setup();
    render(<ExpenseTripPicker variant="inline" />);
    const trigger = screen.getByRole("button", { name: "Expenses" });
    expect(trigger).not.toHaveAttribute("aria-current");
    await user.tab();
    await user.keyboard("{Enter}");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).not.toHaveAttribute("aria-current");
    expect(await screen.findByRole("link", { name: /Hà Giang/ })).toHaveAttribute(
      "href",
      "/trips/trip-a/expenses",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
