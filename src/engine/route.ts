import type { City, IceField, Route, XY } from "./types";
import { SLIPPERY_MM } from "./types";

interface PreparedGraph {
  adjacency: { to: number; edge: number }[][];
}

interface EdgeMeasures {
  length: Float64Array;
  icyLength: Float64Array;
  seconds: Float64Array;
}

const graphCache = new WeakMap<City, PreparedGraph>();

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function preparedGraph(city: City): PreparedGraph {
  const cached = graphCache.get(city);
  if (cached) return cached;
  const adjacency: { to: number; edge: number }[][] = Array.from({ length: city.nodes.length }, () => []);
  for (let edge = 0; edge < city.edges.length; edge++) {
    const [a, b] = city.edges[edge];
    adjacency[a].push({ to: b, edge });
    adjacency[b].push({ to: a, edge });
  }
  const prepared = { adjacency };
  graphCache.set(city, prepared);
  return prepared;
}

export function nearestNode(city: City, at: XY): number {
  let nearest = -1;
  let nearestDistance = Infinity;
  for (let node = 0; node < city.nodes.length; node++) {
    const dx = city.nodes[node][0] - at[0];
    const dy = city.nodes[node][1] - at[1];
    const distance = dx * dx + dy * dy;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = node;
    }
  }
  return nearest;
}

function icySegmentLength(iceA: number, iceB: number, length: number): number {
  const aIcy = iceA >= SLIPPERY_MM;
  const bIcy = iceB >= SLIPPERY_MM;
  if (aIcy && bIcy) return length;
  if (!aIcy && !bIcy) return 0;
  if (iceA === iceB) return aIcy ? length : 0;
  const crossing = (SLIPPERY_MM - iceA) / (iceB - iceA);
  return iceB > iceA ? length * (1 - crossing) : length * crossing;
}

function measureEdges(city: City, field: IceField, frame: number): EdgeMeasures {
  const length = new Float64Array(city.edges.length);
  const icyLength = new Float64Array(city.edges.length);
  const seconds = new Float64Array(city.edges.length);
  const safeFrame = clamp(Math.floor(frame), 0, field.frames - 1);
  const frameBase = safeFrame * field.samples.count;

  for (let edge = 0; edge < city.edges.length; edge++) {
    const first = field.samples.first[edge];
    const end = field.samples.first[edge + 1];
    const [a, b] = city.edges[edge];
    const exactLength = Math.hypot(city.nodes[b][0] - city.nodes[a][0], city.nodes[b][1] - city.nodes[a][1]);
    let sampledLength = 0;
    let sampledIcyLength = 0;
    for (let sample = first; sample + 1 < end; sample++) {
      const dx = field.samples.x[sample + 1] - field.samples.x[sample];
      const dy = field.samples.y[sample + 1] - field.samples.y[sample];
      const segmentLength = Math.hypot(dx, dy);
      const iceA = field.ice[frameBase + sample] / 20;
      const iceB = field.ice[frameBase + sample + 1] / 20;
      sampledLength += segmentLength;
      sampledIcyLength += icySegmentLength(iceA, iceB, segmentLength);
    }
    length[edge] = exactLength;
    icyLength[edge] = sampledLength > 0 ? sampledIcyLength * (exactLength / sampledLength) : 0;
    seconds[edge] = icyLength[edge] / 0.8 + (exactLength - icyLength[edge]) / 1.3;
  }
  return { length, icyLength, seconds };
}

class BinaryHeap {
  private nodes: number[] = [];
  private priorities: number[] = [];

  get size(): number {
    return this.nodes.length;
  }

  push(node: number, priority: number): void {
    this.nodes.push(node);
    this.priorities.push(priority);
    let index = this.nodes.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.priorities[parent] <= this.priorities[index]) break;
      this.swap(index, parent);
      index = parent;
    }
  }

  pop(): { node: number; priority: number } | null {
    if (this.nodes.length === 0) return null;
    const result = { node: this.nodes[0], priority: this.priorities[0] };
    const lastNode = this.nodes.pop()!;
    const lastPriority = this.priorities.pop()!;
    if (this.nodes.length > 0) {
      this.nodes[0] = lastNode;
      this.priorities[0] = lastPriority;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.nodes.length && this.priorities[left] < this.priorities[smallest]) smallest = left;
        if (right < this.nodes.length && this.priorities[right] < this.priorities[smallest]) smallest = right;
        if (smallest === index) break;
        this.swap(index, smallest);
        index = smallest;
      }
    }
    return result;
  }

  private swap(a: number, b: number): void {
    [this.nodes[a], this.nodes[b]] = [this.nodes[b], this.nodes[a]];
    [this.priorities[a], this.priorities[b]] = [this.priorities[b], this.priorities[a]];
  }
}

function endpointIce(city: City, field: IceField, frameBase: number, edge: number, node: number): number {
  const first = field.samples.first[edge];
  const last = field.samples.first[edge + 1] - 1;
  const sample = city.edges[edge][0] === node ? first : last;
  return field.ice[frameBase + sample] / 20;
}

export function route(
  city: City,
  field: IceField,
  frame: number,
  from: number,
  to: number,
  caution: number,
): Route | null {
  if (from < 0 || from >= city.nodes.length || to < 0 || to >= city.nodes.length) return null;
  const graph = preparedGraph(city);
  const measures = measureEdges(city, field, frame);
  const distances = new Float64Array(city.nodes.length).fill(Infinity);
  const previousNode = new Int32Array(city.nodes.length).fill(-1);
  const previousEdge = new Int32Array(city.nodes.length).fill(-1);
  const heap = new BinaryHeap();
  const penalty = 12 * clamp(caution, 0, 1) ** 2;

  distances[from] = 0;
  heap.push(from, 0);
  while (heap.size > 0) {
    const current = heap.pop()!;
    if (current.priority > distances[current.node]) continue;
    if (current.node === to) break;
    for (const next of graph.adjacency[current.node]) {
      const edgeLength = measures.length[next.edge];
      const icyShare = edgeLength > 0 ? measures.icyLength[next.edge] / edgeLength : 0;
      const cost = edgeLength * (1 + penalty * icyShare);
      const distance = current.priority + cost;
      if (distance < distances[next.to]) {
        distances[next.to] = distance;
        previousNode[next.to] = current.node;
        previousEdge[next.to] = next.edge;
        heap.push(next.to, distance);
      }
    }
  }

  if (!Number.isFinite(distances[to])) return null;

  const nodes: number[] = [];
  const edges: number[] = [];
  let cursor = to;
  while (cursor !== from) {
    nodes.push(cursor);
    edges.push(previousEdge[cursor]);
    cursor = previousNode[cursor];
    if (cursor < 0) return null;
  }
  nodes.push(from);
  nodes.reverse();
  edges.reverse();

  const path: XY[] = [[city.nodes[from][0], city.nodes[from][1]]];
  const safeFrame = clamp(Math.floor(frame), 0, field.frames - 1);
  const frameBase = safeFrame * field.samples.count;
  const ice: number[] = [];
  let metres = 0;
  let icyMetres = 0;
  let seconds = 0;

  if (edges.length === 0) {
    const incident = graph.adjacency[from][0];
    ice.push(incident ? endpointIce(city, field, frameBase, incident.edge, from) : 0);
  } else {
    ice.push(endpointIce(city, field, frameBase, edges[0], nodes[0]));
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      metres += measures.length[edge];
      icyMetres += measures.icyLength[edge];
      seconds += measures.seconds[edge];
      // Walk every sample, not just the corners: ice often sits in the middle of a block.
      const first = field.samples.first[edge];
      const last = field.samples.first[edge + 1] - 1;
      const forward = city.edges[edge][0] === nodes[i];
      for (let step = 1; step <= last - first; step++) {
        const sample = forward ? first + step : last - step;
        path.push([field.samples.x[sample], field.samples.y[sample]]);
        ice.push(field.ice[frameBase + sample] / 20);
      }
    }
  }

  return { metres, icyMetres, minutes: seconds / 60, path, ice };
}
