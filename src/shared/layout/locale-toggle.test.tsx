import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/shared/i18n/locale-provider";
import type { Locale } from "@/shared/i18n/locales";
import { LocaleToggle } from "@/shared/layout/locale-toggle";

const cookie = vi.hoisted(() => ({ writeLocaleCookie: vi.fn(), reloadPage: vi.fn() }));
vi.mock("@/shared/i18n/locale-cookie", () => cookie);

function renderToggle(locale: Locale, size?: "navbar" | "sheet") {
  return render(
    <LocaleProvider locale={locale}>
      <LocaleToggle size={size} />
    </LocaleProvider>,
  );
}

describe("LocaleToggle (plan 39 §4.3)", () => {
  beforeEach(() => {
    cookie.writeLocaleCookie.mockClear();
    cookie.reloadPage.mockClear();
  });

  it("is a labelled radio group with English checked by default", () => {
    render(<LocaleToggle />);
    const group = screen.getByRole("radiogroup", { name: "Language" });
    expect(group).toHaveClass("border-dashed");
    const english = screen.getByRole("radio", { name: "English" });
    const vietnamese = screen.getByRole("radio", { name: "Tiếng Việt" });
    expect(english).toHaveAttribute("aria-checked", "true");
    expect(english).toHaveAttribute("lang", "en");
    expect(english).toHaveTextContent("EN");
    expect(english).toHaveClass("bg-primary-fill", "text-primary-foreground", "font-condensed");
    expect(vietnamese).toHaveAttribute("aria-checked", "false");
    expect(vietnamese).toHaveTextContent("VI");
    expect(english).toHaveAttribute("tabindex", "0");
    expect(vietnamese).toHaveAttribute("tabindex", "-1");
  });

  it("names itself in Vietnamese on a vi page", () => {
    renderToggle("vi");
    expect(screen.getByRole("radiogroup", { name: "Ngôn ngữ" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Tiếng Việt" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("writes the cookie, announces the switch and reloads", async () => {
    const user = userEvent.setup();
    render(<LocaleToggle />);
    await user.click(screen.getByRole("radio", { name: "Tiếng Việt" }));
    expect(cookie.writeLocaleCookie).toHaveBeenCalledWith("vi");
    expect(cookie.reloadPage).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Switching to Vietnamese…")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Tiếng Việt" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.click(screen.getByRole("radio", { name: "English" }));
    expect(cookie.writeLocaleCookie).toHaveBeenCalledTimes(1);
  });

  it("announces in Vietnamese when switching back to English", async () => {
    const user = userEvent.setup();
    renderToggle("vi");
    await user.click(screen.getByRole("radio", { name: "English" }));
    expect(cookie.writeLocaleCookie).toHaveBeenCalledWith("en");
    expect(screen.getByText("Đang chuyển sang tiếng Anh…")).toBeInTheDocument();
  });

  it("does nothing when the current language is chosen again", async () => {
    const user = userEvent.setup();
    render(<LocaleToggle />);
    await user.click(screen.getByRole("radio", { name: "English" }));
    expect(cookie.writeLocaleCookie).not.toHaveBeenCalled();
    expect(cookie.reloadPage).not.toHaveBeenCalled();
  });

  it("moves focus with arrow keys and switches only on Space or Enter", async () => {
    const user = userEvent.setup();
    render(<LocaleToggle />);
    await user.tab();
    expect(screen.getByRole("radio", { name: "English" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    const vietnamese = screen.getByRole("radio", { name: "Tiếng Việt" });
    expect(vietnamese).toHaveFocus();
    expect(cookie.writeLocaleCookie).not.toHaveBeenCalled();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("radio", { name: "English" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(vietnamese).toHaveFocus();
    await user.keyboard(" ");
    expect(cookie.writeLocaleCookie).toHaveBeenCalledWith("vi");
  });

  it("uses 44 px targets in the mobile sheet and a 36 px pill in the navbar", () => {
    const { unmount } = renderToggle("en", "sheet");
    expect(screen.getByRole("radio", { name: "English" })).toHaveClass("min-h-11");
    unmount();
    renderToggle("en");
    expect(screen.getByRole("radio", { name: "English" })).toHaveClass("h-7", "after:-inset-y-2");
  });
});
