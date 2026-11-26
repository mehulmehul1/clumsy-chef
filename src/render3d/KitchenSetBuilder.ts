import * as THREE from 'three';
import {
  TOON_PALETTE,
  toWorldX,
  toWorldZ,
  type KitchenVisualState,
} from './Render3DTypes';
import {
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

  // Station references for runtime animation
  private knifeMesh: THREE.Group | null = null;
  private bellPlunger: THREE.Mesh | null = null;
  private bellDome: THREE.Mesh | null = null;
  private drinkStreamMesh: THREE.Mesh | null = null;
  private drinkStreamMat: THREE.MeshToonMaterial | null = null;
  private conveyorSlatGroup: THREE.Group | null = null;
  private conveyorSlats: THREE.Mesh[] = [];
  private grillCoils: THREE.Mesh[] = [];
  private fryerOilMesh: THREE.Mesh | null = null;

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
  }

  // --------------------------------------------------------------------------
  // 1. Terracotta Tiled Floor
  // --------------------------------------------------------------------------
  private buildFloor(): void {
    const floorGroup = new THREE.Group();
    floorGroup.name = 'Floor';

    // Base terracotta floor bed
    const floorGeom = new THREE.PlaneGeometry(32, 22);
    const floorMat = createToonMaterial(TOON_PALETTE.terracottaFloor);
    const floorMesh = new THREE.Mesh(floorGeom, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, -2.4, 0);
    floorMesh.receiveShadow = true;
    floorGroup.add(floorMesh);

    // Subtle dark grout tile grid overlay
    const groutMat = createToonMaterial('#7A3120');
    const tileCols = 16;
    const tileRows = 11;
    const tileW = 2.0;
    const tileH = 2.0;
    const groutW = 0.05;

    for (let c = 0; c <= tileCols; c++) {
      const x = -16 + c * tileW;
      const lineGeom = new THREE.BoxGeometry(groutW, 0.02, 22);
      const lineMesh = new THREE.Mesh(lineGeom, groutMat);
      lineMesh.position.set(x, -2.39, 0);
      lineMesh.receiveShadow = true;
      floorGroup.add(lineMesh);
    }
    for (let r = 0; r <= tileRows; r++) {
      const z = -11 + r * tileH;
      const lineGeom = new THREE.BoxGeometry(32, 0.02, groutW);
      const lineMesh = new THREE.Mesh(lineGeom, groutMat);
      lineMesh.position.set(0, -2.39, z);
      lineMesh.receiveShadow = true;
      floorGroup.add(lineMesh);
    }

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

    // Main butcher block slab with honey wood tone
    const slabGeom = new THREE.BoxGeometry(w, thickness, d);
    const slabMat = createToonMaterial(TOON_PALETTE.counterWood);
    const slabMesh = new THREE.Mesh(slabGeom, slabMat);
    slabMesh.position.set(0, cy, cz);
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    counterGroup.add(slabMesh);

    // Inverted-hull dark ink outline around the counter
    const outline = createOutlineMesh(slabMesh, 0.018);
    counterGroup.add(outline);

    // Chamfered / beveled edge lip
    const lipThickness = 0.12;
    const lipWidth = 0.16;
    const bevelMat = createToonMaterial(TOON_PALETTE.counterBevel);

    // Front edge lip
    const frontLip = new THREE.Mesh(
      new THREE.BoxGeometry(w + lipWidth * 2, lipThickness, lipWidth),
      bevelMat
    );
    frontLip.position.set(0, 0.02, cz + d * 0.5 + lipWidth * 0.5);
    frontLip.castShadow = true;
    counterGroup.add(frontLip);

    // Left edge lip
    const leftLip = new THREE.Mesh(
      new THREE.BoxGeometry(lipWidth, lipThickness, d),
      bevelMat
    );
    leftLip.position.set(-w * 0.5 - lipWidth * 0.5, 0.02, cz);
    leftLip.castShadow = true;
    counterGroup.add(leftLip);

    // Right edge lip
    const rightLip = new THREE.Mesh(
      new THREE.BoxGeometry(lipWidth, lipThickness, d),
      bevelMat
    );
    rightLip.position.set(w * 0.5 + lipWidth * 0.5, 0.02, cz);
    rightLip.castShadow = true;
    counterGroup.add(rightLip);

    // Subtle butcher block plank grooves along X
    const plankMat = createToonMaterial('#B57545');
    const plankCount = 14;
    const plankStep = d / plankCount;
    for (let i = 1; i < plankCount; i++) {
      const pz = cz - d * 0.5 + i * plankStep;
      const plankGroove = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.2, 0.015, 0.04),
        plankMat
      );
      plankGroove.position.set(0, 0.005, pz);
      counterGroup.add(plankGroove);
    }

    this.group.add(counterGroup);
  }

  // --------------------------------------------------------------------------
  // 3. Backsplash & Pass Wall
  // --------------------------------------------------------------------------
  private buildBacksplash(): void {
    const wallGroup = new THREE.Group();
    wallGroup.name = 'Backsplash';

    const wallZ = -3.72; // Just behind counter back edge
    const wallHeight = 4.6;
    const wallWidth = 22;

    // Subway tile wall base
    const wallGeom = new THREE.BoxGeometry(wallWidth, wallHeight, 0.35);
    const wallMat = createToonMaterial(TOON_PALETTE.backsplashTile);
    const wallMesh = new THREE.Mesh(wallGeom, wallMat);
    wallMesh.position.set(0, wallHeight * 0.5 - 0.1, wallZ);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    wallGroup.add(wallMesh);

    // Stainless steel pass rail shelf running along back wall
    const railGeom = new THREE.BoxGeometry(19.5, 0.12, 0.35);
    const railMat = createToonMaterial(TOON_PALETTE.chromeMetal);
    const railMesh = new THREE.Mesh(railGeom, railMat);
    railMesh.position.set(0, 0.08, -3.52);
    railMesh.castShadow = true;
    wallGroup.add(railMesh);

    // Center pass opening (warm glow from customer dining area)
    const passCutoutW = 3.6;
    const passCutoutH = 2.4;
    const passBackdropGeom = new THREE.PlaneGeometry(passCutoutW, passCutoutH);
    const passBackdropMat = createToonMaterial('#FFE5B4', { emissive: '#FFB74D', emissiveIntensity: 0.35 });
    const passBackdrop = new THREE.Mesh(passBackdropGeom, passBackdropMat);
    passBackdrop.position.set(1.66, 1.35, wallZ + 0.18);
    wallGroup.add(passBackdrop);

    // Warm pass window trim frame
    const frameMat = createToonMaterial('#9E6538');
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(passCutoutW + 0.3, 0.16, 0.2), frameMat);
    frameTop.position.set(1.66, 1.35 + passCutoutH * 0.5 + 0.08, wallZ + 0.2);
    wallGroup.add(frameTop);

    const frameLeft = new THREE.Mesh(new THREE.BoxGeometry(0.16, passCutoutH, 0.2), frameMat);
    frameLeft.position.set(1.66 - passCutoutW * 0.5 - 0.08, 1.35, wallZ + 0.2);
    wallGroup.add(frameLeft);

    const frameRight = new THREE.Mesh(new THREE.BoxGeometry(0.16, passCutoutH, 0.2), frameMat);
    frameRight.position.set(1.66 + passCutoutW * 0.5 + 0.08, 1.35, wallZ + 0.2);
    wallGroup.add(frameRight);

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
      { kind: 'bun', label: 'BUNS', x: 72, y: 204, w: 174, h: 102, accent: '#F4A261', unlockLevel: 1 },
      { kind: 'patty-raw', label: 'PATTY', x: 72, y: 316, w: 174, h: 102, accent: '#E76F51', unlockLevel: 1 },
      { kind: 'tomato-whole', label: 'TOMATO', x: 72, y: 428, w: 174, h: 102, accent: '#EF476F', unlockLevel: 3 },
      { kind: 'cheese', label: 'CHEESE', x: 72, y: 540, w: 174, h: 102, accent: '#FFD166', unlockLevel: 2 },
      { kind: 'lettuce-shredded', label: 'LETTUCE', x: 72, y: 652, w: 174, h: 102, accent: '#52B788', unlockLevel: 4 },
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

      // Outer wooden cubby frame with rounded beveled edges
      const outerMat = createToonMaterial(TOON_PALETTE.counterBevel);
      const outerBox = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), outerMat);
      outerBox.castShadow = true;
      outerBox.receiveShadow = true;
      binGroup.add(outerBox);
      binGroup.add(createOutlineMesh(outerBox, 0.025));

      // Recessed inner colored tray
      const trayMat = createToonMaterial(cfg.accent);
      const trayBox = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.14, bh * 0.6, bd - 0.14), trayMat);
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

    // Brushed stainless steel outer vat body
    const steelMat = createToonMaterial(TOON_PALETTE.chromeMetal);
    const vatBody = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steelMat);
    vatBody.castShadow = true;
    vatBody.receiveShadow = true;
    fryerGroup.add(vatBody);
    fryerGroup.add(createOutlineMesh(vatBody, 0.02));

    // Recessed vat rim lip
    const rimMat = createToonMaterial('#94A3B8');
    const rimTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.06, d + 0.08), rimMat);
    rimTop.position.set(0, h * 0.5 + 0.03, 0);
    fryerGroup.add(rimTop);

    // Golden bubbling oil pool surface
    const oilGeom = new THREE.PlaneGeometry(w - 0.28, d - 0.28);
    const oilMat = createToonMaterial('#F59E0B', {
      transparent: true,
      opacity: 0.88,
      emissive: '#D97706',
      emissiveIntensity: 0.25,
    });
    this.fryerOilMesh = new THREE.Mesh(oilGeom, oilMat);
    this.fryerOilMesh.rotation.x = -Math.PI / 2;
    this.fryerOilMesh.position.set(0, h * 0.5 - 0.04, 0);
    fryerGroup.add(this.fryerOilMesh);

    // Wire mesh fryer basket resting in oil
    const basketW = w - 0.55;
    const basketD = d - 0.55;
    const basketH = 0.28;
    const wireMat = createToonMaterial('#CBD5E1', { wireframe: true });
    const basketMesh = new THREE.Mesh(new THREE.BoxGeometry(basketW, basketH, basketD), wireMat);
    basketMesh.position.set(0, h * 0.5 + 0.02, 0);
    fryerGroup.add(basketMesh);

    // Fryer basket black handle
    const handleMat = createToonMaterial('#1E293B');
    const handleRod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.65, 8), handleMat);
    handleRod.rotation.x = Math.PI / 3;
    handleRod.position.set(0, h * 0.5 + 0.26, d * 0.5 + 0.18);
    fryerGroup.add(handleRod);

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

    // Layered bamboo block with alternating light and dark bamboo slats
    const bambooLightMat = createToonMaterial(TOON_PALETTE.bambooLight);
    const bambooDarkMat = createToonMaterial(TOON_PALETTE.bambooDark);

    const baseBoard = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bambooLightMat);
    baseBoard.castShadow = true;
    baseBoard.receiveShadow = true;
    boardGroup.add(baseBoard);
    boardGroup.add(createOutlineMesh(baseBoard, 0.02));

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

    // Chef Cleaver Blade resting on the board
    const knifeGroup = new THREE.Group();
    knifeGroup.name = 'CleaverKnife';
    knifeGroup.position.set(0.35, h * 0.5 + 0.18, 0);

    // Heavy steel cleaver rectangular blade
    const bladeMat = createToonMaterial('#CBD5E1');
    const bladeGeom = new THREE.BoxGeometry(1.2, 0.42, 0.035);
    const bladeMesh = new THREE.Mesh(bladeGeom, bladeMat);
    bladeMesh.castShadow = true;
    knifeGroup.add(bladeMesh);
    knifeGroup.add(createOutlineMesh(bladeMesh, 0.04));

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

    // Wooden caddy tray body
    const woodMat = createToonMaterial('#A2653E');
    const trayBase = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
    trayBase.castShadow = true;
    trayBase.receiveShadow = true;
    caddyGroup.add(trayBase);
    caddyGroup.add(createOutlineMesh(trayBase, 0.02));

    // 3 circular socket dock rings for squeeze bottles (Ketchup, Mayo, Mustard)
    const socketConfigs = [
      { x: -0.65, ringColor: TOON_PALETTE.ketchup },
      { x: 0.0, ringColor: TOON_PALETTE.mayo },
      { x: 0.65, ringColor: TOON_PALETTE.mustard },
    ];

    socketConfigs.forEach(sock => {
      // Recessed dark well
      const socketWellMat = createToonMaterial('#422006');
      const wellMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 16), socketWellMat);
      wellMesh.position.set(sock.x, h * 0.5 + 0.01, 0);
      caddyGroup.add(wellMesh);

      // Color coaster ring
      const ringMat = createToonMaterial(sock.ringColor);
      const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.03, 8, 24), ringMat);
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.set(sock.x, h * 0.5 + 0.02, 0);
      caddyGroup.add(ringMesh);
    });

    // Rear metal carry handle arch
    const handleMat = createToonMaterial(TOON_PALETTE.chromeMetal);
    const handleArch = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.04, 8, 24, Math.PI), handleMat);
    handleArch.position.set(0, h * 0.5 + 0.65, 0);
    caddyGroup.add(handleArch);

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

    // Cast-iron beveled outer frame walls (open interior basin)
    const frameMat = createToonMaterial(TOON_PALETTE.castIron);
    const wallThick = 0.16;

    // Left & Right walls
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, h, d), frameMat);
    leftWall.position.set(-w * 0.5 + wallThick * 0.5, 0, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    grillGroup.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, h, d), frameMat);
    rightWall.position.set(w * 0.5 - wallThick * 0.5, 0, 0);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    grillGroup.add(rightWall);

    // Front & Back walls
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(w - wallThick * 2, h, wallThick), frameMat);
    frontWall.position.set(0, 0, d * 0.5 - wallThick * 0.5);
    frontWall.castShadow = true;
    frontWall.receiveShadow = true;
    grillGroup.add(frontWall);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w - wallThick * 2, h, wallThick), frameMat);
    backWall.position.set(0, 0, -d * 0.5 + wallThick * 0.5);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    grillGroup.add(backWall);

    // Recessed dark heat-brick floor
    const basinFloorMat = createToonMaterial('#1A1310');
    const basinFloor = new THREE.Mesh(new THREE.BoxGeometry(w - wallThick * 2, 0.04, d - wallThick * 2), basinFloorMat);
    basinFloor.position.set(0, -h * 0.5 + 0.02, 0);
    basinFloor.receiveShadow = true;
    grillGroup.add(basinFloor);

    // Raised beveled lip rim
    const lipMat = createToonMaterial(TOON_PALETTE.castIronEdge);
    const lipMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.06, d + 0.12), lipMat);
    lipMesh.position.set(0, h * 0.5 + 0.03, 0);
    grillGroup.add(lipMesh);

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

    // 4 Corner brackets for industrial kitchen charm
    const bracketMat = createToonMaterial(TOON_PALETTE.chromeMetal);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.18), bracketMat);
        bracket.position.set(sx * (w * 0.5 + 0.02), h * 0.5 + 0.04, sz * (d * 0.5 + 0.02));
        grillGroup.add(bracket);
      }
    }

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

    // Polished stainless steel tray base
    const steelMat = createToonMaterial(TOON_PALETTE.chromeMetal);
    const trayMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steelMat);
    trayMesh.castShadow = true;
    trayMesh.receiveShadow = true;
    passGroup.add(trayMesh);
    passGroup.add(createOutlineMesh(trayMesh, 0.02));

    // Raised beveled rim lip
    const rimMat = createToonMaterial('#94A3B8');
    const rimMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.06, d + 0.08), rimMat);
    rimMesh.position.set(0, h * 0.5 + 0.03, 0);
    passGroup.add(rimMesh);

    // Teamwork boundary diagonal green-and-white striped decal border
    const stripeMat = createToonMaterial('#10B981', { emissive: '#059669', emissiveIntensity: 0.2 });
    const innerTray = new THREE.Mesh(new THREE.BoxGeometry(w - 0.28, 0.02, d - 0.28), stripeMat);
    innerTray.position.set(0, h * 0.5 + 0.015, 0);
    passGroup.add(innerTray);

    // Center polished stainless serving plate rest
    const centerPlateMat = createToonMaterial('#E2E8F0');
    const centerRest = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.03, 24), centerPlateMat);
    centerRest.position.set(0, h * 0.5 + 0.035, 0);
    passGroup.add(centerRest);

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

    // Inset lighter blonde wood prep surface
    const prepMat = createToonMaterial('#DEB887');
    const prepBoard = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), prepMat);
    prepBoard.receiveShadow = true;
    prepGroup.add(prepBoard);

    // 3 Dedicated Plate Slot Rings
    // PLATE_SLOTS = [ { x: 672, y: 682 }, { x: 934, y: 682 }, { x: 1196, y: 682 } ]
    const slotXPositions = [672, 934, 1196];
    const slotY = 682;

    slotXPositions.forEach((sx, idx) => {
      const slotWorldX = toWorldX(sx);
      const slotWorldZ = toWorldZ(slotY);

      // Dedicated circular plate mat
      const matGeom = new THREE.CylinderGeometry(0.92, 0.92, 0.025, 24);
      const matMaterial = createToonMaterial(idx === 1 ? '#FDE047' : '#E2E8F0', {
        opacity: 0.85,
        transparent: true,
      });
      const slotMatMesh = new THREE.Mesh(matGeom, matMaterial);
      slotMatMesh.position.set(slotWorldX, 0.05, slotWorldZ);
      slotMatMesh.receiveShadow = true;
      this.group.add(slotMatMesh);

      // Ceramic Plate Mesh resting in slot
      const plateMesh = this.createCeramicPlateMesh();
      plateMesh.position.set(slotWorldX, 0.12, slotWorldZ);
      plateMesh.name = `StaticCeramicPlate_${idx}`;
      this.group.add(plateMesh);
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

    // Plate rim bevel ring
    const rimGeom = new THREE.CylinderGeometry(0.84, 0.76, 0.08, 28);
    const rimMesh = new THREE.Mesh(rimGeom, plateMat);
    rimMesh.castShadow = true;
    rimMesh.receiveShadow = true;
    plateGroup.add(rimMesh);
    plateGroup.add(createOutlineMesh(rimMesh, 0.025));

    // Recessed food well
    const wellMat = createToonMaterial('#F3EDE2');
    const wellMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.04, 24), wellMat);
    wellMesh.position.set(0, 0.025, 0);
    wellMesh.receiveShadow = true;
    plateGroup.add(wellMesh);

    // Subtle blue bistro rim pin-stripe
    const stripeMat = createToonMaterial('#3B82F6');
    const stripeMesh = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.015, 6, 28), stripeMat);
    stripeMesh.rotation.x = Math.PI / 2;
    stripeMesh.position.set(0, 0.045, 0);
    plateGroup.add(stripeMesh);

    return plateGroup;
  }

  // --------------------------------------------------------------------------
  // 11. Retro 3-Flavor Soda Fountain
  // --------------------------------------------------------------------------
  private buildSodaFountain(): void {
    const fountainGroup = new THREE.Group();
    fountainGroup.name = 'SodaFountain';

    // DRINK_RECT = { x: 1364, y: 406, w: 248, h: 216 }
    const wx = toWorldX(1364 + 124);
    const wz = toWorldZ(406 + 108);
    const w = 2.48;
    const d = 2.16;
    const h = 1.35;

    fountainGroup.position.set(wx, h * 0.5, wz);

    // Curved diner chrome housing body
    const chromeMat = createToonMaterial(TOON_PALETTE.chromeMetal);
    const bodyBox = new THREE.Mesh(new THREE.BoxGeometry(w, h, d * 0.8), chromeMat);
    bodyBox.castShadow = true;
    bodyBox.receiveShadow = true;
    fountainGroup.add(bodyBox);
    fountainGroup.add(createOutlineMesh(bodyBox, 0.025));

    // Rounded deco top arch crown
    const crownGeom = new THREE.CylinderGeometry(w * 0.48, w * 0.48, 0.25, 24);
    const crownMesh = new THREE.Mesh(crownGeom, chromeMat);
    crownMesh.rotation.z = Math.PI / 2;
    crownMesh.position.set(0, h * 0.5 + 0.1, 0);
    fountainGroup.add(crownMesh);

    // 3 Flavor Spouts & Badges (Cola, Orange, Berry)
    const flavorSpouts = [
      { flavor: 'cola', color: '#DC2626', x: -0.65 },
      { flavor: 'orange', color: '#F97316', x: 0.0 },
      { flavor: 'berry', color: '#EC4899', x: 0.65 },
    ];

    flavorSpouts.forEach(sp => {
      // Circular backlit syrup flavor emblem badge
      const badgeMat = createToonMaterial(sp.color, { emissive: sp.color, emissiveIntensity: 0.6 });
      const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 16), badgeMat);
      badge.rotation.x = Math.PI / 2;
      badge.position.set(sp.x, 0.25, d * 0.4 + 0.03);
      fountainGroup.add(badge);

      // Vintage dispenser push tap lever
      const leverMat = createToonMaterial('#94A3B8');
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.18), leverMat);
      lever.position.set(sp.x, 0.02, d * 0.4 + 0.08);
      fountainGroup.add(lever);

      // Chrome dispense nozzle spout
      const spoutMat = createToonMaterial(TOON_PALETTE.chromeMetal);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.22, 12), spoutMat);
      spout.position.set(sp.x, -0.22, d * 0.4 + 0.08);
      fountainGroup.add(spout);
    });

    // Cup drain drip tray at DRINK_TRAY_POS = { x: 1488, y: 562 }
    const trayWorldX = toWorldX(1488);
    const trayWorldZ = toWorldZ(562);
    const trayGroup = new THREE.Group();
    trayGroup.position.set(trayWorldX, 0.08, trayWorldZ);

    const trayBaseMat = createToonMaterial('#64748B');
    const trayBase = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 1.2), trayBaseMat);
    trayBase.castShadow = true;
    trayGroup.add(trayBase);

    // Slotted chrome drain grill
    const grillMat = createToonMaterial(TOON_PALETTE.chromeMetal);
    const drainGrill = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 1.0), grillMat);
    drainGrill.position.set(0, 0.065, 0);
    trayGroup.add(drainGrill);
    this.group.add(trayGroup);

    // Dynamic Pouring Stream (animated jet connecting nozzle to cup)
    const streamGeom = new THREE.CylinderGeometry(0.045, 0.045, 0.85, 12);
    this.drinkStreamMat = createToonMaterial('#7F1D1D', {
      transparent: true,
      opacity: 0.88,
      emissive: '#DC2626',
      emissiveIntensity: 0.4,
    });
    this.drinkStreamMesh = new THREE.Mesh(streamGeom, this.drinkStreamMat);
    this.drinkStreamMesh.position.set(wx, 0.45, wz + 0.95);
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

    // Industrial conveyor steel chassis frame
    const steelMat = createToonMaterial('#475569');
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steelMat);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    beltGroup.add(chassis);
    beltGroup.add(createOutlineMesh(chassis, 0.02));

    // Raised safety guide rails along top & bottom
    const railMat = createToonMaterial('#E2E8F0');
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, 0.12), railMat);
    topRail.position.set(0, h * 0.5 + 0.07, -d * 0.5 + 0.06);
    beltGroup.add(topRail);

    const botRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, 0.12), railMat);
    botRail.position.set(0, h * 0.5 + 0.07, d * 0.5 - 0.06);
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

    // Segmented moving conveyor rubber slats
    this.conveyorSlatGroup = new THREE.Group();
    this.conveyorSlatGroup.name = 'ConveyorSlats';

    const slatMat = createToonMaterial('#1E293B');
    const arrowMat = createToonMaterial('#22C55E', { emissive: '#16A34A', emissiveIntensity: 0.8 });
    const slatCount = 14;
    const slatW = 0.30;

    for (let i = 0; i < slatCount; i++) {
      const slatMesh = new THREE.Mesh(new THREE.BoxGeometry(slatW * 0.9, 0.025, d - 0.32), slatMat);
      slatMesh.position.set(-w * 0.5 + 0.2 + i * slatW, h * 0.5 + 0.015, 0);

      // Green chevron serve arrow (>>>>>)
      if (i % 2 === 0) {
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 3), arrowMat);
        arrow.rotation.z = -Math.PI / 2;
        arrow.position.set(0, 0.02, 0);
        slatMesh.add(arrow);
      }

      this.conveyorSlatGroup.add(slatMesh);
      this.conveyorSlats.push(slatMesh);
    }
    beltGroup.add(this.conveyorSlatGroup);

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

    // Turned dark mahogany base
    const baseMat = createToonMaterial('#5C2E14');
    const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.58, 0.08, 24), baseMat);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    bellGroup.add(baseMesh);
    bellGroup.add(createOutlineMesh(baseMesh, 0.025));

    // Polished domed brass bell
    const brassMat = createToonMaterial('#F59E0B');
    const domeGeom = new THREE.SphereGeometry(0.44, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    this.bellDome = new THREE.Mesh(domeGeom, brassMat);
    this.bellDome.position.set(0, 0.04, 0);
    this.bellDome.castShadow = true;
    bellGroup.add(this.bellDome);
    bellGroup.add(createOutlineMesh(this.bellDome, 0.03));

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

    // Stainless ribbed kitchen pedal bin cylinder
    const binMat = createToonMaterial('#94A3B8');
    const binMesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.92, h, 24), binMat);
    binMesh.castShadow = true;
    binMesh.receiveShadow = true;
    trashGroup.add(binMesh);
    trashGroup.add(createOutlineMesh(binMesh, 0.025));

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

  // --------------------------------------------------------------------------
  // Runtime State Updates & Station Animations
  // --------------------------------------------------------------------------
  public update(dt: number, state: KitchenVisualState): void {
    // 1. Cleaver Knife Chop-Chop Animation
    if (this.knifeMesh) {
      if (state.knifeChopAnim > 0) {
        const chopPitch = Math.sin(state.knifeChopAnim * Math.PI * 4) * 0.35;
        this.knifeMesh.rotation.z = chopPitch;
      } else {
        this.knifeMesh.rotation.z = THREE.MathUtils.lerp(this.knifeMesh.rotation.z, 0, dt * 10);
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

    // 3. Conveyor Belt Slat Scrolling
    if (this.conveyorSlats.length > 0) {
      const w = 4.76;
      const slatStep = 0.30;
      const totalSpan = this.conveyorSlats.length * slatStep;
      const scrollOffset = (state.beltScroll * 0.02) % slatStep;

      this.conveyorSlats.forEach((slat, idx) => {
        let x = -w * 0.5 + 0.2 + idx * slatStep + scrollOffset;
        if (x > w * 0.5 - 0.2) {
          x -= totalSpan;
        }
        slat.position.x = x;
      });
    }

    // 4. Cast-Iron Grill Heat Coils Glow
    if (this.grillCoils.length > 0) {
      const heatMultiplier = state.fireLevel > 0 ? 1.8 : (state.feverActive ? 1.4 : 0.85);
      const pulse = 0.8 + Math.sin(performance.now() * 0.008) * 0.25;
      this.grillCoils.forEach(coil => {
        const mat = coil.material as THREE.MeshToonMaterial;
        if (mat) {
          mat.emissiveIntensity = heatMultiplier * pulse;
        }
      });
    }

    // 5. Retro Soda Fountain Dynamic Stream
    if (this.drinkStreamMesh && this.drinkStreamMat) {
      if (state.drinkFilling) {
        this.drinkStreamMesh.visible = true;
        const color = state.drinkFlavor === 'cola'
          ? '#7F1D1D'
          : state.drinkFlavor === 'orange'
            ? '#EA580C'
            : '#BE185D';
        this.drinkStreamMat.color.set(color);
        this.drinkStreamMat.emissive.set(color);

        // Active wobble scale
        const wobble = 1.0 + Math.sin(performance.now() * 0.03) * 0.15;
        this.drinkStreamMesh.scale.set(wobble, 1, wobble);
      } else {
        this.drinkStreamMesh.visible = false;
      }
    }

    // 6. Deep Fryer Bubbling Oil Surface Jitter
    if (this.fryerOilMesh) {
      const oilScale = 1.0 + Math.sin(performance.now() * 0.006) * 0.015;
      this.fryerOilMesh.scale.set(oilScale, oilScale, 1);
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
    this.bins.clear();
    this.conveyorSlats = [];
    this.grillCoils = [];
  }
}
