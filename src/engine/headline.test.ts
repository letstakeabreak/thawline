import { expect, it } from "vitest";
import cityJson from "../../public/data/city.json";
import weatherJson from "../../public/data/weather.json";
import { nearestNode, simulate, route } from "./index";
import type { City, Weather } from "./types";

/** Reproduces the numbers quoted in the README. Run with `npm test`. */
it("896 random walks: median ice drops from about 224 m to about 40 m", { timeout: 30000 }, () => {
  const city = cityJson as City;
  const field = simulate(city, weatherJson as Weather);
  const frame = (2 * 24 + 14) * 2;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  const before: number[] = [], after: number[] = [], extra: number[] = [];
  for (let i = 0; i < 1500; i++) {
    const a = Math.floor(random() * city.nodes.length), b = Math.floor(random() * city.nodes.length);
    const shortest = route(city, field, frame, a, b, 0), thawside = route(city, field, frame, a, b, 0.5);
    if (!shortest || !thawside || shortest.metres <= 500) continue;
    before.push(shortest.icyMetres); after.push(thawside.icyMetres); extra.push(thawside.metres - shortest.metres);
  }
  expect(before.length).toBe(896);
  expect(Math.round(median(before))).toBe(224);
  expect(Math.round(median(after))).toBe(40);
  expect(Math.round(median(extra))).toBe(36);
  const icy = (hour: number) => {
    const base = (2 * 24 + hour) * 2 * field.samples.count;
    let n = 0;
    for (let s = 0; s < field.samples.count; s++) if (field.ice[base + s] >= 10) n++;
    return Math.round((100 * n) / field.samples.count);
  };
  const from = nearestNode(city, [-381.9, 269.3]), to = nearestNode(city, [456.3, 174.9]);
  const direct = route(city, field, frame, from, to, 0)!, thawed = route(city, field, frame, from, to, 0.5)!;
  expect([direct.metres, direct.icyMetres, thawed.metres, thawed.icyMetres].map(Math.round)).toEqual([1064, 659, 1067, 186]);
  expect([icy(8), icy(14)]).toEqual([95, 34]);
});
