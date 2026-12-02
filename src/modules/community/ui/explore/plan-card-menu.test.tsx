import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlanCardMenu } from "@/modules/community/ui/explore/plan-card-menu";
import { exploreMessages } from "@/modules/community/ui/explore/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const props = {
  publicPlanId: "plan 1",
  title: "Kyoto days",
  destination: "Kyoto, Japan",
  durationDays: 3,
};

function openMenu() {
  const button = screen.getByRole("button", { name: "More actions for Kyoto days" });
  fireEvent.click(button);
  return button;
}

describe("PlanCardMenu", () => {
  beforeEach(() => {
    push.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
  });

  it("is a menu button with Share and Clone, keyboard navigable and closed by Escape", () => {
    render(<PlanCardMenu {...props} isAuthenticated />);
    const button = screen.getByRole("button", { name: "More actions for Kyoto days" });
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("aria-expanded", "false");

    fireEvent.keyDown(button, { key: "ArrowDown" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["Share", "Clone"]);
    expect(items[0]).toHaveFocus();

    fireEvent.keyDown(screen.getByRole("menu"), { key: "ArrowDown" });
    expect(items[1]).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "ArrowDown" });
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("uses the Web Share API when available", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    render(<PlanCardMenu {...props} isAuthenticated={false} />);
    openMenu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Share" }));
    });
    expect(share).toHaveBeenCalledWith({
      title: "Kyoto days",
      url: `${window.location.origin}/plans/plan%201`,
    });
  });

  it("copies the link when Web Share is unavailable and announces it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<PlanCardMenu {...props} isAuthenticated={false} />);
    openMenu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Share" }));
    });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/plans/plan%201`);
    expect(screen.getByRole("status")).toHaveTextContent("Link copied");
  });

  it("sends signed-out viewers to login with a callback to the plan", () => {
    render(<PlanCardMenu {...props} isAuthenticated={false} />);
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Clone" }));
    expect(push).toHaveBeenCalledWith(
      `/login?callbackUrl=${encodeURIComponent("/plans/plan%201")}`,
    );
  });

  it("opens the clone dialog for signed-in viewers", async () => {
    render(<PlanCardMenu {...props} isAuthenticated />);
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Clone" }));
    await waitFor(() =>
      expect(
        screen.getByRole("dialog", { name: "Create a trip from this itinerary" }),
      ).toBeVisible(),
    );
    expect(screen.getByLabelText("Trip name")).toHaveValue("Kyoto days");
  });
});

describe("PlanCardMenu in Vietnamese (Wave J)", () => {
  it("names the menu and its items in Vietnamese", () => {
    const { container } = render(
      <LocaleProvider locale="vi">
        <PlanCardMenu {...props} isAuthenticated={false} />
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Thêm thao tác cho Kyoto days" }));
    expect(screen.getByRole("menu", { name: "Thao tác cho Kyoto days" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Chia sẻ" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Dùng lịch trình này" })).toBeVisible();
    expect(findEnglishLeft(container, [exploreMessages])).toEqual([]);
  });
});
