import * as THREE from "three";
import type { IceField, Samples } from "../engine/types";

export class SidewalkLayer {
  readonly mesh: THREE.Mesh;
  private readonly colorArray: Float32Array;
  private readonly colorAttribute: THREE.BufferAttribute;
  private readonly sampleCount: number;
  private readonly iceColor = new THREE.Color("#5CC8FF");
  private readonly bareColor = new THREE.Color("#F2B56B");

  constructor(samples: Samples) {
    this.sampleCount = samples.count;
    const positions = new Float32Array(samples.count * 2 * 3);
    const normals = new Float32Array(samples.count * 2 * 3);
    const colors = new Float32Array(samples.count * 2 * 3);
    const indices: number[] = [];
    const halfWidth = 1.5;

    for (let e = 0; e < samples.first.length - 1; e += 1) {
      const start = samples.first[e];
      const end = samples.first[e + 1];
      if (end - start < 2) continue;
      for (let s = start; s < end; s += 1) {
        const previous = Math.max(start, s - 1);
        const next = Math.min(end - 1, s + 1);
        let tx = samples.x[next] - samples.x[previous];
        let ty = samples.y[next] - samples.y[previous];
        const length = Math.hypot(tx, ty) || 1;
        tx /= length;
        ty /= length;
        const nx = -ty;
        const ny = tx;
        const x = samples.x[s];
        const north = samples.y[s];
        const out = s * 6;
        positions[out] = x + nx * halfWidth;
        positions[out + 1] = 0.08;
        positions[out + 2] = -(north + ny * halfWidth);
        positions[out + 3] = x - nx * halfWidth;
        positions[out + 4] = 0.08;
        positions[out + 5] = -(north - ny * halfWidth);
        normals[out] = 0;
        normals[out + 1] = 1;
        normals[out + 2] = 0;
        normals[out + 3] = 0;
        normals[out + 4] = 1;
        normals[out + 5] = 0;
        colors[out] = this.iceColor.r;
        colors[out + 1] = this.iceColor.g;
        colors[out + 2] = this.iceColor.b;
        colors[out + 3] = this.iceColor.r;
        colors[out + 4] = this.iceColor.g;
        colors[out + 5] = this.iceColor.b;
      }
      for (let s = start; s < end - 1; s += 1) {
        const a = s * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    this.colorAttribute = new THREE.BufferAttribute(colors, 3);
    this.colorArray = colors;
    geometry.setAttribute("color", this.colorAttribute);
    geometry.setIndex(indices);
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.74,
      metalness: 0,
      emissive: new THREE.Color("#183244"),
      emissiveIntensity: 0.24,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.receiveShadow = true;
  }

  update(field: IceField, frame: number): void {
    if (field.samples.count !== this.sampleCount) return;
    const clampedFrame = Math.min(Math.max(Math.round(frame), 0), field.frames - 1);
    const base = clampedFrame * field.samples.count;
    const ice = field.ice;
    const colors = this.colorArray;
    const bareR = this.bareColor.r;
    const bareG = this.bareColor.g;
    const bareB = this.bareColor.b;
    const iceR = this.iceColor.r;
    const iceG = this.iceColor.g;
    const iceB = this.iceColor.b;
    for (let s = 0; s < this.sampleCount; s += 1) {
      const mm = ice[base + s] / 20;
      const t = Math.min(1, Math.max(0, mm / 1.5));
      const r = bareR + (iceR - bareR) * t;
      const g = bareG + (iceG - bareG) * t;
      const b = bareB + (iceB - bareB) * t;
      const out = s * 6;
      colors[out] = r;
      colors[out + 1] = g;
      colors[out + 2] = b;
      colors[out + 3] = r;
      colors[out + 4] = g;
      colors[out + 5] = b;
    }
    this.colorAttribute.needsUpdate = true;
  }
}
