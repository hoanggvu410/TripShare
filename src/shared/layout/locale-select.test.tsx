import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/shared/i18n/locale-provider";
import { LocaleSelect } from "@/shared/layout/locale-select";

const cookie = vi.hoisted(() => ({ writeLocaleCookie: vi.fn(), reloadPage: vi.fn() }));
vi.mock("@/shared/i18n/locale-cookie", () => cookie);

describe("LocaleSelect", () => {
  beforeEach(() => {
    cookie.writeLocaleCookie.mockClear();
    cookie.reloadPage.mockClear();
  });

  it("is a labelled dropdown with English selected by default", () => {
    render(<LocaleSelect />);
    const select = screen.getByRole("combobox", { name: "Language" });
    expect(select).toHaveValue("en");
    expect(screen.getByRole("option", { name: "Tiếng Việt" })).toBeInTheDocument();
  });

  it("names itself in Vietnamese on a vi page", () => {
    render(
      <LocaleProvider locale="vi">
        <LocaleSelect />
      </LocaleProvider>,
    );
    expect(screen.getByRole("combobox", { name: "Ngôn ngữ" })).toHaveValue("vi");
  });

  it("writes the cookie, announces the switch and reloads", async () => {
    const user = userEvent.setup();
    render(<LocaleSelect />);
    await user.selectOptions(screen.getByRole("combobox", { name: "Language" }), "vi");
    expect(cookie.writeLocaleCookie).toHaveBeenCalledWith("vi");
    expect(cookie.reloadPage).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Switching to Vietnamese…")).toBeInTheDocument();
  });

  it("does nothing when the current language is chosen again", async () => {
    const user = userEvent.setup();
    render(<LocaleSelect />);
    await user.selectOptions(screen.getByRole("combobox", { name: "Language" }), "en");
    expect(cookie.writeLocaleCookie).not.toHaveBeenCalled();
    expect(cookie.reloadPage).not.toHaveBeenCalled();
  });
});
