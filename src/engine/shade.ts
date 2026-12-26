import type { City, Sun, XY } from "./types";

export interface HeightGrid {
  minX: number;
  minY: number;
  width: number;
  height: number;
  heights: Float32Array;
  maxHeight: number;
}

const PADDING = 1;

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function rasterizeBuildings(city: City): HeightGrid {
  const [[west, south], [east, north]] = city.bounds;
  const minX = Math.min(west, east) - PADDING;
  const minY = Math.min(south, north) - PADDING;
  const width = Math.ceil(Math.abs(east - west) + 2 * PADDING);
  const height = Math.ceil(Math.abs(north - south) + 2 * PADDING);
  const heights = new Float32Array(width * height);
  let maxHeight = 0;

  for (const building of city.buildings) {
    if (building.p.length < 3 || building.h <= 0) continue;
    maxHeight = Math.max(maxHeight, building.h);
    const ys = building.p.map((p) => p[1]);
    const rowStart = clamp(Math.floor(Math.min(...ys) - minY), 0, height - 1);
    const rowEnd = clamp(Math.ceil(Math.max(...ys) - minY), 0, height - 1);

    for (let row = rowStart; row <= rowEnd; row++) {
      const y = minY + row + 0.5;
      const crossings: number[] = [];
      for (let i = 0; i < building.p.length; i++) {
        const a = building.p[i];
        const b = building.p[(i + 1) % building.p.length];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
          crossings.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const left = clamp(Math.ceil(crossings[i] - minX - 0.5), 0, width - 1);
        const right = clamp(Math.floor(crossings[i + 1] - minX - 0.5), 0, width - 1);
        for (let col = left; col <= right; col++) {
          const index = row * width + col;
          if (building.h > heights[index]) heights[index] = building.h;
        }
      }
    }
  }

  return { minX, minY, width, height, heights, maxHeight };
}

export function freeStart(grid: HeightGrid, x: number, y: number): XY {
  const col = clamp(Math.floor(x - grid.minX), 0, grid.width - 1);
  const row = clamp(Math.floor(y - grid.minY), 0, grid.height - 1);
  if (grid.heights[row * grid.width + col] === 0) return [x, y];

  let bestCol = col;
  let bestRow = row;
  let bestDistance = Infinity;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (dx === 0 && dy === 0 || dx * dx + dy * dy > 9) continue;
      const candidateCol = col + dx;
      const candidateRow = row + dy;
      if (candidateCol < 0 || candidateCol >= grid.width || candidateRow < 0 || candidateRow >= grid.height) continue;
      if (grid.heights[candidateRow * grid.width + candidateCol] !== 0) continue;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestCol = candidateCol;
        bestRow = candidateRow;
      }
    }
  }
  return [grid.minX + bestCol + 0.5, grid.minY + bestRow + 0.5];
}

export function rayLit(
  grid: HeightGrid,
  startX: number,
  startY: number,
  sunX: number,
  sunY: number,
  tanAltitude: number,
): boolean {
  let distance = 0;
  let heightAboveGround = 0;
  while (heightAboveGround <= grid.maxHeight) {
    const step = distance < 10 ? 1 : Math.min(3, 1 + distance * 0.02);
    distance += step;
    heightAboveGround = distance * tanAltitude;
    const x = startX + sunX * distance;
    const y = startY + sunY * distance;
    const col = Math.floor(x - grid.minX);
    const row = Math.floor(y - grid.minY);
    if (col < 0 || col >= grid.width || row < 0 || row >= grid.height) return true;
    if (grid.heights[row * grid.width + col] > heightAboveGround) return false;
  }
  return true;
}

export function isLit(grid: HeightGrid, x: number, y: number, sun: Sun): boolean {
  if (sun.altitude <= 0) return false;
  const [startX, startY] = freeStart(grid, x, y);
  const horizontal = Math.max(1e-9, Math.cos(sun.altitude));
  return rayLit(
    grid,
    startX,
    startY,
    sun.dir[0] / horizontal,
    sun.dir[1] / horizontal,
    Math.tan(sun.altitude),
  );
}

export function skyViewFraction(grid: HeightGrid, x: number, y: number): number {
  const [startX, startY] = freeStart(grid, x, y);
  return skyViewFractionFrom(grid, startX, startY);
}

export function skyViewFractionFrom(grid: HeightGrid, startX: number, startY: number): number {
  let visible = 0;
  for (let spoke = 0; spoke < 16; spoke++) {
    const azimuth = (spoke / 16) * Math.PI * 2;
    const dx = Math.sin(azimuth);
    const dy = Math.cos(azimuth);
    let horizonAngle = 0;
    for (let distance = 1; distance <= 60; distance++) {
      const px = startX + dx * distance;
      const py = startY + dy * distance;
      const col = Math.floor(px - grid.minX);
      const row = Math.floor(py - grid.minY);
      if (col < 0 || col >= grid.width || row < 0 || row >= grid.height) break;
      const roof = grid.heights[row * grid.width + col];
      if (roof > 0) horizonAngle = Math.max(horizonAngle, Math.atan2(roof, distance));
    }
    const openness = Math.cos(horizonAngle);
    visible += openness * openness;
  }
  return visible / 16;
}
