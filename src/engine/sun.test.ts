import { describe, expect, it } from "vitest";
import type { City, Weather } from "./types";
import { sunAt } from "./sun";

const city: City = {
  origin: { lat: 40.72525, lon: -73.98675 },
  bounds: [[-100, -100], [100, 100]],
  buildings: [],
  nodes: [],
  edges: [],
  roads: [],
  attribution: "test",
};

function weatherStarting(start: string): Weather {
  return {
    timezone: "America/New_York",
    utcOffsetHours: -5,
    start,
    tempC: [0],
    snowCm: [0],
    cloud: [0],
    dni: [0],
    dhi: [0],
    windKmh: [0],
    attribution: "test",
  };
}

describe("sunAt", () => {
  it("matches New York solar noon on 2026-02-24", () => {
    const weather = weatherStarting("2026-02-23T23:39");
    const sun = sunAt(city, weather, 25);
    expect(Math.abs((sun.altitude * 180) / Math.PI - 40)).toBeLessThanOrEqual(0.5);
    expect(Math.abs((sun.azimuth * 180) / Math.PI - 180)).toBeLessThanOrEqual(1.5);
  });

  it("is below the horizon at night", () => {
    const weather = weatherStarting("2026-02-24T00:00");
    expect(sunAt(city, weather, 0).altitude).toBeLessThan(0);
  });
});
