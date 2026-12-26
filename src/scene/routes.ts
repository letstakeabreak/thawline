import * as THREE from "three";
import type { Route, XY } from "../engine/types";
import { SLIPPERY_MM } from "../engine/types";

const MAX_POINTS = 2048;

class RouteRibbon {
  readonly group = new THREE.Group();
  private readonly geometry: THREE.BufferGeometry;
  private readonly casingGeometry = new THREE.BufferGeometry();
  private readonly casingAttribute = new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 6), 3);
  private readonly positions: Float32Array;
  private readonly along: Float32Array;
  private readonly iceAttribute: Float32Array;
  private readonly positionAttribute: THREE.BufferAttribute;
  private readonly alongAttribute: THREE.BufferAttribute;
  private readonly iceValuesAttribute: THREE.BufferAttribute;
  private readonly cumulative = new Float32Array(MAX_POINTS);
  private readonly points = new Float32Array(MAX_POINTS * 2);
  private readonly walker: THREE.Mesh;
  private readonly width: number;
  private readonly height: number;
  private pointCount = 0;
  private totalLength = 0;

  constructor(color: string, width: number, height: number, order: number) {
    this.width = width;
    this.height = height;
    this.positions = new Float32Array(MAX_POINTS * 2 * 3);
    this.along = new Float32Array(MAX_POINTS * 2);
    this.iceAttribute = new Float32Array(MAX_POINTS * 2);
    const indices: number[] = [];
    for (let i = 0; i < MAX_POINTS - 1; i += 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geometry = new THREE.BufferGeometry();
    this.positionAttribute = new THREE.BufferAttribute(this.positions, 3);
    this.alongAttribute = new THREE.BufferAttribute(this.along, 1);
    this.iceValuesAttribute = new THREE.BufferAttribute(this.iceAttribute, 1);
    this.positionAttribute.setUsage(THREE.DynamicDrawUsage);
    this.alongAttribute.setUsage(THREE.DynamicDrawUsage);
    this.iceValuesAttribute.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("position", this.positionAttribute);
    this.geometry.setAttribute("along", this.alongAttribute);
    this.geometry.setAttribute("ice", this.iceValuesAttribute);
    this.geometry.setIndex(indices);
    this.geometry.setDrawRange(0, 0);
    this.casingAttribute.setUsage(THREE.DynamicDrawUsage);
    this.casingGeometry.setAttribute("position", this.casingAttribute);
    this.casingGeometry.setIndex(indices);
    this.casingGeometry.setDrawRange(0, 0);

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uSlippery: { value: SLIPPERY_MM },
      },
      vertexShader: `
        attribute float along;
        attribute float ice;
        varying float vAlong;
        varying float vIce;
        void main() {
          vAlong = along;
          vIce = ice;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uSlippery;
        varying float vAlong;
        varying float vIce;
        void main() {
          if (vIce >= uSlippery && mod(vAlong, 17.0) > 10.0) discard;
          gl_FragColor = vec4(uColor, 1.0);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.geometry, material);
    mesh.renderOrder = order + 1;
    const casing = new THREE.Mesh(this.casingGeometry, new THREE.MeshBasicMaterial({ color: "#FFFFFF", transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
    casing.renderOrder = order;
    casing.frustumCulled = false;
    mesh.frustumCulled = false;
    this.group.add(casing);
    this.group.add(mesh);

    this.walker = new THREE.Mesh(
      new THREE.SphereGeometry(8, 20, 14),
      new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }),
    );
    this.walker.visible = false;
    this.walker.renderOrder = 8;
    this.group.add(this.walker);
  }

  setRoute(route: Route | null): void {
    if (!route || route.path.length < 2) {
      this.pointCount = 0;
      this.totalLength = 0;
      this.geometry.setDrawRange(0, 0);
      this.casingGeometry.setDrawRange(0, 0);
      this.walker.visible = false;
      return;
    }
    const count = Math.min(route.path.length, MAX_POINTS);
    this.pointCount = count;
    let length = 0;
    for (let i = 0; i < count; i += 1) {
      const p = route.path[i];
      this.points[i * 2] = p[0];
      this.points[i * 2 + 1] = p[1];
      if (i > 0) {
        length += Math.hypot(p[0] - route.path[i - 1][0], p[1] - route.path[i - 1][1]);
      }
      this.cumulative[i] = length;
    }
    this.totalLength = length;
    const half = this.width / 2;
    for (let i = 0; i < count; i += 1) {
      const previous = Math.max(0, i - 1) * 2;
      const next = Math.min(count - 1, i + 1) * 2;
      let tx = this.points[next] - this.points[previous];
      let ty = this.points[next + 1] - this.points[previous + 1];
      const tangentLength = Math.hypot(tx, ty) || 1;
      tx /= tangentLength;
      ty /= tangentLength;
      const nx = -ty;
      const ny = tx;
      const x = this.points[i * 2];
      const north = this.points[i * 2 + 1];
      const out = i * 6;
      this.positions[out] = x + nx * half;
      this.positions[out + 1] = this.height;
      this.positions[out + 2] = -(north + ny * half);
      this.positions[out + 3] = x - nx * half;
      this.positions[out + 4] = this.height;
      this.positions[out + 5] = -(north - ny * half);
      const edge = half + 2.2;
      this.casingAttribute.setXYZ(i * 2, x + nx * edge, this.height, -(north + ny * edge));
      this.casingAttribute.setXYZ(i * 2 + 1, x - nx * edge, this.height, -(north - ny * edge));
      const attributeIndex = i * 2;
      const ice = route.ice[i] ?? 0;
      this.along[attributeIndex] = this.cumulative[i];
      this.along[attributeIndex + 1] = this.cumulative[i];
      this.iceAttribute[attributeIndex] = ice;
      this.iceAttribute[attributeIndex + 1] = ice;
    }
    this.positionAttribute.needsUpdate = true;
    this.alongAttribute.needsUpdate = true;
    this.iceValuesAttribute.needsUpdate = true;
    this.geometry.setDrawRange(0, (count - 1) * 6);
    this.casingAttribute.needsUpdate = true;
    this.casingGeometry.setDrawRange(0, (count - 1) * 6);
    this.walker.visible = true;
  }

  animateWalker(elapsedSeconds: number): void {
    if (this.pointCount < 2 || this.totalLength <= 0) return;
    const target = (elapsedSeconds * 60) % this.totalLength;
    let i = 1;
    while (i < this.pointCount - 1 && this.cumulative[i] < target) i += 1;
    const before = this.cumulative[i - 1];
    const after = this.cumulative[i];
    const t = after > before ? (target - before) / (after - before) : 0;
    const a = (i - 1) * 2;
    const b = i * 2;
    const x = this.points[a] + (this.points[b] - this.points[a]) * t;
    const north = this.points[a + 1] + (this.points[b + 1] - this.points[a + 1]) * t;
    this.walker.position.set(x, this.height + 6, -north);
  }
}

export class RoutesLayer {
  readonly group = new THREE.Group();
  readonly shortest = new RouteRibbon("#E3203C", 7, 0.3, 3);
  readonly thawside = new RouteRibbon("#0A8F5B", 9, 0.4, 5);

  constructor() {
    this.group.add(this.shortest.group);
    this.group.add(this.thawside.group);
  }

  setRoutes(shortest: Route | null, thawside: Route | null): void {
    this.shortest.setRoute(shortest);
    this.thawside.setRoute(thawside);
  }

  animate(elapsedSeconds: number): void {
    this.shortest.animateWalker(elapsedSeconds);
    this.thawside.animateWalker(elapsedSeconds);
  }
}

function pinTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 160;
  const context = canvas.getContext("2d");
  if (context) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#F4F7FA";
    context.strokeStyle = "#0B1118";
    context.lineWidth = 5;
    context.beginPath();
    context.arc(64, 54, 40, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.beginPath();
    context.moveTo(39, 82);
    context.lineTo(89, 82);
    context.lineTo(64, 125);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = "#0B1118";
    context.font = "700 48px Inter, Arial, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(label, 64, 55);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class EndpointPins {
  readonly group = new THREE.Group();
  private readonly a = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTexture("A"), transparent: true, depthTest: false }));
  private readonly b = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTexture("B"), transparent: true, depthTest: false }));

  constructor() {
    for (const sprite of [this.a, this.b]) {
      sprite.scale.set(64, 80, 1);
      sprite.center.set(0.5, 0.12);
      sprite.renderOrder = 10;
      this.group.add(sprite);
    }
  }

  setEndpoints(a: XY | null, b: XY | null): void {
    this.a.visible = a !== null;
    this.b.visible = b !== null;
    if (a) this.a.position.set(a[0], 1, -a[1]);
    if (b) this.b.position.set(b[0], 1, -b[1]);
  }
}
