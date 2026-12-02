import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PublicPlanSnapshotPlaceV1 } from "@/modules/community/domain/dto";
import PublicPlanLeafletMap from "@/modules/community/ui/detail/public-plan-leaflet-map";
import { PublicPlanMap } from "@/modules/community/ui/detail/public-plan-map";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const environment = vi.hoisted(() => ({ cartoBasemapsKey: "" }));
vi.mock("@/shared/env/public", () => ({ publicEnvironment: environment }));

function place(key: string, name: string, latitude: number, longitude: number) {
  return {
    key,
    name,
    address: null,
    latitude,
    longitude,
    category: null,
  } satisfies PublicPlanSnapshotPlaceV1;
}

const places = [
  place("p1", "Fushimi Inari Taisha", 34.9671, 135.7727),
  place("p2", '<img src=x onerror="alert(1)">', 35.0116, 135.7681),
];

afterEach(() => {
  environment.cartoBasemapsKey = "";
  vi.restoreAllMocks();
});

function renderSized(ui: React.ReactElement) {
  // jsdom has no layout; give the map a size so Leaflet places markers and requests tiles.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(640);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(384);
  return render(ui);
}

describe("PublicPlanLeafletMap", () => {
  it("shows every place as a numbered, named, keyboard-focusable marker without injecting HTML", async () => {
    const { container } = renderSized(<PublicPlanLeafletMap places={places} />);

    await waitFor(() =>
      expect(container.querySelectorAll(".tripshare-map-marker")).toHaveLength(2),
    );
    const markers = Array.from(container.querySelectorAll(".tripshare-map-marker"));
    expect(markers.map((marker) => marker.getAttribute("aria-label"))).toEqual([
      "1. Fushimi Inari Taisha",
      '2. <img src=x onerror="alert(1)">',
    ]);
    expect(markers.every((marker) => marker.getAttribute("tabindex") === "0")).toBe(true);
    expect(container.querySelector(".tripshare-map-marker img")).toBeNull();
    expect(container.querySelector(".leaflet-container")).toHaveAttribute(
      "aria-label",
      "Map of itinerary places",
    );
  });

  it("is read-only: clicking the map adds nothing", async () => {
    const { container } = renderSized(<PublicPlanLeafletMap places={places} />);
    await waitFor(() =>
      expect(container.querySelectorAll(".tripshare-map-marker")).toHaveLength(2),
    );
    container.querySelector<HTMLElement>(".leaflet-container")?.click();
    expect(container.querySelectorAll(".tripshare-map-marker")).toHaveLength(2);
  });

  it("uses the shared tiles: OpenStreetMap without a key, CARTO with one", async () => {
    const tiles = (root: HTMLElement) =>
      Array.from(root.querySelectorAll("img.leaflet-tile"), (tile) => tile.getAttribute("src"));

    const fallback = renderSized(<PublicPlanLeafletMap places={places} />);
    await waitFor(() => expect(tiles(fallback.container).length).toBeGreaterThan(0));
    expect(
      tiles(fallback.container).every((src) => src?.includes(".tile.openstreetmap.org/")),
    ).toBe(true);
    fallback.unmount();

    environment.cartoBasemapsKey = "public-test-key";
    const carto = renderSized(<PublicPlanLeafletMap places={places} />);
    await waitFor(() => expect(tiles(carto.container).length).toBeGreaterThan(0));
    expect(
      tiles(carto.container).every((src) =>
        src?.startsWith("https://basemaps.cartocdn.com/rastertiles/light_all/"),
      ),
    ).toBe(true);
    expect(carto.container.querySelector(".leaflet-control-attribution")?.textContent).toContain(
      "© CARTO",
    );
  });
});

describe("PublicPlanMap", () => {
  it("no longer embeds the OpenStreetMap iframe and keeps the linked place list", () => {
    const { container } = render(<PublicPlanMap places={places} />);
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("list", { name: "Places on the map" })).toBeInTheDocument();
  });

  it("shows the empty state without a map when no place was shared", () => {
    const { container } = render(<PublicPlanMap places={[]} />);
    expect(screen.getByText("No places to show on the map")).toBeVisible();
    expect(container.querySelector(".leaflet-container")).toBeNull();
  });
});

describe("PublicPlanMap in Vietnamese (Wave J)", () => {
  it("translates the empty state, the place list and the leaflet label", async () => {
    const { container, unmount } = render(
      <LocaleProvider locale="vi">
        <PublicPlanMap places={[]} />
      </LocaleProvider>,
    );
    expect(screen.getByText("Không có địa điểm nào để hiện trên bản đồ")).toBeVisible();
    expect(findEnglishLeft(container, [detailMessages])).toEqual([]);
    unmount();

    const leaflet = render(
      <LocaleProvider locale="vi">
        <PublicPlanLeafletMap places={places} />
      </LocaleProvider>,
    );
    await waitFor(() =>
      expect(
        leaflet.container.querySelector('[aria-label="Bản đồ các địa điểm của lịch trình"]'),
      ).not.toBeNull(),
    );
    expect(findEnglishLeft(leaflet.container, [detailMessages])).toEqual([]);
  });
});
