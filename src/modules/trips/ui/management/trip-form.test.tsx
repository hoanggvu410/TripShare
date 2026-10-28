import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  CreateTripForm,
  type TripDestinationInputProps,
} from "@/modules/trips/ui/management/trip-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

describe("CreateTripForm", () => {
  it("hides Plan with AI unless the page enables it (AI-01)", () => {
    const { unmount } = render(<CreateTripForm />);
    expect(screen.getByRole("heading", { level: 1, name: "Start a trip" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Plan with AI" })).not.toBeInTheDocument();
    unmount();

    render(<CreateTripForm planDraftEnabled />);
    expect(screen.getByRole("link", { name: "Plan with AI" })).toHaveAttribute(
      "href",
      "/trips/new/draft",
    );
  });
});

describe("CreateTripForm destination slot (wave A)", () => {
  it("keeps the plain labelled destination input without a slot", () => {
    render(<CreateTripForm />);
    const input = screen.getByRole("textbox", { name: "Destination" });
    expect(input).toHaveAttribute("name", "destination");
    expect(input).toBeRequired();

    fireEvent.change(input, { target: { value: "Huế" } });
    expect(screen.getByRole("complementary", { name: "Ticket preview" })).toHaveTextContent("Huế");
  });

  it("renders the slot element with the form's id, name and value and follows its changes", () => {
    const received: Array<Partial<TripDestinationInputProps>> = [];
    function FakeDestination(props: Partial<TripDestinationInputProps>) {
      received.push(props);
      return (
        <input
          id={props.id}
          name={props.name}
          required={props.required}
          placeholder={props.placeholder}
          value={props.value ?? ""}
          data-testid="slot"
          onChange={(event) => props.onValueChange?.(event.target.value)}
        />
      );
    }
    render(<CreateTripForm destinationInput={<FakeDestination />} />);

    const input = screen.getByLabelText("Destination");
    expect(input).toBe(screen.getByTestId("slot"));
    expect(received.at(-1)).toMatchObject({
      name: "destination",
      value: "",
      required: true,
      placeholder: "For example: Đà Lạt",
    });

    // A picked suggestion reaches the form through onValueChange, like typing.
    fireEvent.change(input, { target: { value: "Hà Giang" } });
    expect(received.at(-1)?.value).toBe("Hà Giang");
    expect(screen.getByRole("complementary", { name: "Ticket preview" })).toHaveTextContent(
      "Hà Giang",
    );
  });
});
