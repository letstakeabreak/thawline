import * as THREE from "three";
import type { City, XY } from "../engine/types";

export interface SceneExtents {
  minX: number;
  maxX: number;
  minNorth: number;
  maxNorth: number;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  radius: number;
}

export interface CitySceneParts {
  group: THREE.Group;
  groundMaterial: THREE.MeshStandardMaterial;
  roadMaterial: THREE.MeshStandardMaterial;
  extents: SceneExtents;
}

function hash01(n: number): number {
  const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
}

export function computeExtents(city: City): SceneExtents {
  let minX = Infinity;
  let maxX = -Infinity;
  let minNorth = Infinity;
  let maxNorth = -Infinity;
  const include = (p: XY) => {
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minNorth = Math.min(minNorth, p[1]);
    maxNorth = Math.max(maxNorth, p[1]);
  };
  include(city.bounds[0]);
  include(city.bounds[1]);
  const pad = 14;
  minX -= pad;
  maxX += pad;
  minNorth -= pad;
  maxNorth += pad;
  const width = maxX - minX;
  const depth = maxNorth - minNorth;
  return {
    minX,
    maxX,
    minNorth,
    maxNorth,
    centerX: (minX + maxX) / 2,
    centerZ: -(minNorth + maxNorth) / 2,
    width,
    depth,
    radius: Math.hypot(width, depth) / 2,
  };
}

function cleanFootprint(points: XY[]): XY[] {
  const clean: XY[] = [];
  for (const p of points) {
    const last = clean[clean.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.03) clean.push(p);
  }
  if (clean.length > 2) {
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 0.03) clean.pop();
  }
  return clean.length >= 3 ? clean : [];
}

function pushVertex(positions: number[], colors: number[], x: number, y: number, z: number, color: THREE.Color): void {
  positions.push(x, y, z);
  colors.push(color.r, color.g, color.b);
}

function pushQuad(
  positions: number[],
  colors: number[],
  a: XY,
  b: XY,
  y0: number,
  y1: number,
  bottom: THREE.Color,
  top: THREE.Color,
): void {
  const az = -a[1];
  const bz = -b[1];
  pushVertex(positions, colors, a[0], y0, az, bottom);
  pushVertex(positions, colors, b[0], y0, bz, bottom);
  pushVertex(positions, colors, b[0], y1, bz, top);
  pushVertex(positions, colors, a[0], y0, az, bottom);
  pushVertex(positions, colors, b[0], y1, bz, top);
  pushVertex(positions, colors, a[0], y1, az, top);
}

function createBuildings(city: City, extents: SceneExtents): THREE.Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const dayColor = new THREE.Color("#F1EEE8");
  const base = new THREE.Color();
  const roof = new THREE.Color();
  const sideBottom = new THREE.Color();
  const sideTop = new THREE.Color();
  const edgeDark = new THREE.Color();

  city.buildings.forEach((building, index) => {
    const footprint = cleanFootprint(building.p);
    if (footprint.length < 3 || building.h <= 0) return;
    // The map is a cut-out block: leave out buildings that hang over its edge.
    if (footprint.some((p) => p[0] < extents.minX || p[0] > extents.maxX || p[1] < extents.minNorth || p[1] > extents.maxNorth)) return;
    const tone = 0.93 + hash01(index) * 0.07;
    base.copy(dayColor).multiplyScalar(tone);
    roof.copy(base);
    sideBottom.copy(base).multiplyScalar(0.74);
    sideTop.copy(base).multiplyScalar(0.92);
    edgeDark.copy(base).multiplyScalar(0.78);

    const contour = footprint.map((p) => new THREE.Vector2(p[0], p[1]));
    for (const triangle of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const pa = footprint[triangle[0]];
      const pb = footprint[triangle[1]];
      const pc = footprint[triangle[2]];
      const ax = pa[0];
      const az = -pa[1];
      const bx = pb[0];
      const bz = -pb[1];
      const cx = pc[0];
      const cz = -pc[1];
      const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (crossY >= 0) {
        pushVertex(positions, colors, ax, building.h, az, roof);
        pushVertex(positions, colors, bx, building.h, bz, roof);
        pushVertex(positions, colors, cx, building.h, cz, roof);
      } else {
        pushVertex(positions, colors, ax, building.h, az, roof);
        pushVertex(positions, colors, cx, building.h, cz, roof);
        pushVertex(positions, colors, bx, building.h, bz, roof);
      }
    }

    const parapet = Math.min(0.5, building.h * 0.2);
    for (let i = 0; i < footprint.length; i += 1) {
      const a = footprint[i];
      const b = footprint[(i + 1) % footprint.length];
      pushQuad(positions, colors, a, b, 0, building.h - parapet, sideBottom, sideTop);
      pushQuad(positions, colors, a, b, building.h - parapet, building.h, edgeDark, edgeDark);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function appendRibbon(
  positions: number[],
  normals: number[],
  indices: number[],
  points: XY[],
  width: number,
  y: number,
): void {
  if (points.length < 2) return;
  const start = positions.length / 3;
  const half = width / 2;
  for (let i = 0; i < points.length; i += 1) {
    const previous = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    let tx = next[0] - previous[0];
    let ty = next[1] - previous[1];
    const length = Math.hypot(tx, ty) || 1;
    tx /= length;
    ty /= length;
    const nx = -ty;
    const ny = tx;
    const p = points[i];
    positions.push(p[0] + nx * half, y, -(p[1] + ny * half));
    positions.push(p[0] - nx * half, y, -(p[1] - ny * half));
    normals.push(0, 1, 0, 0, 1, 0);
  }
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = start + i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}

function createRoads(city: City): THREE.Mesh {
  const widths: Record<string, number> = {
    primary: 16,
    secondary: 13,
    tertiary: 11,
    residential: 9,
    living_street: 9,
    primary_link: 16,
  };
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const road of city.roads) appendRibbon(positions, normals, indices, road.p, widths[road.k] ?? 9, 0.035);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  const material = new THREE.MeshStandardMaterial({
    color: "#5f6d78",
    roughness: 0.94,
    metalness: 0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

export function blockEdges(e: SceneExtents): THREE.Plane[] {
  return [
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -e.minX),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), e.maxX),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), e.maxNorth),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), -e.minNorth),
  ];
}

export function createCityScene(city: City): CitySceneParts {
  const extents = computeExtents(city);
  const group = new THREE.Group();
  const groundMaterial = new THREE.MeshStandardMaterial({ color: "#DCE6EE", roughness: 0.96, metalness: 0 });
  const ground = new THREE.Mesh(new THREE.BoxGeometry(extents.width, 14, extents.depth), groundMaterial);
  ground.position.set(extents.centerX, -7.02, extents.centerZ);
  ground.receiveShadow = true;
  group.add(ground);

  const roads = createRoads(city);
  const roadMaterial = roads.material as THREE.MeshStandardMaterial;
  roadMaterial.clippingPlanes = blockEdges(extents);
  group.add(roads);
  group.add(createBuildings(city, extents));
  return { group, groundMaterial, roadMaterial, extents };
}
