import { useSyncExternalStore } from "react";

import { publicEnvironment } from "@/shared/env/public";

/**
 * Raster tile settings shared by every Leaflet map. Tiles are loaded by the browser straight from
 * the provider (CARTO terms forbid proxying or caching them on our server).
 */

export type MapTheme = "light" | "dark";
export type MapTileProvider = "carto" | "osm";

export interface MapTileLayerOptions {
  provider: MapTileProvider;
  url: string;
  attribution: string;
  maxZoom: number;
}

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * CARTO raster basemaps when a key is configured (`light_all` / `dark_all`, `{r}` = `@2x` on
 * high-density screens, zoom 0–20). Without a key, the OpenStreetMap tiles used before M9 so local
 * development and tests keep working.
 */
export function mapTileLayerOptions(
  theme: MapTheme,
  cartoKey: string = publicEnvironment.cartoBasemapsKey,
): MapTileLayerOptions {
  if (!cartoKey) {
    return {
      provider: "osm",
      url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: OSM_ATTRIBUTION,
      maxZoom: 18,
    };
  }
  const style = theme === "dark" ? "dark_all" : "light_all";
  return {
    provider: "carto",
    url: `https://basemaps.cartocdn.com/rastertiles/${style}/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoKey)}`,
    attribution: `${OSM_ATTRIBUTION} &copy; <a href="https://carto.com/attribution/">CARTO</a>`,
    maxZoom: 20,
  };
}

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

/** Same rule as the app theme: an explicit `data-theme` wins, otherwise the device preference. */
export function resolveMapTheme(
  dataTheme: string | null | undefined,
  prefersDark: boolean,
): MapTheme {
  if (dataTheme === "dark" || dataTheme === "light") return dataTheme;
  return prefersDark ? "dark" : "light";
}

function darkSchemeQuery() {
  return typeof window.matchMedia === "function" ? window.matchMedia(DARK_SCHEME_QUERY) : null;
}

function getMapTheme(): MapTheme {
  return resolveMapTheme(
    document.documentElement.getAttribute("data-theme"),
    darkSchemeQuery()?.matches ?? false,
  );
}

function subscribeToMapTheme(callback: () => void) {
  // The theme control sets or removes `data-theme` on <html>; "Match device" follows the media query.
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const media = darkSchemeQuery();
  media?.addEventListener("change", callback);
  return () => {
    observer.disconnect();
    media?.removeEventListener("change", callback);
  };
}

/** Current app theme for map tiles; client components only. */
export function useMapTheme(): MapTheme {
  return useSyncExternalStore(subscribeToMapTheme, getMapTheme, () => "light");
}

/**
 * Theme styles for a map wrapper rendered with `className="tripshare-map"`,
 * `data-map-theme={theme}` and `data-map-tiles={provider}`. CARTO ships a real dark style; the
 * OpenStreetMap fallback keeps the pre-M9 dimming filter in dark mode.
 */
export const MAP_THEME_STYLES = [
  '.tripshare-map[data-map-theme="dark"][data-map-tiles="osm"] .leaflet-tile { filter: grayscale(.72) invert(.9) hue-rotate(165deg) brightness(.83) contrast(.84); }',
  '.tripshare-map[data-map-theme="dark"] .leaflet-control-attribution { background: var(--surface); color: var(--text); }',
  '.tripshare-map[data-map-theme="dark"] .leaflet-control-attribution a { color: #c8dcff; text-decoration: underline; text-underline-offset: 2px; }',
  '.tripshare-map[data-map-theme="dark"] .leaflet-control-attribution a:focus-visible { outline: 2px solid #ffad86; outline-offset: 2px; border-radius: 2px; }',
].join(" ");
