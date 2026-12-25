import { useSyncExternalStore } from "react";

import { publicEnvironment } from "@/shared/env/public";
import { DEFAULT_LOCALE, type Locale } from "@/shared/i18n/locales";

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

const OSM_LINK = '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const OSM_ATTRIBUTION: Record<Locale, string> = {
  en: `&copy; ${OSM_LINK} contributors`,
  vi: `&copy; Những người đóng góp ${OSM_LINK}`,
};

/**
 * CARTO raster basemaps when a key is configured (`light_all` / `dark_all`, `{r}` = `@2x` on
 * high-density screens, zoom 0–20). Without a key, the OpenStreetMap tiles used before M9 so local
 * development and tests keep working.
 */
/** Cấu hình lớp nền bản đồ theo giao diện. */
export function mapTileLayerOptions(
  theme: MapTheme,
  locale: Locale = DEFAULT_LOCALE,
  cartoKey: string = publicEnvironment.cartoBasemapsKey,
): MapTileLayerOptions {
  if (!cartoKey) {
    return {
      provider: "osm",
      url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: OSM_ATTRIBUTION[locale],
      maxZoom: 18,
    };
  }
  const style = theme === "dark" ? "dark_all" : "light_all";
  return {
    provider: "carto",
    url: `https://basemaps.cartocdn.com/rastertiles/${style}/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoKey)}`,
    attribution: `${OSM_ATTRIBUTION[locale]} &copy; <a href="https://carto.com/attribution/">CARTO</a>`,
    maxZoom: 20,
  };
}

/** Same rule as the app theme: light unless the person picked dark (`data-theme="dark"`). */
/** Xác định bản đồ sáng hay tối. */
export function resolveMapTheme(dataTheme: string | null | undefined): MapTheme {
  return dataTheme === "dark" ? "dark" : "light";
}

/** Đọc giao diện hiện tại cho bản đồ. */
function getMapTheme(): MapTheme {
  return resolveMapTheme(document.documentElement.getAttribute("data-theme"));
}

/** Theo dõi đổi giao diện. */
function subscribeToMapTheme(callback: () => void) {
  // The theme control sets or removes `data-theme` on <html>.
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** Current app theme for map tiles; client components only. */
/** Hook lấy giao diện cho bản đồ. */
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

/** Đặt tên cho khung bản đồ Leaflet để trình đọc màn hình đọc được. */
export function nameMapContainer(container: HTMLElement | undefined, label: string): void {
  if (!container) return;
  container.setAttribute("role", "region");
  container.setAttribute("aria-label", label);
}
