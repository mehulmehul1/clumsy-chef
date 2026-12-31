import * as THREE from 'three/webgpu';
import type { FoodMeshFactory } from './FoodMeshFactory';
import { TOON_PALETTE } from './Render3DTypes';
import { attachOutline, createFlameShader, createToonMaterial } from './ToonShaders';

export type IconAtlasKey =
  | 'classic'
  | 'cheese'
  | 'lettuce'
  | 'tomato'
  | 'ketchup'
  | 'mayo'
  | 'mustard'
  | 'double'
  | 'cola'
  | 'orange'
  | 'berry'
  | 'fries'
  | 'combo'
  | 'fire'
  | 'toque'
  | 'rat';

const ATLAS_KEYS: readonly IconAtlasKey[] = [
  'classic',
  'cheese',
  'lettuce',
  'tomato',
  'ketchup',
  'mayo',
  'mustard',
  'double',
  'cola',
  'orange',
  'berry',
  'fries',
  'combo',
  'fire',
  'toque',
  'rat',
];

const ATLAS_COLS = 4;
const CELL_SIZE = 128;
const ATLAS_SIZE = ATLAS_COLS * CELL_SIZE;

/**
 * Rule 2 + Upgrade 5: Startup 3D-to-Sprite-Atlas Baker.
 * Renders real 3D FoodMeshFactory + ToonShader props once at initialization with locked
 * 3/4 angle, locked lighting & dark ink outlines so HUD icons match 3D gameplay 1:1.
 */
export class IconAtlas3D {
  public readonly canvas: HTMLCanvasElement;
  public isBaked = false;
  private readonly cellIndex = new Map<IconAtlasKey, number>();

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = ATLAS_SIZE;
    this.canvas.height = ATLAS_SIZE;
    ATLAS_KEYS.forEach((k, idx) => this.cellIndex.set(k, idx));
  }

  public getCellRect(key: IconAtlasKey): { sx: number; sy: number; size: number } | null {
    if (!this.isBaked) return null;
    const idx = this.cellIndex.get(key);
    if (idx === undefined) return null;
    const col = idx % ATLAS_COLS;
    const row = Math.floor(idx / ATLAS_COLS);
    return {
      sx: col * CELL_SIZE,
      sy: row * CELL_SIZE,
      size: CELL_SIZE,
    };
  }

  public drawIcon(
    ctx: CanvasRenderingContext2D,
    key: IconAtlasKey,
    cx: number,
    cy: number,
    drawSize: number
  ): boolean {
    const rect = this.getCellRect(key);
    if (!rect) return false;
    ctx.drawImage(
      this.canvas,
      rect.sx,
      rect.sy,
      rect.size,
      rect.size,
      cx - drawSize * 0.5,
      cy - drawSize * 0.5,
      drawSize,
      drawSize
    );
    return true;
  }

  public async bake(renderer: THREE.WebGPURenderer, foodFactory: FoodMeshFactory): Promise<void> {
    if (this.isBaked) return;

    const iconScene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 30);
    cam.position.set(0, 0, 12);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);

    // Locked studio key + cool rim lighting aligned across all 16 icons
    const sun = new THREE.DirectionalLight('#FFF6DD', 1.75);
    sun.position.set(-4.5, 6.5, 6.0);
    iconScene.add(sun);

    const hemi = new THREE.HemisphereLight('#FFF8EC', '#7B6B98', 0.95);
    iconScene.add(hemi);

    const gridGroup = new THREE.Group();
    iconScene.add(gridGroup);

    ATLAS_KEYS.forEach((key, idx) => {
      const col = idx % ATLAS_COLS;
      const row = Math.floor(idx / ATLAS_COLS);
      const cell = new THREE.Group();
      cell.position.set((col - 1.5) * 2.0, (1.5 - row) * 2.0, 0);
      // Consistent 3/4 isometric tilt
      cell.rotation.set(0.46, -0.34, 0);

      const prop = this.buildIconProp(key, foodFactory);
      cell.add(prop);
      gridGroup.add(cell);
    });

    const rt = new THREE.RenderTarget(ATLAS_SIZE, ATLAS_SIZE, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      samples: 0,
    });
    rt.texture.colorSpace = THREE.SRGBColorSpace;

    const prevTarget = renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    try {
      await renderer.compileAsync(iconScene, cam);
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.render(iconScene, cam);
      // Restore main render target immediately before awaiting async GPU readback!
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClearColor, prevClearAlpha);

      const pixels = await Promise.race([
        renderer.readRenderTargetPixelsAsync(rt, 0, 0, ATLAS_SIZE, ATLAS_SIZE),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
      ]);
      if (!pixels) {
        return;
      }
      const raw = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, ATLAS_SIZE * ATLAS_SIZE * 4);
      const isWebGPU = Boolean((renderer.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend);

      const ctx = this.canvas.getContext('2d');
      if (ctx) {
        const imgData = ctx.createImageData(ATLAS_SIZE, ATLAS_SIZE);
        const dst = imgData.data;
        const rowBytes = ATLAS_SIZE * 4;
        for (let y = 0; y < ATLAS_SIZE; y++) {
          const srcY = isWebGPU ? y : ATLAS_SIZE - 1 - y;
          const srcOff = srcY * rowBytes;
          const dstOff = y * rowBytes;
          dst.set(raw.subarray(srcOff, srcOff + rowBytes), dstOff);
        }
        ctx.putImageData(imgData, 0, 0);
        this.isBaked = true;
      }
    } catch (err) {
      console.warn('[IconAtlas3D] Fallback to vector UI icons:', err);
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      rt.dispose();
      iconScene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose?.();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.());
          else obj.material?.dispose?.();
        }
      });
    }
  }

  private buildIconProp(key: IconAtlasKey, foodFactory: FoodMeshFactory): THREE.Group {
    const root = new THREE.Group();
    const buildStack = (layers: Array<'bottom-bun' | 'patty-cooked' | 'cheese' | 'tomato-sliced' | 'lettuce-shredded' | 'top-bun'>) => {
      const plate = foodFactory.createPlateMesh();
      plate.scale.setScalar(0.68);
      let yOff = 0.08;
      layers.forEach((l) => {
        const layerMesh = foodFactory.createLayerMesh(l, l === 'cheese');
        layerMesh.scale.setScalar(0.86);
        layerMesh.position.y = yOff;
        plate.add(layerMesh);
        yOff += l === 'cheese' || l === 'lettuce-shredded' || l === 'tomato-sliced' ? 0.08 : 0.17;
      });
      return plate;
    };

    switch (key) {
      case 'classic': {
        const g = buildStack(['bottom-bun', 'patty-cooked', 'top-bun']);
        g.position.y = -0.15;
        root.add(g);
        break;
      }
      case 'cheese': {
        const g = buildStack(['bottom-bun', 'patty-cooked', 'cheese', 'top-bun']);
        g.position.y = -0.15;
        root.add(g);
        break;
      }
      case 'double': {
        const g = buildStack(['bottom-bun', 'patty-cooked', 'cheese', 'patty-cooked', 'top-bun']);
        g.position.y = -0.22;
        root.add(g);
        break;
      }
      case 'lettuce': {
        const g = foodFactory.createLettuceMesh();
        g.scale.setScalar(1.55);
        root.add(g);
        break;
      }
      case 'tomato': {
        const whole = foodFactory.createTomatoWholeMesh();
        whole.position.set(-0.26, -0.05, 0.05);
        whole.scale.setScalar(1.1);
        const sliced = foodFactory.createTomatoSliceMesh();
        sliced.position.set(0.30, -0.08, 0.14);
        sliced.scale.setScalar(1.15);
        root.add(whole, sliced);
        break;
      }
      case 'ketchup':
      case 'mayo':
      case 'mustard': {
        const g = foodFactory.createBottleMesh(key);
        g.scale.setScalar(1.1);
        g.position.y = -0.45;
        root.add(g);
        break;
      }
      case 'cola':
        root.add(foodFactory.createSodaCupMesh('cola'));
        root.children[0].position.y = -0.48;
        root.children[0].scale.setScalar(0.95);
        break;
      case 'orange':
        root.add(foodFactory.createSodaCupMesh('orange'));
        root.children[0].position.y = -0.48;
        root.children[0].scale.setScalar(0.95);
        break;
      case 'berry':
        root.add(foodFactory.createSodaCupMesh('berry'));
        root.children[0].position.y = -0.48;
        root.children[0].scale.setScalar(0.95);
        break;
      case 'fries': {
        const g = foodFactory.createFryBoxMesh(true, false);
        g.scale.setScalar(1.05);
        g.position.y = -0.35;
        root.add(g);
        break;
      }
      case 'combo': {
        const burger = buildStack(['bottom-bun', 'patty-cooked', 'cheese', 'top-bun']);
        burger.scale.setScalar(0.56);
        burger.position.set(-0.26, -0.18, 0.15);
        const fries = foodFactory.createFryBoxMesh(true, false);
        fries.scale.setScalar(0.65);
        fries.position.set(0.32, -0.25, -0.12);
        const drink = foodFactory.createSodaCupMesh('cola');
        drink.scale.setScalar(0.58);
        drink.position.set(0.06, -0.22, -0.35);
        root.add(drink, burger, fries);
        break;
      }
      case 'fire': {
        const flameMat = createFlameShader();
        const p1 = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.35), flameMat);
        const p2 = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.35), flameMat);
        p2.rotation.y = Math.PI * 0.35;
        root.add(p1, p2);
        break;
      }
      case 'toque': {
        const toqueMat = createToonMaterial('#FFFFFF', { materialPreset: 'porcelain', glossy: 0.25 });
        const bandMat = createToonMaterial('#E11D48', { materialPreset: 'metal', glossy: 0.45 });
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.44, 0.34, 20), bandMat);
        band.position.y = -0.15;
        attachOutline(band, 0.025);
        root.add(band);
        for (const [bx, by, bz, br] of [
          [-0.24, 0.20, 0, 0.30],
          [0.24, 0.20, 0, 0.30],
          [0, 0.32, 0.08, 0.36],
          [0, 0.18, -0.16, 0.30],
        ]) {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(br, 14, 12), toqueMat);
          puff.position.set(bx, by, bz);
          attachOutline(puff, 0.022);
          root.add(puff);
        }
        break;
      }
      case 'rat': {
        const fur = createToonMaterial(TOON_PALETTE.ratFur, { materialPreset: 'fur' });
        const pink = createToonMaterial(TOON_PALETTE.ratEarPink, { materialPreset: 'fur' });
        const nose = createToonMaterial(TOON_PALETTE.ratNose, { materialPreset: 'porcelain', glossy: 0.9 });
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 12), fur);
        head.scale.set(0.95, 0.85, 1.05);
        attachOutline(head, 0.024);
        root.add(head);
        for (const sx of [-1, 1]) {
          const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.07, 16), fur);
          ear.rotation.x = Math.PI / 2;
          ear.position.set(sx * 0.36, 0.38, -0.10);
          attachOutline(ear, 0.02);
          const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 14), pink);
          inner.rotation.x = Math.PI / 2;
          inner.position.set(sx * 0.36, 0.38, -0.09);
          root.add(ear, inner);
        }
        const snout = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), nose);
        snout.position.set(0, -0.04, 0.50);
        root.add(snout);
        break;
      }
    }

    return root;
  }
}
