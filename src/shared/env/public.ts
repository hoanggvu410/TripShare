/**
 * Browser-visible environment. Next inlines each `process.env.NEXT_PUBLIC_*` reference at build
 * time, so every variable is read by its literal name here; never pass the complete process.env
 * object. Values are public: they end up in the client bundle.
 */
export interface PublicEnvironmentInput {
  NEXT_PUBLIC_CARTO_BASEMAPS_KEY?: string;
}

export function parsePublicEnvironment(input: PublicEnvironmentInput) {
  return Object.freeze({
    /** CARTO Basemaps key for raster tiles; empty means "use the OpenStreetMap fallback". */
    cartoBasemapsKey: input.NEXT_PUBLIC_CARTO_BASEMAPS_KEY?.trim() ?? "",
  });
}

export const publicEnvironment = parsePublicEnvironment({
  NEXT_PUBLIC_CARTO_BASEMAPS_KEY: process.env.NEXT_PUBLIC_CARTO_BASEMAPS_KEY,
});

export type PublicEnvironment = typeof publicEnvironment;
