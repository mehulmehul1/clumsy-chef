import * as THREE from 'three/webgpu';
import { KitchenSetBuilder } from './KitchenSetBuilder';
import { FoodMeshFactory } from './FoodMeshFactory';
import { clearFoodFaceCache } from './FoodFaceShader';
import { RatChefRig } from './RatChefRig';
import { LilliputThief } from './LilliputThief';
import { Vfx3DManager } from './Vfx3D';
import { LightingController } from './LightingController';
import { IconAtlas3D, type IconAtlasKey } from './IconAtlas3D';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  TOON_PALETTE,
  WORLD_SCALE,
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
  public readonly renderer: THREE.WebGPURenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  // Lighting controller (1-Shadow-Light Ghibli Slash + TSL Mood Uniforms)
  public readonly lighting: LightingController;

  // Scene sub-systems
  public readonly kitchenSet: KitchenSetBuilder;
  public readonly foodFactory: FoodMeshFactory;
  public readonly ratChefRig: RatChefRig;
  public readonly lilliputThief: LilliputThief;
  public readonly vfx: Vfx3DManager;
  public readonly iconAtlas = new IconAtlas3D();

  // Unified single-canvas 2D HUD orthographic overlay pass
  private readonly hudScene: THREE.Scene;
  private readonly hudCamera: THREE.OrthographicCamera;
  private readonly hudCanvas: HTMLCanvasElement;
  public readonly hudCtx: CanvasRenderingContext2D;
  private readonly hudTexture: THREE.CanvasTexture;
  private readonly hudQuad: THREE.Mesh;

  private isDisposed = false;
  private isReady = false;
  private mobileZoomOut = false;
  private readonly baseCamEye = new THREE.Vector3(0, 20.847, 6.524);
  private readonly baseCamTarget = new THREE.Vector3(0, 0, 0.15);
  private readonly _projVec = new THREE.Vector3();
  private readonly _rayOrigin = new THREE.Vector3();
  private readonly _rayDir = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    // WebGPU Renderer with automatic zero-config WebGL2 fallback
    this.renderer = new THREE.WebGPURenderer({
      canvas,
      antialias: true,
      alpha: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1B100C');

    // Mathematically verified Ghibli perspective camera (Blueprint §1)
    this.camera = new THREE.PerspectiveCamera(29, LOGICAL_WIDTH / LOGICAL_HEIGHT, 0.5, 60);
    this.camera.position.copy(this.baseCamEye);
    this.camera.lookAt(this.baseCamTarget);
    this.camera.updateMatrixWorld(true);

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
    this.hudTexture.colorSpace = THREE.SRGBColorSpace;
    this.hudTexture.minFilter = THREE.LinearFilter;
    this.hudTexture.magFilter = THREE.LinearFilter;
    this.hudTexture.generateMipmaps = false;

    this.hudScene = new THREE.Scene();
    this.hudCamera = new THREE.OrthographicCamera(0, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0, -10, 10);
    this.hudCamera.position.z = 5;

    const hudGeo = new THREE.PlaneGeometry(LOGICAL_WIDTH, LOGICAL_HEIGHT);
    const hudMat = new THREE.MeshBasicNodeMaterial({
      map: this.hudTexture,
      transparent: true,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.hudQuad = new THREE.Mesh(hudGeo, hudMat);
    this.hudQuad.position.set(LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5, 0);
    this.hudScene.add(this.hudQuad);

    // 1-Shadow-Light Ghibli Lighting & Global TSL Mood Uniforms
    this.lighting = new LightingController(this.scene);

    // Kitchen Environment & Stations
    this.kitchenSet = new KitchenSetBuilder();
    this.scene.add(this.kitchenSet.group);

    // Food Items & Ingredients
    this.foodFactory = new FoodMeshFactory();
    this.scene.add(this.foodFactory.group);

    // Rat Chef Rig & IK Arms
    this.ratChefRig = new RatChefRig();
    this.scene.add(this.ratChefRig.group);

    // Bandit Street Rat Hazard
    this.lilliputThief = new LilliputThief();
    this.scene.add(this.lilliputThief.group);

    // 3D VFX Particle Systems (Foam, Grease, Steam, Sizzle Rings, Starbursts, Confetti)
    this.vfx = new Vfx3DManager();
    this.scene.add(this.vfx.group);

    void this.initAsync();
  }

  private async initAsync(): Promise<void> {
    try {
      await this.renderer.init();
      if (this.isDisposed) return;

      this.handleResize(
        this.canvas.clientWidth || window.innerWidth || LOGICAL_WIDTH,
        this.canvas.clientHeight || window.innerHeight || LOGICAL_HEIGHT
      );
      await this.renderer.compileAsync(this.scene, this.camera);
      await this.renderer.compileAsync(this.hudScene, this.hudCamera);

      if (!this.isDisposed) {
        this.isReady = true;
        // Bake 3D-rendered HUD icon atlas asynchronously without blocking first frame
        setTimeout(() => {
          if (!this.isDisposed) {
            void this.iconAtlas.bake(this.renderer, this.foodFactory);
          }
        }, 40);
      }
    } catch (err) {
      console.error('[SceneManager3D] WebGPURenderer init failed:', err);
    }
  }

  public handleResize(viewportW: number, viewportH: number): void {
    if (this.isDisposed || viewportW <= 0 || viewportH <= 0) return;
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

    const isWebGPU = Boolean((this.renderer.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend);
    const maxDpr = 1.5;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setSize(Math.round(cssW * dpr), Math.round(cssH * dpr), false);
    this.camera.aspect = targetAspect;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
  }

  /**
   * Pulls the camera back +6% along its exact sightline on mobile/touch viewports
   * so corner virtual controls sit in clear outer margins without shrinking the counter.
   */
  public setMobileZoomOut(enabled: boolean): void {
    if (this.mobileZoomOut === enabled || this.isDisposed) return;
    this.mobileZoomOut = enabled;
    const scale = enabled ? 1.06 : 1.0;
    this.camera.position
      .copy(this.baseCamEye)
      .sub(this.baseCamTarget)
      .multiplyScalar(scale)
      .add(this.baseCamTarget);
    this.camera.lookAt(this.baseCamTarget);
    this.camera.updateMatrixWorld(true);
  }

  public updateLights(dt: number, state: KitchenVisualState): void {
    this.lighting.update(dt, state, performance.now() * 0.001);

    const targetExposure = state.zenTimer > 0 ? 1.18 : state.feverActive ? 1.15 : 1.08;
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      this.renderer.toneMappingExposure,
      targetExposure,
      Math.min(1, dt * 4)
    );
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

    const safeDt = Math.min(Math.max(0, dt), 1 / 30);
    this.updateLights(safeDt, state);
    const scaledDt = safeDt * this.lighting.animationSpeedScale;

    // Delegate updates to connected sub-systems (update RatChefRig first so paw gripSockets are fresh!)
    this.kitchenSet?.update?.(scaledDt, state);
    this.ratChefRig?.update?.(scaledDt, state, hands, items, plates, bottles, extinguisher);
    this.foodFactory?.update?.(scaledDt, state, items, plates, bottles, extinguisher, this.ratChefRig, hands);
    this.lilliputThief?.update?.(scaledDt, rat);
    this.vfx?.update?.(scaledDt, state);
  }

  /**
   * Projects 3D world coordinates onto exact 2D logical screen coordinates (0..1920, 0..1080).
   */
  public projectToScreen(worldX: number, worldY: number, worldZ: number): { x: number; y: number } {
    this._projVec.set(worldX, worldY, worldZ).project(this.camera);
    return {
      x: (this._projVec.x * 0.5 + 0.5) * LOGICAL_WIDTH,
      y: (-this._projVec.y * 0.5 + 0.5) * LOGICAL_HEIGHT,
    };
  }

  /**
   * Unprojects a 2D logical screen pointer (0..1920, 0..1080) onto a horizontal 3D plane at `planeY`,
   * returning exact 2D logical kitchen coordinates `(x, y)` through perspective camera rays.
   */
  public screenToCounterLogical(screenX: number, screenY: number, planeY = 0.22): { x: number; y: number } {
    const ndcX = (screenX / LOGICAL_WIDTH) * 2 - 1;
    const ndcY = -(screenY / LOGICAL_HEIGHT) * 2 + 1;
    this._rayOrigin.copy(this.camera.position);
    this._projVec.set(ndcX, ndcY, 0.5).unproject(this.camera);
    this._rayDir.copy(this._projVec).sub(this._rayOrigin).normalize();
    const denom = Math.abs(this._rayDir.y) > 1e-5 ? this._rayDir.y : -1;
    const t = (planeY - this._rayOrigin.y) / denom;
    const worldX = this._rayOrigin.x + t * this._rayDir.x;
    const worldZ = this._rayOrigin.z + t * this._rayDir.z;
    return {
      x: worldX / WORLD_SCALE + 960,
      y: worldZ / WORLD_SCALE + 540,
    };
  }

  /**
   * Draws a pre-baked 3D asset icon sprite onto the HUD canvas if the atlas is ready.
   */
  public drawUiIcon3D(
    ctx: CanvasRenderingContext2D,
    key: IconAtlasKey,
    cx: number,
    cy: number,
    size: number
  ): boolean {
    return this.iconAtlas.drawIcon(ctx, key, cx, cy, size);
  }

  /**
   * Returns clean 2D context for drawing HUD, tickets, timer, career map onto the 3D scene.
   */
  public getHudContext(): CanvasRenderingContext2D {
    this.hudCtx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    return this.hudCtx;
  }

  public render(): void {
    if (this.isDisposed || !this.isReady) return;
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
    this.isReady = false;
    this.kitchenSet?.destroy?.();
    this.foodFactory?.destroy?.();
    this.ratChefRig?.destroy?.();
    this.lilliputThief?.destroy?.();
    this.vfx?.destroy?.();
    this.lighting?.dispose?.();
    clearFoodFaceCache();

    this.hudTexture.dispose();
    this.hudQuad.geometry.dispose();
    (this.hudQuad.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}
