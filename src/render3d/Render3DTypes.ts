import type * as THREE from 'three';
import type { ChefMood } from '../games/ClumsyChef';
import type { DrinkFlavor, SauceKind, StackLayer } from '../games/ClumsyChefLevels';

export const LOGICAL_WIDTH = 1920;
export const LOGICAL_HEIGHT = 1080;

/** Convert 2D logical X (0..1920) to 3D world X (approx -9.6 .. +9.6) */
export function toWorldX(x: number): number {
  return (x - 960) / 100;
}

/** Convert 2D logical Y (0..1080) to 3D world Z (approx -5.4 .. +5.4) */
export function toWorldZ(y: number): number {
  return (y - 540) / 100;
}

/** Convert 2D logical Z height to 3D vertical height Y */
export function toWorldY(z: number, baseElevation = 0.08): number {
  return baseElevation + Math.max(0, z) / 100;
}

/** 3D Toon lighting palette configuration */
export const TOON_PALETTE = {
  // Lighting & atmosphere
  sunColor: '#FFF4E0',
  skyAmbient: '#FFEBD6',
  groundAmbient: '#6E3A20',
  rimHighlight: '#FFF8EB',
  inkOutline: '#2A1810',
  
  // Kitchen surfaces
  counterWood: '#C88A58',
  counterBevel: '#9E6538',
  backsplashTile: '#F4ECE1',
  terracottaFloor: '#B35338',
  castIron: '#242628',
  castIronEdge: '#4A4D52',
  grillGlow: '#FF5510',
  bambooLight: '#E8C58C',
  bambooDark: '#BFA069',
  chromeMetal: '#E2E8F0',
  
  // Characters
  ratFur: '#8B7365',
  ratFurHighlight: '#A68D7D',
  ratEarPink: '#E89898',
  ratNose: '#E27689',
  toqueWhite: '#F8FAFC',
  toqueShadow: '#D2D8E2',
  p1Cyan: '#00E5FF',
  p1CyanShadow: '#008BA3',
  p2Coral: '#FF2E7E',
  p2CoralShadow: '#C41858',
  
  // Food
  bunCrust: '#D98236',
  bunBread: '#FBE0B0',
  bunSesame: '#FEF0D4',
  pattyRaw: '#D96B6B',
  pattyCooked: '#542E1F',
  pattyChar: '#28130B',
  pattyBurnt: '#151313',
  cheeseSlice: '#FFAE00',
  cheeseMelt: '#FFCA36',
  lettuceLeaf: '#4EBA47',
  lettuceDark: '#2E8028',
  tomatoSkin: '#DE2F28',
  tomatoFlesh: '#F85A52',
  fryBoxRed: '#DC2626',
  fryPotato: '#F6BE3C',
  
  // Condiments
  ketchup: '#C92020',
  mayo: '#FDF6D8',
  mustard: '#F2A900',
  
  // Drinks
  colaCup: '#DC2626',
  colaLiquid: '#42120E',
  orangeCup: '#F97316',
  orangeLiquid: '#D04D00',
  berryCup: '#EC4899',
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
  oilTimer: number;
  oilPos: { x: number; y: number; rx: number; ry: number };
  zenTimer: number;
  feverActive: boolean;
  highFiveActive: boolean;
  highFivePos: { x: number; y: number };
  chefMood: ChefMood;
  chefMoodTimer: number;
  knifeChopAnim: number;
  bellBounce: number;
  beltScroll: number;
  drinkProgress: number;
  drinkFilling: boolean;
  drinkFlavor: DrinkFlavor;
  unlockedBins?: string[];
}
