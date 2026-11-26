import * as THREE from 'three';
import {
  TOON_PALETTE,
  toWorldX,
  toWorldY,
  toWorldZ,
  type FoodFaceEmotion,
  type KitchenVisualState,
  type RenderExtinguisherPayload,
  type RenderItemPayload,
  type RenderPlatePayload,
  type RenderSauceBottlePayload,
} from './Render3DTypes';
import {
  createHighlightMaterial,
  createOutlineMesh,
  createToonMaterial,
} from './ToonShaders';
import {
  createFoodFaceDecal,
  updateFoodFace,
} from './FoodFaceShader';
import type { DrinkFlavor, SauceKind, StackLayer } from '../games/ClumsyChefLevels';

export class FoodMeshFactory {
  public readonly group: THREE.Group;

  // Active instances mapped by ID
  private readonly itemMeshes = new Map<number, THREE.Group>();
  private readonly plateMeshes = new Map<number, THREE.Group>();
  private readonly bottleMeshes = new Map<SauceKind, THREE.Group>();
  private extinguisherMesh: THREE.Group | null = null;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'FoodAndItems';

    this.initBottles();
    this.initExtinguisher();
  }

  // ==========================================================================
  // PROCEDURAL 3D MESH GENERATORS
  // ==========================================================================

  /**
   * 1. Brioche Top Bun with sprinkled cream sesame seeds and Kawaii food face
   */
  public createBunTopMesh(): THREE.Group {
    const bun = new THREE.Group();
    bun.name = 'BunTop';

    // 1. Vertical brioche golden crust side cylinder
    const crustMat = createToonMaterial(TOON_PALETTE.bunCrust);
    const sideMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.54, 0.16, 24), crustMat);
    sideMesh.position.y = 0.08;
    sideMesh.castShadow = true;
    sideMesh.receiveShadow = true;
    bun.add(sideMesh);

    // 2. Rounded brioche golden crust dome
    const domeGeom = new THREE.SphereGeometry(0.56, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const dome = new THREE.Mesh(domeGeom, crustMat);
    dome.position.y = 0.16;
    dome.scale.set(1.0, 0.58, 1.0);
    dome.castShadow = true;
    dome.receiveShadow = true;
    bun.add(dome);
    // Flat warm bread crumb bottom disc
    const crumbMat = createToonMaterial(TOON_PALETTE.bunBread);
    const bottomDisc = new THREE.Mesh(new THREE.CircleGeometry(0.54, 24), crumbMat);
    bottomDisc.rotation.x = Math.PI / 2;
    bottomDisc.position.y = 0.001;
    bun.add(bottomDisc);

    // Plump toasted sesame seeds scattered across upper dome
    const seedMat = createHighlightMaterial(TOON_PALETTE.bunSesame);
    const seedGeom = new THREE.SphereGeometry(0.042, 6, 6);
    seedGeom.scale(1.1, 0.45, 1.8);

    const seedPositions = [
      { r: 0.18, th: 0.4, y: 0.36 },
      { r: 0.24, th: 1.8, y: 0.34 },
      { r: 0.32, th: 3.1, y: 0.28 },
      { r: 0.26, th: 4.5, y: 0.32 },
      { r: 0.38, th: 0.9, y: 0.25 },
      { r: 0.39, th: 2.4, y: 0.24 },
      { r: 0.42, th: 3.9, y: 0.22 },
      { r: 0.41, th: 5.4, y: 0.24 },
      { r: 0.14, th: 5.8, y: 0.38 },
      { r: 0.30, th: 6.1, y: 0.30 },
    ];

    seedPositions.forEach(s => {
      const seed = new THREE.Mesh(seedGeom, seedMat);
      const sx = Math.cos(s.th) * s.r;
      const sz = Math.sin(s.th) * s.r;
      seed.position.set(sx, s.y, sz);
      seed.rotation.y = s.th + Math.PI / 2;
      seed.rotation.x = 0.25;
      bun.add(seed);
    });

    // Kawaii face decal on the front slope, angled directly toward the top-down camera
    const face = createFoodFaceDecal('happy', 0.52);
    face.position.set(0, 0.24, 0.38);
    face.rotation.x = -0.55;
    bun.add(face);

    return bun;
  }

  /**
   * 2. Flat warm-golden bottom bun with soft rounded bevel
   */
  public createBunBottomMesh(): THREE.Group {
    const bun = new THREE.Group();
    bun.name = 'BunBottom';

    const crustMat = createToonMaterial(TOON_PALETTE.bunCrust);
    const geom = new THREE.CylinderGeometry(0.52, 0.46, 0.18, 24);
    const mesh = new THREE.Mesh(geom, crustMat);
    mesh.position.y = 0.09;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bun.add(mesh);
    // Bread crumb top face
    const crumbMat = createToonMaterial(TOON_PALETTE.bunBread);
    const topDisc = new THREE.Mesh(new THREE.CircleGeometry(0.50, 24), crumbMat);
    topDisc.rotation.x = -Math.PI / 2;
    topDisc.position.y = 0.181;
    bun.add(topDisc);

    return bun;
  }

  /**
   * 3. Beef Patty (Raw pink, cooked mahogany with grill char lines, or burnt ash puck)
   */
  public createPattyMesh(cookProgress = 1.0, burnProgress = 0.0): THREE.Group {
    const patty = new THREE.Group();
    patty.name = 'Patty';

    let baseColor: string = TOON_PALETTE.pattyCooked;
    let emissiveColor: string = '#000000';
    let emissiveIntensity = 0;

    if (burnProgress > 0.35) {
      baseColor = TOON_PALETTE.pattyBurnt;
      emissiveColor = '#FF3300';
      emissiveIntensity = 0.5 * burnProgress;
    } else if (cookProgress < 0.45) {
      baseColor = TOON_PALETTE.pattyRaw;
    }

    const pattyMat = createToonMaterial(baseColor, {
      emissive: emissiveColor,
      emissiveIntensity,
    });

    const geom = new THREE.CylinderGeometry(0.54, 0.54, 0.20, 24);
    const mesh = new THREE.Mesh(geom, pattyMat);
    mesh.position.y = 0.10;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    patty.add(mesh);

    // Charred grill stripes (faded in when cooked)
    if (cookProgress >= 0.45) {
      const charMat = createToonMaterial(TOON_PALETTE.pattyChar);
      const stripeCount = 4;
      const stripeGeom = new THREE.BoxGeometry(0.95, 0.015, 0.06);

      for (let i = 0; i < stripeCount; i++) {
        const stripe = new THREE.Mesh(stripeGeom, charMat);
        const offsetZ = -0.3 + i * 0.2;
        stripe.position.set(0, 0.205, offsetZ);
        stripe.rotation.y = Math.PI / 4;
        patty.add(stripe);
      }
    }

    // Kawaii face on top of patty
    const emotion: FoodFaceEmotion = burnProgress > 0.3 ? 'dizzy' : (cookProgress < 0.45 ? 'curious' : 'happy');
    const face = createFoodFaceDecal(emotion, 0.44);
    face.position.set(0, 0.21, 0);
    face.rotation.x = -Math.PI / 2;
    patty.add(face);

    return patty;
  }

  /**
   * 4. Square Cheddar Cheese slice with 4 organically drooping corners
   */
  public createCheeseMesh(): THREE.Group {
    const cheese = new THREE.Group();
    cheese.name = 'Cheese';

    const cheeseMat = createToonMaterial(TOON_PALETTE.cheeseSlice);

    // Center flat square
    const centerGeom = new THREE.BoxGeometry(0.88, 0.04, 0.88);
    const centerMesh = new THREE.Mesh(centerGeom, cheeseMat);
    centerMesh.position.y = 0.02;
    centerMesh.castShadow = true;
    cheese.add(centerMesh);

    // 4 drooping corners that sag over the round patty sides
    const cornerW = 0.28;
    const cornerH = 0.035;
    const droopDepth = 0.16;

    const droopOffsets = [
      { x: 0.46, z: 0.46, ry: Math.PI / 4 },
      { x: -0.46, z: 0.46, ry: -Math.PI / 4 },
      { x: 0.46, z: -0.46, ry: (3 * Math.PI) / 4 },
      { x: -0.46, z: -0.46, ry: -(3 * Math.PI) / 4 },
    ];

    droopOffsets.forEach(d => {
      const flapGeom = new THREE.BoxGeometry(cornerW, cornerH, droopDepth);
      const flap = new THREE.Mesh(flapGeom, cheeseMat);
      flap.position.set(d.x, -0.02, d.z);
      flap.rotation.y = d.ry;
      flap.rotation.x = 0.38; // Slopes down over the edge
      cheese.add(flap);
    });

    return cheese;
  }

  /**
   * 5. Whole heirloom red tomato with green star calyx and stem
   */
  public createTomatoWholeMesh(): THREE.Group {
    const tomato = new THREE.Group();
    tomato.name = 'TomatoWhole';

    const skinMat = createToonMaterial(TOON_PALETTE.tomatoSkin);
    const geom = new THREE.SphereGeometry(0.44, 20, 16);
    geom.scale(1.0, 0.82, 1.0);
    const mesh = new THREE.Mesh(geom, skinMat);
    mesh.position.y = 0.36;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    tomato.add(mesh);

    // Green star calyx leaves
    const calyxMat = createToonMaterial('#22C55E');
    const leafGeom = new THREE.ConeGeometry(0.08, 0.22, 4);
    leafGeom.rotateX(Math.PI / 2);

    for (let i = 0; i < 5; i++) {
      const leaf = new THREE.Mesh(leafGeom, calyxMat);
      const angle = (i * Math.PI * 2) / 5;
      leaf.position.set(Math.cos(angle) * 0.16, 0.70, Math.sin(angle) * 0.16);
      leaf.rotation.y = angle;
      leaf.rotation.x = 0.2;
      tomato.add(leaf);
    }

    // Curved stem stub
    const stemGeom = new THREE.CylinderGeometry(0.03, 0.035, 0.16, 8);
    const stem = new THREE.Mesh(stemGeom, calyxMat);
    stem.position.set(0, 0.78, 0);
    stem.rotation.z = 0.2;
    tomato.add(stem);

    // Kawaii face on front
    const face = createFoodFaceDecal('happy', 0.40);
    face.position.set(0, 0.36, 0.42);
    tomato.add(face);

    return tomato;
  }

  /**
   * 6. Sliced juicy tomato wheel with gel seed pockets
   */
  public createTomatoSliceMesh(): THREE.Group {
    const slice = new THREE.Group();
    slice.name = 'TomatoSlice';

    // Outer skin ring
    const skinMat = createToonMaterial(TOON_PALETTE.tomatoSkin);
    const skinGeom = new THREE.CylinderGeometry(0.50, 0.50, 0.09, 24);
    const skinMesh = new THREE.Mesh(skinGeom, skinMat);
    skinMesh.position.y = 0.045;
    skinMesh.castShadow = true;
    slice.add(skinMesh);

    // Inner juicy red flesh
    const fleshMat = createToonMaterial(TOON_PALETTE.tomatoFlesh);
    const fleshMesh = new THREE.Mesh(new THREE.CircleGeometry(0.46, 20), fleshMat);
    fleshMesh.rotation.x = -Math.PI / 2;
    fleshMesh.position.y = 0.091;
    slice.add(fleshMesh);

    // 4 seed gel pockets with yellow seed dots
    const seedMat = createHighlightMaterial('#FBBF24');
    const pocketMat = createToonMaterial('#B91C1C', { transparent: true, opacity: 0.85 });

    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI * 2) / 4 + Math.PI / 4;
      const px = Math.cos(angle) * 0.24;
      const pz = Math.sin(angle) * 0.24;

      const pocket = new THREE.Mesh(new THREE.CircleGeometry(0.12, 10), pocketMat);
      pocket.rotation.x = -Math.PI / 2;
      pocket.position.set(px, 0.092, pz);
      slice.add(pocket);

      const seed = new THREE.Mesh(new THREE.CircleGeometry(0.035, 6), seedMat);
      seed.rotation.x = -Math.PI / 2;
      seed.position.set(px, 0.093, pz);
      slice.add(seed);
    }

    return slice;
  }

  /**
   * 7. Ruffled crisp green lettuce leaf layers
   */
  public createLettuceMesh(): THREE.Group {
    const lettuce = new THREE.Group();
    lettuce.name = 'Lettuce';

    const leafMat = createToonMaterial(TOON_PALETTE.lettuceLeaf);
    const darkMat = createToonMaterial(TOON_PALETTE.lettuceDark);

    // 5 wavy scalloped lettuce petal lobes radiating outward
    for (let i = 0; i < 5; i++) {
      const angle = (i * Math.PI * 2) / 5;
      const lobeGeom = new THREE.CylinderGeometry(0.32, 0.26, 0.04, 12);
      lobeGeom.scale(1.2, 1.0, 0.8);
      const lobe = new THREE.Mesh(lobeGeom, i % 2 === 0 ? leafMat : darkMat);
      lobe.position.set(Math.cos(angle) * 0.32, 0.03, Math.sin(angle) * 0.32);
      lobe.rotation.y = angle;
      lobe.rotation.z = Math.sin(i) * 0.15;
      lobe.castShadow = true;
      lettuce.add(lobe);
    }

    // Center lettuce crinkle core
    const coreMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.05, 16), leafMat);
    coreMesh.position.y = 0.03;
    lettuce.add(coreMesh);

    return lettuce;
  }

  /**
   * 8. Striped red fry box packed with golden potato fries
   */
  public createFryBoxMesh(cooked = true, burnt = false): THREE.Group {
    const fryGroup = new THREE.Group();
    fryGroup.name = 'FryBox';

    // Red carton box tapered at base
    const boxMat = createToonMaterial(TOON_PALETTE.fryBoxRed);
    const boxGeom = new THREE.BoxGeometry(0.68, 0.75, 0.42);
    const boxMesh = new THREE.Mesh(boxGeom, boxMat);
    boxMesh.position.y = 0.38;
    boxMesh.castShadow = true;
    fryGroup.add(boxMesh);
    fryGroup.add(createOutlineMesh(boxMesh, 0.03));

    // Yellow diner arch stripe
    const archMat = createToonMaterial('#FDE047');
    const arch = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 0.02), archMat);
    arch.position.set(0, 0.42, 0.215);
    fryGroup.add(arch);

    // Packed fry batons sticking out top
    const fryColor = burnt ? TOON_PALETTE.pattyBurnt : (cooked ? TOON_PALETTE.fryPotato : '#E2D4B7');
    const fryMat = createToonMaterial(fryColor);
    const fryGeom = new THREE.BoxGeometry(0.08, 0.65, 0.08);

    const fryOffsets = [
      { x: -0.18, z: -0.06, rx: 0.12, ry: 0.1 },
      { x: -0.06, z: -0.08, rx: -0.08, ry: -0.1 },
      { x: 0.08, z: -0.06, rx: 0.15, ry: 0.05 },
      { x: 0.18, z: -0.04, rx: -0.12, ry: 0.2 },
      { x: -0.14, z: 0.06, rx: 0.2, ry: -0.15 },
      { x: 0.0, z: 0.08, rx: 0.25, ry: 0.0 },
      { x: 0.14, z: 0.06, rx: 0.18, ry: 0.12 },
    ];

    fryOffsets.forEach(f => {
      const fry = new THREE.Mesh(fryGeom, fryMat);
      fry.position.set(f.x, 0.68, f.z);
      fry.rotation.x = f.rx;
      fry.rotation.z = f.ry;
      fry.castShadow = true;
      fryGroup.add(fry);
    });

    // Kawaii face on front of fry carton
    const face = createFoodFaceDecal('happy', 0.34);
    face.position.set(0, 0.32, 0.22);
    fryGroup.add(face);

    return fryGroup;
  }

  /**
   * 9. Raw cut potato fries cluster
   */
  public createRawFriesMesh(): THREE.Group {
    const rawFries = new THREE.Group();
    rawFries.name = 'RawFries';

    const potatoMat = createToonMaterial('#EFE3C3');
    const batonGeom = new THREE.BoxGeometry(0.09, 0.09, 0.65);

    for (let i = 0; i < 9; i++) {
      const baton = new THREE.Mesh(batonGeom, potatoMat);
      const ox = (i % 3 - 1) * 0.12;
      const oy = 0.05 + Math.floor(i / 3) * 0.1;
      const oz = (Math.random() - 0.5) * 0.1;
      baton.position.set(ox, oy, oz);
      baton.rotation.y = (Math.random() - 0.5) * 0.2;
      baton.castShadow = true;
      rawFries.add(baton);
    }

    return rawFries;
  }

  /**
   * 10. Tapered Bistro Soda Cup with domed lid, ice, and bendy straw
   */
  public createSodaCupMesh(flavor: DrinkFlavor = 'cola'): THREE.Group {
    const cupGroup = new THREE.Group();
    cupGroup.name = `SodaCup_${flavor}`;

    const cupColor = flavor === 'cola'
      ? TOON_PALETTE.colaCup
      : flavor === 'orange'
        ? TOON_PALETTE.orangeCup
        : TOON_PALETTE.berryCup;

    // Tapered paper cup body
    const cupMat = createToonMaterial(cupColor);
    const cupGeom = new THREE.CylinderGeometry(0.38, 0.28, 0.92, 20);
    const cupMesh = new THREE.Mesh(cupGeom, cupMat);
    cupMesh.position.y = 0.46;
    cupMesh.castShadow = true;
    cupMesh.receiveShadow = true;
    cupGroup.add(cupMesh);
    cupGroup.add(createOutlineMesh(cupMesh, 0.03));

    // White rim ring
    const rimMat = createToonMaterial('#FFFFFF');
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.385, 0.025, 6, 20), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.92;
    cupGroup.add(rim);

    // Domed translucent lid
    const lidMat = createToonMaterial('#F1F5F9', { transparent: true, opacity: 0.82 });
    const lidGeom = new THREE.SphereGeometry(0.38, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.45);
    const lid = new THREE.Mesh(lidGeom, lidMat);
    lid.position.y = 0.92;
    cupGroup.add(lid);

    // Bendy striped straw
    const strawColor = flavor === 'cola' ? '#FEF2F2' : (flavor === 'orange' ? '#FEF08A' : '#FDE047');
    const strawMat = createHighlightMaterial(strawColor);

    const lowerStraw = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8), strawMat);
    lowerStraw.position.set(0.08, 1.10, 0.04);
    lowerStraw.rotation.z = -0.15;
    cupGroup.add(lowerStraw);

    const upperStraw = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.32, 8), strawMat);
    upperStraw.position.set(0.18, 1.34, 0.04);
    upperStraw.rotation.z = -0.55;
    cupGroup.add(upperStraw);

    // Kawaii face on front of cup
    const face = createFoodFaceDecal('happy', 0.42);
    face.position.set(0, 0.48, 0.35);
    cupGroup.add(face);

    return cupGroup;
  }

  /**
   * 11. Squeeze Bottle (Ketchup, Mayo, Mustard) with squirt deformation support
   */
  public createBottleMesh(kind: SauceKind): THREE.Group {
    const bottle = new THREE.Group();
    bottle.name = `SqueezeBottle_${kind}`;

    const color = kind === 'ketchup'
      ? TOON_PALETTE.ketchup
      : kind === 'mayo'
        ? TOON_PALETTE.mayo
        : TOON_PALETTE.mustard;

    const bottleMat = createToonMaterial(color);

    // Main cylindrical bottle body
    const bodyGeom = new THREE.CylinderGeometry(0.24, 0.24, 0.70, 16);
    const bodyMesh = new THREE.Mesh(bodyGeom, bottleMat);
    bodyMesh.position.y = 0.35;
    bodyMesh.castShadow = true;
    bodyMesh.name = 'BottleBody';
    bottle.add(bodyMesh);
    bottle.add(createOutlineMesh(bodyMesh, 0.03));

    // Tapered shoulder cone
    const shoulderGeom = new THREE.ConeGeometry(0.24, 0.18, 16);
    const shoulder = new THREE.Mesh(shoulderGeom, bottleMat);
    shoulder.position.y = 0.79;
    bottle.add(shoulder);

    // Nozzle spout tip
    const nozzleMat = createToonMaterial('#FFFFFF');
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 0.22, 12), nozzleMat);
    nozzle.position.y = 0.94;
    bottle.add(nozzle);

    // White label band
    const labelMat = createToonMaterial('#FFFFFF');
    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.26, 16), labelMat);
    label.position.y = 0.35;
    bottle.add(label);

    return bottle;
  }

  /**
   * 12. Fire Extinguisher (Red cylinder, pressure gauge, valve handle, nozzle horn)
   */
  public createExtinguisherMesh(): THREE.Group {
    const ext = new THREE.Group();
    ext.name = 'FireExtinguisher';

    // Main red steel cylinder
    const redMat = createToonMaterial('#DC2626');
    const cylGeom = new THREE.CylinderGeometry(0.30, 0.30, 1.05, 18);
    const cylMesh = new THREE.Mesh(cylGeom, redMat);
    cylMesh.position.y = 0.525;
    cylMesh.castShadow = true;
    cylMesh.receiveShadow = true;
    ext.add(cylMesh);
    ext.add(createOutlineMesh(cylMesh, 0.025));

    // Dome top
    const domeGeom = new THREE.SphereGeometry(0.30, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const dome = new THREE.Mesh(domeGeom, redMat);
    dome.position.y = 1.05;
    ext.add(dome);

    // Black rubber base boot
    const bootMat = createToonMaterial('#1E293B');
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 18), bootMat);
    boot.position.y = 0.06;
    ext.add(boot);

    // Metal valve and lever handle
    const metalMat = createToonMaterial(TOON_PALETTE.chromeMetal);
    const valveBlock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.14), metalMat);
    valveBlock.position.set(0, 1.28, 0);
    ext.add(valveBlock);

    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.08), metalMat);
    lever.position.set(0.16, 1.35, 0);
    lever.rotation.z = 0.2;
    ext.add(lever);

    // Pressure gauge dial
    const gaugeMat = createToonMaterial('#10B981');
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 12), gaugeMat);
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(0, 1.25, 0.10);
    ext.add(gauge);

    // Flexible black discharge horn
    const hornMat = createToonMaterial('#0F172A');
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 12), hornMat);
    horn.rotation.z = -Math.PI / 3;
    horn.position.set(-0.35, 0.95, 0);
    horn.name = 'ExtinguisherNozzle';
    ext.add(horn);

    return ext;
  }

  /**
   * 13. Ceramic Plate Mesh with support for up to 11 stacked layers
   */
  public createPlateMesh(): THREE.Group {
    const plate = new THREE.Group();
    plate.name = 'PlateWithStack';

    // 0. Soft warm contact shadow disk on countertop
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x4a2818,
      transparent: true,
      opacity: 0.28,
    });
    const shadowMesh = new THREE.Mesh(new THREE.CircleGeometry(0.94, 28), shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.005;
    plate.add(shadowMesh);

    // 1. Ceramic foot ring base
    const footMat = createToonMaterial('#EAE4D8');
    const footMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.68, 0.04, 28), footMat);
    footMesh.position.y = 0.02;
    footMesh.receiveShadow = true;
    plate.add(footMesh);

    // 2. Glazed white ceramic plate flared rim
    const plateMat = createToonMaterial('#FDFBF7');
    const rimGeom = new THREE.CylinderGeometry(0.96, 0.76, 0.12, 32);
    const rimMesh = new THREE.Mesh(rimGeom, plateMat);
    rimMesh.position.y = 0.08;
    rimMesh.castShadow = true;
    rimMesh.receiveShadow = true;
    plate.add(rimMesh);

    // 3. Deep inner well
    const wellMat = createToonMaterial('#F4ECE1');
    const wellMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.05, 28), wellMat);
    wellMesh.position.y = 0.095;
    wellMesh.receiveShadow = true;
    plate.add(wellMesh);

    // 4. Parisian blue bistro accent stripe
    const stripeMat = createToonMaterial('#2563EB');
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.016, 6, 32), stripeMat);
    stripe.rotation.x = Math.PI / 2;
    stripe.position.y = 0.141;
    plate.add(stripe);

    // Dedicated group for stacked ingredients
    const layersGroup = new THREE.Group();
    layersGroup.name = 'LayersGroup';
    layersGroup.position.y = 0.105;
    plate.add(layersGroup);

    return plate;
  }

  /**
   * Builds an individual burger/sandwich stack layer mesh
   */
  public createLayerMesh(layer: StackLayer): THREE.Group {
    switch (layer) {
      case 'bottom-bun':
        return this.createBunBottomMesh();
      case 'patty-cooked':
        return this.createPattyMesh(1.0, 0.0);
      case 'patty-burnt':
        return this.createPattyMesh(1.0, 1.0);
      case 'cheese':
        return this.createCheeseMesh();
      case 'tomato-sliced':
        return this.createTomatoSliceMesh();
      case 'lettuce-shredded':
        return this.createLettuceMesh();
      case 'sauce-ketchup':
        return this.createSauceSplatMesh(TOON_PALETTE.ketchup);
      case 'sauce-mayo':
        return this.createSauceSplatMesh(TOON_PALETTE.mayo);
      case 'sauce-mustard':
        return this.createSauceSplatMesh(TOON_PALETTE.mustard);
      case 'top-bun':
      default:
        return this.createBunTopMesh();
    }
  }

  /**
   * Helper to build a glossy sauce splat layer
   */
  private createSauceSplatMesh(color: string): THREE.Group {
    const splat = new THREE.Group();
    splat.name = 'SauceSplat';

    const sauceMat = createToonMaterial(color);
    const splatGeom = new THREE.CylinderGeometry(0.48, 0.52, 0.04, 16);
    splatGeom.scale(1.0, 1.0, 0.85);
    const splatMesh = new THREE.Mesh(splatGeom, sauceMat);
    splatMesh.position.y = 0.02;
    splat.add(splatMesh);

    return splat;
  }

  // ==========================================================================
  // RUNTIME SYNCHRONIZATION & OBJECT POOLING
  // ==========================================================================

  private initBottles(): void {
    const kinds: SauceKind[] = ['ketchup', 'mayo', 'mustard'];
    kinds.forEach(k => {
      const b = this.createBottleMesh(k);
      b.visible = false;
      this.bottleMeshes.set(k, b);
      this.group.add(b);
    });
  }

  private initExtinguisher(): void {
    this.extinguisherMesh = this.createExtinguisherMesh();
    this.group.add(this.extinguisherMesh);
  }

  /**
   * Updates an item's parametric squash & stretch and kawaii emotion decal
   */
  private applySquashAndEmotion(mesh: THREE.Group, item: RenderItemPayload): void {
    // Parametric Squash & Stretch formula
    const squish = item.squish || 0;
    const sxz = 1 + squish * 0.20;
    const sy = 1 - squish * 0.35;
    mesh.scale.set(sxz, sy, sxz);

    // Emotion selection based on motion physics and cooking state
    let emotion: FoodFaceEmotion = 'happy';
    const isAirborne = item.z > 40 || Math.abs(item.vz) > 0.3 || Math.abs(item.vy) > 2.5;

    if (item.burnProgress > 0.35) {
      emotion = 'dizzy';
    } else if (isAirborne) {
      emotion = 'panic';
    } else if (item.heldBy > 0) {
      emotion = 'curious';
    }

    updateFoodFace(mesh as any, emotion);
  }

  /**
   * Synchronizes active items, burger plates, sauce bottles, and fire extinguisher
   */
  public update(
    _dt: number,
    _state: KitchenVisualState,
    items: RenderItemPayload[],
    plates: RenderPlatePayload[],
    bottles?: RenderSauceBottlePayload[],
    extinguisher?: RenderExtinguisherPayload
  ): void {
    // 1. Sync Dynamic Ingredients / Items
    const activeItemIds = new Set<number>();

    items.forEach(item => {
      activeItemIds.add(item.id);
      let mesh = this.itemMeshes.get(item.id);

      if (mesh && mesh.userData.kind !== item.kind) {
        this.group.remove(mesh);
        this.disposeMeshGroup(mesh);
        this.itemMeshes.delete(item.id);
        mesh = undefined;
      }

      if (!mesh) {
        // Instantiate new 3D mesh based on item kind
        switch (item.kind) {
          case 'bun':
          case 'top-bun':
            mesh = this.createBunTopMesh();
            break;
          case 'bottom-bun':
            mesh = this.createBunBottomMesh();
            break;
          case 'patty-raw':
            mesh = this.createPattyMesh(0.0, 0.0);
            break;
          case 'patty-cooked':
          case 'patty':
            mesh = this.createPattyMesh(item.cookProgress || 1.0, item.burnProgress || 0.0);
            break;
          case 'patty-burnt':
            mesh = this.createPattyMesh(1.0, 1.0);
            break;
          case 'cheese':
            mesh = this.createCheeseMesh();
            break;
          case 'tomato-whole':
            mesh = this.createTomatoWholeMesh();
            break;
          case 'tomato-sliced':
            mesh = this.createTomatoSliceMesh();
            break;
          case 'lettuce-shredded':
            mesh = this.createLettuceMesh();
            break;
          case 'fries-raw':
            mesh = this.createRawFriesMesh();
            break;
          case 'fries':
          case 'fries-cooked':
            mesh = this.createFryBoxMesh(true, false);
            break;
          case 'fries-burnt':
            mesh = this.createFryBoxMesh(true, true);
            break;
          case 'drink':
          case 'drink-cola':
            mesh = this.createSodaCupMesh('cola');
            break;
          case 'drink-orange':
            mesh = this.createSodaCupMesh('orange');
            break;
          case 'drink-berry':
            mesh = this.createSodaCupMesh('berry');
            break;
          default:
            mesh = this.createBunTopMesh();
            break;
        }

        mesh.userData.kind = item.kind;
        this.itemMeshes.set(item.id, mesh);
        this.group.add(mesh);
      }

      // Sync 3D Transform
      if (item.heldBy === 1 || item.heldBy === 2) {
        // Held item is tucked underneath the palm and curled fingers
        let stationSurface = 0.08;
        if (item.x >= 510 && item.x <= 990 && item.y >= 180 && item.y <= 480) {
          stationSurface = 0.36;
        } else if (item.x >= 240 && item.x <= 530 && item.y >= 180 && item.y <= 410) {
          stationSurface = 0.42;
        } else if (item.x >= 240 && item.x <= 530 && item.y >= 390 && item.y <= 635) {
          stationSurface = 0.20;
        }
        const handY = stationSurface + 0.20;
        mesh.position.set(
          toWorldX(item.x),
          handY - 0.07,
          toWorldZ(item.y) - 0.08
        );
      } else {
        // Free item on table or in air
        let baseSurface = 0.08;
        if (item.x >= 510 && item.x <= 990 && item.y >= 180 && item.y <= 480) {
          baseSurface = 0.36; // Cast-iron grill grate deck
        } else if (item.x >= 240 && item.x <= 530 && item.y >= 180 && item.y <= 410) {
          baseSurface = 0.38; // Deep fryer oil / basket deck
        } else if (item.x >= 240 && item.x <= 530 && item.y >= 390 && item.y <= 635) {
          baseSurface = 0.20; // Bamboo chopping board deck
        }
        const itemY = baseSurface + Math.max(0, item.z) / 100;
        mesh.position.set(
          toWorldX(item.x),
          itemY,
          toWorldZ(item.y)
        );
      }
      mesh.rotation.y = item.rotation || 0;

      this.applySquashAndEmotion(mesh, item);
    });

    // Clean up expired items
    for (const [id, mesh] of this.itemMeshes.entries()) {
      if (!activeItemIds.has(id)) {
        this.group.remove(mesh);
        this.disposeMeshGroup(mesh);
        this.itemMeshes.delete(id);
      }
    }

    // 2. Sync Burger Plates & Stacked Layers
    const activePlateIds = new Set<number>();

    plates.forEach(p => {
      activePlateIds.add(p.id);
      let plateMesh = this.plateMeshes.get(p.id);

      if (!plateMesh) {
        plateMesh = this.createPlateMesh();
        this.plateMeshes.set(p.id, plateMesh);
        this.group.add(plateMesh);
      }

      plateMesh.position.set(
        toWorldX(p.x),
        0.08,
        toWorldZ(p.y)
      );

      // Bounce scale on assembly/catch
      const bounce = p.bounce || 0;
      plateMesh.scale.set(1 + bounce * 0.15, 1 - bounce * 0.2, 1 + bounce * 0.15);

      // Rebuild / sync stacked layers if changed
      const layersGroup = plateMesh.getObjectByName('LayersGroup') as THREE.Group | null;
      if (layersGroup) {
        const sig = p.layers.join('|');
        if (plateMesh.userData.layerSig !== sig) {
          plateMesh.userData.layerSig = sig;
          // Clear and rebuild layers
          while (layersGroup.children.length > 0) {
            const child = layersGroup.children[0];
            layersGroup.remove(child);
            this.disposeMeshGroup(child as THREE.Group);
          }

          let currentY = 0;
          p.layers.forEach((layerName, idx) => {
            const layerMesh = this.createLayerMesh(layerName);
            layerMesh.position.y = currentY;

            // Subtle cartoon stack jitter
            const jitter = (Math.sin(idx * 2.3) * 0.03);
            layerMesh.position.x = jitter;
            layerMesh.rotation.y = idx * 0.25;

            layersGroup.add(layerMesh);

            // Layer thickness offsets
            switch (layerName) {
              case 'bottom-bun':
                currentY += 0.18;
                break;
              case 'patty-cooked':
              case 'patty-burnt':
                currentY += 0.20;
                break;
              case 'cheese':
                currentY += 0.05;
                break;
              case 'tomato-sliced':
                currentY += 0.09;
                break;
              case 'lettuce-shredded':
                currentY += 0.08;
                break;
              case 'sauce-ketchup':
              case 'sauce-mayo':
              case 'sauce-mustard':
                currentY += 0.04;
                break;
              case 'top-bun':
                currentY += 0.30;
                break;
              default:
                currentY += 0.10;
                break;
            }
          });
        }
      }
    });

    // Clean up expired plates
    for (const [id, mesh] of this.plateMeshes.entries()) {
      if (!activePlateIds.has(id)) {
        this.group.remove(mesh);
        this.disposeMeshGroup(mesh);
        this.plateMeshes.delete(id);
      }
    }

    // 3. Sync Sauce Bottles
    this.bottleMeshes.forEach(mesh => {
      mesh.visible = false;
    });

    if (bottles) {
      bottles.forEach(b => {
        const mesh = this.bottleMeshes.get(b.kind);
        if (mesh) {
          mesh.visible = true;
          mesh.position.set(toWorldX(b.x), 0.12, toWorldZ(b.y));

          // Squirt squeeze deformation
          if (b.squirtAnim > 0) {
            const squeeze = Math.sin(b.squirtAnim * Math.PI) * 0.28;
            mesh.scale.set(1 - squeeze, 1 + squeeze * 0.5, 1 - squeeze);
          } else {
            mesh.scale.set(1, 1, 1);
          }
        }
      });
    }

    // 4. Sync Fire Extinguisher
    if (this.extinguisherMesh) {
      const isExtVisible = Boolean(extinguisher && extinguisher.enabled !== false);
      this.extinguisherMesh.visible = isExtVisible;
      if (extinguisher && isExtVisible) {
        this.extinguisherMesh.position.set(
          toWorldX(extinguisher.x),
          0.10,
          toWorldZ(extinguisher.y)
        );

        const nozzle = this.extinguisherMesh.getObjectByName('ExtinguisherNozzle');
        if (nozzle) {
          nozzle.rotation.y = extinguisher.nozzleAngle || 0;
        }
      }
    }
  }

  private disposeMeshGroup(group: THREE.Group): void {
    group.traverse(obj => {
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
  }

  public destroy(): void {
    for (const mesh of this.itemMeshes.values()) {
      this.group.remove(mesh);
      this.disposeMeshGroup(mesh);
    }
    this.itemMeshes.clear();

    for (const mesh of this.plateMeshes.values()) {
      this.group.remove(mesh);
      this.disposeMeshGroup(mesh);
    }
    this.plateMeshes.clear();

    for (const mesh of this.bottleMeshes.values()) {
      this.group.remove(mesh);
      this.disposeMeshGroup(mesh);
    }
    this.bottleMeshes.clear();

    if (this.extinguisherMesh) {
      this.group.remove(this.extinguisherMesh);
      this.disposeMeshGroup(this.extinguisherMesh);
      this.extinguisherMesh = null;
    }
  }
}
