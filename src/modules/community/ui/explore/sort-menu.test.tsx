import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SortMenu } from "@/modules/community/ui/explore/sort-menu";
import { exploreMessages } from "@/modules/community/ui/explore/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const hrefs = { newest: "/discover?q=a", likes: "/discover?q=a&sort=likes" } as const;

describe("SortMenu", () => {
  it("shows only a filter button with the current ordering until it is opened", () => {
    render(<SortMenu sort="newest" hrefs={hrefs} />);

    const button = screen.getByRole("button", { name: "Sort itineraries, currently Newest" });
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveTextContent("Newest");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("lists both orderings as links with the current one checked", async () => {
    render(<SortMenu sort="likes" hrefs={hrefs} />);

    await userEvent.click(
      screen.getByRole("button", { name: "Sort itineraries, currently Most liked" }),
    );

    expect(screen.getByRole("menu", { name: "Sort itineraries" })).toBeVisible();
    const newest = screen.getByRole("menuitemradio", { name: "Newest" });
    const liked = screen.getByRole("menuitemradio", { name: "Most liked" });
    expect(newest).toHaveAttribute("href", hrefs.newest);
    expect(newest).toHaveAttribute("aria-checked", "false");
    expect(liked).toHaveAttribute("href", hrefs.likes);
    expect(liked).toHaveAttribute("aria-checked", "true");
    // Focus goes to the checked option so arrow keys start from the current choice.
    expect(liked).toHaveFocus();
  });

  it("moves with the arrow keys and closes with Escape, returning focus to the button", async () => {
    render(<SortMenu sort="newest" hrefs={hrefs} />);
    const button = screen.getByRole("button", { name: /Sort itineraries/ });

    await userEvent.click(button);
    expect(screen.getByRole("menuitemradio", { name: "Newest" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitemradio", { name: "Most liked" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitemradio", { name: "Newest" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("opens with the arrow keys from the button and closes when clicking elsewhere", async () => {
    render(
      <div>
        <SortMenu sort="newest" hrefs={hrefs} />
        <p>Elsewhere</p>
      </div>,
    );
    const button = screen.getByRole("button", { name: /Sort itineraries/ });
    button.focus();

    await userEvent.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitemradio", { name: "Most liked" })).toHaveFocus();

    await userEvent.click(screen.getByText("Elsewhere"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

describe("SortMenu in Vietnamese (Wave J)", () => {
  it("names the button, the menu and both orderings in Vietnamese", async () => {
    const { container } = render(
      <LocaleProvider locale="vi">
        <SortMenu sort="newest" hrefs={hrefs} />
      </LocaleProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Sắp xếp lịch trình, hiện tại: Mới nhất" }),
    );
    const menu = screen.getByRole("menu", { name: "Sắp xếp lịch trình" });
    expect(menu).toHaveTextContent("Được thích nhiều nhất");
    expect(findEnglishLeft(container, [exploreMessages])).toEqual([]);
  });
});
