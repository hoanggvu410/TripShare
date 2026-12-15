import type { MetadataRoute } from "next";

// Plan 40 K4: lets TripShare be installed to the home screen. The colours are the ticket theme's
// paper tone (`--background` in globals.css). A manifest has one language, so it stays English;
// the app itself opens in the visitor's language.
/** Tệp manifest để cài TripShare như một ứng dụng. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TripShare",
    short_name: "TripShare",
    description: "Plan trips together, split expenses and keep your itinerary at hand.",
    start_url: "/trips",
    scope: "/",
    display: "standalone",
    background_color: "#fff9f6",
    theme_color: "#fff9f6",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
