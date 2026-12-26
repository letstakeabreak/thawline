import type { City, IceField, Route, Samples, Sun, Weather } from "./engine/types";
import { SLIPPERY_MM as CONTRACT_SLIPPERY_MM } from "./engine/types";

export const SLIPPERY_MM = CONTRACT_SLIPPERY_MM;

const DEG = Math.PI / 180;

function localHour(weather: Weather, frame: number, stepMinutes: number): number {
  const startHour = Number(weather.start.slice(11, 13)) + Number(weather.start.slice(14, 16)) / 60;
  return (startHour + (frame * stepMinutes) / 60 + 24) % 24;
}

export function sunAt(_city: City, weather: Weather, frame: number, stepMinutes = 30): Sun {
  const hour = localHour(weather, frame, stepMinutes);
  const elapsedDays = Math.floor((frame * stepMinutes) / (24 * 60));
  const sunrise = 6.7;
  const sunset = 17.55;
  let altitude: number;
  let azimuth: number;
  if (hour >= sunrise && hour <= sunset) {
    const t = (hour - sunrise) / (sunset - sunrise);
    altitude = (36 + elapsedDays * 0.35) * DEG * Math.sin(Math.PI * t);
    azimuth = (92 + 176 * t) * DEG;
  } else {
    const nightLength = 24 - (sunset - sunrise);
    const nightHour = hour < sunrise ? hour + 24 - sunset : hour - sunset;
    altitude = -18 * DEG * Math.sin((Math.PI * nightHour) / nightLength) - 2 * DEG;
    azimuth = (hour < sunrise ? 82 : 278) * DEG;
  }
  const c = Math.cos(altitude);
  return {
    altitude,
    azimuth,
    dir: [Math.sin(azimuth) * c, Math.cos(azimuth) * c, Math.sin(altitude)],
  };
}

function distance(a: readonly [number, number], b: readonly [number, number]): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function buildSamples(city: City, spacing = 4): Samples {
  const counts = city.edges.map(([a, b]) => {
    const length = distance(city.nodes[a], city.nodes[b]);
    return Math.max(1, Math.ceil(length / spacing)) + 1;
  });
  const count = counts.reduce((sum, n) => sum + n, 0);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const edge = new Uint16Array(count);
  const first = new Uint32Array(city.edges.length + 1);
  let at = 0;
  for (let e = 0; e < city.edges.length; e += 1) {
    first[e] = at;
    const [a, b] = city.edges[e];
    const pa = city.nodes[a];
    const pb = city.nodes[b];
    const parts = counts[e] - 1;
    for (let j = 0; j <= parts; j += 1) {
      const t = j / parts;
      x[at] = pa[0] + (pb[0] - pa[0]) * t;
      y[at] = pa[1] + (pb[1] - pa[1]) * t;
      edge[at] = e;
      at += 1;
    }
  }
  first[city.edges.length] = at;
  return { count, x, y, edge, first };
}

function weatherAt(weather: Weather, hour: number, key: "tempC" | "snowCm" | "cloud" | "dni" | "dhi" | "windKmh"): number {
  const values = weather[key];
  const clamped = Math.min(Math.max(hour, 0), values.length - 1);
  const i = Math.floor(clamped);
  const j = Math.min(i + 1, values.length - 1);
  const t = clamped - i;
  return values[i] + (values[j] - values[i]) * t;
}

export async function simulateInWorker(
  city: City,
  weather: Weather,
  onProgress?: (p: number) => void,
): Promise<IceField> {
  const stepMinutes = 30;
  const frames = Math.max(1, (weather.tempC.length - 1) * 2 + 1);
  const samples = buildSamples(city);
  const ice = new Uint8Array(frames * samples.count);
  const lit = new Uint8Array(frames * samples.count);
  const state = new Float32Array(samples.count);
  const normalX = new Float32Array(samples.count);
  const normalY = new Float32Array(samples.count);

  for (let e = 0; e < city.edges.length; e += 1) {
    const [a, b] = city.edges[e];
    const pa = city.nodes[a];
    const pb = city.nodes[b];
    let tx = pb[0] - pa[0];
    let ty = pb[1] - pa[1];
    const length = Math.hypot(tx, ty) || 1;
    tx /= length;
    ty /= length;
    if (tx < -0.0001 || (Math.abs(tx) <= 0.0001 && ty < 0)) {
      tx = -tx;
      ty = -ty;
    }
    const nx = -ty;
    const ny = tx;
    for (let s = samples.first[e]; s < samples.first[e + 1]; s += 1) {
      normalX[s] = nx;
      normalY[s] = ny;
    }
  }

  for (let frame = 0; frame < frames; frame += 1) {
    const hour = (frame * stepMinutes) / 60;
    const temp = weatherAt(weather, hour, "tempC");
    const snow = weatherAt(weather, hour, "snowCm");
    const dni = weatherAt(weather, hour, "dni");
    const dhi = weatherAt(weather, hour, "dhi");
    const sun = sunAt(city, weather, frame, stepMinutes);
    const base = frame * samples.count;
    const stepHours = stepMinutes / 60;
    const shadeThreshold = 0.18 - Math.min(0.24, Math.max(0, sun.altitude) * 0.5);
    const solarMelt = dni * 0.001 * stepHours;
    const diffuseMelt = dhi * 0.00008 * stepHours;
    const airMelt = Math.max(0, temp) * 0.025 * stepHours;
    const refreeze = Math.max(0, -temp) * 0.006 * stepHours;
    const freshResidue = Math.max(0, snow) * 0.25 * stepHours;

    for (let s = 0; s < samples.count; s += 1) {
      let isLit = 0;
      if (sun.altitude > 0 && dni > 1) {
        const across = samples.x[s] * normalX[s] + samples.y[s] * normalY[s];
        const sideWave = Math.sin((across * Math.PI * 2) / 74 + (s % 11) * 0.11);
        const towardSun = sun.dir[0] * normalX[s] + sun.dir[1] * normalY[s];
        isLit = towardSun * sideWave > shadeThreshold ? 1 : 0;
      }
      let amount = state[s] + freshResidue;
      const melt = airMelt + diffuseMelt + (isLit ? solarMelt : 0);
      amount = Math.max(0, amount - melt);
      if (temp < 0 && amount > 0) amount += refreeze;
      amount = Math.min(6, amount);
      state[s] = amount;
      ice[base + s] = Math.round(amount * 20);
      lit[base + s] = isLit;
    }

    onProgress?.((frame + 1) / frames);
    if (frame % 6 === 5) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  return { samples, stepMinutes, frames, ice, lit };
}

export function nearestNode(city: City, at: [number, number]): number {
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < city.nodes.length; i += 1) {
    const dx = city.nodes[i][0] - at[0];
    const dy = city.nodes[i][1] - at[1];
    const d = dx * dx + dy * dy;
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  return best;
}

function edgeIcyShare(city: City, field: IceField, frame: number, edgeIndex: number): number {
  const first = field.samples.first[edgeIndex];
  const end = field.samples.first[edgeIndex + 1];
  if (end - first < 2) return 0;
  const base = Math.min(Math.max(frame, 0), field.frames - 1) * field.samples.count;
  let icy = 0;
  let total = 0;
  for (let s = first; s < end - 1; s += 1) {
    const length = Math.hypot(field.samples.x[s + 1] - field.samples.x[s], field.samples.y[s + 1] - field.samples.y[s]);
    const a = field.ice[base + s] / 20;
    const b = field.ice[base + s + 1] / 20;
    total += length;
    if ((a + b) * 0.5 >= SLIPPERY_MM) icy += length;
  }
  return total > 0 ? icy / total : 0;
}

function endpointIce(city: City, field: IceField, frame: number, edgeIndex: number, node: number): number {
  const atStart = city.edges[edgeIndex][0] === node;
  const sample = atStart ? field.samples.first[edgeIndex] : field.samples.first[edgeIndex + 1] - 1;
  const base = Math.min(Math.max(frame, 0), field.frames - 1) * field.samples.count;
  return field.ice[base + sample] / 20;
}

export function route(
  city: City,
  field: IceField,
  frame: number,
  from: number,
  to: number,
  caution: number,
): Route | null {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= city.nodes.length || to >= city.nodes.length) {
    return null;
  }
  const nodeCount = city.nodes.length;
  const adjacency: { to: number; edge: number; length: number; icyShare: number }[][] = Array.from({ length: nodeCount }, () => []);
  const lengths = new Array<number>(city.edges.length);
  const icyShares = new Array<number>(city.edges.length);
  for (let e = 0; e < city.edges.length; e += 1) {
    const [a, b] = city.edges[e];
    const length = distance(city.nodes[a], city.nodes[b]);
    const icyShare = edgeIcyShare(city, field, frame, e);
    lengths[e] = length;
    icyShares[e] = icyShare;
    adjacency[a].push({ to: b, edge: e, length, icyShare });
    adjacency[b].push({ to: a, edge: e, length, icyShare });
  }

  const weight = Math.min(Math.max(caution, 0), 1) * 12;
  const dist = new Array<number>(nodeCount).fill(Infinity);
  const previousNode = new Array<number>(nodeCount).fill(-1);
  const previousEdge = new Array<number>(nodeCount).fill(-1);
  const heap: [number, number][] = [];
  const push = (cost: number, node: number) => {
    heap.push([cost, node]);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent][0] <= heap[i][0]) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = (): [number, number] | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0 && last) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < heap.length && heap[left][0] < heap[smallest][0]) smallest = left;
        if (right < heap.length && heap[right][0] < heap[smallest][0]) smallest = right;
        if (smallest === i) break;
        [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
        i = smallest;
      }
    }
    return top;
  };

  dist[from] = 0;
  push(0, from);
  while (heap.length > 0) {
    const next = pop();
    if (!next) break;
    const [cost, node] = next;
    if (cost > dist[node]) continue;
    if (node === to) break;
    for (const edge of adjacency[node]) {
      const edgeCost = edge.length * (1 + weight * edge.icyShare);
      const candidate = cost + edgeCost;
      if (candidate < dist[edge.to]) {
        dist[edge.to] = candidate;
        previousNode[edge.to] = node;
        previousEdge[edge.to] = edge.edge;
        push(candidate, edge.to);
      }
    }
  }

  if (from !== to && previousNode[to] === -1) return null;
  const nodes: number[] = [];
  for (let node = to; node !== -1; node = previousNode[node]) {
    nodes.push(node);
    if (node === from) break;
  }
  nodes.reverse();
  if (nodes[0] !== from) return null;

  let metres = 0;
  let icyMetres = 0;
  let seconds = 0;
  for (let i = 1; i < nodes.length; i += 1) {
    const e = previousEdge[nodes[i]];
    const length = lengths[e];
    const icy = length * icyShares[e];
    metres += length;
    icyMetres += icy;
    seconds += (length - icy) / 1.3 + icy / 0.8;
  }

  const path = nodes.map((node) => [city.nodes[node][0], city.nodes[node][1]] as [number, number]);
  const iceAtPath = nodes.map((node, i) => {
    if (nodes.length === 1) return 0;
    const edgeIndex = i === 0 ? previousEdge[nodes[1]] : previousEdge[node];
    return edgeIndex >= 0 ? endpointIce(city, field, frame, edgeIndex, node) : 0;
  });

  return { metres, icyMetres, minutes: seconds / 60, path, ice: iceAtPath };
}
