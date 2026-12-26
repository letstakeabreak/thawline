Build the 3D scene and the interface described in `docs/DESIGN.md` against the contract in `src/engine/types.ts`.

**Files you own:** `index.html`, `src/main.ts`, `src/style.css`, `src/scene/*`, `src/ui/*`, `src/mock.ts`, `vite.config.ts`. Do not touch `src/engine`, `public/data`, `docs`.

The engine is written in parallel. Until it lands, `src/mock.ts` provides the same functions with fake but plausible data (sun by a simple formula, ice by side of street), behind one import line in `src/main.ts` so switching is a one line change. The real module will be `./engine` exporting `sunAt, buildSamples, simulateInWorker, nearestNode, route, SLIPPERY_MM`.

**Scene (three.js, no other runtime dependency)**
1. World: x = east, z = -north, y = up, metres. Merge all buildings into one geometry (extruded footprints with flat roofs, earcut through `THREE.ShapeUtils`), slight per-building tone variation, soft edges on roofs through a thin parapet line or edge darkening. Building material casts and receives shadows.
2. Ground: snow plane, roads as slightly darker ribbons with width by class (primary 16 m, secondary 13, tertiary 11, residential 9).
3. Sidewalks: one ribbon mesh 3 m wide from `Samples`, vertex colours updated per frame from `field.ice`: ice colour when icy, bare colour when thawed, smooth blend between 0 and 1.5 mm, slightly emissive so it reads at night. Update must not allocate.
4. Sun: one DirectionalLight with a 4096 shadow map covering the map, PCF soft, direction from `sunAt`. Hemisphere light, fog and background follow altitude as in the design file.
5. Routes: two ribbons above the ground, 4 m wide for Thawline, 3 m for Shortest, icy stretches dashed. A and B pins with letters. Animate a small walker dot along each route.
6. Camera: perspective, OrbitControls with damping, polar limit so it never goes under the ground, start at an oblique view from the south-west that fits the whole map. Pixel ratio capped at 2.

**Interface:** exactly the elements in the design file, plain TypeScript and CSS, custom controls (no native range look). Loading state shows simulation progress as "Replaying the storm... 42%". An error state with a retry button. Layout works at 1440x900 and 390x844 (on narrow screens the comparison sits above the time strip).

Expose `window.thawline = { setFrame(n), setRoute(a, b), setCaution(c), play(), pause(), camera, controls, ready }` for recording a demo.

**Done when** `npm run build` passes with the mock and with the engine, there are no console errors, and dragging the time strip stays above 40 fps on a laptop. Do not add features that are not listed.
