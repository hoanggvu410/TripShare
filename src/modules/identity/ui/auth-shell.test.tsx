import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AuthTicket } from "@/modules/identity/ui/auth-shell";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

function ticket(size?: "account") {
  return render(
    <AuthTicket size={size} heading={<h2>Create account</h2>} description="Hidden by its caller.">
      <form aria-label="Form" />
    </AuthTicket>,
  );
}

describe("AuthTicket", () => {
  it("gives the account pair one fixed frame whose photo fills it and never sizes it", () => {
    const { container } = ticket("account");
    const frame = container.firstElementChild as HTMLElement;
    const classes = frame.className.split(" ");
    // An explicit height (not a minimum): the form's height can never change the frame.
    expect(classes.some((name) => name.startsWith("h-[min("))).toBe(true);
    expect(classes.filter((name) => name.includes("min-h-[")).length).toBe(0);
    expect(frame).toHaveClass("grid-rows-[minmax(0,1fr)]");

    const photoColumn = container.querySelector("aside") as HTMLElement;
    expect(photoColumn).toHaveClass("min-h-0");
    expect(photoColumn.className).not.toContain("min-h-[");
    expect(photoColumn.querySelector("img")).toHaveClass("object-cover");
    // Only the form column may scroll, on a screen too short for the form.
    expect(screen.getByRole("form", { name: "Form" }).parentElement?.parentElement).toHaveClass(
      "min-h-0",
      "overflow-y-auto",
    );
    // The form area fills the column, so a form can keep its buttons at the bottom of the frame.
    expect(screen.getByRole("form", { name: "Form" }).parentElement).toHaveClass("flex-1");
  });

  it("keeps the photo column's own minimum on the other auth pages", () => {
    const { container } = ticket();
    const frame = container.firstElementChild as HTMLElement;
    expect(frame.className).not.toContain("h-[min(");
    expect(container.querySelector("aside")).toHaveClass("min-h-[40rem]");
  });

  it("renders a string description as a paragraph", () => {
    ticket();
    expect(screen.getByText("Hidden by its caller.").tagName).toBe("P");
  });
});
