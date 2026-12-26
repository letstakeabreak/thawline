import { describe, expect, it } from "vitest";
import type { City, Sun } from "./types";
import { isLit, rasterizeBuildings, skyViewFraction } from "./shade";

function cityWithBlock(): City {
  return {
    origin: { lat: 40.72525, lon: -73.98675 },
    bounds: [[-40, -40], [40, 40]],
    buildings: [{ h: 20, p: [[-10, -10], [10, -10], [10, 10], [-10, 10]] }],
    nodes: [],
    edges: [],
    roads: [],
    attribution: "test",
  };
}

const noonSun: Sun = {
  altitude: 40 * Math.PI / 180,
  azimuth: Math.PI,
  dir: [0, -Math.cos(40 * Math.PI / 180), Math.sin(40 * Math.PI / 180)],
};

describe("building shade", () => {
  it("shades a point north of a block at noon while the south point is lit", () => {
    const grid = rasterizeBuildings(cityWithBlock());
    expect(isLit(grid, 0, 15, noonSun)).toBe(false);
    expect(isLit(grid, 0, -15, noonSun)).toBe(true);
  });

  it("reduces sky view near a building and keeps it open on a plain", () => {
    const shadedGrid = rasterizeBuildings(cityWithBlock());
    const plainGrid = rasterizeBuildings({ ...cityWithBlock(), buildings: [] });
    expect(skyViewFraction(plainGrid, 0, 15)).toBeCloseTo(1, 5);
    expect(skyViewFraction(shadedGrid, 0, 15)).toBeLessThan(1);
  });
});
