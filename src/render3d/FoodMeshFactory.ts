import * as THREE from 'three/webgpu';
import {
  BURGER_PROP_SCALE,
  HEIGHT_SCALE,
  TOON_PALETTE,
  getItemVisualScale,
  getPropHoldProfile,
  getStationSurfaceY,
  toWorldX,
  toWorldZ,
  type FoodFaceEmotion,
  type KitchenVisualState,
  type RenderExtinguisherPayload,
  type RenderHandPayload,
  type RenderItemPayload,
  type RenderPlatePayload,
  type RenderSauceBottlePayload,
} from './Render3DTypes';
import type { RatChefRig } from './RatChefRig';
import {
  attachOutline,
  createCheeseShader,
  createHighlightMaterial,
  createOutlineMesh,
  createPattyShader,
  createToonMaterial,
  updateCheeseShader,
  updatePattyShader,
} from './ToonShaders';
import { SquashVolume } from './AnimationPrinciples';
import {
  createFoodFaceDecal,
  updateFoodFace,
} from './FoodFaceShader';
import type { DrinkFlavor, SauceKind, StackLayer } from '../games/ClumsyChefLevels';

export class FoodMeshFactory {
  public readonly group: THREE.Group;

  // Active instances mapped by ID
  private readonly itemMeshes = new Map<number, THREE.Group>();
  private readonly itemShadows = new Map<number, THREE.Mesh>();
  private readonly itemSquashes = new Map<number, SquashVolume>();
  private readonly plateMeshes = new Map<number, THREE.Group>();
  private readonly bottleMeshes = new Map<SauceKind, THREE.Group>();
  private extinguisherMesh: THREE.Group | null = null;
  private readonly _tmpVec = new THREE.Vector3();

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
   * 1. Brioche Top Bun with toasted sear ring, sesame seeds, outline & Kawaii food face
   */
  public createBunTopMesh(): THREE.Group {
    const bun = new THREE.Group();
    bun.name = 'BunTop';

    const crustMat = createToonMaterial(TOON_PALETTE.bunCrust, { glossy: 0.45, inkSpeckle: 0.04 });
    const searMat = createToonMaterial('#B85D14', { glossy: 0.25 });
    const sideMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.54, 0.16, 24), crustMat);
    sideMesh.position.y = 0.08;
    sideMesh.castShadow = true;
    sideMesh.receiveShadow = true;
    attachOutline(sideMesh, 0.020);
    bun.add(sideMesh);

    // Warm toasted edge belt where bun was grilled
    const toastRing = new THREE.Mesh(new THREE.TorusGeometry(0.545, 0.022, 8, 24), searMat);
    toastRing.rotation.x = Math.PI / 2;
    toastRing.position.y = 0.018;
    bun.add(toastRing);

    // Plump rounded golden brioche dome
    const domeGeom = new THREE.SphereGeometry(0.56, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const dome = new THREE.Mesh(domeGeom, crustMat);
    dome.position.y = 0.15;
    dome.scale.set(1.0, 0.64, 1.0);
    dome.castShadow = true;
    dome.receiveShadow = true;
    attachOutline(dome, 0.020);
    bun.add(dome);

    // Flat warm bread crumb bottom disc
    const crumbMat = createToonMaterial(TOON_PALETTE.bunBread, { inkSpeckle: 0.06 });
    const bottomDisc = new THREE.Mesh(new THREE.CircleGeometry(0.54, 24), crumbMat);
    bottomDisc.rotation.x = Math.PI / 2;
    bottomDisc.position.y = 0.001;
    bun.add(bottomDisc);

    // Plump toasted sesame seeds scattered across upper dome
    const seedMat = createHighlightMaterial(TOON_PALETTE.bunSesame);
    const seedGeom = new THREE.SphereGeometry(0.046, 6, 6);
    seedGeom.scale(1.15, 0.48, 1.9);

    const seedPositions = [
      { r: 0.18, th: 0.4, y: 0.38 },
      { r: 0.24, th: 1.8, y: 0.36 },
      { r: 0.32, th: 3.1, y: 0.30 },
      { r: 0.26, th: 4.5, y: 0.34 },
      { r: 0.38, th: 0.9, y: 0.27 },
      { r: 0.39, th: 2.4, y: 0.26 },
      { r: 0.42, th: 3.9, y: 0.24 },
      { r: 0.41, th: 5.4, y: 0.26 },
      { r: 0.14, th: 5.8, y: 0.41 },
      { r: 0.30, th: 6.1, y: 0.32 },
    ];

    seedPositions.forEach(s => {
      const seed = new THREE.Mesh(seedGeom, seedMat);
      const sx = Math.cos(s.th) * s.r;
      const sz = Math.sin(s.th) * s.r;
      const domeY = 0.15 + 0.64 * Math.sqrt(Math.max(0, 0.56 * 0.56 - s.r * s.r)) + 0.008;
      seed.position.set(sx, domeY, sz);
      seed.rotation.y = s.th + Math.PI / 2;
      seed.rotation.x = 0.25;
      bun.add(seed);
    });

    // Kawaii face decal cleanly angled on the front brioche slope toward the camera (outside dome radius!)
    const face = createFoodFaceDecal('happy', 0.48, 'front');
    face.position.set(0, 0.27, 0.545);
    face.rotation.x = -0.52;
    bun.add(face);

    return bun;
  }

  /**
   * 2. Plump toasted bottom bun with beveled edge and golden crumb face
   */
  public createBunBottomMesh(): THREE.Group {
    const bun = new THREE.Group();
    bun.name = 'BunBottom';

    const crustMat = createToonMaterial(TOON_PALETTE.bunCrust, { glossy: 0.35, inkSpeckle: 0.04 });
    const geom = new THREE.CylinderGeometry(0.53, 0.46, 0.18, 24);
    const mesh = new THREE.Mesh(geom, crustMat);
    mesh.position.y = 0.09;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    attachOutline(mesh, 0.020);
    bun.add(mesh);

    // Warm toasted upper crust rim
    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.515, 0.028, 8, 24),
      createToonMaterial('#C26316')
    );
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.17;
    bun.add(rimRing);

    // Bread crumb top face
    const crumbMat = createToonMaterial(TOON_PALETTE.bunBread, { inkSpeckle: 0.08 });
    const topDisc = new THREE.Mesh(new THREE.CircleGeometry(0.50, 24), crumbMat);
    topDisc.rotation.x = -Math.PI / 2;
    topDisc.position.y = 0.185;
    bun.add(topDisc);

    return bun;
  }

  /**
   * 3. Juicy rounded Beef Patty (TSL procedural raw marbling, grill char lines, and burnt ember cracks)
   */
  public createPattyMesh(cookProgress = 1.0, burnProgress = 0.0): THREE.Group {
    const patty = new THREE.Group();
    patty.name = 'Patty';

    const pattyMat = createPattyShader(cookProgress, burnProgress);
    patty.userData.pattyMat = pattyMat;

    // Rounded organic hamburger silhouette instead of sharp hard cylinder
    const geom = new THREE.SphereGeometry(0.57, 24, 14);
    geom.scale(1.0, 0.22, 1.0);
    const mesh = new THREE.Mesh(geom, pattyMat);
    mesh.position.y = 0.11;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    attachOutline(mesh, 0.022);
    patty.add(mesh);

    // Kawaii face cleanly flat on top of patty facing +Y upward!
    const emotion: FoodFaceEmotion = burnProgress > 0.3 ? 'dizzy' : (cookProgress < 0.45 ? 'curious' : 'happy');
    const face = createFoodFaceDecal(emotion, 0.44, 'top');
    face.position.set(0, 0.244, 0);
    patty.add(face);

    return patty;
  }

  /**
   * 4. Square Cheddar Cheese slice (subdivided mesh driven by TSL vertex-droop melt shader)
   */
  public createCheeseMesh(meltProgress = 0.0): THREE.Group {
    const cheese = new THREE.Group();
    cheese.name = 'Cheese';

    const cheeseMat = createCheeseShader(meltProgress);
    cheese.userData.cheeseMat = cheeseMat;

    // Subdivided square slice so TSL vertex droop bends corners smoothly over curved patties
    const centerGeom = new THREE.BoxGeometry(0.92, 0.045, 0.92, 6, 1, 6);
    const centerMesh = new THREE.Mesh(centerGeom, cheeseMat);
    centerMesh.position.y = 0.025;
    centerMesh.castShadow = true;
    centerMesh.receiveShadow = true;
    attachOutline(centerMesh, 0.018);
    cheese.add(centerMesh);

    return cheese;
  }

  /**
   * 5. Whole fluted heirloom red tomato with green star calyx, curled stem & dew sheen
   */
  public createTomatoWholeMesh(): THREE.Group {
    const tomato = new THREE.Group();
    tomato.name = 'TomatoWhole';

    const skinMat = createToonMaterial(TOON_PALETTE.tomatoSkin, { glossy: 0.92, rimStrength: 0.5 });
    const geom = new THREE.SphereGeometry(0.42, 20, 16);
    geom.scale(1.0, 0.80, 1.0);
    const coreMesh = new THREE.Mesh(geom, skinMat);
    coreMesh.position.y = 0.34;
    coreMesh.castShadow = true;
    coreMesh.receiveShadow = true;
    attachOutline(coreMesh, 0.020);
    tomato.add(coreMesh);

    // 5 Heirloom tomato ribs for organic scalloped silhouette
    const lobeGeo = new THREE.SphereGeometry(0.29, 12, 10);
    lobeGeo.scale(1.0, 0.9, 1.0);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      const lobe = new THREE.Mesh(lobeGeo, skinMat);
      lobe.position.set(Math.cos(a) * 0.16, 0.33, Math.sin(a) * 0.16);
      lobe.castShadow = true;
      tomato.add(lobe);
    }

    // Smooth green star calyx leaves resting cleanly ON TOP of tomato crown (zero clipping!)
    const calyxMat = createToonMaterial(TOON_PALETTE.lettuceDark, { glossy: 0.4 });
    const leafGeom = new THREE.SphereGeometry(0.10, 10, 8);
    leafGeom.scale(1.6, 0.25, 0.55);

    for (let i = 0; i < 5; i++) {
      const leaf = new THREE.Mesh(leafGeom, calyxMat);
      const angle = (i * Math.PI * 2) / 5;
      leaf.position.set(Math.cos(angle) * 0.14, 0.67, Math.sin(angle) * 0.14);
      leaf.rotation.y = -angle;
      leaf.rotation.z = -0.24; // Follows outer tomato dome slope smoothly without poking inside!
      tomato.add(leaf);
    }

    // Crooked stem stub
    const stemGeom = new THREE.CylinderGeometry(0.032, 0.042, 0.18, 8);
    const stem = new THREE.Mesh(stemGeom, calyxMat);
    stem.position.set(0.02, 0.75, 0);
    stem.rotation.z = -0.25;
    tomato.add(stem);

    // Crisp cartoon shine highlight pill (seated outside tomato dome surface)
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), createHighlightMaterial('#FFFFFF', 0.9));
    shine.scale.set(1.4, 0.5, 0.8);
    shine.position.set(-0.22, 0.56, -0.22);
    tomato.add(shine);

    // Kawaii face cleanly facing forward toward camera
    const face = createFoodFaceDecal('happy', 0.38, 'front');
    face.position.set(0, 0.34, 0.46);
    face.rotation.x = -0.16;
    tomato.add(face);

    return tomato;
  }

  /**
   * 6. Sliced juicy heirloom tomato wheel with 6 radial seed gel pockets & golden seeds
   */
  public createTomatoSliceMesh(): THREE.Group {
    const slice = new THREE.Group();
    slice.name = 'TomatoSlice';

    const skinMat = createToonMaterial(TOON_PALETTE.tomatoSkin, { glossy: 0.78 });
    const skinGeom = new THREE.CylinderGeometry(0.51, 0.51, 0.09, 24);
    const skinMesh = new THREE.Mesh(skinGeom, skinMat);
    skinMesh.position.y = 0.045;
    skinMesh.castShadow = true;
    attachOutline(skinMesh, 0.018);
    slice.add(skinMesh);

    const fleshMat = createToonMaterial(TOON_PALETTE.tomatoFlesh, { glossy: 0.65 });
    const fleshMesh = new THREE.Mesh(new THREE.CircleGeometry(0.46, 22), fleshMat);
    fleshMesh.rotation.x = -Math.PI / 2;
    fleshMesh.position.y = 0.092;
    slice.add(fleshMesh);

    // Center pale pith star
    const pithMat = createToonMaterial('#FFA69E', { glossy: 0.3 });
    const pith = new THREE.Mesh(new THREE.CircleGeometry(0.11, 10), pithMat);
    pith.rotation.x = -Math.PI / 2;
    pith.position.y = 0.093;
    slice.add(pith);

    // 6 seed gel pockets with twin bright golden seed dots
    const seedMat = createHighlightMaterial('#FFE64A');
    const pocketMat = createToonMaterial('#9B0B17', { transparent: true, opacity: 0.88 });

    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI * 2) / 6;
      const px = Math.cos(angle) * 0.27;
      const pz = Math.sin(angle) * 0.27;

      const pocket = new THREE.Mesh(new THREE.CircleGeometry(0.105, 10), pocketMat);
      pocket.rotation.x = -Math.PI / 2;
      pocket.position.set(px, 0.094, pz);
      slice.add(pocket);

      for (const sOff of [-0.032, 0.032]) {
        const seed = new THREE.Mesh(new THREE.CircleGeometry(0.024, 6), seedMat);
        seed.rotation.x = -Math.PI / 2;
        seed.position.set(px + Math.cos(angle + 1.2) * sOff, 0.095, pz + Math.sin(angle + 1.2) * sOff);
        slice.add(seed);
      }
    }

    return slice;
  }

  /**
   * 7. Two-tier ruffled crisp emerald lettuce leaves with pale midrib veins
   */
  public createLettuceMesh(): THREE.Group {
    const lettuce = new THREE.Group();
    lettuce.name = 'Lettuce';

    const leafMat = createToonMaterial(TOON_PALETTE.lettuceLeaf, { glossy: 0.5 });
    const darkMat = createToonMaterial(TOON_PALETTE.lettuceDark, { glossy: 0.45 });
    const veinMat = createToonMaterial('#C5FA8E', { glossy: 0.25 });

    // Outer 6 wavy scalloped petals with crisp outlines
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI * 2) / 6;
      const lobeGeom = new THREE.CylinderGeometry(0.32, 0.25, 0.045, 12);
      lobeGeom.scale(1.25, 1.0, 0.82);
      const lobe = new THREE.Mesh(lobeGeom, i % 2 === 0 ? leafMat : darkMat);
      lobe.position.set(Math.cos(angle) * 0.34, 0.032, Math.sin(angle) * 0.34);
      lobe.rotation.y = angle;
      lobe.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
      lobe.castShadow = true;
      attachOutline(lobe, 0.015);
      lettuce.add(lobe);

      // Pale midrib vein line
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.016, 0.04), veinMat);
      vein.position.set(Math.cos(angle) * 0.24, 0.055, Math.sin(angle) * 0.24);
      vein.rotation.y = -angle;
      lettuce.add(vein);
    }

    // Raised inner crinkle rosette
    const coreMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 1), leafMat);
    coreMesh.scale.set(1.25, 0.34, 1.25);
    coreMesh.position.y = 0.055;
    coreMesh.castShadow = true;
    lettuce.add(coreMesh);

    return lettuce;
  }

  /**
   * 8. Bold tapered diner fry carton packed with 11 crisp golden fries
   */
  public createFryBoxMesh(cooked = true, burnt = false): THREE.Group {
    const fryGroup = new THREE.Group();
    fryGroup.name = 'FryBox';

    const boxMat = createToonMaterial(TOON_PALETTE.fryBoxRed, { glossy: 0.35 });
    // Flared trapezoidal carton profile
    const boxGeom = new THREE.CylinderGeometry(0.42, 0.30, 0.76, 4);
    boxGeom.rotateY(Math.PI / 4);
    boxGeom.scale(1.18, 1.0, 0.72);
    const boxMesh = new THREE.Mesh(boxGeom, boxMat);
    boxMesh.position.y = 0.38;
    boxMesh.castShadow = true;
    fryGroup.add(boxMesh);
    fryGroup.add(createOutlineMesh(boxMesh, 0.025, TOON_PALETTE.inkOutline, true));

    // Bold yellow diner stripe collar & crest badge
    const archMat = createHighlightMaterial('#FFE600');
    const collarBand = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.11, 0.42), archMat);
    collarBand.position.set(0, 0.56, 0);
    fryGroup.add(collarBand);

    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 16), archMat);
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 0.38, 0.24);
    fryGroup.add(badge);

    // 11 golden fry batons fanned cleanly out top
    const fryColor = burnt ? TOON_PALETTE.pattyBurnt : (cooked ? TOON_PALETTE.fryPotato : '#EFE2C0');
    const fryMat = createToonMaterial(fryColor, { glossy: 0.4 });
    const tipMat = createToonMaterial(burnt ? '#0F0A0A' : '#B86214');
    const fryGeom = new THREE.BoxGeometry(0.078, 0.62, 0.078);
    const tipGeom = new THREE.BoxGeometry(0.08, 0.09, 0.08);

    const fryOffsets = [
      { x: -0.22, y: 0.66, z: -0.05, rx: 0.14, rz: 0.22 },
      { x: -0.14, y: 0.74, z: -0.08, rx: -0.10, rz: 0.12 },
      { x: -0.04, y: 0.78, z: -0.06, rx: 0.08, rz: 0.04 },
      { x: 0.08, y: 0.76, z: -0.07, rx: -0.12, rz: -0.08 },
      { x: 0.20, y: 0.68, z: -0.04, rx: 0.12, rz: -0.20 },
      { x: -0.18, y: 0.68, z: 0.06, rx: 0.22, rz: 0.16 },
      { x: -0.08, y: 0.76, z: 0.08, rx: 0.18, rz: 0.05 },
      { x: 0.02, y: 0.80, z: 0.06, rx: 0.16, rz: -0.04 },
      { x: 0.12, y: 0.75, z: 0.08, rx: 0.20, rz: -0.12 },
      { x: 0.22, y: 0.65, z: 0.05, rx: 0.18, rz: -0.24 },
      { x: 0.0, y: 0.82, z: 0.0, rx: 0.04, rz: 0.0 },
    ];

    fryOffsets.forEach(f => {
      const fryHolder = new THREE.Group();
      fryHolder.position.set(f.x, f.y, f.z);
      fryHolder.rotation.set(f.rx, 0, f.rz);
      const fry = new THREE.Mesh(fryGeom, fryMat);
      fry.castShadow = true;
      fryHolder.add(fry);
      if (cooked || burnt) {
        const tip = new THREE.Mesh(tipGeom, tipMat);
        tip.position.y = 0.29;
        fryHolder.add(tip);
      }
      fryGroup.add(fryHolder);
    });

    // Kawaii face cleanly facing forward on front of fry carton
    const face = createFoodFaceDecal('happy', 0.34, 'front');
    face.position.set(0, 0.34, 0.27);
    face.rotation.x = -0.10;
    fryGroup.add(face);

    return fryGroup;
  }

  /**
   * 9. Raw cut potato fries cluster (organic tumbled pile that browns gradually in fryer!)
   */
  public createRawFriesMesh(): THREE.Group {
    const rawFries = new THREE.Group();
    rawFries.name = 'RawFries';

    const potatoMat = createToonMaterial('#EFE3C3', { glossy: 0.25 });
    rawFries.userData.potatoMat = potatoMat;
    const batonGeom = new THREE.BoxGeometry(0.088, 0.085, 0.62);

    const layouts = [
      { x: -0.20, y: 0.05, z: -0.06, ry: 0.22, rx: 0.05 },
      { x: -0.06, y: 0.05, z: 0.05, ry: -0.14, rx: -0.04 },
      { x: 0.09, y: 0.05, z: -0.03, ry: 0.16, rx: 0.06 },
      { x: 0.22, y: 0.05, z: 0.06, ry: -0.28, rx: -0.05 },
      { x: -0.14, y: 0.12, z: 0.02, ry: 0.48, rx: 0.10 },
      { x: 0.02, y: 0.13, z: -0.05, ry: -0.35, rx: -0.08 },
      { x: 0.16, y: 0.12, z: 0.03, ry: 0.32, rx: 0.09 },
      { x: -0.08, y: 0.19, z: -0.01, ry: -0.58, rx: 0.12 },
      { x: 0.07, y: 0.19, z: 0.04, ry: 0.62, rx: -0.10 },
      { x: 0.0, y: 0.24, z: 0.0, ry: 0.15, rx: 0.14 },
    ];

    layouts.forEach((f) => {
      const baton = new THREE.Mesh(batonGeom, potatoMat);
      baton.position.set(f.x, f.y, f.z);
      baton.rotation.set(f.rx, f.ry, 0);
      baton.castShadow = true;
      attachOutline(baton, 0.011);
      rawFries.add(baton);
    });

    return rawFries;
  }

  /**
   * 10. Tapered Bistro Soda Cup with bold racing collar, ice cubes, domed lid & candy-cane straw
   */
  public createSodaCupMesh(flavor: DrinkFlavor = 'cola'): THREE.Group {
    const cupGroup = new THREE.Group();
    cupGroup.name = `SodaCup_${flavor}`;

    const cupColor = flavor === 'cola'
      ? TOON_PALETTE.colaCup
      : flavor === 'orange'
        ? TOON_PALETTE.orangeCup
        : TOON_PALETTE.berryCup;
    const stripeColor = flavor === 'cola' ? '#FFFFFF' : (flavor === 'orange' ? '#FFF08A' : '#FCE7F3');

    const cupMat = createToonMaterial(cupColor, { glossy: 0.45 });
    const cupGeom = new THREE.CylinderGeometry(0.39, 0.28, 0.94, 22);
    const cupMesh = new THREE.Mesh(cupGeom, cupMat);
    cupMesh.position.y = 0.47;
    cupMesh.castShadow = true;
    cupMesh.receiveShadow = true;
    cupGroup.add(cupMesh);
    cupGroup.add(createOutlineMesh(cupMesh, 0.025, TOON_PALETTE.inkOutline, true));

    // Bold wrap-around diner collar band
    const bandMat = createHighlightMaterial(stripeColor);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.33, 0.18, 22, 1, true), bandMat);
    band.position.y = 0.66;
    cupGroup.add(band);

    // Rolled white lid rim ring
    const rimMat = createToonMaterial('#FFFFFF', { glossy: 0.5 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.395, 0.028, 8, 22), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.94;
    cupGroup.add(rim);

    // Clear ice cube nuggets floating inside top of cup
    const iceMat = createToonMaterial('#D8F6FF', { transparent: true, opacity: 0.8, glossy: 0.95 });
    for (const [ix, iz, r] of [[-0.12, 0.08, 0.3], [0.14, -0.08, -0.5], [-0.04, -0.14, 0.9]]) {
      const ice = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.14), iceMat);
      ice.position.set(ix, 0.96, iz);
      ice.rotation.set(r, r * 1.4, 0);
      cupGroup.add(ice);
    }

    // Domed translucent lid
    const lidMat = createToonMaterial('#F1F5F9', { transparent: true, opacity: 0.72, glossy: 0.85 });
    const lidGeom = new THREE.SphereGeometry(0.39, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45);
    const lid = new THREE.Mesh(lidGeom, lidMat);
    lid.position.y = 0.94;
    cupGroup.add(lid);

    // Bendy striped straw under spring pivot
    const strawPivot = new THREE.Group();
    strawPivot.position.set(0.08, 0.92, 0.04);
    const strawColor = flavor === 'cola' ? '#FFFFFF' : (flavor === 'orange' ? '#FEF08A' : '#FDE047');
    const strawMat = createHighlightMaterial(strawColor);
    const stripeMat = createToonMaterial(cupColor);

    const lowerStraw = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.46, 8), strawMat);
    lowerStraw.position.set(0, 0.21, 0);
    lowerStraw.rotation.z = -0.15;
    strawPivot.add(lowerStraw);

    const crimpRing = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.012, 6, 12), stripeMat);
    crimpRing.position.set(0.04, 0.43, 0);
    crimpRing.rotation.x = Math.PI / 2;
    strawPivot.add(crimpRing);

    const upperStraw = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.34, 8), strawMat);
    upperStraw.position.set(0.11, 0.50, 0);
    upperStraw.rotation.z = -0.58;
    strawPivot.add(upperStraw);

    cupGroup.add(strawPivot);
    cupGroup.userData.strawPivot = strawPivot;

    // Kawaii face cleanly facing forward on front of cup
    const face = createFoodFaceDecal('happy', 0.40, 'front');
    face.position.set(0, 0.46, 0.38);
    face.rotation.x = -0.10;
    cupGroup.add(face);

    // Flavor-coded top emblem medallion on lid rim (Cola red / Orange / Berry pink)
    const capAccent = new THREE.Mesh(
      new THREE.TorusGeometry(0.39, 0.022, 6, 20),
      createToonMaterial(cupColor, { glossy: 0.7 })
    );
    capAccent.rotation.x = Math.PI / 2;
    capAccent.position.y = 0.96;
    cupGroup.add(capAccent);

    return cupGroup;
  }

  /**
   * 11. Ergonomic Squeeze Bottle (Ketchup, Mayo, Mustard) with distinct flavor cap & badge
   */
  public createBottleMesh(kind: SauceKind): THREE.Group {
    const bottle = new THREE.Group();
    bottle.name = `SqueezeBottle_${kind}`;

    const color = kind === 'ketchup'
      ? TOON_PALETTE.ketchup
      : kind === 'mayo'
        ? TOON_PALETTE.mayo
        : TOON_PALETTE.mustard;

    const accentColor = kind === 'ketchup'
      ? '#FFF6D6'
      : kind === 'mayo'
        ? '#0284C7' // Crisp diner sky-blue collar so pure white Mayo never looks like yellow Mustard!
        : '#78350F';

    const bottleMat = createToonMaterial(color, { glossy: 0.72, rimStrength: 0.45 });

    // Ergonomic sculpted squeeze-bottle silhouette via LatheGeometry
    const profilePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.24, 0.0),
      new THREE.Vector2(0.26, 0.16),
      new THREE.Vector2(0.22, 0.36),
      new THREE.Vector2(0.26, 0.58),
      new THREE.Vector2(0.24, 0.70),
      new THREE.Vector2(0.11, 0.80),
    ];
    const bodyGeom = new THREE.LatheGeometry(profilePts, 18);
    const bodyMesh = new THREE.Mesh(bodyGeom, bottleMat);
    bodyMesh.castShadow = true;
    bodyMesh.name = 'BottleBody';
    bottle.add(bodyMesh);
    bottle.add(createOutlineMesh(bodyMesh, 0.025, TOON_PALETTE.inkOutline, true));

    // Flavor-coded screw cap collar
    const collarMat = createToonMaterial(kind === 'mayo' ? '#0284C7' : '#FFFFFF', { glossy: 0.6 });
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.09, 16), collarMat);
    collar.position.y = 0.82;
    collar.castShadow = true;
    bottle.add(collar);

    // Tapered flavor-matched nozzle spout tip
    const nozzleMat = createToonMaterial(kind === 'ketchup' ? '#E82132' : kind === 'mayo' ? '#FFFFFF' : '#FFD000', { glossy: 0.7 });
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.088, 0.22, 12), nozzleMat);
    nozzle.position.y = 0.96;
    nozzle.castShadow = true;
    attachOutline(nozzle, 0.015);
    bottle.add(nozzle);

    // High-contrast top-visible shoulder ring & front flavor emblem
    const shoulderRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.21, 0.024, 8, 18),
      createToonMaterial(accentColor, { glossy: 0.65 })
    );
    shoulderRing.rotation.x = Math.PI / 2;
    shoulderRing.position.y = 0.70;
    bottle.add(shoulderRing);

    // Printed wrap-around label + color badge so flavor is clear from every angle
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 512;
    labelCanvas.height = 128;
    const lctx = labelCanvas.getContext('2d');
    if (lctx) {
      lctx.fillStyle = kind === 'mayo' ? '#E0F2FE' : '#FFFFFF';
      lctx.fillRect(0, 0, 512, 128);
      lctx.fillStyle = kind === 'ketchup' ? '#E82132' : kind === 'mayo' ? '#0284C7' : '#78350F';
      lctx.fillRect(0, 0, 512, 16);
      lctx.fillRect(0, 112, 512, 16);
      lctx.font = '900 48px "Outfit", "Segoe UI", sans-serif';
      lctx.textAlign = 'center';
      lctx.textBaseline = 'middle';
      const txt = kind === 'ketchup' ? 'KETCHUP' : kind === 'mayo' ? 'MAYO' : 'MUSTARD';
      lctx.fillText(txt, 128, 66);
      lctx.fillText(txt, 384, 66);
    }
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Mesh(
      new THREE.CylinderGeometry(0.236, 0.236, 0.26, 20, 1, true),
      new THREE.MeshBasicNodeMaterial({ map: labelTex })
    );
    label.position.y = 0.36;
    bottle.add(label);

    const badge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.095, 0.025, 12),
      createToonMaterial(color, { glossy: 0.9 })
    );
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 0.36, 0.235);
    bottle.add(badge);

    return bottle;
  }

  /**
   * 12. Detailed Fire Extinguisher (tank, safety stripe, dial gauge, curved rubber hose & flared horn)
   */
  public createExtinguisherMesh(): THREE.Group {
    const ext = new THREE.Group();
    ext.name = 'FireExtinguisher';

    const redMat = createToonMaterial('#E11D24', { glossy: 0.78, rimStrength: 0.5 });
    const cylGeom = new THREE.CylinderGeometry(0.30, 0.30, 1.02, 20);
    const cylMesh = new THREE.Mesh(cylGeom, redMat);
    cylMesh.position.y = 0.54;
    cylMesh.castShadow = true;
    cylMesh.receiveShadow = true;
    ext.add(cylMesh);
    ext.add(createOutlineMesh(cylMesh, 0.025, TOON_PALETTE.inkOutline, true));

    // Bold yellow industrial safety collar band
    const safetyBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.306, 0.306, 0.14, 20),
      createHighlightMaterial('#FFE600')
    );
    safetyBand.position.y = 0.68;
    ext.add(safetyBand);

    // Dome top shoulder
    const domeGeom = new THREE.SphereGeometry(0.30, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const dome = new THREE.Mesh(domeGeom, redMat);
    dome.position.y = 1.05;
    ext.add(dome);

    // Black rubber base boot
    const bootMat = createToonMaterial('#1A1D24');
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.33, 0.14, 20), bootMat);
    boot.position.y = 0.07;
    ext.add(boot);

    // Brass valve collar & chrome trigger handle
    const brassMat = createToonMaterial('#F59E0B', { glossy: 0.85 });
    const metalMat = createToonMaterial(TOON_PALETTE.chromeMetal, { glossy: 0.85 });
    const valveBlock = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.18, 12), brassMat);
    valveBlock.position.set(0, 1.32, 0);
    ext.add(valveBlock);

    const carryHandle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.07), metalMat);
    carryHandle.position.set(0.14, 1.37, 0);
    ext.add(carryHandle);

    const squeezeLever = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.07), metalMat);
    squeezeLever.position.set(0.15, 1.44, 0);
    squeezeLever.rotation.z = 0.24;
    ext.add(squeezeLever);

    // Yellow safety pull pin ring
    const pinRing = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 12), createHighlightMaterial('#FFE600'));
    pinRing.position.set(-0.08, 1.38, 0.08);
    ext.add(pinRing);

    // Pressure gauge housing with white face + green zone
    const gaugeRim = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 14), brassMat);
    gaugeRim.rotation.x = Math.PI / 2;
    gaugeRim.position.set(0, 1.30, 0.10);
    ext.add(gaugeRim);

    const gaugeDial = new THREE.Mesh(new THREE.CircleGeometry(0.075, 14), createHighlightMaterial('#FFFFFF'));
    gaugeDial.position.set(0, 1.30, 0.123);
    ext.add(gaugeDial);

    const gaugeSafe = new THREE.Mesh(new THREE.CircleGeometry(0.032, 10), createHighlightMaterial('#10B981'));
    gaugeSafe.position.set(0, 1.31, 0.125);
    ext.add(gaugeSafe);

    // Flexible rubber discharge hose curved from valve to flared black horn
    const hornGroup = new THREE.Group();
    hornGroup.name = 'ExtinguisherNozzle';
    hornGroup.position.set(0, 1.24, 0);
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, 0.04, 0),
      new THREE.Vector3(-0.34, -0.05, 0.04),
      new THREE.Vector3(-0.42, -0.28, 0.06),
      new THREE.Vector3(-0.38, -0.45, 0.02),
    ]);
    const hoseMesh = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 12, 0.035, 8, false), bootMat);
    hornGroup.add(hoseMesh);

    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.36, 14, 1, true), bootMat);
    horn.rotation.z = 0.25;
    horn.position.set(-0.36, -0.54, 0.02);
    hornGroup.add(horn);
    ext.add(hornGroup);

    return ext;
  }

  /**
   * 13. Glazed Ceramic Bistro Plate with crisp double pinstripe & ink outline
   */
  public createPlateMesh(): THREE.Group {
    const plate = new THREE.Group();
    plate.name = 'PlateWithStack';

    const shadowMat = new THREE.MeshBasicNodeMaterial({
      color: 0x3b180e,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(new THREE.CircleGeometry(0.98, 28), shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.005;
    plate.add(shadowMesh);

    const footMat = createToonMaterial('#E5DDD0', { materialPreset: 'porcelain', glossy: 0.3 });
    const footMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.68, 0.04, 28), footMat);
    footMesh.position.y = 0.02;
    footMesh.receiveShadow = true;
    plate.add(footMesh);

    const plateMat = createToonMaterial('#FFFFFF', { materialPreset: 'porcelain', glossy: 0.78 });
    const rimGeom = new THREE.CylinderGeometry(0.98, 0.76, 0.12, 32);
    const rimMesh = new THREE.Mesh(rimGeom, plateMat);
    rimMesh.position.y = 0.08;
    rimMesh.castShadow = true;
    rimMesh.receiveShadow = true;
    attachOutline(rimMesh, 0.022);
    plate.add(rimMesh);

    const wellMat = createToonMaterial('#F7F1E6', { materialPreset: 'porcelain', glossy: 0.55 });
    const wellMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.05, 28), wellMat);
    wellMesh.position.y = 0.095;
    wellMesh.receiveShadow = true;
    plate.add(wellMesh);

    // Double Parisian cobalt + gold bistro accent stripes
    const cobaltStripe = new THREE.Mesh(
      new THREE.TorusGeometry(0.84, 0.018, 6, 32),
      createToonMaterial('#1D4ED8')
    );
    cobaltStripe.rotation.x = Math.PI / 2;
    cobaltStripe.position.y = 0.141;
    plate.add(cobaltStripe);

    const goldStripe = new THREE.Mesh(
      new THREE.TorusGeometry(0.79, 0.009, 6, 32),
      createHighlightMaterial('#F59E0B')
    );
    goldStripe.rotation.x = Math.PI / 2;
    goldStripe.position.y = 0.142;
    plate.add(goldStripe);

    const layersGroup = new THREE.Group();
    layersGroup.name = 'LayersGroup';
    layersGroup.position.y = 0.105;
    plate.add(layersGroup);

    return plate;
  }

  /**
   * Builds an individual burger/sandwich stack layer mesh
   */
  public createLayerMesh(layer: StackLayer, meltCheese = false): THREE.Group {
    let mesh: THREE.Group;
    switch (layer) {
      case 'bottom-bun':
        mesh = this.createBunBottomMesh();
        break;
      case 'patty-cooked':
        mesh = this.createPattyMesh(1.0, 0.0);
        break;
      case 'patty-burnt':
        mesh = this.createPattyMesh(1.0, 1.0);
        break;
      case 'cheese':
        mesh = this.createCheeseMesh(meltCheese ? 1.0 : 0.0);
        break;
      case 'tomato-sliced':
        mesh = this.createTomatoSliceMesh();
        break;
      case 'lettuce-shredded':
        mesh = this.createLettuceMesh();
        break;
      case 'sauce-ketchup':
        mesh = this.createSauceSplatMesh(TOON_PALETTE.ketchup);
        break;
      case 'sauce-mayo':
        mesh = this.createSauceSplatMesh(TOON_PALETTE.mayo);
        break;
      case 'sauce-mustard':
        mesh = this.createSauceSplatMesh(TOON_PALETTE.mustard);
        break;
      case 'top-bun':
      default:
        mesh = this.createBunTopMesh();
        break;
    }
    mesh.scale.setScalar(BURGER_PROP_SCALE);
    return mesh;
  }

  /**
   * Helper to build a glossy piped sinusoidal sauce ribbon layer
   */
  private createSauceSplatMesh(color: string): THREE.Group {
    const splat = new THREE.Group();
    splat.name = 'SauceSplat';

    const sauceMat = createToonMaterial(color, { glossy: 0.85, rimStrength: 0.45 });
    const curvePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const x = THREE.MathUtils.lerp(-0.42, 0.42, t);
      const z = Math.sin(t * Math.PI * 3.5) * 0.28 * Math.sin(t * Math.PI);
      curvePts.push(new THREE.Vector3(x, 0.028, z));
    }
    const ribbonCurve = new THREE.CatmullRomCurve3(curvePts);
    const tubeGeom = new THREE.TubeGeometry(ribbonCurve, 24, 0.042, 8, false);
    const tubeMesh = new THREE.Mesh(tubeGeom, sauceMat);
    tubeMesh.castShadow = true;
    splat.add(tubeMesh);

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
   * Updates an item's volume-preserving squash & stretch and kawaii emotion decal
   */
  private applySquashAndEmotion(mesh: THREE.Group, item: RenderItemPayload, dt: number): void {
    let squash = this.itemSquashes.get(item.id);
    if (!squash) {
      squash = new SquashVolume();
      this.itemSquashes.set(item.id, squash);
    }
    squash.setSquish(item.squish || 0);
    squash.updateAndApply(mesh, dt, getItemVisualScale(item.kind));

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

  private setMeshHalo(mesh: THREE.Object3D, alpha: number, hexColor: string): void {
    mesh.traverse((obj) => {
      const m = (obj as THREE.Mesh).material as THREE.Material | undefined;
      const ghibli = m?.userData?.ghibliUniforms as
        | { uHaloAlpha: { value: number }; uHaloColor: { value: THREE.Color } }
        | undefined;
      if (ghibli) {
        ghibli.uHaloAlpha.value = alpha;
        if (alpha > 0.01) ghibli.uHaloColor.value.set(hexColor);
      }
    });
  }

  /**
   * Synchronizes active items, burger plates, sauce bottles, and fire extinguisher
   */
  public update(
    dt: number,
    _state: KitchenVisualState,
    items: RenderItemPayload[],
    plates: RenderPlatePayload[],
    bottles?: RenderSauceBottlePayload[],
    extinguisher?: RenderExtinguisherPayload,
    ratChefRig?: RatChefRig,
    hands?: [RenderHandPayload, RenderHandPayload]
  ): void {
    const nowSec = performance.now() * 0.001;
    // Track which hands are completely empty (for 3D hover highlight)
    const handBusy = (handId: 1 | 2): boolean =>
      items.some((it) => it.heldBy === handId) ||
      plates.some((p) => p.heldBy === handId) ||
      Boolean(bottles?.some((b) => b.heldBy === handId)) ||
      Boolean(extinguisher && extinguisher.heldBy === handId);

    const p1Free = hands ? !handBusy(1) : false;
    const p2Free = hands ? !handBusy(2) : false;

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
            mesh = this.createPattyMesh(item.cookProgress ?? 1.0, item.burnProgress || 0.0);
            break;
          case 'patty-burnt':
            mesh = this.createPattyMesh(1.0, 1.0);
            break;
          case 'cheese':
            mesh = this.createCheeseMesh(0.0);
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

      // Live TSL patty cook/char/ember shader sync
      if (mesh.userData.pattyMat) {
        const cook = item.kind === 'patty-raw' ? (item.cookProgress || 0) : (item.cookProgress ?? 1.0);
        const burn = item.kind === 'patty-burnt' ? 1.0 : (item.burnProgress || 0);
        updatePattyShader(mesh.userData.pattyMat, cook, burn);
      }

      // Live golden-brown potato transition as raw fries cook in the deep fryer!
      const isInFryer =
        item.kind === 'fries-raw' &&
        item.heldBy === 0 &&
        item.z < 12 &&
        item.x >= 256 &&
        item.x <= 526 &&
        item.y >= 194 &&
        item.y <= 406;
      if (mesh.userData.potatoMat) {
        const uBase = (mesh.userData.potatoMat.userData as { uBase?: { value: THREE.Color } }).uBase;
        if (uBase) {
          const p = THREE.MathUtils.clamp(item.cookProgress || 0, 0, 1);
          uBase.value.set('#EFE3C3').lerp(new THREE.Color('#FFC926'), p);
        }
      }

      // Live bendy straw wobble on soda cups
      const strawPivot = mesh.userData.strawPivot as THREE.Group | undefined;
      if (strawPivot) {
        const velMag = Math.hypot(item.vx || 0, item.vy || 0);
        const wobbleAmp = item.heldBy > 0 ? 0.14 : Math.min(0.22, velMag * 0.02 + 0.02);
        strawPivot.rotation.z = Math.sin(nowSec * 9.0 + item.id) * wobbleAmp;
      }

      const surfaceY = getStationSurfaceY(item.x, item.y);

      // Sync 3D Transform (Stance-coupled via getPropHoldProfile when held; station-grounded when loose)
      if ((item.heldBy === 1 || item.heldBy === 2) && ratChefRig) {
        const arm = item.heldBy === 1 ? ratChefRig.p1Arm : ratChefRig.p2Arm;
        const profile = getPropHoldProfile(item.kind);
        arm.paw.gripSocket.getWorldPosition(this._tmpVec);
        const pawYaw = arm.paw.group.rotation.y;

        if (profile.stance === 'side-cylinder') {
          // Tall drink cups stay upright while gloved hand wraps their barrel from the side!
          mesh.quaternion.identity();
          mesh.position.set(
            this._tmpVec.x - Math.sin(pawYaw) * profile.forwardOffset,
            Math.max(surfaceY + 0.04, this._tmpVec.y + profile.pocketDrop),
            this._tmpVec.z - Math.cos(pawYaw) * profile.forwardOffset
          );
          mesh.rotation.y = pawYaw;
        } else {
          // Flat/bun/patty/fries ingredients stay cleanly under fingertips without sinking inside the palm!
          mesh.quaternion.identity();
          mesh.position.set(
            this._tmpVec.x - Math.sin(pawYaw) * profile.forwardOffset,
            Math.max(surfaceY + 0.04, this._tmpVec.y + profile.pocketDrop),
            this._tmpVec.z - Math.cos(pawYaw) * profile.forwardOffset
          );
          mesh.rotation.set(0, pawYaw, 0);
        }
      } else if (item.heldBy === 1 || item.heldBy === 2) {
        const profile = getPropHoldProfile(item.kind);
        mesh.quaternion.identity();
        mesh.position.set(toWorldX(item.x), surfaceY + 0.16 + profile.pocketDrop, toWorldZ(item.y) - 0.08);
      } else {
        mesh.quaternion.identity();
        const itemY = surfaceY + Math.max(0, item.z) * HEIGHT_SCALE;
        mesh.position.set(toWorldX(item.x), itemY, toWorldZ(item.y));
        mesh.rotation.y = item.rotation || 0;
        // Submerge & gently bubble-bob raw fries inside hot golden oil!
        if (isInFryer) {
          mesh.position.y -= 0.075 + Math.sin(nowSec * 16.0 + item.id) * 0.015;
          mesh.rotation.z = Math.sin(nowSec * 13.0 + item.id) * 0.04;
        }
        // Real 3D somersault pitch flip when grilling patties fly into the air!
        if (item.z > 6 && (item.kind === 'patty-raw' || item.kind === 'patty-cooked')) {
          mesh.rotation.x = (item.rotation || 0) * 0.6;
        }
      }

      this.applySquashAndEmotion(mesh, item, dt);

      // Tactile 3D hover highlight & Smart Grab Halo pulse when an empty hand enters grab reach (135px)
      let haloAlpha = 0;
      let haloHex = '#00E5FF';
      if (item.heldBy === 0 && !item.delivering && hands) {
        const d1 = p1Free ? Math.hypot(item.x - hands[0].x, item.y - hands[0].y) : 9999;
        const d2 = p2Free ? Math.hypot(item.x - hands[1].x, item.y - hands[1].y) : 9999;
        if (Math.min(d1, d2) < 135) {
          const hoverPulse = Math.sin(nowSec * 14.0) * 0.03;
          mesh.position.y += 0.03 + hoverPulse;
          mesh.scale.multiplyScalar(1.08);
          haloAlpha = 0.85;
          haloHex = d1 <= d2 ? '#00E5FF' : '#FF6B4A';
        }
      }
      this.setMeshHalo(mesh, haloAlpha, haloHex);

      // Dynamic ground contact shadow under every active ingredient (warm plum tone, never muddy black)
      let shadow = this.itemShadows.get(item.id);
      if (!shadow) {
        const shadowMat = new THREE.MeshBasicNodeMaterial({
          color: 0x522b47,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
        });
        shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), shadowMat);
        shadow.rotation.x = -Math.PI / 2;
        this.itemShadows.set(item.id, shadow);
        this.group.add(shadow);
      }
      const elev = Math.max(0, mesh.position.y - surfaceY);
      shadow.visible = !isInFryer;
      shadow.position.set(mesh.position.x, surfaceY + 0.005, mesh.position.z);
      const sScale = THREE.MathUtils.clamp(0.95 + elev * 0.65, 0.7, 1.55);
      shadow.scale.set(sScale, sScale, 1);
      (shadow.material as THREE.MeshBasicNodeMaterial).opacity = THREE.MathUtils.clamp(0.32 - elev * 0.25, 0.08, 0.34);
    });

    // Clean up expired items & their shadows
    for (const [id, mesh] of this.itemMeshes.entries()) {
      if (!activeItemIds.has(id)) {
        this.group.remove(mesh);
        this.disposeMeshGroup(mesh);
        this.itemMeshes.delete(id);
        this.itemSquashes.delete(id);
      }
    }
    for (const [id, shadow] of this.itemShadows.entries()) {
      if (!activeItemIds.has(id)) {
        this.group.remove(shadow);
        shadow.geometry.dispose();
        (shadow.material as THREE.Material).dispose();
        this.itemShadows.delete(id);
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

      if ((p.heldBy === 1 || p.heldBy === 2) && ratChefRig) {
        const arm = p.heldBy === 1 ? ratChefRig.p1Arm : ratChefRig.p2Arm;
        const profile = getPropHoldProfile('plate');
        arm.paw.gripSocket.getWorldPosition(this._tmpVec);
        const pawYaw = arm.paw.group.rotation.y;
        // Hold plate by its rear ceramic rim (pushed forward along -Z of paw so burger stack never clips the palm!)
        plateMesh.position.set(
          this._tmpVec.x - Math.sin(pawYaw) * profile.forwardOffset,
          this._tmpVec.y + profile.pocketDrop,
          this._tmpVec.z - Math.cos(pawYaw) * profile.forwardOffset
        );
        plateMesh.rotation.set(0, pawYaw * 0.20, 0);
      } else {
        const plateSurfaceY = getStationSurfaceY(p.x, p.y);
        plateMesh.position.set(toWorldX(p.x), plateSurfaceY, toWorldZ(p.y));
        plateMesh.rotation.set(0, 0, 0);
      }

      // Compute plate velocity for subtle cartoon inertial stack sway
      const prevX = (plateMesh.userData.prevX as number | undefined) ?? plateMesh.position.x;
      const prevZ = (plateMesh.userData.prevZ as number | undefined) ?? plateMesh.position.z;
      const invDt = dt > 0.0001 ? 1 / dt : 60;
      const velX = (plateMesh.position.x - prevX) * invDt;
      const velZ = (plateMesh.position.z - prevZ) * invDt;
      plateMesh.userData.prevX = plateMesh.position.x;
      plateMesh.userData.prevZ = plateMesh.position.z;
      const targetSwayX = THREE.MathUtils.clamp(-velX * 0.012, -0.09, 0.09);
      const targetSwayZ = THREE.MathUtils.clamp(-velZ * 0.012, -0.09, 0.09);
      plateMesh.userData.swayX = THREE.MathUtils.lerp(plateMesh.userData.swayX || 0, targetSwayX, Math.min(1, dt * 12));
      plateMesh.userData.swayZ = THREE.MathUtils.lerp(plateMesh.userData.swayZ || 0, targetSwayZ, Math.min(1, dt * 12));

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
            const meltCheese = layerName === 'cheese' && idx > 0 && p.layers[idx - 1] === 'patty-cooked';
            const layerMesh = this.createLayerMesh(layerName, meltCheese);
            layerMesh.position.y = currentY;

            // Subtle cartoon stack jitter
            const jitter = (Math.sin(idx * 2.3) * 0.03);
            layerMesh.userData.baseX = jitter;
            layerMesh.position.x = jitter;
            layerMesh.rotation.y = idx * 0.25;

            layersGroup.add(layerMesh);

            // Layer thickness offsets scaled cleanly to match BURGER_PROP_SCALE
            switch (layerName) {
              case 'bottom-bun':
                currentY += 0.18 * BURGER_PROP_SCALE;
                break;
              case 'patty-cooked':
              case 'patty-burnt':
                currentY += 0.20 * BURGER_PROP_SCALE;
                break;
              case 'cheese':
                currentY += 0.05 * BURGER_PROP_SCALE;
                break;
              case 'tomato-sliced':
                currentY += 0.09 * BURGER_PROP_SCALE;
                break;
              case 'lettuce-shredded':
                currentY += 0.08 * BURGER_PROP_SCALE;
                break;
              case 'sauce-ketchup':
              case 'sauce-mayo':
              case 'sauce-mustard':
                currentY += 0.04 * BURGER_PROP_SCALE;
                break;
              case 'top-bun':
                currentY += 0.30 * BURGER_PROP_SCALE;
                break;
              default:
                currentY += 0.10 * BURGER_PROP_SCALE;
                break;
            }
          });
        }

        // Apply subtle inertial sway across stacked layers
        const sx = plateMesh.userData.swayX || 0;
        const sz = plateMesh.userData.swayZ || 0;
        layersGroup.children.forEach((child, idx) => {
          const factor = idx * 0.22;
          child.position.x = (child.userData.baseX ?? 0) + sx * factor;
          child.position.z = sz * factor;
        });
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
          if ((b.heldBy === 1 || b.heldBy === 2) && ratChefRig) {
            const arm = b.heldBy === 1 ? ratChefRig.p1Arm : ratChefRig.p2Arm;
            const profile = getPropHoldProfile(`sauce-bottle-${b.kind}`);
            arm.paw.gripSocket.getWorldPosition(this._tmpVec);
            const pawYaw = arm.paw.group.rotation.y;
            mesh.quaternion.identity();
            mesh.position.set(
              this._tmpVec.x - Math.sin(pawYaw) * profile.forwardOffset,
              this._tmpVec.y + profile.pocketDrop,
              this._tmpVec.z - Math.cos(pawYaw) * profile.forwardOffset
            );
            // Carry upright in side-wrapped paw; tilt nozzle downward smoothly only during squirt!
            mesh.rotation.y = pawYaw;
            mesh.rotateX(b.squirtAnim > 0 ? -Math.PI * 0.65 : -0.14);
          } else {
            mesh.quaternion.identity();
            mesh.position.set(toWorldX(b.x), getStationSurfaceY(b.x, b.y), toWorldZ(b.y));
          }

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
        if ((extinguisher.heldBy === 1 || extinguisher.heldBy === 2) && ratChefRig) {
          const arm = extinguisher.heldBy === 1 ? ratChefRig.p1Arm : ratChefRig.p2Arm;
          const profile = getPropHoldProfile('fire-extinguisher');
          arm.paw.gripSocket.getWorldPosition(this._tmpVec);
          const pawYaw = arm.paw.group.rotation.y;
          this.extinguisherMesh.quaternion.identity();
          this.extinguisherMesh.position.set(
            this._tmpVec.x - Math.sin(pawYaw) * profile.forwardOffset,
            this._tmpVec.y + profile.pocketDrop,
            this._tmpVec.z - Math.cos(pawYaw) * profile.forwardOffset
          );
          this.extinguisherMesh.rotation.y = pawYaw * 0.3;
        } else {
          this.extinguisherMesh.quaternion.identity();
          this.extinguisherMesh.position.set(
            toWorldX(extinguisher.x),
            getStationSurfaceY(extinguisher.x, extinguisher.y) + 0.02,
            toWorldZ(extinguisher.y)
          );
        }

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
        const disposeMat = (m: THREE.Material | undefined) => {
          if (!m) return;
          const map = (m as unknown as { map?: THREE.Texture | null }).map;
          if (map && !map.userData?.isSharedCache) {
            map.dispose();
          }
          m.dispose();
        };
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach(disposeMat);
        } else {
          disposeMat(mesh.material);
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

    for (const shadow of this.itemShadows.values()) {
      this.group.remove(shadow);
      shadow.geometry.dispose();
      (shadow.material as THREE.Material).dispose();
    }
    this.itemShadows.clear();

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
