import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import PlaceMap, {
  mapTileLayerOptions,
  placeMarkerLabel,
  placeMarkerNumbers,
  resolveMapTheme,
} from "@/modules/planning/ui/place-map";
import type { PlaceDto } from "@/modules/planning/domain/dto";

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

describe("map tiles", () => {
  it("uses CARTO light and dark raster basemaps with retina tiles and four subdomains", () => {
    const light = mapTileLayerOptions("light");
    const dark = mapTileLayerOptions("dark");
    expect(light.url).toBe("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png");
    expect(dark.url).toBe("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png");
    expect(light.subdomains).toBe("abcd");
    expect(light.maxZoom).toBeLessThanOrEqual(20);
    expect(`${light.url} ${dark.url}`).not.toContain("tile.openstreetmap.org");
  });

  it("credits OpenStreetMap contributors and CARTO with links", () => {
    const attribution = document.createElement("div");
    attribution.innerHTML = mapTileLayerOptions("light").attribution;
    expect(attribution.textContent).toBe("© OpenStreetMap contributors © CARTO");
    expect(Array.from(attribution.querySelectorAll("a"), (link) => link.href)).toEqual([
      "https://www.openstreetmap.org/copyright",
      "https://carto.com/attributions",
    ]);
  });

  it("follows an explicit theme first and the device preference otherwise", () => {
    expect(resolveMapTheme("dark", false)).toBe("dark");
    expect(resolveMapTheme("light", true)).toBe("light");
    expect(resolveMapTheme(null, true)).toBe("dark");
    expect(resolveMapTheme(null, false)).toBe("light");
    expect(resolveMapTheme("unexpected", true)).toBe("dark");
  });
});

describe("PlaceMap tile layer", () => {
  afterEach(() => {
    document.documentElement.removeAttribute("data-theme");
    vi.restoreAllMocks();
  });

  function tileSources(container: HTMLElement) {
    return Array.from(container.querySelectorAll<HTMLImageElement>("img.leaflet-tile"), (tile) =>
      tile.getAttribute("src"),
    );
  }

  it("loads tiles for the current theme, switches with it and drops the dark tile filter", async () => {
    // jsdom has no layout; give the map a size so Leaflet requests tiles.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(512);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(512);
    const { container } = render(<PlaceMap places={places} onSelect={vi.fn()} />);

    await waitFor(() => expect(tileSources(container).length).toBeGreaterThan(0));
    expect(
      tileSources(container).every((src) =>
        /^https:\/\/[a-d]\.basemaps\.cartocdn\.com\/light_all\/\d+\/\d+\/\d+(@2x)?\.png$/.test(
          src ?? "",
        ),
      ),
    ).toBe(true);
    expect(container.querySelector(".leaflet-control-attribution")?.textContent).toContain(
      "OpenStreetMap contributors © CARTO",
    );
    expect(container.querySelector("style")?.textContent).not.toMatch(/filter|invert/);

    act(() => document.documentElement.setAttribute("data-theme", "dark"));
    await waitFor(() =>
      expect(tileSources(container).some((src) => src?.includes("/dark_all/"))).toBe(true),
    );
  });
});
