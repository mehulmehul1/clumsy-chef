import * as THREE from 'three';
import { KitchenSetBuilder } from './KitchenSetBuilder';
import { FoodMeshFactory } from './FoodMeshFactory';
import { RatChefRig } from './RatChefRig';
import { LilliputThief } from './LilliputThief';
import { Vfx3DManager } from './Vfx3D';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  TOON_PALETTE,
  toWorldX,
  toWorldY,
  toWorldZ,
  type KitchenVisualState,
  type RenderExtinguisherPayload,
  type RenderHandPayload,
  type RenderItemPayload,
  type RenderPlatePayload,
  type RenderRatPayload,
  type RenderSauceBottlePayload,
} from './Render3DTypes';

export class SceneManager3D {
  public readonly canvas: HTMLCanvasElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  // Lighting rig
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly grillLight: THREE.PointLight;
  private readonly fireLight: THREE.PointLight;
  private readonly ambientRimLight: THREE.DirectionalLight;

  // Scene sub-systems
  public readonly kitchenSet: KitchenSetBuilder;
  public readonly foodFactory: FoodMeshFactory;
  public readonly ratChefRig: RatChefRig;
  public readonly lilliputThief: LilliputThief;
  public readonly vfx: Vfx3DManager;

  private isDisposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    // Renderer setup with clean colors & soft shadows
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.0));
    this.renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1B100C');

    // Camera setup: 72-degree pitch looking slightly forward across counter
    const aspect = LOGICAL_WIDTH / LOGICAL_HEIGHT;
    this.camera = new THREE.PerspectiveCamera(30, aspect, 0.2, 80);
    this.camera.position.set(0, 15.2, 5.8);
    this.camera.lookAt(0, 0, 0.4);

    // Key Bistro Sunlight (warm golden-hour overhead key)
    this.sunLight = new THREE.DirectionalLight(new THREE.Color(TOON_PALETTE.sunColor), 1.6);
    this.sunLight.position.set(3.5, 14, -3.8);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 28;
    this.sunLight.shadow.camera.left = -11;
    this.sunLight.shadow.camera.right = 11;
    this.sunLight.shadow.camera.top = 7;
    this.sunLight.shadow.camera.bottom = -7;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.radius = 2.4;
    this.scene.add(this.sunLight);

    // Warm peach sky & rich terracotta bounce fill
    this.hemiLight = new THREE.HemisphereLight(
      new THREE.Color(TOON_PALETTE.skyAmbient),
      new THREE.Color(TOON_PALETTE.groundAmbient),
      0.85
    );
    this.scene.add(this.hemiLight);

    // Subtle counter-facing rim light from front-low
    this.ambientRimLight = new THREE.DirectionalLight(new THREE.Color(TOON_PALETTE.rimHighlight), 0.45);
    this.ambientRimLight.position.set(-4, 6, 8);
    this.scene.add(this.ambientRimLight);

    // Sizzling Grill Heat Point Light
    this.grillLight = new THREE.PointLight(new THREE.Color(TOON_PALETTE.grillGlow), 0, 8, 1.8);
    this.grillLight.position.set(toWorldX(757), 0.6, toWorldZ(332));
    this.scene.add(this.grillLight);

    // Grease Fire Emergency Point Light
    this.fireLight = new THREE.PointLight(new THREE.Color('#FF1C00'), 0, 12, 1.5);
    this.fireLight.position.set(toWorldX(757), 1.2, toWorldZ(332));
    this.scene.add(this.fireLight);

    // Kitchen Environment & Stations
    this.kitchenSet = new KitchenSetBuilder();
    this.scene.add(this.kitchenSet.group);

    // Food Items & Ingredients
    this.foodFactory = new FoodMeshFactory();
    this.scene.add(this.foodFactory.group);

    // Rat Chef Rig & IK Arms
    this.ratChefRig = new RatChefRig();
    this.scene.add(this.ratChefRig.group);

    // Lilliputian Thief Hazard
    this.lilliputThief = new LilliputThief();
    this.scene.add(this.lilliputThief.group);

    // 3D VFX Particle Systems (Foam, Grease, Steam, Starbursts, Confetti)
    this.vfx = new Vfx3DManager();
    this.scene.add(this.vfx.group);
  }

  public handleResize(viewportW: number, viewportH: number): void {
    if (this.isDisposed) return;
    const targetAspect = LOGICAL_WIDTH / LOGICAL_HEIGHT;
    const viewportAspect = viewportW / Math.max(1, viewportH);

    let cssW: number;
    let cssH: number;
    if (viewportAspect > targetAspect) {
      cssH = viewportH;
      cssW = Math.round(viewportH * targetAspect);
    } else {
      cssW = viewportW;
      cssH = Math.round(viewportW / targetAspect);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
    this.renderer.setSize(Math.round(cssW * dpr), Math.round(cssH * dpr), false);
    this.camera.aspect = targetAspect;
    this.camera.updateProjectionMatrix();
  }

  public updateLights(dt: number, state: KitchenVisualState): void {
    // 1. Grill glow pulsing
    if (this.grillLight) {
      const targetIntensity = (state.fireLevel > 0 ? 0.8 : 0.45) + Math.sin(performance.now() * 0.009) * 0.12;
      this.grillLight.intensity = THREE.MathUtils.lerp(this.grillLight.intensity, targetIntensity, dt * 8);
    }

    // 2. Grease fire emergency flicker
    if (this.fireLight) {
      if (state.fireLevel > 0) {
        const flicker = Math.sin(performance.now() * 0.025) * 0.6 + Math.cos(performance.now() * 0.041) * 0.4;
        this.fireLight.intensity = state.fireLevel * (2.8 + flicker);
      } else {
        this.fireLight.intensity = THREE.MathUtils.lerp(this.fireLight.intensity, 0, dt * 10);
      }
    }

    // 3. Environmental mood shifts (High-Five Zen vs Fever mode)
    if (state.zenTimer > 0) {
      this.hemiLight.color.lerp(new THREE.Color('#D8F3DC'), dt * 4); // Cool emerald zen wash
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(this.renderer.toneMappingExposure, 1.22, dt * 4);
    } else if (state.feverActive) {
      this.hemiLight.color.lerp(new THREE.Color('#FFF3B0'), dt * 4); // Golden fever glow
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(this.renderer.toneMappingExposure, 1.18, dt * 4);
    } else {
      this.hemiLight.color.lerp(new THREE.Color(TOON_PALETTE.skyAmbient), dt * 4);
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(this.renderer.toneMappingExposure, 1.08, dt * 4);
    }
  }

  public updateScene(
    dt: number,
    state: KitchenVisualState,
    items: RenderItemPayload[],
    plates: RenderPlatePayload[],
    hands: [RenderHandPayload, RenderHandPayload],
    bottles: RenderSauceBottlePayload[],
    extinguisher: RenderExtinguisherPayload,
    rat: RenderRatPayload
  ): void {
    if (this.isDisposed) return;

    this.updateLights(dt, state);

    // Delegate updates to connected sub-systems
    this.kitchenSet?.update?.(dt, state);
    this.ratChefRig?.update?.(dt, state, hands, items);
    this.foodFactory?.update?.(dt, state, items, plates, bottles, extinguisher);
    this.lilliputThief?.update?.(dt, rat);
    this.vfx?.update?.(dt, state);
  }

  public render(): void {
    if (this.isDisposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  public destroy(): void {
    this.isDisposed = true;
    this.kitchenSet?.destroy?.();
    this.foodFactory?.destroy?.();
    this.ratChefRig?.destroy?.();
    this.lilliputThief?.destroy?.();
    this.vfx?.destroy?.();

    this.renderer.dispose();
  }
}
