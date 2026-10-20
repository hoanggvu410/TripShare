import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TripManagementDialog } from "@/app/trips/[tripId]/_components/management/trip-management-dialog";
import { COVERS, coverImagePath } from "@/shared/covers/catalog";
import { destinationCoverSrc } from "@/shared/ui/destination-mark";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const props = {
  tripId: "trip-1",
  planMode: "EDIT" as const,
  tripName: "Hà Giang",
  destination: "Hà Giang",
  description: null,
};

interface Scenario {
  coverKey?: string | null;
  role?: "OWNER" | "MEMBER";
  /** Public cover; `undefined` means the plan was never shared. */
  publicCoverKey?: string | null;
  tripResponse?: () => Response | Promise<Response>;
  coverResponse?: (body: { coverKey: string | null }) => Response | Promise<Response>;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function tripDto(coverKey: string | null, role: "OWNER" | "MEMBER" = "OWNER") {
  return {
    id: "trip-1",
    name: "Hà Giang",
    description: null,
    destination: "Hà Giang",
    startDate: "2027-04-10",
    endDate: "2027-04-12",
    currency: "VND",
    planMode: "EDIT",
    coverKey,
    currentUserRole: role,
  };
}

function publicationDto(coverKey: string | null) {
  return {
    id: "public-plan-1",
    title: "Hà Giang loop",
    description: null,
    destination: "Hà Giang",
    durationDays: 3,
    author: { name: "Owner" },
    status: "PUBLISHED",
    publishedAt: "2027-03-01T09:30:00.000Z",
    createdAt: "2027-03-01T09:30:00.000Z",
    updatedAt: "2027-03-01T09:30:00.000Z",
    coverKey,
    snapshot: { schemaVersion: 1, places: [], days: [] },
  };
}

const fetchMock = vi.fn<typeof fetch>();

function setup({
  coverKey = null,
  role = "OWNER",
  publicCoverKey,
  tripResponse,
  coverResponse,
}: Scenario = {}) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url === "/api/v1/trips/trip-1" && method === "GET") {
      return tripResponse ? tripResponse() : jsonResponse(tripDto(coverKey, role));
    }
    if (url === "/api/v1/trips/trip-1/publication" && method === "GET") {
      return publicCoverKey === undefined
        ? jsonResponse({ error: { code: "PUBLICATION_NOT_FOUND", message: "Not found." } }, 404)
        : jsonResponse(publicationDto(publicCoverKey));
    }
    if (url === "/api/v1/trips/trip-1/cover" && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as { coverKey: string | null };
      return coverResponse
        ? coverResponse(body)
        : jsonResponse(tripDto(body.coverKey, "OWNER"), 200);
    }
    throw new Error(`Unexpected request ${method} ${url}`);
  });
}

async function openManagement() {
  const user = userEvent.setup();
  render(<TripManagementDialog {...props} />);
  await user.click(screen.getByRole("button", { name: "Manage & share" }));
  const dialog = screen.getByRole("dialog", { name: "Manage trip" });
  const section = await within(dialog).findByRole("region", { name: "Cover photo" });
  return { user, dialog, section };
}

function currentCover(section: HTMLElement) {
  return within(section).getByText("Current cover:").parentElement!;
}

function previewOf(section: HTMLElement) {
  return section.querySelector("[data-cover-state]") as HTMLElement;
}

function pathOf(image: Element | null | undefined) {
  const src = image?.getAttribute("src");
  return src ? new URL(src, window.location.href).pathname : null;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TripCoverSettings", () => {
  it("shows a loading state while the trip cover is requested", async () => {
    setup({ tripResponse: () => new Promise<Response>(() => undefined) });
    const user = userEvent.setup();
    render(<TripManagementDialog {...props} />);
    await user.click(screen.getByRole("button", { name: "Manage & share" }));

    const section = screen.getByRole("region", { name: "Cover photo" });
    expect(within(section).getByRole("status", { name: "Loading cover photo" })).toBeVisible();
    expect(within(section).queryByRole("button", { name: "Change cover" })).toBeNull();
  });

  it("shows the owner's current cover and a grouped, labelled radio picker", async () => {
    setup({ coverKey: "old-town" });
    const { user, section } = await openManagement();

    await waitFor(() => expect(currentCover(section)).toHaveTextContent("Old town"));
    expect(previewOf(section)).toHaveAttribute("data-cover-key", "old-town");
    expect(pathOf(previewOf(section).querySelector("img"))).toBe(coverImagePath("old-town", 800));

    await user.click(within(section).getByRole("button", { name: "Change cover" }));
    const picker = screen.getByRole("dialog", { name: "Choose a cover photo" });

    expect(within(picker).getAllByRole("radio")).toHaveLength(COVERS.length + 1);
    expect(within(picker).getByRole("radio", { name: "No cover" })).not.toBeChecked();
    const selected = within(picker).getByRole("radio", { name: "Old town" });
    expect(selected).toBeChecked();
    expect(selected).toHaveFocus();
    for (const group of ["Beaches & islands", "Mountains & highlands", "Culture & food"]) {
      expect(within(picker).getByRole("group", { name: group })).toBeVisible();
    }
    const cities = within(picker).getByRole("group", { name: "Cities" });
    expect(
      within(cities)
        .getAllByRole("radio")
        .map((radio) => radio.getAttribute("value")),
    ).toEqual(["city-night", "city-street", "old-town", "city-bridge"]);
    expect(within(picker).getByRole("button", { name: "Save cover" })).toBeDisabled();
  });

  it("selects with the keyboard, saves through PUT /cover and updates without a reload", async () => {
    setup({ coverKey: null, publicCoverKey: null });
    const { user, dialog, section } = await openManagement();
    await within(dialog).findByRole("heading", { name: "Share this plan" });
    expect(screen.queryByText("Republish to update the public cover.")).not.toBeInTheDocument();

    await user.click(await within(section).findByRole("button", { name: "Change cover" }));
    const picker = screen.getByRole("dialog", { name: "Choose a cover photo" });
    expect(within(picker).getByRole("radio", { name: "No cover" })).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(within(picker).getByRole("radio", { name: "Tropical beach" })).toBeChecked();
    await user.click(within(picker).getByRole("button", { name: "Save cover" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Choose a cover photo" })).toBeNull(),
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip-1/cover", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ coverKey: "beach-tropical" }),
    });
    expect(currentCover(section)).toHaveTextContent("Tropical beach");
    expect(previewOf(section)).toHaveAttribute("data-cover-key", "beach-tropical");
    expect(within(section).getByText("Cover set to Tropical beach.")).toHaveAttribute(
      "role",
      "status",
    );
    // The public cover only changes on republish, so the publication panel asks for one.
    expect(screen.getByText("Republish to update the public cover.")).toBeVisible();
    expect(within(section).getByRole("button", { name: "Change cover" })).toHaveFocus();
  });

  it("clears the cover with No cover and goes back to the marble", async () => {
    setup({ coverKey: "temple", publicCoverKey: "temple" });
    const { user, dialog, section } = await openManagement();
    await within(dialog).findByRole("heading", { name: "Share this plan" });
    expect(screen.queryByText("Republish to update the public cover.")).not.toBeInTheDocument();

    await user.click(await within(section).findByRole("button", { name: "Change cover" }));
    const picker = screen.getByRole("dialog", { name: "Choose a cover photo" });
    await user.click(within(picker).getByText("No cover"));
    expect(within(picker).getByRole("radio", { name: "No cover" })).toBeChecked();
    await user.click(within(picker).getByRole("button", { name: "Save cover" }));

    await waitFor(() => expect(currentCover(section)).toHaveTextContent("No cover"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/trip-1/cover",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ coverKey: null }) }),
    );
    expect(previewOf(section)).toHaveAttribute("data-cover-state", "fallback");
    expect(pathOf(previewOf(section).querySelector("[data-tone] img"))).toBe(
      destinationCoverSrc("Hà Giang"),
    );
    expect(within(section).getByText("Cover removed.")).toBeVisible();
    expect(screen.getByText("Republish to update the public cover.")).toBeVisible();
  });

  it("shows the choice while saving, then rolls back and keeps the picker open on error", async () => {
    let reject!: (response: Response) => void;
    setup({
      coverKey: "temple",
      publicCoverKey: "temple",
      coverResponse: () =>
        new Promise<Response>((resolve) => {
          reject = resolve;
        }),
    });
    const { user, dialog, section } = await openManagement();
    await within(dialog).findByRole("heading", { name: "Share this plan" });

    await user.click(await within(section).findByRole("button", { name: "Change cover" }));
    const picker = screen.getByRole("dialog", { name: "Choose a cover photo" });
    await user.click(within(picker).getByText("Waterfall"));
    await user.click(within(picker).getByRole("button", { name: "Save cover" }));

    // Pending: optimistic preview, controls disabled.
    expect(within(picker).getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(within(picker).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(within(picker).getByRole("radio", { name: "Temple" })).toBeDisabled();
    expect(currentCover(section)).toHaveTextContent("Waterfall");
    expect(section).toHaveAttribute("aria-busy", "true");

    reject(
      jsonResponse(
        { error: { code: "FORBIDDEN", message: "Only the trip owner can do this." } },
        403,
      ),
    );

    expect(await within(picker).findByRole("alert")).toHaveTextContent(
      "Only the trip owner can do this.",
    );
    expect(currentCover(section)).toHaveTextContent("Temple");
    expect(previewOf(section)).toHaveAttribute("data-cover-key", "temple");
    expect(screen.queryByText("Republish to update the public cover.")).not.toBeInTheDocument();
    expect(within(picker).getByRole("radio", { name: "Waterfall" })).toBeChecked();
    expect(within(picker).getByRole("button", { name: "Save cover" })).toBeEnabled();
    expect(section).not.toHaveAttribute("aria-busy");
  });

  it("discards an unsaved choice on Cancel", async () => {
    setup({ coverKey: "temple" });
    const { user, section } = await openManagement();

    await user.click(await within(section).findByRole("button", { name: "Change cover" }));
    let picker = screen.getByRole("dialog", { name: "Choose a cover photo" });
    await user.click(within(picker).getByText("Desert dunes"));
    expect(within(picker).getByRole("button", { name: "Save cover" })).toBeEnabled();
    await user.click(within(picker).getByRole("button", { name: "Cancel" }));

    expect(currentCover(section)).toHaveTextContent("Temple");
    await user.click(within(section).getByRole("button", { name: "Change cover" }));
    picker = screen.getByRole("dialog", { name: "Choose a cover photo" });
    expect(within(picker).getByRole("radio", { name: "Temple" })).toBeChecked();
    expect(fetchMock).not.toHaveBeenCalledWith("/api/v1/trips/trip-1/cover", expect.anything());
  });

  it("treats a key that left the catalog as No cover and lets the owner clear it", async () => {
    setup({ coverKey: "retired-cover" });
    const { user, section } = await openManagement();

    await waitFor(() => expect(currentCover(section)).toHaveTextContent("No cover"));
    expect(previewOf(section)).toHaveAttribute("data-cover-state", "fallback");
    await user.click(within(section).getByRole("button", { name: "Change cover" }));
    const picker = screen.getByRole("dialog", { name: "Choose a cover photo" });
    expect(within(picker).getByRole("radio", { name: "No cover" })).toBeChecked();
    expect(within(picker).getByRole("button", { name: "Save cover" })).toBeEnabled();
  });

  it("falls back to the marble in the same preview frame when the photo fails", async () => {
    setup({ coverKey: "lake-reflection" });
    const { section } = await openManagement();
    await waitFor(() => expect(previewOf(section)).toHaveAttribute("data-cover-state", "image"));
    const frame = previewOf(section);
    const frameClasses = frame.className;

    fireEvent.error(frame.querySelector("img")!);

    expect(previewOf(section)).toBe(frame);
    expect(frame).toHaveAttribute("data-cover-state", "fallback");
    expect(frame.className).toBe(frameClasses);
    expect(currentCover(section)).toHaveTextContent("Lake reflection");
  });

  it("shows a MEMBER the cover without any controls", async () => {
    setup({ coverKey: "rice-terraces", role: "MEMBER" });
    const { section } = await openManagement();

    await waitFor(() => expect(currentCover(section)).toHaveTextContent("Rice terraces"));
    expect(previewOf(section)).toHaveAttribute("data-cover-key", "rice-terraces");
    expect(within(section).queryByRole("button", { name: "Change cover" })).toBeNull();
    expect(within(section).getByText("Only the trip owner can change the cover.")).toBeVisible();
  });

  it("reports a load error and retries the trip request", async () => {
    const responses = [
      jsonResponse({ error: { code: "INTERNAL_ERROR", message: "Cover unavailable." } }, 500),
      jsonResponse(tripDto("waterfall")),
    ];
    setup({ tripResponse: () => responses.shift()! });
    const { user, section } = await openManagement();

    expect(await within(section).findByRole("alert")).toHaveTextContent("Cover unavailable.");
    await user.click(within(section).getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(currentCover(section)).toHaveTextContent("Waterfall"));
  });
});
