import { describe, expect, it } from "vitest";
import type { City, Weather } from "./types";
import { buildSamples, simulate } from "./ice";

function blockCity(): City {
  return {
    origin: { lat: 40.72525, lon: -73.98675 },
    bounds: [[-40, -40], [40, 40]],
    buildings: [{ h: 20, p: [[-10, -10], [10, -10], [10, 10], [-10, 10]] }],
    nodes: [[-1, 15], [1, 15], [-1, -15], [1, -15]],
    edges: [[0, 1, "walk"], [2, 3, "walk"]],
    roads: [],
    attribution: "test",
  };
}

function plainCity(): City {
  return { ...blockCity(), buildings: [] };
}

function weather(hours: number, sunny: boolean): Weather {
  const tempC = Array(hours).fill(-5);
  const snowCm = Array(hours).fill(0);
  const cloud = Array(hours).fill(0);
  const dni = Array(hours).fill(0);
  const dhi = Array(hours).fill(0);
  const windKmh = Array(hours).fill(0);
  snowCm[0] = 20;
  if (sunny) {
    for (let hour = 8; hour <= 17 && hour < hours; hour++) dni[hour] = 900;
  }
  return {
    timezone: "America/New_York",
    utcOffsetHours: -5,
    start: "2026-02-24T00:00",
    tempC,
    snowCm,
    cloud,
    dni,
    dhi,
    windKmh,
    attribution: "test",
  };
}

function iceMm(field: ReturnType<typeof simulate>, frame: number, sample: number): number {
  return field.ice[frame * field.samples.count + sample] / 20;
}

describe("buildSamples", () => {
  it("places ordered endpoint-inclusive samples about every spacing", () => {
    const city: City = { ...plainCity(), nodes: [[0, 0], [10, 0]], edges: [[0, 1, "walk"]] };
    const samples = buildSamples(city, 4);
    expect(samples.count).toBe(4);
    expect(Array.from(samples.first)).toEqual([0, 4]);
    expect(samples.x[0]).toBe(0);
    expect(samples.x[samples.count - 1]).toBe(10);
    expect(samples.x[1]).toBeGreaterThan(samples.x[0]);
    expect(samples.x[2]).toBeGreaterThan(samples.x[1]);
  });
});

describe("simulate ice", () => {
  it("never decreases ice in constant freezing darkness", () => {
    const field = simulate(plainCity(), weather(8, false));
    let previous = 0;
    let sawIce = false;
    for (let frame = 0; frame < field.frames; frame++) {
      const current = iceMm(field, frame, 0);
      expect(current).toBeGreaterThanOrEqual(previous);
      previous = current;
      sawIce ||= current > 0;
    }
    expect(sawIce).toBe(true);
  });

  it("melts a lit point while its shaded twin keeps ice", () => {
    const field = simulate(blockCity(), weather(20, true));
    const north = field.samples.first[0];
    const south = field.samples.first[1];
    expect(field.lit[24 * field.samples.count + south]).toBe(1);
    expect(field.lit[24 * field.samples.count + north]).toBe(0);
    expect(iceMm(field, 22, south)).toBeGreaterThan(0);
    expect(iceMm(field, 26, south)).toBeLessThan(iceMm(field, 22, south));
    expect(iceMm(field, 26, north)).toBeGreaterThanOrEqual(iceMm(field, 22, north));
  });

  it("refreezes melt film after the sun is gone", () => {
    const afternoonSun = weather(30, true);
    afternoonSun.dni.fill(0);
    for (let hour = 13; hour <= 17; hour++) afternoonSun.dni[hour] = 900;
    const field = simulate(blockCity(), afternoonSun);
    const south = field.samples.first[1];
    const values = Array.from({ length: 24 }, (_, i) => iceMm(field, 24 + i, south));
    const minimum = Math.min(...values);
    const firstMinimum = values.indexOf(minimum);
    expect(values.slice(firstMinimum + 1).some((value) => value > minimum)).toBe(true);
  });
});
