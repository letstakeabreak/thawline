import { describe, expect, it } from "vitest";
import cityJson from "../../public/data/city.json";
import weatherJson from "../../public/data/weather.json";
import type { City, Weather } from "./types";
import { simulate } from "./ice";
import { route } from "./route";
import { SLIPPERY_MM } from "./types";

const city = cityJson as City;
const weather = weatherJson as Weather;
const february24at14 = (2 * 24 + 14) * 2;
const field = simulate(city, weather);

function icyShareAt(frame: number): { icy: number; bare: number } {
  let icy = 0;
  for (let sample = 0; sample < field.samples.count; sample++) {
    if (field.ice[frame * field.samples.count + sample] / 20 >= SLIPPERY_MM) icy++;
  }
  return { icy, bare: field.samples.count - icy };
}

describe("real city integration", () => {
  it("simulates the bundled city and has both icy and bare pavement at Feb 24 14:00", () => {
    const shares = icyShareAt(february24at14);
    expect(shares.icy).toBeGreaterThan(0);
    expect(shares.bare).toBeGreaterThan(0);
  });

  it("never increases icy metres at caution one on 50 seeded random pairs", () => {
    let seed = 123456789;
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    for (let pair = 0; pair < 50; pair++) {
      const from = Math.floor(random() * city.nodes.length);
      const to = Math.floor(random() * city.nodes.length);
      const shortest = route(city, field, february24at14, from, to, 0);
      const careful = route(city, field, february24at14, from, to, 1);
      expect(shortest).not.toBeNull();
      expect(careful).not.toBeNull();
      expect(careful!.icyMetres).toBeLessThanOrEqual(shortest!.icyMetres + 1e-7);
    }
  });

  it("draws the same icy metres that it reports, including ice in the middle of a block", () => {
    const edges = city.edges.length;
    for (const frame of [february24at14, february24at14 + 15]) {
      for (let k = 0; k < 20; k++) {
        const [from] = city.edges[(k * 397) % edges];
        const [, to] = city.edges[(k * 811 + 101) % edges];
        const r = route(city, field, frame, from, to, 0)!;
        expect(r.ice.length).toBe(r.path.length);
        let drawn = 0;
        for (let i = 1; i < r.path.length; i++) {
          const length = Math.hypot(r.path[i][0] - r.path[i - 1][0], r.path[i][1] - r.path[i - 1][1]);
          drawn += length * ((Number(r.ice[i] >= SLIPPERY_MM) + Number(r.ice[i - 1] >= SLIPPERY_MM)) / 2);
        }
        expect(Math.abs(drawn - r.icyMetres)).toBeLessThan(0.08 * r.metres + 10);
      }
    }
  });
});
