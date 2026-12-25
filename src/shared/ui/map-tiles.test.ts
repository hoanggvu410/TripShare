import { describe, expect, it } from "vitest";

import {
  MAP_THEME_STYLES,
  mapTileLayerOptions,
  nameMapContainer,
  resolveMapTheme,
} from "@/shared/ui/map-tiles";

function attributionLinks(html: string) {
  const element = document.createElement("div");
  element.innerHTML = html;
  return {
    text: element.textContent,
    links: Array.from(element.querySelectorAll("a"), (link) => link.href),
  };
}

describe("mapTileLayerOptions", () => {
  it("uses CARTO raster basemaps with the key, retina tiles and the theme style", () => {
    const light = mapTileLayerOptions("light", "en", "abc123");
    const dark = mapTileLayerOptions("dark", "en", "abc123");
    expect(light).toMatchObject({ provider: "carto", maxZoom: 20 });
    expect(light.url).toBe(
      "https://basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png?key=abc123",
    );
    expect(dark.url).toBe(
      "https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=abc123",
    );
  });

  it("encodes the key so it cannot break the URL or the Leaflet template", () => {
    expect(mapTileLayerOptions("light", "en", "a&b={z}").url).toMatch(/\?key=a%26b%3D%7Bz%7D$/);
  });

  it("credits OpenStreetMap contributors and CARTO with links", () => {
    expect(attributionLinks(mapTileLayerOptions("dark", "en", "abc123").attribution)).toEqual({
      text: "© OpenStreetMap contributors © CARTO",
      links: ["https://www.openstreetmap.org/copyright", "https://carto.com/attribution/"],
    });
  });

  it("credits them in Vietnamese on a Vietnamese page, with the same links", () => {
    expect(attributionLinks(mapTileLayerOptions("light", "vi", "abc123").attribution)).toEqual({
      text: "© Những người đóng góp OpenStreetMap © CARTO",
      links: ["https://www.openstreetmap.org/copyright", "https://carto.com/attribution/"],
    });
  });

  it("falls back to the OpenStreetMap tiles without a key", () => {
    for (const theme of ["light", "dark"] as const) {
      const options = mapTileLayerOptions(theme, "en", "");
      expect(options).toMatchObject({
        provider: "osm",
        url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        maxZoom: 18,
      });
      expect(attributionLinks(options.attribution)).toEqual({
        text: "© OpenStreetMap contributors",
        links: ["https://www.openstreetmap.org/copyright"],
      });
    }
  });

  it("dims tiles in dark mode only for the OpenStreetMap fallback", () => {
    expect(MAP_THEME_STYLES).toContain(
      '.tripshare-map[data-map-theme="dark"][data-map-tiles="osm"] .leaflet-tile { filter:',
    );
    expect(MAP_THEME_STYLES).not.toMatch(/data-map-tiles="carto"[^}]*filter/);
  });
});

describe("resolveMapTheme", () => {
  it("is light unless the person picked dark", () => {
    expect(resolveMapTheme("dark")).toBe("dark");
    expect(resolveMapTheme("light")).toBe("light");
    expect(resolveMapTheme(null)).toBe("light");
    expect(resolveMapTheme("unexpected")).toBe("light");
  });
});

describe("nameMapContainer", () => {
  it("gives the map container a region role and a name", () => {
    const container = document.createElement("div");
    nameMapContainer(container, "Trip places map");
    expect(container).toHaveAttribute("role", "region");
    expect(container).toHaveAttribute("aria-label", "Trip places map");
  });

  it("does nothing before the map exists", () => {
    expect(() => nameMapContainer(undefined, "Map")).not.toThrow();
  });
});
