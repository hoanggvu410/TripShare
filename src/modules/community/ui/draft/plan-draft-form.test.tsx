import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PlanDraftForm } from "@/modules/community/ui/draft/plan-draft-form";
import { planDraftRequestFixture } from "@/modules/community/ui/draft/plan-draft.fixture";

// Plan 29 D9, typed out here so a copy change in the component fails this test.
const D9 =
  "Your request is sent to a third-party AI provider (Google Gemini, free tier), which may use it to improve its models. Please don't enter personal information in the note.";

function setup(props: Partial<React.ComponentProps<typeof PlanDraftForm>> = {}) {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<PlanDraftForm onSubmit={onSubmit} {...props} />);
  return { user, onSubmit };
}

describe("PlanDraftForm", () => {
  it("shows the D9 notice verbatim directly under the note field and links it", () => {
    setup();

    const note = screen.getByLabelText(/^Note/);
    const notice = screen.getByText(D9);
    expect(note.tagName).toBe("TEXTAREA");
    expect(note.nextElementSibling).toBe(notice);
    expect(note.getAttribute("aria-describedby")?.split(" ")).toContain(notice.id);
  });

  it("submits the parsed request with defaults", async () => {
    const { user, onSubmit } = setup();

    await user.type(screen.getByLabelText("Destination"), "  Đà Lạt ");
    await user.click(screen.getByRole("checkbox", { name: "Cafés" }));
    await user.click(screen.getByRole("checkbox", { name: "Nature" }));
    await user.click(screen.getByRole("radio", { name: /Packed/ }));
    await user.click(screen.getByRole("button", { name: "Draft my trip" }));

    expect(onSubmit).toHaveBeenCalledWith({
      destination: "Đà Lạt",
      days: 3,
      interests: ["cafe", "nature"],
      pace: "packed",
      budget: "moderate",
      group: "friends",
      note: undefined,
    });
  });

  it("requires a destination and at least one interest, and focuses the first problem", async () => {
    const { user, onSubmit } = setup();

    await user.click(screen.getByRole("button", { name: "Draft my trip" }));

    expect(onSubmit).not.toHaveBeenCalled();
    const destination = screen.getByLabelText("Destination");
    expect(destination).toHaveAttribute("aria-invalid", "true");
    expect(destination).toHaveFocus();
    expect(screen.getByText("Enter a destination of 2 to 120 characters.")).toBeVisible();
    expect(screen.getByText("Choose 1 to 5 interests.")).toBeVisible();
  });

  it("keeps days between 1 and 7", async () => {
    const { user, onSubmit } = setup({ initialRequest: planDraftRequestFixture });
    const days = screen.getByLabelText("Days");

    await user.clear(days);
    await user.type(days, "8");
    await user.click(screen.getByRole("button", { name: "Draft my trip" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Choose 1 to 7 days.")).toBeVisible();
    expect(days).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Fewer days" }));
    expect(days).toHaveValue(7);
    expect(screen.getByRole("button", { name: "More days" })).toBeDisabled();
    expect(screen.queryByText("Choose 1 to 7 days.")).not.toBeInTheDocument();

    await user.clear(days);
    await user.type(days, "1");
    expect(screen.getByRole("button", { name: "Fewer days" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Draft my trip" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ days: 1 }));
  });

  it("allows at most five interests", async () => {
    const { user } = setup();

    for (const name of ["Food", "Cafés", "Nature", "Beaches", "History"]) {
      await user.click(screen.getByRole("checkbox", { name }));
    }

    expect(screen.getByText(/5 of 5 chosen/)).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Culture" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Food" })).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: "Food" }));
    expect(screen.getByRole("checkbox", { name: "Culture" })).toBeEnabled();
  });

  it("rejects a note over 500 characters and shows the count", async () => {
    const { user, onSubmit } = setup({ initialRequest: planDraftRequestFixture });
    const note = screen.getByLabelText(/^Note/);

    await user.click(note);
    await user.paste("a".repeat(501));
    expect(screen.getByText("501/500")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Draft my trip" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(note).toHaveAttribute("aria-invalid", "true");
    expect(note).toHaveFocus();
    expect(screen.getByText("Keep the note to 500 characters or fewer.")).toBeVisible();

    await user.keyboard("{Backspace}");
    await user.click(screen.getByRole("button", { name: "Draft my trip" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ note: "a".repeat(500) }));
  });

  it("marks the destination from a 422 and clears it once edited", async () => {
    const { user } = setup({
      initialRequest: planDraftRequestFixture,
      destinationError: "We couldn't find this place on the map.",
      autoFocus: true,
    });
    const destination = screen.getByLabelText("Destination");

    expect(destination).toHaveValue("Hội An");
    expect(destination).toHaveAttribute("aria-invalid", "true");
    expect(destination).toHaveFocus();
    expect(destination).toHaveAccessibleDescription("We couldn't find this place on the map.");

    await user.type(destination, "!");
    expect(destination).not.toHaveAttribute("aria-invalid");
  });

  it("restores every answer from a previous request", () => {
    setup({ initialRequest: { ...planDraftRequestFixture, note: "No seafood" } });

    expect(screen.getByLabelText("Destination")).toHaveValue("Hội An");
    expect(screen.getByLabelText("Days")).toHaveValue(2);
    expect(screen.getByRole("checkbox", { name: "Food" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Beaches" })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Balanced/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Mid-range" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Friends" })).toBeChecked();
    expect(screen.getByLabelText(/^Note/)).toHaveValue("No seafood");
  });

  it("shows a request-level notice with a sign-in link and focuses it", () => {
    setup({
      notice: { message: "Your session has ended.", signIn: true, signInHref: "/login?x=1" },
      autoFocus: true,
    });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Your session has ended.");
    expect(alert).toHaveFocus();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login?x=1");
  });

  it("links to the manual form, or back to the draft when one exists", async () => {
    const { unmount } = render(<PlanDraftForm onSubmit={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Plan it myself" })).toHaveAttribute(
      "href",
      "/trips/new",
    );
    unmount();

    const onBackToDraft = vi.fn();
    const user = userEvent.setup();
    render(<PlanDraftForm onSubmit={vi.fn()} onBackToDraft={onBackToDraft} />);
    await user.click(screen.getByRole("button", { name: "Back to your draft" }));
    expect(onBackToDraft).toHaveBeenCalledOnce();
  });

  it("puts the form and its heading before the request ticket on every screen size", () => {
    setup();

    const heading = screen.getByRole("heading", { level: 1, name: "Plan with AI" });
    const ticket = screen.getByRole("complementary", { name: "Request preview" });
    expect(heading.compareDocumentPosition(ticket) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // No CSS reordering lifts the ticket above the form below lg.
    expect(ticket.className).not.toMatch(/(^|\s)order-/);
  });

  it("keeps segment labels on one line", () => {
    setup();

    expect(screen.getByText("Mid-range", { selector: "label span" })).toHaveClass(
      "whitespace-nowrap",
    );
  });
});
