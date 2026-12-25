import { describe, expect, it } from "vitest";

import { mapsAppLink, routeSketch } from "@/modules/planning/domain/route-sketch";

describe("routeSketch", () => {
  it("returns null without stops", () => {
    expect(routeSketch([])).toBeNull();
  });

  it("centres one stop, and stops that share a place", () => {
    expect(routeSketch([{ latitude: 21, longitude: 105 }])?.points).toEqual([
      { number: 1, x: 160, y: 100 },
    ]);
    const same = routeSketch([
      { latitude: 21, longitude: 105 },
      { latitude: 21, longitude: 105 },
    ]);
    expect(same?.points.map(({ x, y }) => [x, y])).toEqual([
      [160, 100],
      [160, 100],
    ]);
  });

  it("puts north at the top and keeps both axes in the same scale", () => {
    // Two stops 0.01° apart north–south only: a vertical line through the centre.
    const vertical = routeSketch([
      { latitude: 21.01, longitude: 105 },
      { latitude: 21, longitude: 105 },
    ]);
    expect(vertical?.points).toEqual([
      { number: 1, x: 160, y: 24 },
      { number: 2, x: 160, y: 176 },
    ]);

    // A square in the real world (same km both ways at 60° N) stays a square.
    const square = routeSketch(
      [
        { latitude: 60, longitude: 10 },
        { latitude: 60.01, longitude: 10.02 },
      ],
      200,
      200,
      0,
    );
    const [a, b] = square!.points;
    expect(Math.abs(b.x - a.x)).toBeCloseTo(Math.abs(b.y - a.y), 0);
    expect(b.y).toBeLessThan(a.y);
  });

  it("fits every stop inside the padding", () => {
    const sketch = routeSketch(
      [
        { latitude: 10.77, longitude: 106.69 },
        { latitude: 10.8, longitude: 106.72 },
        { latitude: 10.76, longitude: 106.66 },
      ],
      320,
      200,
      24,
    )!;
    for (const point of sketch.points) {
      expect(point.x).toBeGreaterThanOrEqual(24);
      expect(point.x).toBeLessThanOrEqual(296);
      expect(point.y).toBeGreaterThanOrEqual(24);
      expect(point.y).toBeLessThanOrEqual(176);
    }
  });
});

describe("mapsAppLink", () => {
  it("opens the coordinates in a maps app", () => {
    expect(mapsAppLink({ latitude: 21.0285, longitude: 105.8542 })).toBe(
      "https://www.google.com/maps/search/?api=1&query=21.028500%2C105.854200",
    );
  });
});
