# Thawside

**The walk the sun already cleared.**

![Two routes across the East Village the day after a snowstorm](docs/cover.png)

After a snowstorm, two sidewalks on the same street can be bare and frozen at the same hour, because low winter sun reaches only one of them. Navigation apps know every shortcut and nothing about that. Thawside adds up the sun that each 4 m of sidewalk received, melts and refreezes the ice hour by hour, and routes you along the pavement that has already thawed.

**Live:** https://thawside.vercel.app  
**Film (57 s):** https://thawside.vercel.app/film.mp4

## What it shows

The East Village in New York, replayed through the storm of 22 and 23 February 2026 (23 cm of snow). The 24th was clear and never rose above -1.6 °C, so the sun did most of the melting.

| Tuesday 24 February 2026 | Modelled result |
|---|---|
| Sidewalk with likely ice at 8:00 | 95% |
| Sidewalk with likely ice at 14:00 | 34% |
| Example walk, shortest route | 1,064 m, of which 659 m on ice |
| Example walk, Thawside route | 1,067 m, of which 186 m on ice |
| 896 random walks over 500 m, median ice | 224 m down to 40 m, for 36 m of extra walking |

The example is only 3 m longer because Thawside walks one block over, along streets that got more sun. It is one of the better cases, so read the last row for the typical one. `npm test` reproduces every number in this table.

## Real and modelled

- **Real:** 1,435 building footprints, 1,415 of them with a mapped height, both sidewalks of every street and the crossings (OpenStreetMap); hourly temperature, snowfall, cloud, wind and solar radiation (Open-Meteo historical archive).
- **Modelled:** the ice. It is an energy balance with textbook coefficients, described in [docs/MODEL.md](docs/MODEL.md). Nobody measured these sidewalks, and the model knows nothing about salt, shovelling habits, trees or sidewalk sheds.
- Thawside says "likely ice". It never says a route is safe.

## How it works

1. `scripts/bake.py` turns the raw OpenStreetMap and weather files into two JSON files.
2. The engine rasterises roofs into a 1 m height grid, marches a ray towards the sun from 8,624 points on the sidewalks for every half hour, and runs the ice balance. The whole six days take well under a second, in a web worker.
3. A Dijkstra search treats icy metres as longer than bare ones. The slider sets how much longer.
4. three.js draws the block with the same sun, so the shadows you see come from the same position as the melting.

Walking time assumes 1.3 m/s on bare pavement and 0.8 m/s on ice.

## Run it

```bash
npm install
npm run dev
npm test
```

Click the map to move A, then B. Drag the time strip, or press space. Arrow keys step one hour.

## How it was built

Built from scratch for Dev Winter of Creativity on 27 December 2026. Aaron Ko set the goal and entered the project. Claude (Anthropic) wrote the concept, the design contract, the data pipeline and the visual design, and reviewed and tested the code. Devin (Cognition) implemented the engine and the first version of the interface from [issue 1](https://github.com/letstakeabreak/thawside/issues/1) and [issue 2](https://github.com/letstakeabreak/thawside/issues/2).

Existing work this builds on: shade routing for summer heat, such as [CoolWalks](https://www.nature.com/articles/s41598-025-97200-2). Thawside turns the question around: which side of the street has had enough sun?

## Credits

Map data © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). Weather data by [Open-Meteo.com](https://open-meteo.com/), CC BY 4.0. Rendering with [three.js](https://threejs.org/), MIT. Code: MIT.
