import * as THREE from 'three/webgpu';
import {
  TOON_PALETTE,
  toWorldX,
  toWorldZ,
  type KitchenVisualState,
} from './Render3DTypes';
import {
  createBubblingOilShader,
  createContactAoMaterial,
  createConveyorBeltShader,
  createFlameShader,
  createFloorTileMaterial,
  createOliveOilSlickMaterial,
  createOutlineMesh,
  createToonMaterial,
} from './ToonShaders';
import type { ChefBinKind, DrinkFlavor } from '../games/ClumsyChefLevels';

export interface BinMeshEntry {
  group: THREE.Group;
  kind: ChefBinKind;
  lockedGroup: THREE.Group;
  foodGroup: THREE.Group;
  isLocked: boolean;
  levelBadgeText?: THREE.Mesh;
}

export class KitchenSetBuilder {
  public readonly group: THREE.Group;

  /**
   * Builds a smooth rounded-corner, chamfer-beveled 3D slab centered at origin (drop-in for BoxGeometry).
   */
  private createRoundedBoxGeometry(
    w: number,
    h: number,
    d: number,
    radius = 0.14,
    bevel = 0.035
  ): THREE.BufferGeometry {
    const bw = Math.max(0.05, w - bevel * 2);
    const bd = Math.max(0.05, d - bevel * 2);
    const r = Math.min(radius, bw * 0.45, bd * 0.45);
    const x0 = -bw * 0.5;
    const y0 = -bd * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(x0 + r, y0);
    shape.lineTo(x0 + bw - r, y0);
    shape.quadraticCurveTo(x0 + bw, y0, x0 + bw, y0 + r);
    shape.lineTo(x0 + bw, y0 + bd - r);
    shape.quadraticCurveTo(x0 + bw, y0 + bd, x0 + bw - r, y0 + bd);
    shape.lineTo(x0 + r, y0 + bd);
    shape.quadraticCurveTo(x0, y0 + bd, x0, y0 + bd - r);
    shape.lineTo(x0, y0 + r);
    shape.quadraticCurveTo(x0, y0, x0 + r, y0);
    const extrudeDepth = Math.max(0.01, h - bevel * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: extrudeDepth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 4,
      curveSegments: 20,
    });
    geo.center();
    geo.rotateX(Math.PI * 0.5);
    return geo;
  }

  /**
   * Builds a seamless watertight rounded rectangular frame (outer rounded rect minus inner rounded hole).
   * Eliminates corner gaps, overlapping box seams, and Z-fighting on trays, grills, fryers & rims.
   */
  private createRoundedFrameGeometry(
    w: number,
    h: number,
    d: number,
    rimThick: number,
    radius = 0.20,
    bevel = 0.025
  ): THREE.BufferGeometry {
    const bw = Math.max(0.1, w - bevel * 2);
    const bd = Math.max(0.1, d - bevel * 2);
    const r = Math.min(radius, bw * 0.45, bd * 0.45);
    const addRoundedRect = (target: THREE.Path, hw: number, hd: number, cr: number, ccw: boolean) => {
      if (!ccw) {
        target.moveTo(-hw + cr, -hd);
        target.lineTo(hw - cr, -hd);
        target.quadraticCurveTo(hw, -hd, hw, -hd + cr);
        target.lineTo(hw, hd - cr);
        target.quadraticCurveTo(hw, hd, hw - cr, hd);
        target.lineTo(-hw + cr, hd);
        target.quadraticCurveTo(-hw, hd, -hw, hd - cr);
        target.lineTo(-hw, -hd + cr);
        target.quadraticCurveTo(-hw, -hd, -hw + cr, -hd);
      } else {
        target.moveTo(-hw + cr, -hd);
        target.quadraticCurveTo(-hw, -hd, -hw, -hd + cr);
        target.lineTo(-hw, hd - cr);
        target.quadraticCurveTo(-hw, hd, -hw + cr, hd);
        target.lineTo(hw - cr, hd);
        target.quadraticCurveTo(hw, hd, hw, hd - cr);
        target.lineTo(hw, -hd + cr);
        target.quadraticCurveTo(hw, -hd, hw - cr, -hd);
        target.lineTo(-hw + cr, -hd);
      }
    };

    const shape = new THREE.Shape();
    addRoundedRect(shape, bw * 0.5, bd * 0.5, r, false);

    const iw = Math.max(0.05, bw * 0.5 - rimThick);
    const id = Math.max(0.05, bd * 0.5 - rimThick);
    const ir = Math.max(0.04, Math.min(r - rimThick * 0.5, iw * 0.45, id * 0.45));
    const hole = new THREE.Path();
    addRoundedRect(hole, iw, id, ir, true);
    shape.holes.push(hole);

    const extrudeDepth = Math.max(0.01, h - bevel * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: extrudeDepth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 4,
      curveSegments: 20,
    });
    geo.center();
    geo.rotateX(Math.PI * 0.5);
    return geo;
  }

  // Station references for runtime animation
  private knifeMesh: THREE.Group | null = null;
  private bellPlunger: THREE.Mesh | null = null;
  private bellDome: THREE.Mesh | null = null;
  private drinkStreamMesh: THREE.Mesh | null = null;
  private drinkStreamMat: THREE.MeshToonNodeMaterial | null = null;
  private conveyorSlatGroup: THREE.Group | null = null;
  private conveyorSlats: THREE.Mesh[] = [];
  private grillCoils: THREE.Mesh[] = [];
  private grillFireGroup: THREE.Group | null = null;
  private oilSlickMesh: THREE.Mesh | null = null;
  private fryerOilMesh: THREE.Mesh | null = null;
  private fryerBasketGroup: THREE.Group | null = null;
  private readonly signTextures: THREE.CanvasTexture[] = [];

  public readonly bins = new Map<ChefBinKind, BinMeshEntry>();

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'KitchenSet';

    this.buildFloor();
    this.buildCountertop();
    this.buildBacksplash();
    this.buildIngredientBins();
    this.buildDeepFryer();
    this.buildBambooChopBoard();
    this.buildSauceCaddy();
    this.buildCastIronGrill();
    this.buildTeamworkPassTray();
    this.buildAssemblyPrepArea();
    this.buildSodaFountain();
    this.buildDeliveryConveyorBelt();
    this.buildServiceBell();
    this.buildTrashCan();
    this.buildOilSlickHazard();
  }

  /**
   * Rule 3.1: Feathered plum-espresso contact-AO shadow skirt so stations sit grounded in wood/tile.
   */
  private addContactShadowSkirt(
    parent: THREE.Object3D,
    w: number,
    d: number,
    localY: number,
    opacity = 0.68,
    pad = 0.44
  ): void {
    const skirtMat = createContactAoMaterial(opacity);
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(w + pad, d + pad), skirtMat);
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = localY;
    skirt.renderOrder = -1;
    parent.add(skirt);
  }

  // --------------------------------------------------------------------------
  // 1. Terracotta Tiled Floor + Under-Counter Contact AO (Rule 3.1 + Rule 3.3)
  // --------------------------------------------------------------------------
  private buildFloor(): void {
    const floorGroup = new THREE.Group();
    floorGroup.name = 'Floor';

    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = 512;
    tileCanvas.height = 512;
    const tctx = tileCanvas.getContext('2d');
    if (tctx) {
      tctx.fillStyle = '#753428';
      tctx.fillRect(0, 0, 512, 512);
      tctx.fillStyle = '#642B22';
      tctx.fillRect(0, 0, 256, 256);
      tctx.fillRect(256, 256, 256, 256);
      // Warm hand-glazed subtle kiln edge shading on tiles
      tctx.fillStyle = 'rgba(32, 16, 24, 0.18)';
      tctx.fillRect(0, 0, 256, 12);
      tctx.fillRect(256, 256, 256, 12);
      // Warm bistro grout lines
      tctx.strokeStyle = '#3E1C1C';
      tctx.lineWidth = 10;
      tctx.beginPath();
      tctx.moveTo(256, 0);
      tctx.lineTo(256, 512);
      tctx.moveTo(0, 256);
      tctx.lineTo(512, 256);
      tctx.strokeRect(0, 0, 512, 512);
      tctx.stroke();
    }
    const tileTex = new THREE.CanvasTexture(tileCanvas);
    tileTex.colorSpace = THREE.SRGBColorSpace;
    tileTex.wrapS = THREE.RepeatWrapping;
    tileTex.wrapT = THREE.RepeatWrapping;
    tileTex.repeat.set(8, 5.5);
    this.signTextures.push(tileTex);

    const floorMat = createFloorTileMaterial(tileTex);
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(34, 24), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, -2.4, 0);
    floorMesh.receiveShadow = true;
    floorGroup.add(floorMesh);

    const floorAo = new THREE.Mesh(new THREE.PlaneGeometry(21.4, 9.8), createContactAoMaterial(0.84));
    floorAo.rotation.x = -Math.PI / 2;
    floorAo.position.set(0, -2.385, -0.03);
    floorGroup.add(floorAo);

    this.group.add(floorGroup);
  }

  // --------------------------------------------------------------------------
  // 2. Main Butcher-Block Countertop (w: 18.24, h: 7.06)
  // --------------------------------------------------------------------------
  private buildCountertop(): void {
    const counterGroup = new THREE.Group();
    counterGroup.name = 'Countertop';

    const w = 18.24;
    const d = 7.06;
    const thickness = 0.8;
    const cy = -thickness * 0.5;
    const cz = -0.03; // toWorldZ(537)

    // Main butcher block slab with matte oil-rubbed wood grain shader preset
    const slabGeom = this.createRoundedBoxGeometry(w, thickness, d, 0.24, 0.045);
    const slabMat = createToonMaterial(TOON_PALETTE.counterWood, { materialPreset: 'wood' });
    const slabMesh = new THREE.Mesh(slabGeom, slabMat);
    slabMesh.position.set(0, cy, cz);
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    counterGroup.add(slabMesh);

    // Inverted-hull dark ink outline around the counter
    const outline = createOutlineMesh(slabMesh, 0.018);
    counterGroup.add(outline);

    // Seamless dark-walnut wraparound beveled bullnose trim (zero corner gaps!)
    const bevelMat = createToonMaterial(TOON_PALETTE.counterBevel);
    const trimFrame = new THREE.Mesh(
      this.createRoundedFrameGeometry(w + 0.28, 0.14, d + 0.28, 0.16, 0.30, 0.03),
      bevelMat
    );
    trimFrame.position.set(0, 0.0, cz);
    trimFrame.castShadow = true;
    trimFrame.receiveShadow = true;
    counterGroup.add(trimFrame);

    // Flush rounded brass corner accents seated cleanly on trim corners
    const brassCornerMat = createToonMaterial('#E29E3B', { glossy: 0.85 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.15, 24), brassCornerMat);
        cap.position.set(sx * (w * 0.5 + 0.04), 0.005, cz + sz * (d * 0.5 + 0.04));
        cap.castShadow = true;
        counterGroup.add(cap);
      }
    }

    // Subtle butcher block plank grooves, alternating warm plank tone & chef knife scuffs
    const plankGrooveMat = createToonMaterial('#7D4C29');
    const altPlankMat = createToonMaterial('#9C683E', { inkSpeckle: 0.025 });
    const plankCount = 14;
    const plankStep = d / plankCount;
    for (let i = 1; i < plankCount; i++) {
      const pz = cz - d * 0.5 + i * plankStep;
      if (i % 2 === 1) {
        const altBoard = new THREE.Mesh(
          new THREE.BoxGeometry(w - 0.16, 0.008, plankStep - 0.05),
          altPlankMat
        );
        altBoard.position.set(0, 0.002, pz - plankStep * 0.5);
        altBoard.receiveShadow = true;
        counterGroup.add(altBoard);
      }
      const plankGroove = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.2, 0.014, 0.042),
        plankGrooveMat
      );
      plankGroove.position.set(0, 0.005, pz);
      counterGroup.add(plankGroove);
    }

    // Scattered toasted sesame seeds spilled gently outside the Bun Bin
    const crumbMat = createToonMaterial(TOON_PALETTE.bunSesame);
    for (const [cx, czOffset, ry] of [
      [-6.86, -2.55, 0.4],
      [-6.72, -2.35, 1.1],
      [-6.95, -2.18, 2.2],
      [-6.64, -2.72, 0.8],
      [-6.78, -2.92, 1.8],
    ]) {
      const seed = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), crumbMat);
      seed.scale.set(1.4, 0.6, 0.9);
      seed.rotation.y = ry;
      seed.position.set(cx, 0.015, czOffset);
      counterGroup.add(seed);
    }

    // Lower cabinet removed to keep original countertop silhouette
    this.group.add(counterGroup);
  }

  // --------------------------------------------------------------------------
  // 3. Backsplash, Diner Pass Awning & Hanging Utensil Rail
  // --------------------------------------------------------------------------
  private buildBacksplash(): void {
    const wallGroup = new THREE.Group();
    wallGroup.name = 'Backsplash';

    const wallZ = -3.72; // Just behind counter back edge
    const wallHeight = 4.6;
    const wallWidth = 22;

    // Cream glazed French subway tile backsplash wall via crisp CanvasTexture
    const tileC = document.createElement('canvas');
    tileC.width = 512;
    tileC.height = 256;
    const wctx = tileC.getContext('2d');
    if (wctx) {
      wctx.fillStyle = TOON_PALETTE.backsplashTile;
      wctx.fillRect(0, 0, 512, 256);
      wctx.strokeStyle = '#D5C7B2';
      wctx.lineWidth = 4;
      const rows = 4;
      const rowH = 256 / rows;
      const colW = 128;
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        wctx.beginPath();
        wctx.moveTo(0, y);
        wctx.lineTo(512, y);
        wctx.stroke();
        const off = (r % 2) * (colW * 0.5);
        for (let x = off; x <= 512; x += colW) {
          wctx.beginPath();
          wctx.moveTo(x, y);
          wctx.lineTo(x, y + rowH);
          wctx.stroke();
        }
      }
    }
    const wallTileTex = new THREE.CanvasTexture(tileC);
    wallTileTex.colorSpace = THREE.SRGBColorSpace;
    wallTileTex.wrapS = THREE.RepeatWrapping;
    wallTileTex.wrapT = THREE.RepeatWrapping;
    wallTileTex.repeat.set(8, 3);
    this.signTextures.push(wallTileTex);

    const wallGeom = new THREE.BoxGeometry(wallWidth, wallHeight, 0.35);
    const wallMat = new THREE.MeshToonNodeMaterial({ map: wallTileTex });
    const wallMesh = new THREE.Mesh(wallGeom, wallMat);
    wallMesh.position.set(0, wallHeight * 0.5 - 0.1, wallZ);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    wallGroup.add(wallMesh);

    // Bold teal/terracotta accent tile border band
    const tileBandMat = createToonMaterial('#0F766E', { materialPreset: 'porcelain', glossy: 0.7 });
    const tileBand = new THREE.Mesh(new THREE.BoxGeometry(wallWidth, 0.24, 0.04), tileBandMat);
    tileBand.position.set(0, 0.62, wallZ + 0.18);
    wallGroup.add(tileBand);

    // Stainless steel pass rail shelf running along back wall
    const railGeom = new THREE.BoxGeometry(19.5, 0.14, 0.38);
    const railMat = createToonMaterial(TOON_PALETTE.chromeMetal, { glossy: 0.75 });
    const railMesh = new THREE.Mesh(railGeom, railMat);
    railMesh.position.set(0, 0.08, -3.52);
    railMesh.castShadow = true;
    wallGroup.add(railMesh);

    // Center pass opening (warm glow from customer dining area + scalloped red/cream canopy)
    const passCutoutW = 3.8;
    const passCutoutH = 2.4;
    const passBackdropGeom = new THREE.PlaneGeometry(passCutoutW, passCutoutH);
    const passBackdropMat = createToonMaterial('#FFE6A3', { emissive: '#FF9800', emissiveIntensity: 0.45 });
    const passBackdrop = new THREE.Mesh(passBackdropGeom, passBackdropMat);
    passBackdrop.position.set(1.66, 1.35, wallZ + 0.18);
    wallGroup.add(passBackdrop);

    // Warm mahogany pass window trim frame
    const frameMat = createToonMaterial(TOON_PALETTE.counterBevel);
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(passCutoutW + 0.34, 0.18, 0.22), frameMat);
    frameTop.position.set(1.66, 1.35 + passCutoutH * 0.5 + 0.08, wallZ + 0.2);
    wallGroup.add(frameTop);

    // Striped red & cream bistro awning stripes above pass window
    const redAwningMat = createToonMaterial('#E11D24');
    const creamAwningMat = createToonMaterial('#FFF7E8');
    const stripeCount = 8;
    const stripeW = passCutoutW / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      const st = new THREE.Mesh(
        new THREE.BoxGeometry(stripeW - 0.02, 0.22, 0.48),
        i % 2 === 0 ? redAwningMat : creamAwningMat
      );
      st.position.set(1.66 - passCutoutW * 0.5 + (i + 0.5) * stripeW, 2.52, wallZ + 0.34);
      st.rotation.x = 0.25;
      wallGroup.add(st);
    }

    const frameLeft = new THREE.Mesh(new THREE.BoxGeometry(0.18, passCutoutH, 0.22), frameMat);
    frameLeft.position.set(1.66 - passCutoutW * 0.5 - 0.08, 1.35, wallZ + 0.2);
    wallGroup.add(frameLeft);

    const frameRight = new THREE.Mesh(new THREE.BoxGeometry(0.18, passCutoutH, 0.22), frameMat);
    frameRight.position.set(1.66 + passCutoutW * 0.5 + 0.08, 1.35, wallZ + 0.2);
    wallGroup.add(frameRight);

    // Hanging brass pot rail + mini skillet & ladle decor on left wall
    const brassMat = createToonMaterial('#F59E0B', { glossy: 0.85 });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 4.2, 10), brassMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(-4.2, 1.65, wallZ + 0.24);
    wallGroup.add(bar);

    const skillet = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.09, 14), createToonMaterial('#B45309', { glossy: 0.7 }));
    skillet.rotation.x = Math.PI / 2;
    skillet.position.set(-5.0, 1.20, wallZ + 0.28);
    wallGroup.add(skillet);
    const skilletHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.04), brassMat);
    skilletHandle.position.set(-5.0, 1.48, wallZ + 0.28);
    wallGroup.add(skilletHandle);

    const ladleHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), railMat);
    ladleHead.position.set(-3.6, 1.18, wallZ + 0.28);
    wallGroup.add(ladleHead);
    const ladleHandle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.48, 0.03), railMat);
    ladleHandle.position.set(-3.6, 1.42, wallZ + 0.28);
    wallGroup.add(ladleHandle);

    // Cozy Bistro Upper Wooden Shelf + Potted Herb Plant + Olive Oil & Spice Bottles (right wall)
    const shelfMat = createToonMaterial(TOON_PALETTE.counterBevel);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 0.52), shelfMat);
    shelf.position.set(6.4, 1.95, wallZ + 0.36);
    shelf.castShadow = true;
    wallGroup.add(shelf);

    // Terracotta Potted Basil/Herb Plant
    const potMat = createToonMaterial('#B4532A');
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.36, 14), potMat);
    pot.position.set(5.1, 2.19, wallZ + 0.38);
    pot.castShadow = true;
    wallGroup.add(pot);
    const herbLeafMat = createToonMaterial('#3B9E4B');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), herbLeafMat);
      leaf.scale.set(1.2, 0.75, 1.0);
      leaf.position.set(5.1 + Math.cos(a) * 0.15, 2.42 + (i % 2) * 0.08, wallZ + 0.38 + Math.sin(a) * 0.14);
      wallGroup.add(leaf);
    }

    // Glass Olive Oil & Bistro Spice Bottles on Shelf
    const oilMat = createToonMaterial('#84CC16', { glossy: 0.9, transparent: true, opacity: 0.88 });
    const oilBottle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.52, 12), oilMat);
    oilBottle.position.set(6.2, 2.27, wallZ + 0.38);
    wallGroup.add(oilBottle);
    const copperJar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.34, 12),
      createToonMaterial('#D97706', { glossy: 0.85 })
    );
    copperJar.position.set(7.0, 2.18, wallZ + 0.38);
    wallGroup.add(copperJar);

    // 2 Hanging Copper Cafe Pendant Lamps tucked cleanly along back backsplash rail (never occluding fryer/belt!)
    const copperShadeMat = createToonMaterial('#C26A38', { glossy: 0.75 });
    const bulbMat = createToonMaterial('#FFF3B0', { emissive: '#FFBE3D', emissiveIntensity: 1.4 });
    for (const lx of [-4.6, 5.2]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 8), createToonMaterial('#1E1513'));
      cord.position.set(lx, 3.2, -3.28);
      wallGroup.add(cord);

      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.34, 18, 1, true), copperShadeMat);
      shade.position.set(lx, 2.48, -3.28);
      shade.castShadow = true;
      wallGroup.add(shade);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), bulbMat);
      bulb.position.set(lx, 2.30, -3.28);
      wallGroup.add(bulb);
    }

    this.group.add(wallGroup);
  }

  // --------------------------------------------------------------------------
  // 4. 6 Ingredient Bins (Buns, Raw Patty, Whole Tomato, Cheese, Lettuce, Fries)
  // --------------------------------------------------------------------------
  private buildIngredientBins(): void {
    const binsGroup = new THREE.Group();
    binsGroup.name = 'IngredientBins';

    const binConfigs: Array<{
      kind: ChefBinKind;
      label: string;
      x: number;
      y: number;
      w: number;
      h: number;
      accent: string;
      unlockLevel: number;
    }> = [
      { kind: 'bun', label: 'BUNS', x: 72, y: 204, w: 174, h: 102, accent: '#FF7A2F', unlockLevel: 1 },
      { kind: 'patty-raw', label: 'PATTY', x: 72, y: 316, w: 174, h: 102, accent: '#EF3B4A', unlockLevel: 1 },
      { kind: 'tomato-whole', label: 'TOMATO', x: 72, y: 428, w: 174, h: 102, accent: '#D91E36', unlockLevel: 3 },
      { kind: 'cheese', label: 'CHEESE', x: 72, y: 540, w: 174, h: 102, accent: '#FFB800', unlockLevel: 2 },
      { kind: 'lettuce-shredded', label: 'LETTUCE', x: 72, y: 652, w: 174, h: 102, accent: '#1DB954', unlockLevel: 4 },
      { kind: 'fries-raw', label: 'FRIES', x: 72, y: 764, w: 174, h: 104, accent: '#F59E0B', unlockLevel: 16 },
    ];

    binConfigs.forEach(cfg => {
      const binGroup = new THREE.Group();
      binGroup.name = `Bin_${cfg.kind}`;

      const wx = toWorldX(cfg.x + cfg.w * 0.5);
      const wz = toWorldZ(cfg.y + cfg.h * 0.5);
      const bw = cfg.w / 100;
      const bd = cfg.h / 100;
      const bh = 0.22;

      binGroup.position.set(wx, 0.11, wz);
      this.addContactShadowSkirt(binGroup, bw, bd, -bh * 0.5 + 0.004, 0.44, 0.16);

      // Outer wooden cubby frame with matte wood preset
      const outerMat = createToonMaterial(TOON_PALETTE.counterBevel, { materialPreset: 'wood' });
      const outerBox = new THREE.Mesh(this.createRoundedBoxGeometry(bw, bh, bd, 0.14, 0.03), outerMat);
      outerBox.castShadow = true;
      outerBox.receiveShadow = true;
      binGroup.add(outerBox);
      binGroup.add(createOutlineMesh(outerBox, 0.022));

      // Recessed inner rounded colored tray
      const trayMat = createToonMaterial(cfg.accent);
      const trayBox = new THREE.Mesh(this.createRoundedBoxGeometry(bw - 0.14, bh * 0.6, bd - 0.14, 0.10, 0.02), trayMat);
      trayBox.position.set(0, 0.06, 0);
      trayBox.receiveShadow = true;
      binGroup.add(trayBox);

      // --- Appetizing Stylized 3D Food Items Resting in Bin ---
      const foodGroup = new THREE.Group();
      foodGroup.name = `FoodIn_${cfg.kind}`;

      if (cfg.kind === 'bun') {
        // 2 brioche buns with cute smiling faces & sesame seeds
        for (let i = -1; i <= 1; i += 2) {
          const miniBun = new THREE.Group();
          const dome = new THREE.Mesh(
            new THREE.SphereGeometry(0.32, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
            createToonMaterial(TOON_PALETTE.bunCrust)
          );
          dome.scale.set(1.0, 0.68, 1.0);
          dome.castShadow = true;
          miniBun.add(dome);
          // Sesame seeds
          const seedMat = createToonMaterial(TOON_PALETTE.bunSesame);
          for (let s = 0; s < 5; s++) {
            const seed = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), seedMat);
            const th = s * 1.25;
            seed.position.set(Math.cos(th) * 0.18, 0.16, Math.sin(th) * 0.18);
            miniBun.add(seed);
          }
          miniBun.position.set(i * 0.32, bh * 0.5 + 0.02, 0);
          foodGroup.add(miniBun);
        }
      } else if (cfg.kind === 'patty-raw') {
        // Stacked raw beef patties with rich pink marbled meat color
        const rawMat = createToonMaterial(TOON_PALETTE.pattyRaw);
        for (let i = -1; i <= 1; i += 2) {
          const pMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.14, 18), rawMat);
          pMesh.position.set(i * 0.32, bh * 0.5 + 0.07, 0);
          pMesh.castShadow = true;
          foodGroup.add(pMesh);
        }
      } else if (cfg.kind === 'tomato-whole') {
        // 2 plump glossy red tomatoes with green calyx star stems
        const tomMat = createToonMaterial(TOON_PALETTE.tomatoSkin);
        const stemMat = createToonMaterial(TOON_PALETTE.lettuceDark);
        for (let i = -1; i <= 1; i += 2) {
          const tGroup = new THREE.Group();
          const tMesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), tomMat);
          tMesh.scale.set(1.05, 0.88, 1.05);
          tMesh.castShadow = true;
          tGroup.add(tMesh);
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 6), stemMat);
          stem.position.y = 0.25;
          tGroup.add(stem);
          tGroup.position.set(i * 0.32, bh * 0.5 + 0.14, 0);
          foodGroup.add(tGroup);
        }
      } else if (cfg.kind === 'cheese') {
        // Stack of cheddar cheese slices with soft folded corners
        const cheeseMat = createToonMaterial(TOON_PALETTE.cheeseSlice);
        for (let i = 0; i < 3; i++) {
          const cMesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.62), cheeseMat);
          cMesh.position.set(0, bh * 0.5 + 0.04 + i * 0.05, 0);
          cMesh.rotation.y = i * 0.28;
          cMesh.castShadow = true;
          foodGroup.add(cMesh);
        }
      } else if (cfg.kind === 'lettuce-shredded') {
        // Ruffled curly green lettuce mound
        const letMat = createToonMaterial(TOON_PALETTE.lettuceLeaf);
        const letMatDark = createToonMaterial(TOON_PALETTE.lettuceDark);
        for (let i = 0; i < 5; i++) {
          const lMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.20, 1), i % 2 === 0 ? letMat : letMatDark);
          const ang = i * 1.25;
          lMesh.position.set(Math.cos(ang) * 0.22, bh * 0.5 + 0.10, Math.sin(ang) * 0.16);
          lMesh.scale.set(1.15, 0.65, 1.1);
          lMesh.castShadow = true;
          foodGroup.add(lMesh);
        }
      } else if (cfg.kind === 'fries-raw') {
        // Bundle of raw potato fry batons
        const fryMat = createToonMaterial(TOON_PALETTE.fryPotato);
        for (let i = -3; i <= 3; i++) {
          const fry = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.065, 0.58), fryMat);
          fry.position.set(i * 0.09, bh * 0.5 + 0.06 + Math.abs(i) * 0.02, (i % 2) * 0.04);
          fry.rotation.y = (i % 3) * 0.12;
          fry.castShadow = true;
          foodGroup.add(fry);
        }
      }

      binGroup.add(foodGroup);

      // Front brass nameplate
      const plaqueMat = createToonMaterial('#C69C6D');
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.65, bh * 0.35, 0.03), plaqueMat);
      plaque.position.set(0, 0.01, bd * 0.5 + 0.016);
      binGroup.add(plaque);

      // Locked frosted glass cover & padlock group (hidden by default)
      const lockedGroup = new THREE.Group();
      lockedGroup.name = 'LockedCover';
      lockedGroup.position.set(0, bh * 0.5 + 0.02, 0);

      // Frosted translucent acrylic lid
      const glassMat = createToonMaterial('#E2E8F0', {
        transparent: true,
        opacity: 0.65,
      });
      const glassLid = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.06, 0.06, bd - 0.06), glassMat);
      lockedGroup.add(glassLid);

      // Brass padlock body
      const lockBodyMat = createToonMaterial('#E5A93C');
      const lockBody = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.12), lockBodyMat);
      lockBody.position.set(0, 0.16, 0);
      lockBody.castShadow = true;
      lockedGroup.add(lockBody);

      // Padlock shackle ring
      const shackleGeom = new THREE.TorusGeometry(0.12, 0.035, 8, 16, Math.PI);
      const shackleMat = createToonMaterial(TOON_PALETTE.chromeMetal);
      const shackle = new THREE.Mesh(shackleGeom, shackleMat);
      shackle.rotation.z = Math.PI;
      shackle.position.set(0, 0.30, 0);
      lockedGroup.add(shackle);

      lockedGroup.visible = false; // Initially unlocked unless toggled
      binGroup.add(lockedGroup);

      binsGroup.add(binGroup);

      this.bins.set(cfg.kind, {
        group: binGroup,
        kind: cfg.kind,
        lockedGroup,
        foodGroup,
        isLocked: false,
      });
    });

    this.group.add(binsGroup);
  }

  // --------------------------------------------------------------------------
  // 5. Deep Fryer
  // --------------------------------------------------------------------------
  private buildDeepFryer(): void {
    const fryerGroup = new THREE.Group();
    fryerGroup.name = 'DeepFryer';

    // FRYER_RECT = { x: 268, y: 204, w: 248, h: 192 }
    const wx = toWorldX(268 + 124);
    const wz = toWorldZ(204 + 96);
    const w = 2.48;
    const d = 1.92;
    const h = 0.42;

    fryerGroup.position.set(wx, h * 0.5, wz);
    this.addContactShadowSkirt(fryerGroup, w, d, -h * 0.5 + 0.004, 0.54, 0.24);

    // Seamless rounded brushed-stainless fryer vat frame (Rule 1: metal preset)
    const steelMat = createToonMaterial(TOON_PALETTE.chromeMetal, { materialPreset: 'metal', glossy: 0.72 });
    const wallThick = 0.16;

    const fryerFrame = new THREE.Mesh(
      this.createRoundedFrameGeometry(w, h, d, wallThick, 0.22, 0.03),
      steelMat
    );
    fryerFrame.castShadow = true;
    fryerFrame.receiveShadow = true;
    fryerGroup.add(fryerFrame);
    fryerGroup.add(createOutlineMesh(fryerFrame, 0.02));

    // Dark recessed vat floor bed underneath the oil
    const vatFloor = new THREE.Mesh(
      new THREE.BoxGeometry(w - wallThick * 2, 0.04, d - wallThick * 2),
      createToonMaterial('#332518')
    );
    vatFloor.position.set(0, -h * 0.5 + 0.02, 0);
    fryerGroup.add(vatFloor);

    // Seamless rounded outer perimeter rim frame (zero corner notches!)
    const rimMat = createToonMaterial('#94A3B8', { glossy: 0.7 });
    const fryerRim = new THREE.Mesh(
      this.createRoundedFrameGeometry(w + 0.06, 0.065, d + 0.06, 0.18, 0.24, 0.015),
      rimMat
    );
    fryerRim.position.set(0, h * 0.5 + 0.03, 0);
    fryerGroup.add(fryerRim);

    // Golden bubbling oil pool surface filling full interior cleanly up to stainless rim
    const oilGeom = new THREE.PlaneGeometry(w - wallThick * 1.4, d - wallThick * 1.4, 16, 16);
    const oilMat = createBubblingOilShader();
    this.fryerOilMesh = new THREE.Mesh(oilGeom, oilMat);
    this.fryerOilMesh.rotation.x = -Math.PI / 2;
    this.fryerOilMesh.position.set(0, h * 0.5 - 0.05, 0);
    fryerGroup.add(this.fryerOilMesh);

    // Framed stainless wire mesh fryer basket dipped in hot oil
    this.fryerBasketGroup = new THREE.Group();
    this.fryerBasketGroup.position.set(0, h * 0.5 - 0.01, 0);
    const basketW = w - 0.56;
    const basketD = d - 0.56;
    const basketH = 0.22;
    const chromeRimMat = createToonMaterial('#E2E8F0', { glossy: 0.7 });
    const basketRim = new THREE.Mesh(
      this.createRoundedFrameGeometry(basketW, 0.045, basketD, 0.045, 0.12, 0.01),
      chromeRimMat
    );
    basketRim.position.set(0, basketH * 0.5, 0);
    this.fryerBasketGroup.add(basketRim);
    // Cross wire mesh grid along both X and Z
    for (let i = -2; i <= 2; i++) {
      const wireZ = new THREE.Mesh(new THREE.BoxGeometry(basketW - 0.06, 0.016, 0.018), chromeRimMat);
      wireZ.position.set(0, -0.02, i * 0.24);
      this.fryerBasketGroup.add(wireZ);
    }
    for (let i = -3; i <= 3; i++) {
      const wireX = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, basketD - 0.06), chromeRimMat);
      wireX.position.set(i * 0.25, -0.02, 0);
      this.fryerBasketGroup.add(wireX);
    }

    // Fryer basket bold ergonomic handle extending cleanly forward
    const handleMat = createToonMaterial('#191B22', { glossy: 0.4 });
    const handleRod = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.045, 0.68, 10), handleMat);
    handleRod.rotation.x = Math.PI / 3;
    handleRod.position.set(0, 0.25, d * 0.5 + 0.16);
    this.fryerBasketGroup.add(handleRod);
    fryerGroup.add(this.fryerBasketGroup);

    // Front temperature dial & indicator LED
    const knobMat = createToonMaterial('#334155');
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12), knobMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(-0.5, 0, d * 0.5 + 0.04);
    fryerGroup.add(knob);

    const ledMat = createToonMaterial('#10B981', { emissive: '#10B981', emissiveIntensity: 1.2 });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), ledMat);
    led.position.set(0.5, 0, d * 0.5 + 0.04);
    fryerGroup.add(led);

    this.group.add(fryerGroup);
  }

  // --------------------------------------------------------------------------
  // 6. Bamboo Chop Board + Cleaver Knife
  // --------------------------------------------------------------------------
  private buildBambooChopBoard(): void {
    const boardGroup = new THREE.Group();
    boardGroup.name = 'BambooChopBoard';

    // CHOP_BOARD = { x: 268, y: 414, w: 248, h: 206 }
    const wx = toWorldX(268 + 124);
    const wz = toWorldZ(414 + 103);
    const w = 2.48;
    const d = 2.06;
    const h = 0.16;

    boardGroup.position.set(wx, h * 0.5, wz);
    this.addContactShadowSkirt(boardGroup, w, d, -h * 0.5 + 0.004, 0.42, 0.18);

    // Rounded butcher bamboo block with matte wood preset!
    const bambooLightMat = createToonMaterial(TOON_PALETTE.bambooLight, { materialPreset: 'wood' });
    const bambooDarkMat = createToonMaterial(TOON_PALETTE.bambooDark, { materialPreset: 'wood' });

    const baseBoard = new THREE.Mesh(this.createRoundedBoxGeometry(w, h, d, 0.18, 0.03), bambooLightMat);
    baseBoard.castShadow = true;
    baseBoard.receiveShadow = true;
    boardGroup.add(baseBoard);
    boardGroup.add(createOutlineMesh(baseBoard, 0.02));

    // Rounded paddle grip tab on left edge
    const paddleHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, h * 0.78, 14), bambooDarkMat);
    paddleHandle.position.set(-w * 0.5 - 0.10, 0, 0);
    paddleHandle.castShadow = true;
    boardGroup.add(paddleHandle);

    // Bamboo strip stripes
    const stripeCount = 6;
    const stripeStep = d / stripeCount;
    for (let i = 0; i < stripeCount; i += 2) {
      const sz = -d * 0.5 + (i + 0.5) * stripeStep;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.01, stripeStep * 0.9), bambooDarkMat);
      stripe.position.set(0, h * 0.5 + 0.005, sz);
      boardGroup.add(stripe);
    }

    // Perimeter recessed juice groove
    const grooveMat = createToonMaterial('#A17D46');
    const gw = 0.04;
    const topG = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.015, gw), grooveMat);
    topG.position.set(0, h * 0.5 + 0.008, -d * 0.5 + 0.16);
    boardGroup.add(topG);

    const botG = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.015, gw), grooveMat);
    botG.position.set(0, h * 0.5 + 0.008, d * 0.5 - 0.16);
    boardGroup.add(botG);

    // Chef Cleaver Blade resting cleanly atop bamboo board (never sinks during chop bounce!)
    const knifeGroup = new THREE.Group();
    knifeGroup.name = 'CleaverKnife';
    knifeGroup.position.set(0.35, h * 0.5 + 0.23, 0);

    // Heavy steel cleaver rectangular blade
    const bladeMat = createToonMaterial('#CBD5E1');
    const bladeGeom = new THREE.BoxGeometry(1.2, 0.42, 0.035);
    const bladeMesh = new THREE.Mesh(bladeGeom, bladeMat);
    bladeMesh.castShadow = true;
    knifeGroup.add(bladeMesh);
    knifeGroup.add(createOutlineMesh(bladeMesh, 0.038, TOON_PALETTE.inkOutline, true));

    // Wooden handle with brass rivets
    const handleWoodMat = createToonMaterial('#78350F');
    const handleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.08), handleWoodMat);
    handleMesh.position.set(0.85, 0.08, 0);
    handleMesh.castShadow = true;
    knifeGroup.add(handleMesh);

    // Brass rivets on handle
    const rivetMat = createToonMaterial('#F59E0B');
    const rivet1 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.09, 8), rivetMat);
    rivet1.rotation.x = Math.PI / 2;
    rivet1.position.set(0.72, 0.08, 0);
    knifeGroup.add(rivet1);

    const rivet2 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.09, 8), rivetMat);
    rivet2.rotation.x = Math.PI / 2;
    rivet2.position.set(0.96, 0.08, 0);
    knifeGroup.add(rivet2);

    knifeGroup.rotation.y = -0.15;
    boardGroup.add(knifeGroup);
    this.knifeMesh = knifeGroup;

    // Fresh chopped tomato dice & herb flecks tucked in upper-left corner of chop board
    const bitTomMat = createToonMaterial(TOON_PALETTE.tomatoSkin, { glossy: 0.8 });
    const bitHerbMat = createToonMaterial(TOON_PALETTE.lettuceLeaf);
    for (const [bx, bz] of [[-0.82, -0.62], [-0.66, -0.72], [-0.90, -0.48]]) {
      const bit = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.11), bitTomMat);
      bit.position.set(bx, h * 0.5 + 0.04, bz);
      bit.rotation.y = bx * 2.0;
      boardGroup.add(bit);
    }
    for (const [hx, hz] of [[-0.62, -0.52], [-0.74, -0.60], [-0.52, -0.66]]) {
      const herb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.06), bitHerbMat);
      herb.position.set(hx, h * 0.5 + 0.02, hz);
      herb.rotation.y = hx * 3.1;
      boardGroup.add(herb);
    }

    this.group.add(boardGroup);
  }

  // --------------------------------------------------------------------------
  // 7. Sauce Caddy
  // --------------------------------------------------------------------------
  private buildSauceCaddy(): void {
    const caddyGroup = new THREE.Group();
    caddyGroup.name = 'SauceCaddy';

    // SAUCE_CADDY = { x: 268, y: 638, w: 248, h: 230 }
    const wx = toWorldX(268 + 124);
    const wz = toWorldZ(638 + 115);
    const w = 2.48;
    const d = 2.30;
    const h = 0.26;

    caddyGroup.position.set(wx, h * 0.5, wz);
    this.addContactShadowSkirt(caddyGroup, w, d, -h * 0.5 + 0.004, 0.48, 0.22);

    // Rounded wooden caddy tray body
    const woodMat = createToonMaterial('#A2653E', { materialPreset: 'wood' });
    const trayBase = new THREE.Mesh(this.createRoundedBoxGeometry(w, h, d, 0.22, 0.035), woodMat);
    trayBase.castShadow = true;
    trayBase.receiveShadow = true;
    caddyGroup.add(trayBase);
    caddyGroup.add(createOutlineMesh(trayBase, 0.02));

    // 3 circular socket dock rings matching ClumsyChef bottle homes (-0.76, 0, +0.76 at z=+0.11)
    const socketConfigs = [
      { x: -0.76, ringColor: TOON_PALETTE.ketchup },
      { x: 0.0, ringColor: '#0284C7' }, // Sky-blue Mayo socket ring so white bottle stands out cleanly
      { x: 0.76, ringColor: TOON_PALETTE.mustard },
    ];

    socketConfigs.forEach(sock => {
      const socketWellMat = createToonMaterial('#5C3216');
      const wellMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 18), socketWellMat);
      wellMesh.position.set(sock.x, h * 0.5 + 0.015, 0.11);
      caddyGroup.add(wellMesh);

      const ringMat = createToonMaterial(sock.ringColor, { glossy: 0.55 });
      const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 8, 24), ringMat);
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.set(sock.x, h * 0.5 + 0.025, 0.11);
      caddyGroup.add(ringMesh);
    });

    // Crisp printed 3D enameled nameplates right in front of each bottle socket + SPREADS header plaque
    const spreadsTitle = this.createSignMesh('SPREADS', '#5C3216', '#FFF7EB', '#D97706', 1.24, 0.30, 44);
    spreadsTitle.position.set(0, h * 0.5 + 0.015, -0.45);
    caddyGroup.add(spreadsTitle);

    const bottleLabels: Array<{ x: number; text: string; bg: string; fg: string; border: string }> = [
      { x: -0.76, text: 'KETCHUP', bg: TOON_PALETTE.ketchup, fg: '#FFFFFF', border: '#7F1D1D' },
      { x: 0.0, text: 'MAYO', bg: '#0284C7', fg: '#FFFFFF', border: '#0C4A6E' },
      { x: 0.76, text: 'MUSTARD', bg: TOON_PALETTE.mustard, fg: '#291507', border: '#78350F' },
    ];
    for (const lbl of bottleLabels) {
      const sign = this.createSignMesh(lbl.text, lbl.bg, lbl.fg, lbl.border, 0.72, 0.25, 38);
      sign.position.set(lbl.x, h * 0.5 + 0.018, 0.76);
      caddyGroup.add(sign);
    }

    // Carry handle tucked neatly along the BACK edge (z = -0.86) so it NEVER intersects any bottle!
    const handleMat = createToonMaterial(TOON_PALETTE.chromeMetal, { glossy: 0.75 });
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8), handleMat);
    postL.position.set(-0.92, h * 0.5 + 0.27, -0.86);
    caddyGroup.add(postL);
    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8), handleMat);
    postR.position.set(0.92, h * 0.5 + 0.27, -0.86);
    caddyGroup.add(postR);
    const topGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.92, 10), handleMat);
    topGrip.rotation.z = Math.PI / 2;
    topGrip.position.set(0, h * 0.5 + 0.54, -0.86);
    caddyGroup.add(topGrip);

    this.group.add(caddyGroup);
  }

  // --------------------------------------------------------------------------
  // 8. Cast-Iron Grill
  // --------------------------------------------------------------------------
  private buildCastIronGrill(): void {
    const grillGroup = new THREE.Group();
    grillGroup.name = 'CastIronGrill';

    // GRILL_RECT = { x: 542, y: 204, w: 430, h: 256 }
    const wx = toWorldX(542 + 215);
    const wz = toWorldZ(204 + 128);
    const w = 4.30;
    const d = 2.56;
    const h = 0.28;

    grillGroup.position.set(wx, h * 0.5, wz);
    this.addContactShadowSkirt(grillGroup, w, d, -h * 0.5 + 0.004, 0.58, 0.28);

    // Seamless rounded cast-iron outer frame + raised beveled lip (Rule 1: cast-iron preset)
    const frameMat = createToonMaterial(TOON_PALETTE.castIron, { materialPreset: 'cast-iron' });
    const wallThick = 0.16;

    const grillFrame = new THREE.Mesh(
      this.createRoundedFrameGeometry(w, h, d, wallThick, 0.20, 0.03),
      frameMat
    );
    grillFrame.castShadow = true;
    grillFrame.receiveShadow = true;
    grillGroup.add(grillFrame);

    // Recessed dark heat-brick floor
    const basinFloorMat = createToonMaterial('#1A1310');
    const basinFloor = new THREE.Mesh(new THREE.BoxGeometry(w - wallThick * 2, 0.04, d - wallThick * 2), basinFloorMat);
    basinFloor.position.set(0, -h * 0.5 + 0.02, 0);
    basinFloor.receiveShadow = true;
    grillGroup.add(basinFloor);

    // Seamless raised beveled rim lip
    const lipMat = createToonMaterial(TOON_PALETTE.castIronEdge);
    const lipFrame = new THREE.Mesh(
      this.createRoundedFrameGeometry(w + 0.10, 0.065, d + 0.10, 0.18, 0.22, 0.015),
      lipMat
    );
    lipFrame.position.set(0, h * 0.5 + 0.03, 0);
    grillGroup.add(lipFrame);

    // Recessed glowing heating coil bed in the open basin (clearly visible under grates!)
    const coilMat = createToonMaterial(TOON_PALETTE.grillGlow, {
      emissive: '#FF3B00',
      emissiveIntensity: 1.15,
    });
    const coilCount = 4;
    const coilStep = (d - 0.7) / coilCount;
    for (let c = 0; c < coilCount; c++) {
      const cz = -d * 0.5 + 0.40 + c * coilStep;
      const coil = new THREE.Mesh(new THREE.BoxGeometry(w - 0.55, 0.05, 0.09), coilMat);
      coil.position.set(0, -h * 0.5 + 0.06, cz);
      grillGroup.add(coil);
      this.grillCoils.push(coil);
    }

    // Heavy cast-iron grill grates running across the top with open gaps
    const ridgeMat = createToonMaterial(TOON_PALETTE.castIronEdge);
    const ridgeCount = 6;
    const ridgeStep = (d - 0.4) / (ridgeCount - 1);

    for (let i = 0; i < ridgeCount; i++) {
      const rz = -d * 0.5 + 0.20 + i * ridgeStep;
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(w - 0.28, 0.08, 0.12), ridgeMat);
      ridge.position.set(0, h * 0.5 + 0.04, rz);
      ridge.castShadow = true;
      ridge.receiveShadow = true;
      grillGroup.add(ridge);
    }

    // 4 Corner brass hex bolts + front stainless grease drip trough
    const bracketMat = createToonMaterial('#D97706', { glossy: 0.85 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.09, 0.20), bracketMat);
        bracket.position.set(sx * (w * 0.5 + 0.02), h * 0.5 + 0.04, sz * (d * 0.5 + 0.02));
        grillGroup.add(bracket);
      }
    }

    const dripTrough = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.4, 0.08, 0.14),
      createToonMaterial(TOON_PALETTE.chromeMetal, { glossy: 0.7 })
    );
    dripTrough.position.set(0, -h * 0.5 + 0.06, d * 0.5 + 0.07);
    grillGroup.add(dripTrough);

    // Cast-iron back splashguard rim + glowing ember chunks in basin
    const splashGuard = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.34, 0.12), createToonMaterial(TOON_PALETTE.castIronEdge, { glossy: 0.5 }));
    splashGuard.position.set(0, h * 0.5 + 0.16, -d * 0.5 + 0.02);
    splashGuard.castShadow = true;
    grillGroup.add(splashGuard);

    const emberMat = createToonMaterial('#FF5A1F', { emissive: '#FF3B00', emissiveIntensity: 1.25 });
    for (let e = 0; e < 7; e++) {
      const ember = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), emberMat);
      ember.scale.set(1.2, 0.55, 0.9);
      ember.position.set(-1.35 + e * 0.45, -h * 0.5 + 0.06, ((e % 3) - 1) * 0.38);
      grillGroup.add(ember);
    }

    // Painterly 3-Tier Anime Grease Fire Cluster (shown smoothly when fireLevel > 0)
    this.grillFireGroup = new THREE.Group();
    this.grillFireGroup.name = 'GrillAnimeFire';
    this.grillFireGroup.position.set(0, h * 0.5 + 0.08, 0);
    this.grillFireGroup.visible = false;
    const flameMat = createFlameShader();
    const flameSpecs = [
      { x: 0, z: 0, w: 1.5, h: 1.65, ry: 0 },
      { x: -0.45, z: 0.18, w: 1.15, h: 1.35, ry: Math.PI / 3 },
      { x: 0.48, z: -0.15, w: 1.2, h: 1.4, ry: -Math.PI / 3 },
      { x: 0.05, z: 0.05, w: 1.45, h: 1.55, ry: Math.PI / 2 },
    ];
    flameSpecs.forEach((f) => {
      const planeGeom = new THREE.PlaneGeometry(f.w, f.h, 4, 8);
      planeGeom.translate(0, f.h * 0.5, 0);
      const plane = new THREE.Mesh(planeGeom, flameMat);
      plane.position.set(f.x, 0, f.z);
      plane.rotation.y = f.ry;
      plane.castShadow = false;
      this.grillFireGroup!.add(plane);
    });
    grillGroup.add(this.grillFireGroup);

    this.group.add(grillGroup);
  }

  // --------------------------------------------------------------------------
  // 9. Teamwork Pass Tray
  // --------------------------------------------------------------------------
  private buildTeamworkPassTray(): void {
    const passGroup = new THREE.Group();
    passGroup.name = 'TeamworkPassTray';

    // PASS_ZONE = { x: 996, y: 204, w: 340, h: 256 }
    const wx = toWorldX(996 + 170);
    const wz = toWorldZ(204 + 128);
    const w = 3.40;
    const d = 2.56;
    const h = 0.18;

    passGroup.position.set(wx, h * 0.5, wz);
    this.addContactShadowSkirt(passGroup, w, d, -h * 0.5 + 0.004, 0.46, 0.22);

    // Hammered pewter-bronze rounded tray base + dusty sage enamel insert + side brass handles
    const pewterMat = createToonMaterial('#C9C0B1', { materialPreset: 'metal', glossy: 0.5 });
    const trayMesh = new THREE.Mesh(this.createRoundedBoxGeometry(w, h, d, 0.24, 0.035), pewterMat);
    trayMesh.castShadow = true;
    trayMesh.receiveShadow = true;
    passGroup.add(trayMesh);
    passGroup.add(createOutlineMesh(trayMesh, 0.02));

    const rimMat = createToonMaterial('#A99F8F', { glossy: 0.4 });
    const passRim = new THREE.Mesh(
      this.createRoundedFrameGeometry(w + 0.04, 0.075, d + 0.04, 0.16, 0.25, 0.02),
      rimMat
    );
    passRim.position.set(0, h * 0.5 + 0.025, 0);
    passRim.castShadow = true;
    passGroup.add(passRim);

    // Hammered brass pass handles on left/right sides
    const brassHandleMat = createToonMaterial('#D97706', { glossy: 0.8 });
    for (const sx of [-1, 1]) {
      const hGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.85, 10), brassHandleMat);
      hGrip.rotation.x = Math.PI / 2;
      hGrip.position.set(sx * (w * 0.5 + 0.14), h * 0.5 + 0.03, 0);
      passGroup.add(hGrip);
    }

    // Desaturated French dusty-sage rounded enamel inner deck
    const sageMat = createToonMaterial('#5D8B75', { glossy: 0.25 });
    const innerTray = new THREE.Mesh(this.createRoundedBoxGeometry(w - 0.28, 0.03, d - 0.28, 0.18, 0.01), sageMat);
    innerTray.position.set(0, h * 0.5 + 0.015, 0);
    innerTray.receiveShadow = true;
    passGroup.add(innerTray);

    // Warm cream ceramic pass coaster with subtle PASS double-arrow sign
    const centerPlateMat = createToonMaterial('#F4EDE0');
    const centerRest = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.03, 24), centerPlateMat);
    centerRest.position.set(0, h * 0.5 + 0.035, 0);
    centerRest.receiveShadow = true;
    passGroup.add(centerRest);

    const passSign = this.createSignMesh('⇄ PASS', '#5D8B75', '#FFF8EC', '#3D5E4E', 1.18, 0.30, 42);
    passSign.position.set(0, h * 0.5 + 0.055, 0.92);
    passGroup.add(passSign);

    this.group.add(passGroup);
  }

  // --------------------------------------------------------------------------
  // 10. Assembly Prep Counter Area & Plate Slots
  // --------------------------------------------------------------------------
  private buildAssemblyPrepArea(): void {
    const prepGroup = new THREE.Group();
    prepGroup.name = 'AssemblyPrepArea';

    // PREP_RECT = { x: 542, y: 486, w: 794, h: 382 }
    const wx = toWorldX(542 + 397);
    const wz = toWorldZ(486 + 191);
    const w = 7.94;
    const d = 3.82;

    prepGroup.position.set(wx, 0.04, wz);

    // Smooth Rounded Mediterranean Limestone Prep Inlay
    const trimMat = createToonMaterial('#B5A38C');
    const prepGrout = new THREE.Mesh(this.createRoundedBoxGeometry(w, 0.04, d, 0.24, 0.015), trimMat);
    prepGrout.receiveShadow = true;
    prepGroup.add(prepGrout);

    const stoneMat = createToonMaterial('#EFE4D2', { glossy: 0.22 });
    const stoneSlab = new THREE.Mesh(this.createRoundedBoxGeometry(w - 0.16, 0.028, d - 0.14, 0.20, 0.01), stoneMat);
    stoneSlab.position.set(0, 0.018, 0);
    stoneSlab.receiveShadow = true;
    prepGroup.add(stoneSlab);

    // Subtle recessed warm brass inlay divider strips framing the 3 plate coasters
    const inlayMat = createToonMaterial('#D2BEA3');
    for (const sx of [-1.32, 1.32]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.028, d - 0.4), inlayMat);
      strip.position.set(sx, 0.018, 0);
      prepGroup.add(strip);
    }

    // Delicate dusty-flour chef puffs on prep counter beside plate stations
    const flourMat = createToonMaterial('#FAF6EE', { transparent: true, opacity: 0.72 });
    for (const [fx, fz, fr] of [
      [-1.7, 0.9, 0.26],
      [1.2, -0.85, 0.22],
      [0.2, 1.15, 0.18],
    ]) {
      const flour = new THREE.Mesh(new THREE.CylinderGeometry(fr, fr * 1.15, 0.008, 12), flourMat);
      flour.position.set(fx, 0.028, fz);
      prepGroup.add(flour);
    }

    // 3 Dedicated Plate Slot Rings
    // PLATE_SLOTS = [ { x: 672, y: 682 }, { x: 934, y: 682 }, { x: 1196, y: 682 } ]
    const slotXPositions = [672, 934, 1196];
    const slotY = 682;

    slotXPositions.forEach((sx, idx) => {
      const slotWorldX = toWorldX(sx);
      const slotWorldZ = toWorldZ(slotY);

      // Woven rattan placemat rim + warm cream linen center pad (amber highlight on center Express slot!)
      const coasterColor = idx === 1 ? '#F7E7B4' : '#FBF6EA';
      const ringColor = idx === 1 ? '#D97706' : '#8F6A4A';
      const outerRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.98, 0.98, 0.02, 42),
        createToonMaterial(ringColor)
      );
      outerRing.position.set(slotWorldX, 0.045, slotWorldZ);
      outerRing.receiveShadow = true;
      this.group.add(outerRing);

      const matGeom = new THREE.CylinderGeometry(0.86, 0.86, 0.026, 42);
      const matMaterial = createToonMaterial(coasterColor, { glossy: 0.22 });
      const slotMatMesh = new THREE.Mesh(matGeom, matMaterial);
      slotMatMesh.position.set(slotWorldX, 0.052, slotWorldZ);
      slotMatMesh.receiveShadow = true;
      this.group.add(slotMatMesh);
    });

    this.group.add(prepGroup);
  }

  /**
   * Helper to build a glazed off-white bistro ceramic plate.
   */
  public createCeramicPlateMesh(): THREE.Group {
    const plateGroup = new THREE.Group();
    plateGroup.name = 'CeramicPlate';

    // Off-white glazed ceramic material
    const plateMat = createToonMaterial('#FDFBF7');

    // Plate rim bevel ring (high-segment smooth porcelain)
    const rimGeom = new THREE.CylinderGeometry(0.84, 0.76, 0.08, 44);
    const rimMesh = new THREE.Mesh(rimGeom, plateMat);
    rimMesh.castShadow = true;
    rimMesh.receiveShadow = true;
    plateGroup.add(rimMesh);
    plateGroup.add(createOutlineMesh(rimMesh, 0.022, TOON_PALETTE.inkOutline, true));

    // Recessed food well
    const wellMat = createToonMaterial('#F3EDE2');
    const wellMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.04, 40), wellMat);
    wellMesh.position.set(0, 0.025, 0);
    wellMesh.receiveShadow = true;
    plateGroup.add(wellMesh);

    // Subtle blue bistro rim pin-stripe
    const stripeMat = createToonMaterial('#3B82F6');
    const stripeMesh = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.015, 8, 44), stripeMat);
    stripeMesh.rotation.x = Math.PI / 2;
    stripeMesh.position.set(0, 0.045, 0);
    plateGroup.add(stripeMesh);

    return plateGroup;
  }

  // --------------------------------------------------------------------------
  // 11. Retro 3-Flavor Soda Fountain (Back Cabinet + Exposed Front Cup Ledge!)
  // --------------------------------------------------------------------------
  private buildSodaFountain(): void {
    const fountainGroup = new THREE.Group();
    fountainGroup.name = 'SodaFountain';

    // Cabinet occupies ONLY back half (y = 398..494, center y = 446), leaving y = 510..635 OPEN in front for cup pouring & pickup!
    const wx = toWorldX(1488);
    const wz = toWorldZ(446);
    const w = 2.64;
    const d = 0.96;
    const h = 1.08;

    fountainGroup.position.set(wx, h * 0.5, wz);
    this.addContactShadowSkirt(fountainGroup, w, d, -h * 0.5 + 0.004, 0.56, 0.24);

    // Retro 1950s Cream & Dusty-Mint Pill-Shaped Dispenser
    const creamMat = createToonMaterial('#FFF5E4', { materialPreset: 'porcelain', glossy: 0.52 });
    const mintDinerMat = createToonMaterial('#6FB3A3', { materialPreset: 'porcelain', glossy: 0.62 });
    const bodyBox = new THREE.Mesh(this.createRoundedBoxGeometry(w, h, d, 0.42, 0.04), creamMat);
    bodyBox.castShadow = true;
    bodyBox.receiveShadow = true;
    fountainGroup.add(bodyBox);
    fountainGroup.add(createOutlineMesh(bodyBox, 0.020));

    // Dusty-mint rounded retro waist band + pill awning canopy
    const wrapBand = new THREE.Mesh(this.createRoundedBoxGeometry(w + 0.04, 0.24, d + 0.04, 0.44, 0.02), mintDinerMat);
    wrapBand.position.y = -0.14;
    fountainGroup.add(wrapBand);

    const canopyMesh = new THREE.Mesh(this.createRoundedBoxGeometry(w + 0.16, 0.18, d + 0.34, 0.42, 0.03), mintDinerMat);
    canopyMesh.position.set(0, h * 0.5 + 0.08, 0.12);
    canopyMesh.castShadow = true;
    fountainGroup.add(canopyMesh);

    const neonBar = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.84, 0.065, 0.075),
      createToonMaterial('#FDE68A', { emissive: '#F59E0B', emissiveIntensity: 0.52 })
    );
    neonBar.position.set(0, h * 0.5 + 0.08, d * 0.5 + 0.30);
    fountainGroup.add(neonBar);

    // 3 Widely Spaced Color-Coded Dispensers (Cola Left, Orange Center, Berry Right)
    // Visible from BOTH top-down camera (angled top domes!) and front!
    const flavorSpouts = [
      { flavor: 'cola', label: 'COLA', fg: '#FFFFFF', border: '#7F1D1D', color: TOON_PALETTE.colaCup, x: -0.82 },
      { flavor: 'orange', label: 'ORANGE', fg: '#FFFFFF', border: '#9A3412', color: TOON_PALETTE.orangeCup, x: 0.0 },
      { flavor: 'berry', label: 'BERRY', fg: '#FFFFFF', border: '#831843', color: TOON_PALETTE.berryCup, x: 0.82 },
    ];

    flavorSpouts.forEach(sp => {
      // Bright glowing top-visible flavor button dome atop overhanging canopy
      const topBtn = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.28, 0.10, 16),
        createToonMaterial(sp.color, { emissive: sp.color, emissiveIntensity: 0.45, glossy: 0.8 })
      );
      topBtn.position.set(sp.x, h * 0.5 + 0.20, 0.14);
      fountainGroup.add(topBtn);

      // Printed top dome flavor badge ("COLA", "ORANGE", "BERRY")
      const topSign = this.createSignMesh(sp.label, sp.color, sp.fg, sp.border, 0.72, 0.24, 40);
      topSign.position.set(sp.x, h * 0.5 + 0.26, 0.14);
      fountainGroup.add(topSign);

      // Front backlit flavor emblem badge
      const badgeMat = createToonMaterial(sp.color, { emissive: sp.color, emissiveIntensity: 0.5, glossy: 0.8 });
      const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.05, 16), badgeMat);
      badge.rotation.x = Math.PI / 2;
      badge.position.set(sp.x, 0.24, d * 0.5 + 0.04);
      fountainGroup.add(badge);

      // Push lever paddle & chrome nozzle extending forward over the open front tray
      const leverMat = createToonMaterial('#94A3B8', { glossy: 0.7 });
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.18), leverMat);
      lever.position.set(sp.x, 0.0, d * 0.5 + 0.10);
      fountainGroup.add(lever);

      const spoutMat = createToonMaterial(TOON_PALETTE.chromeMetal, { glossy: 0.85 });
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.042, 0.20, 12), spoutMat);
      spout.position.set(sp.x, -0.22, d * 0.5 + 0.22);
      fountainGroup.add(spout);

      // Matching flavor cup coaster pad + printed coaster name directly under spout in front of machine!
      const coasterPad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.34, 0.025, 18),
        createToonMaterial(sp.color, { glossy: 0.5 })
      );
      coasterPad.position.set(sp.x, -h * 0.5 + 0.14, d * 0.5 + 0.92);
      fountainGroup.add(coasterPad);

      const coasterSign = this.createSignMesh(sp.label, sp.color, sp.fg, sp.border, 0.68, 0.22, 36);
      coasterSign.position.set(sp.x, -h * 0.5 + 0.16, d * 0.5 + 1.28);
      fountainGroup.add(coasterSign);
    });

    // Exposed Open Front Cup Drip Tray nested inside fountainGroup at DRINK_TRAY_POS = { x: 1488, y: 586 }
    const trayWorldZ = toWorldZ(586);
    const trayGroup = new THREE.Group();
    trayGroup.position.set(0, -h * 0.5 + 0.06, trayWorldZ - wz);

    const trayBaseMat = createToonMaterial('#64748B', { glossy: 0.5 });
    const trayBase = new THREE.Mesh(this.createRoundedBoxGeometry(2.58, 0.12, 1.24, 0.22, 0.02), trayBaseMat);
    trayBase.castShadow = true;
    trayBase.receiveShadow = true;
    trayGroup.add(trayBase);

    const grillMat = createToonMaterial(TOON_PALETTE.chromeMetal, { glossy: 0.7 });
    const drainGrill = new THREE.Mesh(this.createRoundedBoxGeometry(2.38, 0.035, 1.04, 0.16, 0.01), grillMat);
    drainGrill.position.set(0, 0.065, 0);
    trayGroup.add(drainGrill);
    fountainGroup.add(trayGroup);

    // Dynamic Pouring Stream (aligned to exposed front tray y=586 and shifts X per flavor!)
    const streamGeom = new THREE.CylinderGeometry(0.052, 0.045, 0.65, 12);
    this.drinkStreamMat = createToonMaterial('#7F1D1D', {
      transparent: true,
      opacity: 0.92,
      emissive: '#DC2626',
      emissiveIntensity: 0.45,
    });
    this.drinkStreamMesh = new THREE.Mesh(streamGeom, this.drinkStreamMat);
    this.drinkStreamMesh.position.set(wx, 0.44, trayWorldZ);
    this.drinkStreamMesh.visible = false;
    this.group.add(this.drinkStreamMesh);

    this.group.add(fountainGroup);
  }

  // --------------------------------------------------------------------------
  // 12. Delivery Conveyor Belt
  // --------------------------------------------------------------------------
  private buildDeliveryConveyorBelt(): void {
    const beltGroup = new THREE.Group();
    beltGroup.name = 'DeliveryConveyorBelt';

    // BELT_RECT = { x: 1364, y: 204, w: 476, h: 176 }
    const wx = toWorldX(1364 + 238);
    const wz = toWorldZ(204 + 88);
    const w = 4.76;
    const d = 1.76;
    const h = 0.22;

    beltGroup.position.set(wx, h * 0.5, wz);
    this.addContactShadowSkirt(beltGroup, w, d, -h * 0.5 + 0.004, 0.54, 0.24);

    // Rounded industrial conveyor steel chassis frame + smooth guide rails
    const steelMat = createToonMaterial('#475569', { materialPreset: 'metal' });
    const chassis = new THREE.Mesh(this.createRoundedBoxGeometry(w, h, d, 0.22, 0.03), steelMat);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    beltGroup.add(chassis);
    beltGroup.add(createOutlineMesh(chassis, 0.02));

    // Raised rounded safety guide rails along top & bottom
    const railMat = createToonMaterial('#E2E8F0', { glossy: 0.6 });
    const topRail = new THREE.Mesh(this.createRoundedBoxGeometry(w - 0.14, 0.12, 0.12, 0.05, 0.02), railMat);
    topRail.position.set(0, h * 0.5 + 0.05, -d * 0.5 + 0.08);
    beltGroup.add(topRail);

    const botRail = new THREE.Mesh(this.createRoundedBoxGeometry(w - 0.14, 0.12, 0.12, 0.05, 0.02), railMat);
    botRail.position.set(0, h * 0.5 + 0.05, d * 0.5 - 0.08);
    beltGroup.add(botRail);

    // Rollers at left and right edges
    const rollerMat = createToonMaterial('#94A3B8');
    const leftRoller = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, d - 0.2, 16), rollerMat);
    leftRoller.rotation.x = Math.PI / 2;
    leftRoller.position.set(-w * 0.5 + 0.12, 0, 0);
    beltGroup.add(leftRoller);

    const rightRoller = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, d - 0.2, 16), rollerMat);
    rightRoller.rotation.x = Math.PI / 2;
    rightRoller.position.set(w * 0.5 - 0.12, 0, 0);
    beltGroup.add(rightRoller);

    // UV-Scrolling TSL Conveyor Belt Surface (Dark Charcoal Slats + Glowing Emerald Chevrons)
    const beltSurfaceMat = createConveyorBeltShader();
    const beltSurface = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.36, d - 0.28), beltSurfaceMat);
    beltSurface.rotation.x = -Math.PI / 2;
    beltSurface.position.set(0, h * 0.5 + 0.014, 0);
    beltSurface.receiveShadow = true;
    beltGroup.add(beltSurface);

    this.group.add(beltGroup);
  }

  // --------------------------------------------------------------------------
  // 13. Brass Service Bell & Kitchen Trash Can
  // --------------------------------------------------------------------------
  private buildServiceBell(): void {
    const bellGroup = new THREE.Group();
    bellGroup.name = 'ServiceBell';

    // BELL_POS = { x: 1738, y: 468, r: 44 }
    const wx = toWorldX(1738);
    const wz = toWorldZ(468);

    bellGroup.position.set(wx, 0.08, wz);
    this.addContactShadowSkirt(bellGroup, 1.15, 1.15, -0.072, 0.50, 0.16);

    // Turned dark mahogany base
    const baseMat = createToonMaterial('#5C2E14', { materialPreset: 'wood' });
    const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.58, 0.08, 24), baseMat);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    bellGroup.add(baseMesh);
    bellGroup.add(createOutlineMesh(baseMesh, 0.025));

    // Polished domed brass bell
    const brassMat = createToonMaterial('#F59E0B', { materialPreset: 'metal', glossy: 0.85 });
    const domeGeom = new THREE.SphereGeometry(0.44, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    this.bellDome = new THREE.Mesh(domeGeom, brassMat);
    this.bellDome.position.set(0, 0.04, 0);
    this.bellDome.castShadow = true;
    bellGroup.add(this.bellDome);
    bellGroup.add(createOutlineMesh(this.bellDome, 0.03, TOON_PALETTE.inkOutline, true));

    // Brass top plunger pin
    const pinMat = createToonMaterial('#D97706');
    this.bellPlunger = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 12), pinMat);
    this.bellPlunger.position.set(0, 0.52, 0);
    this.bellPlunger.castShadow = true;
    bellGroup.add(this.bellPlunger);

    this.group.add(bellGroup);
  }

  private buildTrashCan(): void {
    const trashGroup = new THREE.Group();
    trashGroup.name = 'KitchenTrashCan';

    // TRASH_POS = { x: 1738, y: 790, r: 54 }
    const wx = toWorldX(1738);
    const wz = toWorldZ(790);
    const h = 0.85;
    const r = 0.58;

    trashGroup.position.set(wx, h * 0.5, wz);
    this.addContactShadowSkirt(trashGroup, r * 2.0, r * 2.0, -h * 0.5 + 0.004, 0.58, 0.22);

    // Stainless ribbed kitchen pedal bin cylinder
    const binMat = createToonMaterial('#94A3B8', { materialPreset: 'metal', glossy: 0.65 });
    const binMesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.92, h, 24), binMat);
    binMesh.castShadow = true;
    binMesh.receiveShadow = true;
    trashGroup.add(binMesh);
    trashGroup.add(createOutlineMesh(binMesh, 0.025, TOON_PALETTE.inkOutline, true));

    // Dark rubber base ring
    const baseRingMat = createToonMaterial('#1E293B');
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(r * 0.94, 0.04, 8, 24), baseRingMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.set(0, -h * 0.5 + 0.04, 0);
    trashGroup.add(baseRing);

    // Recessed dark chute interior
    const openingMat = createToonMaterial('#0F172A');
    const openingMesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r * 0.75, 0.04, 20), openingMat);
    openingMesh.position.set(0, h * 0.5 + 0.01, 0);
    trashGroup.add(openingMesh);

    // Chrome foot pedal at bottom
    const pedalMat = createToonMaterial(TOON_PALETTE.chromeMetal);
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.22), pedalMat);
    pedal.position.set(0, -h * 0.5 + 0.04, r + 0.1);
    pedal.castShadow = true;
    trashGroup.add(pedal);

    this.group.add(trashGroup);
  }

  private buildOilSlickHazard(): void {
    const slickMat = createOliveOilSlickMaterial();
    const slickGeom = new THREE.PlaneGeometry(2.6, 2.0);
    slickGeom.rotateX(-Math.PI / 2);
    this.oilSlickMesh = new THREE.Mesh(slickGeom, slickMat);
    this.oilSlickMesh.name = 'OliveOilSlick';
    this.oilSlickMesh.position.set(toWorldX(940), 0.068, toWorldZ(660));
    this.oilSlickMesh.visible = false;
    this.group.add(this.oilSlickMesh);
  }

  // --------------------------------------------------------------------------
  // Runtime State Updates & Station Animations
  // --------------------------------------------------------------------------
  public update(dt: number, state: KitchenVisualState): void {
    const nowSec = performance.now() * 0.001;
    // 1. Cleaver Knife Chop-Chop Animation
    if (this.knifeMesh) {
      if (state.knifeChopAnim > 0) {
        const chopPitch = Math.sin(state.knifeChopAnim * Math.PI * 4) * 0.35;
        this.knifeMesh.rotation.z = chopPitch;
      } else {
        this.knifeMesh.rotation.z = THREE.MathUtils.lerp(this.knifeMesh.rotation.z, 0, Math.min(1, dt * 10));
      }
    }

    // 2. Brass Service Bell Bounce
    if (this.bellPlunger && this.bellDome) {
      if (state.bellBounce > 0.01) {
        this.bellPlunger.position.y = 0.52 - state.bellBounce * 0.14;
        this.bellDome.scale.set(1 + state.bellBounce * 0.1, 1 - state.bellBounce * 0.15, 1 + state.bellBounce * 0.1);
      } else {
        this.bellPlunger.position.y = 0.52;
        this.bellDome.scale.set(1, 1, 1);
      }
    }

    // 3. Cast-Iron Grill Heat Coils Glow + Painterly Anime Grease Fire
    if (this.grillCoils.length > 0) {
      const heatMultiplier = state.fireLevel > 0 ? 1.85 : (state.feverActive ? 1.45 : (0.85 + (state.grillHeatGlow ?? 0) * 0.6));
      const pulse = 0.8 + Math.sin(nowSec * 8.0) * 0.25;
      this.grillCoils.forEach((coil) => {
        const uEmInt = (coil.material as THREE.Material).userData?.uEmissiveIntensity as { value: number } | undefined;
        if (uEmInt) uEmInt.value = heatMultiplier * pulse;
      });
    }
    if (this.grillFireGroup) {
      if (state.fireLevel > 0.02) {
        this.grillFireGroup.visible = true;
        const fireScale = Math.min(1.55, 0.55 + state.fireLevel * 0.85);
        this.grillFireGroup.scale.set(fireScale, fireScale * (1.0 + Math.sin(nowSec * 15.0) * 0.08), fireScale);
      } else {
        this.grillFireGroup.visible = false;
      }
    }

    // 4. Shimmering Olive Oil Slick Hazard
    if (this.oilSlickMesh) {
      if (state.oilTimer > 0.02) {
        this.oilSlickMesh.visible = true;
        const pop = Math.min(1.0, state.oilTimer * 2.5);
        this.oilSlickMesh.scale.set(pop, 1, pop * (0.95 + Math.sin(nowSec * 3.0) * 0.04));
      } else {
        this.oilSlickMesh.visible = false;
      }
    }

    // 5. Retro Soda Fountain Dynamic Stream (positioned over exposed front tap lane!)
    if (this.drinkStreamMesh && this.drinkStreamMat) {
      if (state.drinkFilling) {
        this.drinkStreamMesh.visible = true;
        const flavorOffset =
          state.drinkFlavor === 'cola' ? -0.82 : state.drinkFlavor === 'orange' ? 0.0 : 0.82;
        this.drinkStreamMesh.position.x = toWorldX(1488) + flavorOffset;
        const streamColor = state.drinkFlavor === 'cola'
          ? '#7F1D1D'
          : state.drinkFlavor === 'orange'
            ? '#EA580C'
            : '#BE185D';
        const uBase = this.drinkStreamMat.userData?.uBase as { value: THREE.Color } | undefined;
        const uEm = this.drinkStreamMat.userData?.uEmissive as { value: THREE.Color } | undefined;
        if (uBase) uBase.value.set(streamColor);
        if (uEm) uEm.value.set(streamColor);

        const wobble = 1.0 + Math.sin(nowSec * 30.0) * 0.15;
        this.drinkStreamMesh.scale.set(wobble, 1, wobble);
      } else {
        this.drinkStreamMesh.visible = false;
      }
    }

    // 6. Deep Fryer Bubbling Basket Jiggle (seated inside open oil vat!)
    if (this.fryerBasketGroup) {
      const jiggle = Math.sin(nowSec * 14.0) * 0.012;
      this.fryerBasketGroup.position.y = 0.20 + jiggle;
    }

    // 7. Ingredient Bins Gating & In-Bin Food Visibility
    if (state.unlockedBins) {
      this.bins.forEach((binEntry, kind) => {
        const isUnlocked = state.unlockedBins!.includes(kind);
        binEntry.lockedGroup.visible = !isUnlocked;
        binEntry.foodGroup.visible = isUnlocked;
      });
    }
  }

  /**
   * Toggles the locked frosted cover and padlock over an ingredient bin.
   */
  public setBinLocked(kind: ChefBinKind, locked: boolean): void {
    const entry = this.bins.get(kind);
    if (!entry) return;
    entry.isLocked = locked;
    entry.lockedGroup.visible = locked;
    entry.foodGroup.visible = !locked;
  }

  private createSignMesh(
    text: string,
    bgColor: string,
    textColor: string,
    borderColor: string,
    width: number,
    height: number,
    fontPx = 42
  ): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const r = 22;
      ctx.beginPath();
      ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, r);
      ctx.fillStyle = bgColor;
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = borderColor;
      ctx.stroke();

      ctx.fillStyle = textColor;
      ctx.font = `900 ${fontPx}px "Outfit", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, canvas.width * 0.5, canvas.height * 0.52);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    this.signTextures.push(tex);

    const mat = new THREE.MeshBasicNodeMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  public destroy(): void {
    this.group.traverse(obj => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach(m => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.signTextures.forEach(t => t.dispose());
    this.signTextures.length = 0;
    this.bins.clear();
    this.conveyorSlats = [];
    this.grillCoils = [];
  }
}
