import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/vi/somewhere" }));

import AppError from "@/app/[lang]/error";
import NotFound from "@/app/[lang]/not-found";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

describe("app 404 and error pages (plan 39 J1)", () => {
  it("renders the 404 page in English by default", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading", { name: "Off the map." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to My Trips" })).toHaveAttribute("href", "/trips");
  });

  it("renders the 404 page in Vietnamese", () => {
    render(
      <LocaleProvider locale="vi">
        <NotFound />
      </LocaleProvider>,
    );
    expect(screen.getByRole("heading", { name: "Lạc khỏi bản đồ." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mở Chuyến đi của tôi" })).toHaveAttribute(
      "href",
      "/trips",
    );
    expect(screen.getByRole("link", { name: "Khám phá lịch trình" })).toHaveAttribute(
      "href",
      "/discover",
    );
    expect(screen.getByRole("main")).not.toHaveTextContent(/Off the map|Explore|My Trips/);
  });

  it("renders the error boundary in Vietnamese", () => {
    const retry = vi.fn();
    render(
      <LocaleProvider locale="vi">
        <AppError error={new Error("boom")} retry={retry} />
      </LocaleProvider>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Đã xảy ra lỗi");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Mở Khám phá" })).toHaveAttribute("href", "/discover");
    expect(screen.getByRole("alert")).not.toHaveTextContent(/Something|Try again|Explore/);
  });
});
