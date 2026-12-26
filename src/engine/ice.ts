import type { City, IceField, Samples, Weather } from "./types";
import { freeStart, rasterizeBuildings, rayLit, skyViewFractionFrom } from "./shade";
import { frameTimeMs, sunPosition } from "./sun";

export const STEP_MINUTES = 30;
const SUBSTEP_MINUTES = 10;
const SUBSTEP_SECONDS = SUBSTEP_MINUTES * 60;
const SNOW_RESIDUE_MM_PER_CM = 0.25;
const MAX_SNOW_RESIDUE_MM = 6;

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function buildSamples(city: City, spacing = 4): Samples {
  const first = new Uint32Array(city.edges.length + 1);
  const perEdge = new Uint32Array(city.edges.length);
  let count = 0;

  for (let edge = 0; edge < city.edges.length; edge++) {
    const [a, b] = city.edges[edge];
    const pa = city.nodes[a];
    const pb = city.nodes[b];
    const length = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const segments = Math.max(1, Math.round(length / spacing));
    first[edge] = count;
    perEdge[edge] = segments;
    count += segments + 1;
  }
  first[city.edges.length] = count;

  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const edgeOfSample = new Uint16Array(count);
  for (let edge = 0; edge < city.edges.length; edge++) {
    const [a, b] = city.edges[edge];
    const pa = city.nodes[a];
    const pb = city.nodes[b];
    const segments = perEdge[edge];
    const start = first[edge];
    for (let sample = 0; sample <= segments; sample++) {
      const t = sample / segments;
      const index = start + sample;
      x[index] = pa[0] + (pb[0] - pa[0]) * t;
      y[index] = pa[1] + (pb[1] - pa[1]) * t;
      edgeOfSample[index] = edge;
    }
  }

  return { count, x, y, edge: edgeOfSample, first };
}

function hourly(values: number[], minute: number): number {
  if (values.length === 0) return 0;
  const hour = minute / 60;
  const index = Math.floor(hour);
  if (index <= 0) return values[0];
  if (index >= values.length - 1) return values[values.length - 1];
  const fraction = hour - index;
  return values[index] + (values[index + 1] - values[index]) * fraction;
}

function snowInInterval(snowCm: number[], startMinute: number, endMinute: number): number {
  if (snowCm.length === 0) return 0;
  let total = 0;
  let minute = startMinute;
  while (minute < endMinute) {
    const hour = Math.floor(minute / 60);
    const next = Math.min(endMinute, (hour + 1) * 60);
    const index = clamp(hour, 0, snowCm.length - 1);
    total += snowCm[index] * ((next - minute) / 60);
    minute = next;
  }
  return total;
}

export function simulate(city: City, weather: Weather, onProgress?: (p: number) => void): IceField {
  const hours = Math.min(
    weather.tempC.length,
    weather.snowCm.length,
    weather.cloud.length,
    weather.dni.length,
    weather.dhi.length,
    weather.windKmh.length,
  );
  if (hours === 0) throw new Error("weather hourly arrays must not be empty");

  const samples = buildSamples(city);
  const frames = Math.max(1, Math.floor((hours * 60) / STEP_MINUTES));
  const total = frames * samples.count;
  const iceOut = new Uint8Array(total);
  const litOut = new Uint8Array(total);
  const ice = new Float32Array(samples.count);
  const film = new Float32Array(samples.count);
  const startX = new Float32Array(samples.count);
  const startY = new Float32Array(samples.count);
  const sky = new Float32Array(samples.count);
  const grid = rasterizeBuildings(city);
  const cloudScale = weather.cloud.some((value) => value > 1) ? 0.01 : 1;

  onProgress?.(0);
  for (let sample = 0; sample < samples.count; sample++) {
    const [x, y] = freeStart(grid, samples.x[sample], samples.y[sample]);
    startX[sample] = x;
    startY[sample] = y;
    sky[sample] = skyViewFractionFrom(grid, x, y);
  }

  for (let frame = 0; frame < frames; frame++) {
    const frameBase = frame * samples.count;
    const middleMinute = frame * STEP_MINUTES + STEP_MINUTES / 2;
    const utcMs = frameTimeMs(weather, middleMinute / STEP_MINUTES, STEP_MINUTES);
    const sun = sunPosition(utcMs, city.origin.lat, city.origin.lon, weather.utcOffsetHours);

    if (sun.altitude > 0) {
      const horizontal = Math.max(1e-9, Math.cos(sun.altitude));
      const sunX = sun.dir[0] / horizontal;
      const sunY = sun.dir[1] / horizontal;
      const tanAltitude = Math.tan(sun.altitude);
      for (let sample = 0; sample < samples.count; sample++) {
        litOut[frameBase + sample] = rayLit(grid, startX[sample], startY[sample], sunX, sunY, tanAltitude) ? 1 : 0;
      }
    }

    for (let sample = 0; sample < samples.count; sample++) {
      iceOut[frameBase + sample] = clamp(Math.round(ice[sample] * 20), 0, 255);
    }

    if (frame < frames - 1) {
      const sinAltitude = Math.sin(Math.max(0, sun.altitude));
      for (let substep = 0; substep < STEP_MINUTES / SUBSTEP_MINUTES; substep++) {
        const startMinute = frame * STEP_MINUTES + substep * SUBSTEP_MINUTES;
        const endMinute = startMinute + SUBSTEP_MINUTES;
        const middle = (startMinute + endMinute) / 2;
        const tempC = hourly(weather.tempC, middle);
        const dni = hourly(weather.dni, middle);
        const dhi = hourly(weather.dhi, middle);
        const cloud = clamp(hourly(weather.cloud, middle) * cloudScale, 0, 1);
        const windMs = hourly(weather.windKmh, middle) / 3.6;
        const turbulentCoefficient = 6 + 4 * 0.35 * windMs;
        const snowMm = snowInInterval(weather.snowCm, startMinute, endMinute) * SNOW_RESIDUE_MM_PER_CM;
        const drain = Math.exp(-SUBSTEP_SECONDS / 5400);

        for (let sample = 0; sample < samples.count; sample++) {
          if (snowMm > 0) ice[sample] = Math.min(MAX_SNOW_RESIDUE_MM, ice[sample] + snowMm);
          // Packed snow is bright and reflects most sunlight; thin wet ice lets the dark pavement show through.
          const absorptivity = 0.6 - 0.35 * Math.min(1, ice[sample] / 3);
          const absorbed = absorptivity * (litOut[frameBase + sample] * dni * sinAltitude + sky[sample] * dhi);
          const turbulent = turbulentCoefficient * tempC;
          const longwave = -(70 - 55 * cloud) * sky[sample];
          const heatFlux = absorbed + turbulent + longwave;

          if (heatFlux > 0) {
            const melt = Math.min(ice[sample], (heatFlux * SUBSTEP_SECONDS) / 334000);
            ice[sample] -= melt;
            film[sample] += 0.35 * melt;
            film[sample] *= drain;
          } else if (heatFlux < 0) {
            const freeze = Math.min(film[sample], (-heatFlux * SUBSTEP_SECONDS) / 334000);
            film[sample] -= freeze;
            ice[sample] += freeze;
          }
        }
      }
    }
    onProgress?.((frame + 1) / frames);
  }

  return { samples, stepMinutes: STEP_MINUTES, frames, ice: iceOut, lit: litOut };
}
