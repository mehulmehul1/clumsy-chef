import * as THREE from 'three/webgpu';
import type { ChefMood } from '../games/ClumsyChef';
import type { ChefHatId, DrinkFlavor, SauceKind, StackLayer } from '../games/ClumsyChefLevels';

export const LOGICAL_WIDTH = 1920;
export const LOGICAL_HEIGHT = 1080;

export const WORLD_SCALE = 0.01;
export const HEIGHT_SCALE = 0.018;

/** Convert 2D logical X (0..1920) to 3D world X (-9.6 .. +9.6) */
export function toWorldX(x: number): number {
  return (x - 960) * WORLD_SCALE;
}

/** Convert 2D logical Y (0..1080) to 3D world Z (-5.4 .. +5.4) */
export function toWorldZ(y: number): number {
  return (y - 540) * WORLD_SCALE;
}

/** Convert 2D logical Z height to 3D vertical height Y with slight volume amplification */
export function toWorldY(z: number, baseElevation = 0.0): number {
  return baseElevation + Math.max(0, z) * HEIGHT_SCALE;
}

/** Zero-allocation helper mapping logical (lx, ly, lz) directly into a Three.js Vector3 */
export function logicalToWorld(
  lx: number,
  ly: number,
  lz = 0,
  out = new THREE.Vector3()
): THREE.Vector3 {
  return out.set((lx - 960) * WORLD_SCALE, Math.max(0, lz) * HEIGHT_SCALE, (ly - 540) * WORLD_SCALE);
}

/**
 * Canonical 3D station surface elevation (in Three.js world Y units) matching KitchenSetBuilder geometry.
 * Ensures hands, items, contact shadows, and 3D->2D HUD projections all agree on exact deck heights.
 */
export function getStationSurfaceY(px: number, py: number): number {
  // Cast-iron Grill (GRILL_RECT: x 542..972, y 204..460) -> grates top at 0.36
  if (px >= 530 && px <= 982 && py >= 194 && py <= 470) {
    return 0.36;
  }
  // Deep Fryer (FRYER_RECT: x 268..516, y 204..396) -> oil/basket deck at 0.36
  if (px >= 256 && px <= 526 && py >= 194 && py <= 406) {
    return 0.36;
  }
  // Bamboo Chop Board (CHOP_BOARD: x 268..516, y 414..620) -> board top at 0.17
  if (px >= 256 && px <= 526 && py >= 408 && py <= 628) {
    return 0.17;
  }
  // Sauce Caddy (SAUCE_CADDY: x 268..516, y 638..868) -> caddy socket well top at 0.30
  if (px >= 258 && px <= 526 && py >= 632 && py <= 876) {
    return 0.30;
  }
  // Ingredient Bins (x 72..246, y 204..868) -> cubby frame top at 0.24
  if (px >= 64 && px <= 254 && py >= 194 && py <= 878) {
    return 0.24;
  }
  // Teamwork Pass Tray (PASS_ZONE: x 996..1336, y 204..460) -> centerRest top at 0.23
  if (px >= 990 && px <= 1342 && py >= 194 && py <= 466) {
    return 0.23;
  }
  // Delivery Conveyor Belt (BELT_RECT: x 1364..1840, y 204..380) -> slat top at 0.25
  if (px >= 1354 && px <= 1850 && py >= 194 && py <= 390) {
    return 0.25;
  }
  // Soda Fountain Exposed Front Drip Tray (DRINK_TRAY_POS ~ 1488, 586) -> drain grill top at 0.14
  if (px >= 1356 && px <= 1624 && py >= 526 && py <= 650) {
    return 0.14;
  }
  // Assembly Prep Board (PREP_RECT: x 542..1336, y 486..868) -> plate coasters at 0.065
  if (px >= 542 && px <= 1336 && py >= 486 && py <= 868) {
    return 0.065;
  }
  // Main Butcher Block Countertop surface
  return 0.01;
}

/** Scale applied to individual & stacked burger ingredients so Chef Rat paws cleanly dwarf & pinch them */
export const BURGER_PROP_SCALE = 0.72;

export function getItemVisualScale(kind: string): number {
  if (
    kind === 'bun' ||
    kind === 'top-bun' ||
    kind === 'bottom-bun' ||
    kind.startsWith('patty') ||
    kind === 'cheese' ||
    kind.startsWith('tomato') ||
    kind.startsWith('lettuce') ||
    kind === 'fries-raw'
  ) {
    return BURGER_PROP_SCALE;
  }
  return 1.0;
}

/** Exact 3D height of a stacked burger's layers (matches FoodMeshFactory layer offsets * BURGER_PROP_SCALE) */
export function getPlateStackHeight(layers: readonly string[]): number {
  let h = 0;
  for (const layerName of layers) {
    switch (layerName) {
      case 'bottom-bun':
        h += 0.18 * BURGER_PROP_SCALE;
        break;
      case 'patty-cooked':
      case 'patty-burnt':
        h += 0.20 * BURGER_PROP_SCALE;
        break;
      case 'cheese':
        h += 0.05 * BURGER_PROP_SCALE;
        break;
      case 'tomato-sliced':
        h += 0.09 * BURGER_PROP_SCALE;
        break;
      case 'lettuce-shredded':
        h += 0.08 * BURGER_PROP_SCALE;
        break;
      case 'sauce-ketchup':
      case 'sauce-mayo':
      case 'sauce-mustard':
        h += 0.04 * BURGER_PROP_SCALE;
        break;
      case 'top-bun':
        h += 0.30 * BURGER_PROP_SCALE;
        break;
      default:
        h += 0.10 * BURGER_PROP_SCALE;
        break;
    }
  }
  return h;
}

/** Exact 3D vertical height (world Y units from base) per prop kind */
export function getItemHeight(kind: string | null): number {
  if (!kind) return 0;
  if (kind.startsWith('drink') || kind === 'cup') return 1.42;
  if (kind === 'fire-extinguisher') return 1.46;
  if (kind.startsWith('sauce-bottle')) return 1.04;
  if (kind === 'fries' || kind === 'fries-cooked' || kind === 'fries-burnt') return 1.06;
  if (kind === 'tomato-whole') return 0.56 * BURGER_PROP_SCALE;
  if (kind === 'bun' || kind === 'top-bun') return 0.38 * BURGER_PROP_SCALE;
  if (kind === 'fries-raw') return 0.28 * BURGER_PROP_SCALE;
  if (kind.startsWith('patty')) return 0.24 * BURGER_PROP_SCALE;
  if (kind === 'lettuce-shredded' || kind === 'lettuce-whole') return 0.16 * BURGER_PROP_SCALE;
  if (kind === 'tomato-sliced' || kind === 'cheese') return 0.12 * BURGER_PROP_SCALE;
  return 0.20;
}

export type PropHoldStance = 'top-pinch' | 'side-cylinder' | 'rim-cradle';

export interface PropHoldProfile {
  stance: PropHoldStance;
  /** Y offset from gripSocket center when item stays world-upright or paw-coupled */
  pocketDrop: number;
  /** Forward distance ahead of gripSocket along -Z in paw frame (positive pushes ahead of fingertips) */
  forwardOffset: number;
  /** Vertical protrusion below paw center so held props never plow into stacked items underneath */
  bottomClearance: number;
}

/**
 * Canonical grip stance & placement profile per prop category.
 * Coordinates place gripped burger items cleanly IN FRONT OF THE FINGERTIPS (`forwardOffset = 0.26..0.32`)
 * and underneath the fingertip pads so the oversized hand NEVER sinks into the ingredient.
 */
export function getPropHoldProfile(kind: string | null): PropHoldProfile {
  if (!kind) {
    return { stance: 'top-pinch', pocketDrop: -0.10, forwardOffset: 0, bottomClearance: 0.16 };
  }
  if (kind === 'plate') {
    return { stance: 'rim-cradle', pocketDrop: -0.02, forwardOffset: 0.90, bottomClearance: 0.18 };
  }
  if (kind.startsWith('sauce-bottle') || kind === 'fire-extinguisher' || kind.startsWith('drink') || kind === 'cup') {
    const isExt = kind === 'fire-extinguisher';
    const isBottle = kind.startsWith('sauce-bottle');
    const isDrink = kind.startsWith('drink') || kind === 'cup';
    return {
      stance: 'side-cylinder',
      pocketDrop: isExt ? -0.62 : isDrink ? -0.46 : isBottle ? -0.40 : -0.42,
      forwardOffset: isDrink ? 0.36 : 0.28,
      bottomClearance: isExt ? 0.72 : isDrink ? 0.58 : 0.52,
    };
  }
  if (kind === 'fries' || kind === 'fries-cooked' || kind === 'fries-burnt') {
    return { stance: 'top-pinch', pocketDrop: -0.72, forwardOffset: 0.20, bottomClearance: 0.84 };
  }
  if (kind === 'fries-raw') {
    return { stance: 'top-pinch', pocketDrop: -0.22, forwardOffset: 0.24, bottomClearance: 0.36 };
  }
  if (kind === 'tomato-whole') {
    return { stance: 'top-pinch', pocketDrop: -0.40, forwardOffset: 0.22, bottomClearance: 0.54 };
  }
  if (kind === 'bun' || kind === 'top-bun') {
    return { stance: 'top-pinch', pocketDrop: -0.28, forwardOffset: 0.28, bottomClearance: 0.42 };
  }
  if (kind.startsWith('patty')) {
    return { stance: 'top-pinch', pocketDrop: -0.20, forwardOffset: 0.30, bottomClearance: 0.34 };
  }
  if (kind === 'tomato-sliced' || kind === 'cheese') {
    return { stance: 'top-pinch', pocketDrop: -0.11, forwardOffset: 0.28, bottomClearance: 0.24 };
  }
  return { stance: 'top-pinch', pocketDrop: -0.14, forwardOffset: 0.26, bottomClearance: 0.28 };
}

/** Bold Ghibli / Stylized Bistro Painterly 3D Toon Palette */
export const TOON_PALETTE = {
  // Lighting & atmosphere
  sunColor: '#FFF4D2',
  skyAmbient: '#FFEEDA',
  groundAmbient: '#4D2A4E',
  rimHighlight: '#FFF8EB',
  inkOutline: '#1E1513',
  shadowPlum: '#8C6896',
  sunSlash: '#FFF6CC',

  // Kitchen surfaces (desaturated warm tactile diorama so food & paws pop like jewels)
  counterWood: '#A97447',
  counterBevel: '#6E4226',
  backsplashTile: '#F6EEDF',
  terracottaFloor: '#8E3E2A',
  castIron: '#1C1E26',
  castIronEdge: '#3E4552',
  grillGlow: '#FF4500',
  bambooLight: '#E8BC66',
  bambooDark: '#9E682A',
  chromeMetal: '#DCE6F2',

  // Chef Rat Protagonist (velvet slate-blue fur so distinct from brown Bandit Rat!)
  ratFur: '#6D7491',
  ratFurHighlight: '#A4ADCC',
  ratMuzzle: '#F4EAE0',
  ratEarPink: '#FF8CA4',
  ratNose: '#FF5E7E',
  toqueWhite: '#FFFFFF',
  toqueShadow: '#C7D2E4',
  p1Cyan: '#00DCFF',
  p1CyanShadow: '#0082A8',
  p2Coral: '#FF2A7A',
  p2CoralShadow: '#B8104E',

  // Bandit Street Rat (deep espresso brown + burglar mask)
  banditFur: '#543222',

  // Food (vivid high-saturation stylized bistro tones)
  bunCrust: '#E6861E',
  bunBread: '#FFE6A3',
  bunSesame: '#FFF6D6',
  pattyRaw: '#EC6B72',
  pattyCooked: '#632712',
  pattyChar: '#1E0C06',
  pattyBurnt: '#171110',
  cheeseSlice: '#FFB800',
  cheeseMelt: '#FFD62E',
  lettuceLeaf: '#3CD64A',
  lettuceDark: '#15802B',
  tomatoSkin: '#F0261F',
  tomatoFlesh: '#FF524A',
  fryBoxRed: '#DF1C24',
  fryPotato: '#FFCE26',

  // Condiments
  ketchup: '#E82132',
  mayo: '#FFFFFF',
  mustard: '#FFD000',

  // Drinks
  colaCup: '#D91620',
  colaLiquid: '#42120E',
  orangeCup: '#FF6A00',
  orangeLiquid: '#D04D00',
  berryCup: '#E61C82',
  berryLiquid: '#9D174D',
} as const;

export type FoodFaceEmotion = 'happy' | 'squint' | 'curious' | 'panic' | 'dizzy' | 'sleepy';

export interface RenderItemPayload {
  id: number;
  kind: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotation: number;
  heldBy: 0 | 1 | 2;
  cookProgress: number;
  burnProgress: number;
  chopCount: number;
  squish: number;
  delivering?: boolean;
  thrownBy?: 0 | 1 | 2;
}

export interface RenderPlatePayload {
  id: number;
  slotIndex: number;
  x: number;
  y: number;
  layers: StackLayer[];
  heldBy: 0 | 1 | 2;
  bounce: number;
  delivering: boolean;
}

export interface RenderHandPayload {
  id: 1 | 2;
  shoulderX: number;
  shoulderY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  grabLerp: number;
  slapFlash: number;
  celebrateTimer?: number;
  dizzyTimer?: number;
  wobblePhase: number;
  color: string;
  elbowX?: number;
  elbowY?: number;
  elbowAngle?: number;
}

export interface RenderSauceBottlePayload {
  kind: SauceKind;
  x: number;
  y: number;
  heldBy: 0 | 1 | 2;
  squirtAnim: number;
}

export interface RenderExtinguisherPayload {
  x: number;
  y: number;
  heldBy: 0 | 1 | 2;
  nozzleAngle: number;
  enabled?: boolean;
}

export interface RenderRatPayload {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  scurryPhase: number;
  slapped: boolean;
}

export interface KitchenVisualState {
  fireLevel: number;
  grillHeatGlow?: number;
  oilTimer: number;
  oilPos: { x: number; y: number; rx: number; ry: number };
  zenTimer: number;
  feverActive: boolean;
  lastCallActive?: boolean;
  highFiveActive: boolean;
  highFivePos: { x: number; y: number };
  chefMood: ChefMood;
  chefMoodTimer: number;
  chefHat?: ChefHatId;
  knifeChopAnim: number;
  bellBounce: number;
  beltScroll: number;
  drinkProgress: number;
  drinkFilling: boolean;
  drinkFlavor: DrinkFlavor;
  unlockedBins?: string[];
}
