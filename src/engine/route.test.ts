import { describe, expect, it } from "vitest";
import type { City, IceField } from "./types";
import { buildSamples } from "./ice";
import { nearestNode, route } from "./route";

function network(): City {
  return {
    origin: { lat: 40.72525, lon: -73.98675 },
    bounds: [[-20, -20], [20, 20]],
    buildings: [],
    nodes: [[0, 0], [10, 0], [5, 6]],
    edges: [[0, 1, "walk"], [0, 2, "walk"], [2, 1, "walk"]],
    roads: [],
    attribution: "test",
  };
}

function fieldWithIcyEdges(city: City, icyEdges: Set<number>): IceField {
  const samples = buildSamples(city);
  const ice = new Uint8Array(samples.count);
  for (let sample = 0; sample < samples.count; sample++) {
    if (icyEdges.has(samples.edge[sample])) ice[sample] = 20;
  }
  return { samples, stepMinutes: 30, frames: 1, ice, lit: new Uint8Array(samples.count) };
}

describe("route", () => {
  it("uses exact shortest-path length at caution zero", () => {
    const city = network();
    const result = route(city, fieldWithIcyEdges(city, new Set()), 0, 0, 1, 0);
    expect(result).not.toBeNull();
    expect(result!.metres).toBeCloseTo(10, 6);
  });

  it("takes a longer bare detour at caution one", () => {
    const city = network();
    const field = fieldWithIcyEdges(city, new Set([0]));
    const shortest = route(city, field, 0, 0, 1, 0)!;
    const careful = route(city, field, 0, 0, 1, 1)!;
    expect(shortest.icyMetres).toBeCloseTo(10, 6);
    expect(careful.metres).toBeGreaterThan(shortest.metres);
    expect(careful.icyMetres).toBe(0);
  });

  it("reports pavement ice for a zero-length route", () => {
    const city = network();
    const field = fieldWithIcyEdges(city, new Set([0]));
    const result = route(city, field, 0, 0, 0, 0)!;
    expect(result.metres).toBe(0);
    expect(result.ice).toEqual([1]);
  });

  it("finds the nearest node by planar distance", () => {
    expect(nearestNode(network(), [4.8, 5.9])).toBe(2);
  });
});
