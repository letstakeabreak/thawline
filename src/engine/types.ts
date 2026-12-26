/** Shared contract between the engine and the scene. Change it only by agreement: both sides build against it. */

/** Metres. x = east, y = north, origin = centre of the map. */
export type XY = [number, number];

export interface City {
  origin: { lat: number; lon: number };
  bounds: [XY, XY];
  /** h = roof height in metres, p = footprint ring, not closed. */
  buildings: { h: number; p: XY[] }[];
  nodes: XY[];
  /** [node, node, kind] */
  edges: [number, number, "walk" | "crossing"][];
  roads: { k: string; n: string; p: XY[] }[];
  attribution: string;
}

/** Hourly arrays. Index 0 is `start` in local time. dni and dhi are W/m². */
export interface Weather {
  timezone: string;
  utcOffsetHours: number;
  start: string;
  tempC: number[];
  snowCm: number[];
  cloud: number[];
  dni: number[];
  dhi: number[];
  windKmh: number[];
  attribution: string;
}

export interface Sun {
  /** Radians above the horizon. */
  altitude: number;
  /** Radians clockwise from north. */
  azimuth: number;
  /** Unit vector from the ground to the sun: east, north, up. */
  dir: [number, number, number];
}

/** One sample point about every 4 m along each edge. */
export interface Samples {
  count: number;
  x: Float32Array;
  y: Float32Array;
  /** Edge index of each sample. */
  edge: Uint16Array;
  /** For edge e, samples are first[e] .. first[e + 1] - 1, ordered from node a to node b. */
  first: Uint32Array;
}

/** Result of simulating every sample over the whole weather record. */
export interface IceField {
  samples: Samples;
  /** Minutes between frames (30). Frame 0 is Weather.start. */
  stepMinutes: number;
  frames: number;
  /** Ice in mm of water equivalent, quantised: mm = value / 20. Index = frame * samples.count + sample. */
  ice: Uint8Array;
  /** 1 when the sample is in direct sun during that frame. Same index. */
  lit: Uint8Array;
}

export interface RouteStats {
  metres: number;
  /** Metres walked over samples with at least SLIPPERY_MM of ice. */
  icyMetres: number;
  /** Walking time at 1.3 m/s, slowed to 0.8 m/s on ice. */
  minutes: number;
}

export interface Route extends RouteStats {
  /** Polyline in metres. */
  path: XY[];
  /** Same length as path: ice in mm at each point. */
  ice: number[];
}

export const SLIPPERY_MM = 0.5;

/** What src/engine/index.ts exports. */
export interface Engine {
  sunAt(city: City, weather: Weather, frame: number, stepMinutes?: number): Sun;
  buildSamples(city: City, spacing?: number): Samples;
  /** Heavy. Runs in a worker in the app; onProgress gets 0..1. */
  simulate(city: City, weather: Weather, onProgress?: (p: number) => void): IceField;
  nearestNode(city: City, at: XY): number;
  /** caution 0 = shortest path. caution 1 = goes far out of the way to stay off ice. */
  route(city: City, field: IceField, frame: number, from: number, to: number, caution: number): Route | null;
}
