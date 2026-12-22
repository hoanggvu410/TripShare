import { describe, expect, it } from "vitest";

import {
  estimateTravel,
  haversineKm,
  nearestNeighbourOrder,
  orderSavesDistance,
  routeKm,
} from "@/modules/planning/domain/travel";

const hoanKiem = { latitude: 21.0287, longitude: 105.8524 };
const operaHouse = { latitude: 21.0243, longitude: 105.8575 };
const westLake = { latitude: 21.0545, longitude: 105.8233 };
const noiBai = { latitude: 21.2187, longitude: 105.8042 };

describe("travel", () => {
  it("measures straight-line distance", () => {
    expect(haversineKm(hoanKiem, hoanKiem)).toBe(0);
    expect(haversineKm(hoanKiem, noiBai)).toBeGreaterThan(21);
    expect(haversineKm(hoanKiem, noiBai)).toBeLessThan(22);
  });

  it("walks short hops and rides longer ones", () => {
    expect(estimateTravel(hoanKiem, operaHouse)).toMatchObject({ mode: "walk" });
    const ride = estimateTravel(hoanKiem, noiBai);
    expect(ride.mode).toBe("ride");
    expect(ride.km).toBeGreaterThan(27);
    expect(ride.minutes).toBeGreaterThan(50);
    expect(estimateTravel(hoanKiem, hoanKiem).minutes).toBe(1);
  });

  it("orders stops nearest first from the first stop and spots a shorter day", () => {
    const points = [hoanKiem, noiBai, operaHouse, westLake];
    const order = nearestNeighbourOrder(points);
    expect(order).toEqual([0, 2, 3, 1]);
    expect(orderSavesDistance(points, order)).toBe(true);
    expect(
      orderSavesDistance(
        order.map((index) => points[index]),
        [0, 1, 2, 3],
      ),
    ).toBe(false);
    expect(nearestNeighbourOrder([hoanKiem, noiBai])).toEqual([0, 1]);
    expect(routeKm([hoanKiem])).toBe(0);
  });
});
