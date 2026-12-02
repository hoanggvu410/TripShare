import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AssistantPlaceDto } from "@/modules/community/domain/assistant";
import { AssistantPlaceCard } from "@/modules/community/ui/assistant/assistant-place-card";
import { assistantMessages } from "@/modules/community/ui/assistant/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const fetchMock = vi.fn<typeof fetch>();

const PLACE: AssistantPlaceDto = {
  name: "Chợ Hội An",
  address: "Trần Phú, Hội An",
  latitude: 15.88,
  longitude: 108.33,
  category: "market",
  mapUrl: "https://www.openstreetmap.org/?mlat=15.88&mlon=108.33#map=17/15.88/108.33",
};

const TRIP = { id: "trip/1", name: "Hội An weekend", canEdit: true };

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const renderCard = (props: Partial<React.ComponentProps<typeof AssistantPlaceCard>> = {}) =>
  render(
    <ul>
      <AssistantPlaceCard place={PLACE} trip={TRIP} {...props} />
    </ul>,
  );

describe("AssistantPlaceCard", () => {
  it("offers only the map link without a picked trip", () => {
    renderCard({ trip: null });

    expect(screen.getByText("Chợ Hội An")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open Chợ Hội An on the map" })).toHaveAttribute(
      "href",
      PLACE.mapUrl,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("marks a place the trip already has, without a button", () => {
    renderCard({ place: { ...PLACE, alreadyInTrip: true } });

    expect(screen.getByText("Already in this trip")).toBeVisible();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("explains view-only trips instead of offering the button", () => {
    renderCard({ trip: { ...TRIP, canEdit: false } });

    expect(screen.getByText("View-only: ask the trip owner to add it.")).toBeVisible();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("adds the place with the trimmed body, then shows Added and a link to the plan", async () => {
    const user = userEvent.setup();
    let resolve!: (response: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((done) => (resolve = done)));
    renderCard({
      place: {
        ...PLACE,
        name: "N".repeat(200),
        address: "A".repeat(600),
        category: "c".repeat(100),
      },
      trip: { ...TRIP, name: "A very long trip name that does not fit" },
    });

    const button = screen.getByRole("button", { name: /^Add N+ to A very long trip name/ });
    expect(button).toHaveTextContent("Add to A very long trip name th…");
    await user.click(button);

    expect(screen.getByRole("button", { name: /^Add N+ to / })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Add N+ to / })).toHaveTextContent("Adding…");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/trips/trip%2F1/places");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "N".repeat(160),
      address: "A".repeat(500),
      latitude: 15.88,
      longitude: 108.33,
      category: "c".repeat(80),
    });

    resolve(new Response("{}", { status: 201 }));

    expect(await screen.findByText("Added")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open plan" })).toHaveAttribute(
      "href",
      "/trips/trip%2F1/plan",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("sends null for a missing address and category", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(new Response("{}", { status: 201 }));
    renderCard({ place: { ...PLACE, address: null, category: null } });

    await user.click(screen.getByRole("button", { name: /^Add Chợ Hội An to/ }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      address: null,
      category: null,
    });
  });

  it.each([
    [403, "You can't edit this trip's plan."],
    [404, "This trip no longer exists."],
    [500, "Couldn't add this place. Try again."],
  ])("shows the right message for a %s and lets the user try again", async (status, message) => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response("{}", { status }));
    renderCard();

    await user.click(screen.getByRole("button", { name: /^Add Chợ Hội An to/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: /^Add Chợ Hội An to/ })).toBeEnabled();
  });

  it("treats a network failure like a server error", async () => {
    const user = userEvent.setup();
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    renderCard();

    await user.click(screen.getByRole("button", { name: /^Add Chợ Hội An to/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't add this place. Try again.",
    );
  });
});

describe("AssistantPlaceCard in Vietnamese (Wave J)", () => {
  it("translates the map link and the add button; the place name stays", () => {
    const { container, unmount } = render(
      <LocaleProvider locale="vi">
        <AssistantPlaceCard place={PLACE} trip={TRIP} />
      </LocaleProvider>,
    );
    expect(screen.getByRole("link", { name: `Mở ${PLACE.name} trên bản đồ` })).toHaveTextContent(
      "Mở bản đồ",
    );
    expect(
      screen.getByRole("button", { name: `Thêm ${PLACE.name} vào ${TRIP.name}` }),
    ).toHaveTextContent(`Thêm vào ${TRIP.name}`);
    expect(findEnglishLeft(container, [assistantMessages])).toEqual([]);
    unmount();

    render(
      <LocaleProvider locale="vi">
        <AssistantPlaceCard place={PLACE} trip={{ ...TRIP, canEdit: false }} />
      </LocaleProvider>,
    );
    expect(screen.getByText("Chỉ xem: nhờ chủ chuyến đi thêm địa điểm này.")).toBeVisible();
  });
});
