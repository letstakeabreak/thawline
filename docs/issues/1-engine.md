Implement the engine described in `docs/MODEL.md` against the contract in `src/engine/types.ts`.

**Files you own:** `src/engine/*.ts` except `types.ts` (read only), `src/engine/*.test.ts`. Do not touch `src/scene`, `src/ui`, `index.html`, `src/main.ts`, `public/data`, `docs`.

**Build**
1. `sun.ts`: solar altitude and azimuth from UTC time and lat/lon (NOAA equations). Weather hours are local, `utcOffsetHours` converts them.
2. `shade.ts`: rasterise building footprints into a 1 m height grid (scanline fill, max height). Ray march from pavement height 0 towards the sun, step 1 m near and growing, stop above the tallest roof. Skip the building cell the sample itself may touch: samples are on sidewalks, but a footprint can overlap by a metre, so start at the nearest free cell within 3 m. Sky view fraction from 16 azimuths.
3. `ice.ts`: `buildSamples` and `simulate`, 30 minute frames, sub-step 10 minutes, hourly weather interpolated linearly (snowfall spread evenly over its hour). Target: under 4 s for the bundled city in Node.
4. `route.ts`: `nearestNode`, Dijkstra with a binary heap. Edge cost = length * (1 + k(caution) * icy share of the edge), k from 0 at caution 0 to about 12 at caution 1. Stats follow the comments in `types.ts`.
5. `worker.ts`: receives `{ city, weather }`, posts `{ type: "progress", value }` and `{ type: "done", field }` with transferable buffers. `client.ts`: `simulateInWorker(city, weather, onProgress): Promise<IceField>`.
6. `index.ts`: re-exports everything in the `Engine` interface plus `simulateInWorker`.

**Tests (vitest)**
- Sun: New York 2026-02-24 solar noon altitude within 0.5° of 40.0°, azimuth within 1.5° of 180°. Night is below the horizon.
- One 20 m block and a flat plain: a point 5 m north of it is shaded at noon, a point 5 m south is lit.
- Constant -5 °C, no sun: ice never decreases. Same air with strong sun on a lit point: ice decreases. The shaded twin keeps its ice.
- Film refreezes after sunset (ice rises again).
- Router: with caution 0 the length equals the shortest path; with caution 1 `icyMetres` is never larger than with caution 0 on 50 seeded random pairs of the real city at Feb 24 14:00.
- The real city loads, `simulate` finishes, and at Feb 24 14:00 both icy and bare samples exist.

**Done when** `npx tsc --noEmit` and `npm test` pass. Report measured `simulate` time and the share of icy samples at Feb 24 08:00, 14:00 and 22:00. Never weaken a test to make it pass; if a number in this issue is wrong, say so.
