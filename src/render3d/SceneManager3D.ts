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
  public readonly camera: THREE.OrthographicCamera;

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

  // Unified single-canvas 2D HUD orthographic overlay pass
  private readonly hudScene: THREE.Scene;
  private readonly hudCamera: THREE.OrthographicCamera;
  private readonly hudCanvas: HTMLCanvasElement;
  public readonly hudCtx: CanvasRenderingContext2D;
  private readonly hudTexture: THREE.CanvasTexture;
  private readonly hudQuad: THREE.Mesh;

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

    // 1:1 Axonometric Orthographic Camera: zero screen cutoff, crystal-sharp 1920x1080 kitchen framing
    const aspect = LOGICAL_WIDTH / LOGICAL_HEIGHT;
    const frustumWidth = 20.4;
    const frustumHeight = frustumWidth / aspect;
    const halfW = frustumWidth * 0.5;
    const halfH = frustumHeight * 0.5;
    this.camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 100);
    this.camera.position.set(0, 14.0, 7.6);
    this.camera.lookAt(0, 0, 0.2);

    // Initialize unified single-canvas 2D HUD overlay
    this.hudCanvas = document.createElement('canvas');
    this.hudCanvas.width = LOGICAL_WIDTH;
    this.hudCanvas.height = LOGICAL_HEIGHT;
    const hudContext = this.hudCanvas.getContext('2d');
    if (!hudContext) {
      throw new Error('Failed to create 2D context for HUD canvas overlay');
    }
    this.hudCtx = hudContext;

    this.hudTexture = new THREE.CanvasTexture(this.hudCanvas);
    this.hudTexture.minFilter = THREE.LinearFilter;
    this.hudTexture.magFilter = THREE.LinearFilter;
    this.hudTexture.generateMipmaps = false;

    this.hudScene = new THREE.Scene();
    // Top = LOGICAL_HEIGHT (1080), Bottom = 0 correctly maps top vertices (Y=1080, V=1) to top of screen (NDC +1)
    this.hudCamera = new THREE.OrthographicCamera(0, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0, -10, 10);
    this.hudCamera.position.z = 5;

    const hudGeo = new THREE.PlaneGeometry(LOGICAL_WIDTH, LOGICAL_HEIGHT);
    const hudMat = new THREE.MeshBasicMaterial({
      map: this.hudTexture,
      transparent: true,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    });
    this.hudQuad = new THREE.Mesh(hudGeo, hudMat);
    this.hudQuad.position.set(LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5, 0);
    this.hudQuad.scale.set(1, 1, 1); // Right-side up!
    this.hudScene.add(this.hudQuad);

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
    const frustumWidth = 20.4;
    const frustumHeight = frustumWidth / targetAspect;
    this.camera.left = -frustumWidth * 0.5;
    this.camera.right = frustumWidth * 0.5;
    this.camera.top = frustumHeight * 0.5;
    this.camera.bottom = -frustumHeight * 0.5;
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

  /**
   * Returns clean 2D context for drawing HUD, tickets, timer, career map onto the 3D scene.
   */
  public getHudContext(): CanvasRenderingContext2D {
    this.hudCtx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    return this.hudCtx;
  }

  public render(): void {
    if (this.isDisposed) return;
    this.hudTexture.needsUpdate = true;

    // Render 3D kitchen scene followed by 2D HUD pass in the same framebuffer
    this.renderer.autoClear = false;
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.clearDepth();
    this.renderer.render(this.hudScene, this.hudCamera);
  }

  public destroy(): void {
    this.isDisposed = true;
    this.kitchenSet?.destroy?.();
    this.foodFactory?.destroy?.();
    this.ratChefRig?.destroy?.();
    this.lilliputThief?.destroy?.();
    this.vfx?.destroy?.();

    this.hudTexture.dispose();
    this.hudQuad.geometry.dispose();
    (this.hudQuad.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}
