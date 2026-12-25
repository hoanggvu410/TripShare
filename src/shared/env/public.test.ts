import { describe, expect, it } from "vitest";

import { parsePublicEnvironment } from "@/shared/env/public";

describe("public environment", () => {
  it("treats a missing or blank CARTO key as no key", () => {
    expect(parsePublicEnvironment({})).toEqual({
      cartoBasemapsKey: "",
      sentryDsn: "",
      photoImageHost: "",
    });
    expect(parsePublicEnvironment({ NEXT_PUBLIC_CARTO_BASEMAPS_KEY: "  " })).toEqual({
      cartoBasemapsKey: "",
      sentryDsn: "",
      photoImageHost: "",
    });
  });

  it("keeps a configured CARTO key without surrounding whitespace", () => {
    expect(
      parsePublicEnvironment({ NEXT_PUBLIC_CARTO_BASEMAPS_KEY: " key-123 " }).cartoBasemapsKey,
    ).toBe("key-123");
  });

  it("exposes only explicitly listed variables", () => {
    expect(
      Object.keys(
        parsePublicEnvironment({ NEXT_PUBLIC_CARTO_BASEMAPS_KEY: "k", DATABASE_URL: "x" } as never),
      ),
    ).toEqual(["cartoBasemapsKey", "sentryDsn", "photoImageHost"]);
  });
});
