import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PublicationManagement } from "@/components/publication/publication-management";
import type { PublicPlanManagementDto } from "@/domain/public-plan/dto";

const publication: PublicPlanManagementDto = {
  id: "public-plan-1",
  title: "Seven days in Japan",
  description: "A calm route through Tokyo and Kyoto.",
  destination: "Japan",
  durationDays: 7,
  author: { name: "Traveler" },
  status: "PUBLISHED",
  publishedAt: "2027-03-01T09:30:00.000Z",
  createdAt: "2027-03-01T09:30:00.000Z",
  updatedAt: "2027-03-01T09:30:00.000Z",
  snapshot: {
    schemaVersion: 1,
    places: [],
    days: Array.from({ length: 7 }, (_, index) => ({
      dayIndex: index + 1,
      notes: null,
      items: [],
    })),
  },
};

const defaultProps = {
  tripId: "trip/one",
  tripName: "Japan Spring 2027",
  destination: "Tokyo, Japan",
  description: "Private trip description",
};

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function publicationNotFound() {
  return jsonResponse(
    { error: { code: "PUBLICATION_NOT_FOUND", message: "Publication not found." } },
    404,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PublicationManagement", () => {
  it("renders a layout-stable loading state while management data is pending", () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));

    render(<PublicationManagement {...defaultProps} />);

    expect(screen.getByLabelText("Loading publication settings")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading publication settings");
  });

  it("prefills a never-published form and sends only the frozen request fields", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(publicationNotFound())
      .mockResolvedValueOnce(jsonResponse(publication, 201));

    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByText("Not published")).toBeVisible();
    expect(screen.getByLabelText("Public title")).toHaveValue("Japan Spring 2027");
    expect(screen.getByLabelText("Destination")).toHaveValue("Tokyo, Japan");
    expect(screen.getByLabelText(/Description/)).toHaveValue("Private trip description");

    await user.clear(screen.getByLabelText("Public title"));
    await user.type(screen.getByLabelText("Public title"), "  Public Japan route  ");
    await user.clear(screen.getByLabelText(/Description/));
    await user.click(screen.getByRole("button", { name: "Publish plan" }));

    await waitFor(() => expect(screen.getByText("Published")).toBeVisible());
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/v1/trips/trip%2Fone/publication",
      expect.objectContaining({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Public Japan route",
          destination: "Tokyo, Japan",
          description: null,
        }),
      }),
    );
  });

  it("renders published metadata and exposes republish and unpublish controls", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(publication));

    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByRole("button", { name: "Republish plan" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Unpublish" })).toBeEnabled();
    expect(screen.getByText("7 days · by Traveler")).toBeVisible();
    expect(screen.getByLabelText("Public title")).toHaveValue("Seven days in Japan");
  });

  it("renders retained metadata for an unpublished plan without an unpublish action", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...publication, status: "UNPUBLISHED" } satisfies PublicPlanManagementDto),
    );

    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByText("Unpublished")).toBeVisible();
    expect(screen.getByText(/Last published/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Republish plan" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Unpublish" })).not.toBeInTheDocument();
  });

  it("disables editable controls while a publish mutation is pending", async () => {
    const user = userEvent.setup();
    let resolvePublish!: (response: Response) => void;
    fetchMock.mockResolvedValueOnce(publicationNotFound()).mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolvePublish = resolve;
        }),
    );

    render(<PublicationManagement {...defaultProps} />);

    await user.click(await screen.findByRole("button", { name: "Publish plan" }));

    expect(screen.getByRole("button", { name: "Publishing…" })).toBeDisabled();
    expect(screen.getByLabelText("Public title")).toBeDisabled();
    expect(screen.getByLabelText("Destination")).toBeDisabled();
    expect(screen.getByLabelText(/Description/)).toBeDisabled();

    resolvePublish(jsonResponse(publication, 201));
    expect(await screen.findByRole("button", { name: "Republish plan" })).toBeEnabled();
  });

  it("shows load errors in an alert and retries the management request", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "INTERNAL_ERROR", message: "Temporarily unavailable." } },
          500,
        ),
      )
      .mockResolvedValueOnce(publicationNotFound());

    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Temporarily unavailable.");
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Not published")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps a failed republish retry-safe and displays the API error inline", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(publication))
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "INVALID_PUBLICATION_SNAPSHOT", message: "Plan cannot be published." } },
          409,
        ),
      );

    render(<PublicationManagement {...defaultProps} />);

    await user.click(await screen.findByRole("button", { name: "Republish plan" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Plan cannot be published.");
    expect(screen.getByRole("button", { name: "Republish plan" })).toBeEnabled();
    expect(screen.getByLabelText("Public title")).toHaveValue("Seven days in Japan");
  });

  it("requires confirmation before unpublishing and updates to the retained state", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(publication))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    render(<PublicationManagement {...defaultProps} />);

    await user.click(await screen.findByRole("button", { name: "Unpublish" }));
    const dialog = screen.getByRole("dialog", { name: "Unpublish this plan?" });
    expect(within(dialog).getByRole("button", { name: "Keep published" })).toBeEnabled();

    await user.click(within(dialog).getByRole("button", { name: "Confirm unpublish" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Unpublished")).toBeVisible();
    expect(screen.getByRole("button", { name: "Republish plan" })).toBeEnabled();
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/v1/trips/trip%2Fone/publication", {
      method: "DELETE",
    });
  });
});
