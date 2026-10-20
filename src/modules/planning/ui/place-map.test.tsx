import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import PlaceMap, { placeMarkerLabel, placeMarkerNumbers } from "@/modules/planning/ui/place-map";
import type { PlaceDto } from "@/modules/planning/domain/dto";

const environment = vi.hoisted(() => ({ cartoBasemapsKey: "" }));
vi.mock("@/shared/env/public", () => ({ publicEnvironment: environment }));

function place(id: string, name: string, latitude: number, longitude: number): PlaceDto {
  return {
    id,
    tripId: "trip-1",
    name,
    address: null,
    latitude,
    longitude,
    category: null,
    addedBy: "user-1",
    createdAt: "2026-10-01T00:00:00.000Z",
  };
}

const places = [
  place("place-1", "Chùa Cầu", 15.8771, 108.3261),
  place("place-2", '<img src=x onerror="alert(1)">', 15.8801, 108.338),
  place("place-3", "Bà Nà Hills", 15.9977, 107.9882),
];

describe("place marker numbering", () => {
  it("uses list order without a route and route order with one", () => {
    expect([...placeMarkerNumbers(places, []).values()]).toEqual([1, 2, 3]);
    expect([...placeMarkerNumbers(places, ["place-3", "place-1"]).values()]).toEqual([2, null, 1]);
  });

  it("labels numbered stops and leaves unrouted places unnumbered", () => {
    expect(placeMarkerLabel(2, "Chùa Cầu")).toBe("2. Chùa Cầu");
    expect(placeMarkerLabel(null, "Chùa Cầu")).toBe("Chùa Cầu");
  });
});

describe("PlaceMap markers", () => {
  it("names each marker by its stop number and place, without injecting HTML", async () => {
    const { container, rerender } = render(<PlaceMap places={places} onSelect={vi.fn()} />);

    await waitFor(() =>
      expect(container.querySelectorAll(".tripshare-map-marker")).toHaveLength(3),
    );
    const labels = () =>
      Array.from(container.querySelectorAll(".tripshare-map-marker")).map((marker) =>
        marker.getAttribute("aria-label"),
      );
    expect(labels()).toEqual([
      "1. Chùa Cầu",
      '2. <img src=x onerror="alert(1)">',
      "3. Bà Nà Hills",
    ]);
    expect(container.querySelector(".tripshare-map-marker img")).toBeNull();

    rerender(
      <PlaceMap places={places} routePlaceIds={["place-3", "place-1"]} onSelect={vi.fn()} />,
    );
    await waitFor(() =>
      expect(labels()).toEqual(["2. Chùa Cầu", '<img src=x onerror="alert(1)">', "1. Bà Nà Hills"]),
    );
  });
});

describe("PlaceMap tile layer", () => {
  afterEach(() => {
    document.documentElement.removeAttribute("data-theme");
    environment.cartoBasemapsKey = "";
    vi.restoreAllMocks();
  });

  function renderSizedMap() {
    // jsdom has no layout; give the map a size so Leaflet requests tiles.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(512);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(512);
    return render(<PlaceMap places={places} onSelect={vi.fn()} />);
  }

  function tileSources(container: HTMLElement) {
    return Array.from(container.querySelectorAll<HTMLImageElement>("img.leaflet-tile"), (tile) =>
      tile.getAttribute("src"),
    );
  }

  it("uses CARTO tiles for the current theme when a key is configured and follows theme changes", async () => {
    environment.cartoBasemapsKey = "public-test-key";
    const { container } = renderSizedMap();

    await waitFor(() => expect(tileSources(container).length).toBeGreaterThan(0));
    expect(
      tileSources(container).every((src) =>
        /^https:\/\/basemaps\.cartocdn\.com\/rastertiles\/light_all\/\d+\/\d+\/\d+(@2x)?\.png\?key=public-test-key$/.test(
          src ?? "",
        ),
      ),
    ).toBe(true);
    expect(container.querySelector(".leaflet-control-attribution")?.textContent).toContain(
      "OpenStreetMap contributors © CARTO",
    );
    expect(container.querySelector(".tripshare-map")).toHaveAttribute("data-map-tiles", "carto");

    act(() => document.documentElement.setAttribute("data-theme", "dark"));
    await waitFor(() =>
      expect(tileSources(container).some((src) => src?.includes("/rastertiles/dark_all/"))).toBe(
        true,
      ),
    );
    expect(container.querySelector(".tripshare-map")).toHaveAttribute("data-map-theme", "dark");
  });

  it("falls back to OpenStreetMap tiles without a key", async () => {
    const { container } = renderSizedMap();

    await waitFor(() => expect(tileSources(container).length).toBeGreaterThan(0));
    expect(
      tileSources(container).every((src) =>
        /^https:\/\/[abc]\.tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/.test(src ?? ""),
      ),
    ).toBe(true);
    expect(container.querySelector(".leaflet-control-attribution")?.textContent).not.toContain(
      "CARTO",
    );
    expect(container.querySelector(".tripshare-map")).toHaveAttribute("data-map-tiles", "osm");
  });
});
