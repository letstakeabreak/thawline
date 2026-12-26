import "./style.css";
import { nearestNode, route, simulateInWorker, sunAt } from "./engine";
import type { City, IceField, Weather, XY } from "./engine/types";
import { ThawsideScene } from "./scene/scene";
import { Comparison } from "./ui/comparison";
import { TimeStrip } from "./ui/timeStrip";
import type { PerspectiveCamera } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

type Endpoint = number | XY;

interface ThawsideApi {
  setFrame: (frame: number) => void;
  setRoute: (a: Endpoint, b: Endpoint) => void;
  setCaution: (caution: number) => void;
  play: () => void;
  pause: () => void;
  camera: PerspectiveCamera | null;
  controls: OrbitControls | null;
  ready: boolean;
  /** For recording: hide pins and routes. */
  view: ThawsideScene | null;
}

declare global {
  interface Window {
    thawside: ThawsideApi;
  }
}

let pendingFrame: number | null = null;
let pendingRoute: [Endpoint, Endpoint] | null = null;
let pendingCaution: number | null = null;
let playImplementation: () => void = () => undefined;
let pauseImplementation: () => void = () => undefined;

window.thawside = {
  setFrame: (frame) => {
    pendingFrame = frame;
  },
  setRoute: (a, b) => {
    pendingRoute = [a, b];
  },
  setCaution: (caution) => {
    pendingCaution = caution;
  },
  play: () => playImplementation(),
  pause: () => pauseImplementation(),
  camera: null,
  controls: null,
  ready: false,
  view: null,
};

function must<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element ${id}`);
  return element as T;
}

async function loadJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return await response.json() as T;
}

function validateCity(city: City): void {
  if (!Array.isArray(city.buildings) || !Array.isArray(city.nodes) || !Array.isArray(city.edges) || !Array.isArray(city.roads)) {
    throw new Error("City data is incomplete.");
  }
}

function validateWeather(weather: Weather): void {
  const length = weather.tempC?.length ?? 0;
  if (!length || weather.snowCm.length !== length || weather.dni.length !== length || weather.dhi.length !== length) {
    throw new Error("Weather data is incomplete.");
  }
}

function frameForLocalTime(weather: Weather, localTime: string, stepMinutes: number): number {
  const start = new Date(weather.start).getTime();
  const target = new Date(localTime).getTime();
  return Math.round((target - start) / (stepMinutes * 60000));
}

function initialize(city: City, weather: Weather, field: IceField): void {
  const container = must<HTMLElement>("app");
  const comparisonElement = must<HTMLElement>("comparison");
  const timeElement = must<HTMLElement>("time-ui");
  const scene = new ThawsideScene(container, city, field);
  const comparison = new Comparison(comparisonElement, (value) => setCaution(value));
  const strip = new TimeStrip({
    strip: must<HTMLElement>("strip"),
    canvas: must<HTMLCanvasElement>("strip-canvas"),
    cursor: must<HTMLElement>("strip-cursor"),
    playButton: must<HTMLButtonElement>("play"),
    dateElement: must<HTMLElement>("clock-date"),
    timeElement: must<HTMLTimeElement>("clock-time"),
    weather,
    frames: field.frames,
    stepMinutes: field.stepMinutes,
    altitudeAt: (frame) => sunAt(city, weather, frame, field.stepMinutes).altitude,
    onFrame: (frame) => setFrame(frame),
    onTogglePlay: () => {
      if (playing) pause();
      else play();
    },
  });

  let a = nearestNode(city, [-381.9, 269.3]);
  let b = nearestNode(city, [456.3, 174.9]);
  let caution = 0.5;
  let frame = Math.min(Math.max(frameForLocalTime(weather, "2026-02-24T14:00", field.stepMinutes), 0), field.frames - 1);
  let playing = false;
  let selecting: "a" | "b" = "a";
  let time = frame;
  let started = false;
  let stopAt = field.frames - 1;
  let lastTick = performance.now();

  if (pendingRoute) {
    const resolvedA = resolveEndpoint(pendingRoute[0]);
    const resolvedB = resolveEndpoint(pendingRoute[1]);
    if (resolvedA !== null && resolvedB !== null) {
      a = resolvedA;
      b = resolvedB;
    }
  }
  if (pendingCaution !== null) caution = Math.min(Math.max(pendingCaution, 0), 1);
  if (pendingFrame !== null) frame = Math.min(Math.max(Math.round(pendingFrame), 0), field.frames - 1);

  function resolveEndpoint(endpoint: Endpoint): number | null {
    if (Array.isArray(endpoint)) return nearestNode(city, endpoint);
    if (Number.isInteger(endpoint) && endpoint >= 0 && endpoint < city.nodes.length) return endpoint;
    return null;
  }

  function updatePins(): void {
    scene.setEndpoints(city.nodes[a], city.nodes[b]);
  }

  function updateRoutes(): void {
    const shortest = route(city, field, frame, a, b, 0);
    const thawside = route(city, field, frame, a, b, caution);
    scene.setRoutes(shortest, thawside);
    comparison.update(shortest, thawside);
  }

  function setFrame(nextFrame: number): void {
    const at = Math.min(Math.max(nextFrame, 0), field.frames - 1);
    const changed = Math.round(at) !== frame || !started;
    started = true;
    time = at;
    frame = Math.round(at);
    // Shadows move continuously. Ice and routes change once per simulated half hour.
    scene.setFrame(field, frame, sunAt(city, weather, at, field.stepMinutes));
    if (changed) updateRoutes();
    strip.setFrame(at);
  }

  function setRoute(nextA: Endpoint, nextB: Endpoint): void {
    const resolvedA = resolveEndpoint(nextA);
    const resolvedB = resolveEndpoint(nextB);
    if (resolvedA === null || resolvedB === null) return;
    a = resolvedA;
    b = resolvedB;
    updatePins();
    updateRoutes();
  }

  function setCaution(value: number): void {
    caution = Math.min(Math.max(value, 0), 1);
    comparison.setCaution(caution);
    updateRoutes();
  }

  function play(): void {
    if (frame >= field.frames - 1) setFrame(0);
    playing = true;
    strip.setPlaying(true);
  }

  function pause(): void {
    playing = false;
    stopAt = field.frames - 1;
    strip.setPlaying(false);
  }

  function tick(now: number): void {
    const elapsed = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;
    if (playing) {
      setFrame(Math.min(time + elapsed * 2.4, stopAt));
      if (time >= stopAt) pause();
    }
    requestAnimationFrame(tick);
  }

  window.thawside.setFrame = setFrame;
  window.thawside.setRoute = setRoute;
  window.thawside.setCaution = setCaution;
  window.thawside.play = play;
  window.thawside.pause = pause;
  window.thawside.camera = scene.camera;
  window.thawside.controls = scene.controls;
  window.thawside.view = scene;
  window.thawside.ready = true;
  playImplementation = play;
  pauseImplementation = pause;

  scene.setPickHandler((at) => {
    const node = nearestNode(city, at);
    if (selecting === "a") {
      a = node;
      selecting = "b";
    } else {
      b = node;
      selecting = "a";
    }
    updatePins();
    updateRoutes();
  });

  window.addEventListener("keydown", (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    if (event.code === "Space") {
      event.preventDefault();
      if (playing) pause();
      else play();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setFrame(frame - 2);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setFrame(frame + 2);
    }
  });

  comparison.setCaution(caution);
  updatePins();
  setFrame(frame);
  comparisonElement.hidden = false;
  timeElement.hidden = false;
  requestAnimationFrame(tick);

  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.setTimeout(() => {
      // Opening shot: the first clear morning after the storm, dawn to mid afternoon.
      if (playing || pendingFrame !== null) return;
      stopAt = frame;
      setFrame(frame - 16);
      playing = true;
      strip.setPlaying(true);
    }, 500);
  }
}

async function boot(): Promise<void> {
  const status = must<HTMLElement>("status");
  const message = must<HTMLElement>("status-message");
  const retry = must<HTMLButtonElement>("retry");
  status.hidden = false;
  retry.hidden = true;
  message.textContent = "Replaying the storm... 0%";
  try {
    const [city, weather] = await Promise.all([
      loadJson<City>("/data/city.json"),
      loadJson<Weather>("/data/weather.json"),
    ]);
    validateCity(city);
    validateWeather(weather);
    const field = await simulateInWorker(city, weather, (progress) => {
      message.textContent = `Replaying the storm... ${Math.round(progress * 100)}%`;
    });
    initialize(city, weather, field);
    status.hidden = true;
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : "The storm replay failed.";
    retry.hidden = false;
  }
}

must<HTMLButtonElement>("retry").addEventListener("click", () => void boot());
void boot();

export {};
