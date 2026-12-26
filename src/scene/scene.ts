import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { City, IceField, Route, Sun, XY } from "../engine/types";
import { createCityScene, type SceneExtents } from "./cityGeometry";
import { EndpointPins, RoutesLayer } from "./routes";
import { SidewalkLayer } from "./sidewalks";

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class ThawlineScene {
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly clock = new THREE.Clock();
  private readonly sidewalks: SidewalkLayer;
  private readonly routes = new RoutesLayer();
  private readonly pins = new EndpointPins();
  private readonly sunLight = new THREE.DirectionalLight("#ffffff", 0);
  private readonly hemisphere = new THREE.HemisphereLight("#bcd7ee", "#1b2630", 0.5);
  private readonly extents: SceneExtents;
  private readonly groundMaterial: THREE.MeshStandardMaterial;
  private readonly roadMaterial: THREE.MeshStandardMaterial;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();
  private elapsed = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private onPick: ((at: XY) => void) | null = null;

  private readonly nightSky = new THREE.Color("#07101F");
  private readonly dawnSky = new THREE.Color("#D8959D");
  private readonly noonSky = new THREE.Color("#B9D6EE");
  private readonly eveningSky = new THREE.Color("#E99A5C");
  private readonly nightGround = new THREE.Color("#0B1118");
  private readonly daySnow = new THREE.Color("#DCE6EE");
  private readonly sunWarm = new THREE.Color("#FFB08A");
  private readonly sunWhite = new THREE.Color("#FFFFFF");
  private readonly scratchA = new THREE.Color();
  private readonly scratchB = new THREE.Color();

  constructor(container: HTMLElement, city: City, field: IceField) {
    const parts = createCityScene(city);
    this.extents = parts.extents;
    this.groundMaterial = parts.groundMaterial;
    this.roadMaterial = parts.roadMaterial;
    this.scene.add(parts.group);

    this.sidewalks = new SidewalkLayer(field.samples);
    this.scene.add(this.sidewalks.mesh);
    this.scene.add(this.routes.group);
    this.scene.add(this.pins.group);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 5000);
    const aspect = Math.max(0.5, (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight));
    const verticalFit = (this.extents.depth / 2) / Math.tan((this.camera.fov * Math.PI) / 360);
    const horizontalFit = (this.extents.width / 2) / (Math.tan((this.camera.fov * Math.PI) / 360) * aspect);
    const distance = Math.max(verticalFit, horizontalFit) * 1.12;
    const direction = new THREE.Vector3(-0.56, 0.58, 0.72).normalize();
    this.camera.position.set(
      this.extents.centerX + direction.x * distance,
      direction.y * distance,
      this.extents.centerZ + direction.z * distance,
    );

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(this.extents.centerX, 0, this.extents.centerZ);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minPolarAngle = 0.16;
    this.controls.maxPolarAngle = 1.42;
    this.controls.minDistance = 55;
    this.controls.maxDistance = distance * 2.2;
    this.controls.screenSpacePanning = false;
    this.controls.update();

    this.scene.fog = new THREE.Fog("#07101F", distance * 0.72, distance * 2.4);
    this.scene.background = new THREE.Color("#07101F");
    this.scene.add(this.hemisphere);

    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(4096, 4096);
    const shadowExtent = this.extents.radius * 1.08;
    this.sunLight.shadow.camera.left = -shadowExtent;
    this.sunLight.shadow.camera.right = shadowExtent;
    this.sunLight.shadow.camera.top = shadowExtent;
    this.sunLight.shadow.camera.bottom = -shadowExtent;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 2400;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.55;
    this.sunLight.target.position.set(this.extents.centerX, 0, this.extents.centerZ);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.resize();
    window.addEventListener("resize", this.resize);
    this.renderer.domElement.addEventListener("pointerdown", this.pointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.pointerUp);
    this.renderer.setAnimationLoop(this.render);
  }

  setFrame(field: IceField, frame: number, sun: Sun): void {
    this.sidewalks.update(field, frame);
    this.updateSun(sun);
  }

  setRoutes(shortest: Route | null, thawline: Route | null): void {
    this.routes.setRoutes(shortest, thawline);
  }

  setEndpoints(a: XY | null, b: XY | null): void {
    this.pins.setEndpoints(a, b);
  }

  setPickHandler(callback: (at: XY) => void): void {
    this.onPick = callback;
  }

  private readonly resize = (): void => {
    const canvas = this.renderer.domElement;
    const width = canvas.parentElement?.clientWidth || window.innerWidth;
    const height = canvas.parentElement?.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  };

  private readonly pointerDown = (event: PointerEvent): void => {
    this.pointerDownX = event.clientX;
    this.pointerDownY = event.clientY;
  };

  private readonly pointerUp = (event: PointerEvent): void => {
    if (!this.onPick) return;
    if (Math.hypot(event.clientX - this.pointerDownX, event.clientY - this.pointerDownY) > 6) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this.hit)) {
      this.onPick([this.hit.x, -this.hit.z]);
    }
  };

  private updateSun(sun: Sun): void {
    const altitudeDegrees = sun.altitude / (Math.PI / 180);
    const day = smoothstep(-2, 11, altitudeDegrees);
    const horizon = altitudeDegrees > -1 ? Math.max(0, 1 - Math.abs(altitudeDegrees - 4) / 8) : 0;
    const warm = sun.azimuth < Math.PI ? this.dawnSky : this.eveningSky;

    this.scratchA.copy(this.nightSky).lerp(this.noonSky, day);
    this.scratchA.lerp(warm, horizon * 0.48);
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(this.scratchA);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(this.scratchA).lerp(this.daySnow, day * 0.16);
      this.scene.fog.near = 620 + day * 260;
      this.scene.fog.far = 1450 + day * 850;
    }

    this.groundMaterial.color.copy(this.nightGround).lerp(this.daySnow, day);
    this.roadMaterial.color.copy(this.groundMaterial.color).multiplyScalar(0.58);
    this.hemisphere.intensity = 0.28 + day * 0.58;
    this.hemisphere.color.copy(this.scratchA);
    this.hemisphere.groundColor.copy(this.groundMaterial.color).multiplyScalar(0.65);

    const sunlight = smoothstep(0, 15, altitudeDegrees);
    this.sunLight.intensity = sunlight * 2.35;
    this.scratchB.copy(this.sunWarm).lerp(this.sunWhite, smoothstep(4, 18, altitudeDegrees));
    this.sunLight.color.copy(this.scratchB);
    const distance = 820;
    const east = sun.dir[0];
    const north = sun.dir[1];
    const up = Math.max(0.045, sun.dir[2]);
    this.sunLight.position.set(
      this.extents.centerX + east * distance,
      up * distance,
      this.extents.centerZ - north * distance,
    );
  }

  private readonly render = (): void => {
    const dt = this.clock.getDelta();
    this.elapsed += dt;
    this.controls.update();
    this.routes.animate(this.elapsed);
    this.renderer.render(this.scene, this.camera);
  };
}
