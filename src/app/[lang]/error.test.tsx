import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/discover" }));

import AppError from "@/app/[lang]/error";

describe("app error boundary (M9-F1)", () => {
  it("shows a short alert and retries on demand", () => {
    const retry = vi.fn();
    render(<AppError error={new Error("boom")} retry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.queryByText("boom")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Go to Explore" })).toHaveAttribute(
      "href",
      "/discover",
    );
  });
});
