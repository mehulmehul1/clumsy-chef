import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PALETTE,
  createLinearGrad,
  drawAdditiveGlow,
  drawOutlinedText,
  drawRoundedRect,
  pathRoundedRect,
  pointInRect,
  solveTwoBoneIK,
  withGlow,
} from '../core/RenderUtils';
import { CLUMSY_CHEF_META, type EngineServices, type IGame } from './IGame';
import {
  CHEF_CHAPTERS,
  CHEF_LEVELS,
  DRINK_FLAVOR_META,
  generateOrderForLevel,
  getBinUnlockLevel,
  getChapterStars,
  getLevelConfig,
  getSauceUnlockLevel,
  getTotalCareerStars,
  getTotalLegendStars,
  loadCareerProgress,
  recordLevelResult,
  saveCareerProgress,
  type CareerProgress,
  type ChefBinKind,
  type DrinkFlavor,
  type LevelConfig,
  type SauceKind,
  type StackLayer,
} from './ClumsyChefLevels';
import type {
  KitchenVisualState,
  RenderExtinguisherPayload,
  RenderHandPayload,
  RenderItemPayload,
  RenderPlatePayload,
  RenderRatPayload,
  RenderSauceBottlePayload,
} from '../render3d/Render3DTypes';

// --- Ingredient & Recipe Types ---
type IngredientKind =
  | 'bun'
  | 'patty-raw'
  | 'patty-cooked'
  | 'patty-burnt'
  | 'tomato-whole'
  | 'tomato-sliced'
  | 'lettuce-whole'
  | 'lettuce-shredded'
  | 'cheese'
  | 'fries-raw'
  | 'fries-cooked'
  | 'drink-cola'
  | 'drink-orange'
  | 'drink-berry';

function drinkKindFromFlavor(flavor: DrinkFlavor): IngredientKind {
  return flavor === 'cola' ? 'drink-cola' : flavor === 'orange' ? 'drink-orange' : 'drink-berry';
}

function getDrinkFlavorFromKind(kind: IngredientKind): DrinkFlavor | null {
  if (kind === 'drink-cola') return 'cola';
  if (kind === 'drink-orange') return 'orange';
  if (kind === 'drink-berry') return 'berry';
  return null;
}

interface SauceBottle {
  kind: SauceKind;
  layer: 'sauce-ketchup' | 'sauce-mayo' | 'sauce-mustard';
  label: string;
  shortLabel: string;
  color: string;
  stroke: string;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  heldBy: 0 | 1 | 2;
  squirtAnim: number;
  ignoreGrabTimer: number;
}

interface DrinkMachineState {
  filling: boolean;
  flavor: DrinkFlavor;
  progress: number;
  readyItemId: number | null;
}

interface KitchenItem {
  id: number;
  kind: IngredientKind;
  x: number;
  y: number;
  z: number; // Height above counter for toss arcs & flips
  vx: number;
  vy: number;
  vz: number;
  rotation: number;
  vRot: number;
  heldBy: 0 | 1 | 2;
  liftLerp: number; // Smooth 0..1 3D elevation scale when lifted
  thrownBy: 0 | 1 | 2; // Tracks active Alley-Oop thrower
  trail: Array<{ x: number; y: number }>; // Dotted flight path
  cookProgress: number; // 0..1 raw -> cooked (patties & fries)
  burnProgress: number; // 0..1 cooked -> burnt + fire
  chopCount: number;
  lastTouchedBy: 0 | 1 | 2;
  lastTouchTime: number;
  handoffAwarded: boolean;
  ignoreGrabTimer: number;
  squish: number;
  delivering?: boolean;
  hintCooldown?: number;
}

interface Plate {
  id: number;
  slotIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  layers: StackLayer[];
  heldBy: 0 | 1 | 2;
  liftLerp: number;
  lastTouchedBy: 0 | 1 | 2;
  lastTouchTime: number;
  handoffAwarded: boolean;
  ignoreGrabTimer: number;
  bounce: number;
  delivering: boolean;
}

type OrderEntry =
  | {
      kind: 'burger';
      label: string;
      layers: StackLayer[];
      fillings: StackLayer[];
      completed: boolean;
    }
  | {
      kind: 'fries';
      completed: boolean;
    }
  | {
      kind: 'drink';
      flavor: DrinkFlavor;
      completed: boolean;
    };

interface OrderTicket {
  id: number;
  name: string;
  entries: OrderEntry[];
  reward: number;
  vip: boolean;
  timeLeft: number;
  maxTime: number;
  swayPhase: number;
  swayAngle: number;
  swayVel: number;
  enterAnim: number;
  urgentBeepCooldown: number;
}

interface RippedTicketAnim {
  x: number;
  y: number;
  w: number;
  vy: number;
  rot: number;
  vRot: number;
  alpha: number;
  name: string;
  vip: boolean;
}

interface SlapStarBurst {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  rotation: number;
  scale: number;
}

interface Extinguisher {
  x: number;
  y: number;
  vx: number;
  vy: number;
  heldBy: 0 | 1 | 2;
  nozzleAngle: number;
  ignoreGrabTimer: number;
}

interface FoamPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
}

interface KitchenRat {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  scurryPhase: number;
  stolenItemId: number | null;
  escaping: boolean;
  slapped: boolean;
  slapSpin: number;
}

interface ChefHand {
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
  celebrateTimer: number; // Thumbs-up / jazz-hands on serving!
  dizzyTimer: number; // Dizzy wobble after hard hand slap!
  wobblePhase: number;
  color: string;
  bendDir: 1 | -1;
}

interface BinConfig {
  kind: ChefBinKind;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  accent: string;
}

export type ChefMood = 'happy' | 'sweat' | 'star' | 'dizzy';
type ChefScreen = 'career_map' | 'level_intro' | 'playing' | 'level_complete';

// --- Kitchen Layout Constants (1920x1080) ---
const ARM_LEN_1 = 555;
const ARM_LEN_2 = 550;
const MAX_ARM_REACH = ARM_LEN_1 + ARM_LEN_2 - 14;

const COUNTER_RECT = { x: 48, y: 184, w: 1824, h: 706 };
const FRYER_RECT = { x: 268, y: 204, w: 248, h: 192 };
const CHOP_BOARD = { x: 268, y: 414, w: 248, h: 206 };
const SAUCE_CADDY = { x: 268, y: 638, w: 248, h: 230 };
const GRILL_RECT = { x: 542, y: 204, w: 430, h: 256 };
const PASS_ZONE = { x: 996, y: 204, w: 340, h: 256 };
const PREP_RECT = { x: 542, y: 486, w: 794, h: 382 };
const BELT_RECT = { x: 1364, y: 204, w: 476, h: 176 };
const DRINK_RECT = { x: 1364, y: 406, w: 248, h: 216 };
const DRINK_TRAY_POS = { x: 1488, y: 562 };
const BELL_POS = { x: 1738, y: 468, r: 44 };
const EXTINGUISHER_HOME = { x: 1738, y: 626 };
const TRASH_POS = { x: 1738, y: 790, r: 54 };

const PLATE_SLOTS = [
  { x: 672, y: 682 },
  { x: 934, y: 682 },
  { x: 1196, y: 682 },
];

const INGREDIENT_BINS: readonly BinConfig[] = [
  { kind: 'bun', label: 'BUNS', x: 72, y: 204, w: 174, h: 102, accent: '#F4A261' },
  { kind: 'patty-raw', label: 'PATTY', x: 72, y: 316, w: 174, h: 102, accent: '#E76F51' },
  { kind: 'tomato-whole', label: 'TOMATO', x: 72, y: 428, w: 174, h: 102, accent: '#EF476F' },
  { kind: 'cheese', label: 'CHEESE', x: 72, y: 540, w: 174, h: 102, accent: '#FFD166' },
  { kind: 'lettuce-shredded', label: 'LETTUCE', x: 72, y: 652, w: 174, h: 102, accent: '#52B788' },
  { kind: 'fries-raw', label: 'FRIES', x: 72, y: 764, w: 174, h: 104, accent: '#F59E0B' },
];

export class ClumsyChef implements IGame {
  public readonly meta = CLUMSY_CHEF_META;

  private readonly services: EngineServices;

  // 30-Level Bistro Career state machine & browser-saved progress
  private screen: ChefScreen = 'career_map';
  private career: CareerProgress = loadCareerProgress();
  private selectedChapter: 1 | 2 | 3 | 4 | 5 | 6 = 1;
  private selectedLevel = 1;
  private currentLevel: LevelConfig = getLevelConfig(1);
  private overlayAnim = 0;
  private inputGuard = 0;
  private lockedNotice = '';
  private lockedNoticeTimer = 0;
  private levelPassed = false;
  private levelStarsEarned = 0;
  private isNewRecord = false;
  private newlyUnlockedLevel: number | null = null;
  private ticketSpawnCount = 0;
  private tutorialRequested = false;

  // Printed Receipt & Dual-Trigger Rematch state
  private receiptRoll = 0;
  private rematchHoldTimer = 0;

  // Offscreen static kitchen backdrop cache (60 FPS Lock!)
  private backdropCache: HTMLCanvasElement | null = null;
  private backdropCacheKey = '';

  // Shift clock & review
  private elapsed = 0;
  private timeRemaining = 150;
  private reviewQuote = '';
  private nextEntityId = 1;

  // Score, Fever & Comedy Stats
  private score = 0;
  private dishesServed = 0;
  private wrongServes = 0;
  private firesExtinguished = 0;
  private handSlaps = 0;
  private floorDrops = 0;
  private teamworkPasses = 0;
  private alleyOops = 0;
  private ratsSlapped = 0;
  private ordersCompletedCount = 0;
  private syncStreak = 0;
  private highestFever = 0;
  private feverActive = false;
  private feverFlash = 0;
  private highFives = 0;

  // Co-Op High-Five Zen Event
  private zenTimer = 0; // Freezes order timers after a Co-Op High-Five!
  private highFiveActive = false;
  private highFiveTimer = 0;
  private nextHighFiveTimer = 34;
  private highFivePos = { x: 960, y: 545 };

  // Rhythm tempo beat
  private beatTimer = 0;
  private beatStep = 0;
  private rushAnnounced = false;

  // Hands & Expressive Chef Head
  private leftHand!: ChefHand;
  private rightHand!: ChefHand;
  private slapCooldown = 0;
  private chefMood: ChefMood = 'happy';
  private chefMoodTimer = 0;
  private chefLookX = 960;
  private chefLookY = 540;
  private hatBounce = 0;
  private hatVel = 0;
  private burnWarningActive = false;
  private burnBeepTimer = 0;

  // Knife, Bell, Ripped Tickets & Slap Comic Bursts
  private knifeChopAnim = 0;
  private bellBounce = 0;
  private beltScroll = 0;
  private readonly rippedTickets: RippedTicketAnim[] = [];
  private readonly slapBursts: SlapStarBurst[] = [];

  // Entities
  private readonly items: KitchenItem[] = [];
  private readonly plates: Plate[] = [];
  private readonly plateRespawnTimers = [0, 0, 0];
  private readonly tickets: OrderTicket[] = [];
  private readonly sauceBottles: SauceBottle[] = [];
  private drinkMachine: DrinkMachineState = {
    filling: false,
    flavor: 'cola',
    progress: 0,
    readyItemId: null,
  };
  private ticketSpawnTimer = 1.5;

  // Disasters
  private fireLevel = 0; // 0..1.5
  private grillHeatGlow = 0; // Dynamic warm lighting intensity from active grill
  private extinguisher!: Extinguisher;
  private readonly foamPuffs: FoamPuff[] = [];
  private oilTimer = 0;
  private nextOilSpawn = 36;
  private oilPos = { x: 934, y: 675, rx: 240, ry: 120 };
  private rat!: KitchenRat;
  private nextRatSpawn = 24;

  constructor(services: EngineServices) {
    this.services = services;
  }

  public onPause(): void {
    this.services.audio.stopAllLoops();
  }

  public restartCurrentLevel(): void {
    this.services.audio.stopAllLoops();
    this.startLevel(this.currentLevel.level);
  }

  public returnToCareerMap(): void {
    this.services.audio.stopAllLoops();
    this.openCareerMap();
  }

  public consumeTutorialRequest(): boolean {
    if (this.tutorialRequested) {
      this.tutorialRequested = false;
      return true;
    }
    return false;
  }

  // --- Effective Difficulty & Unlock Helpers ---
  private isBurnEnabled(): boolean {
    return this.currentLevel.canBurn && !this.career.cozyAssist;
  }

  private isTicketExpiryEnabled(): boolean {
    return this.currentLevel.ticketsExpire && !this.career.cozyAssist;
  }

  private isRatEnabled(): boolean {
    return this.currentLevel.enableRat && !this.career.cozyAssist;
  }

  private isOilEnabled(): boolean {
    return this.currentLevel.enableOil && !this.career.cozyAssist;
  }

  private isFireEnabled(): boolean {
    return this.currentLevel.enableFire && !this.career.cozyAssist;
  }

  private isSlapEnabled(): boolean {
    return this.currentLevel.enableSlap && !this.career.cozyAssist;
  }

  private isBinUnlocked(kind: ChefBinKind): boolean {
    return this.currentLevel.bins.includes(kind);
  }

  private isSauceUnlocked(kind: SauceKind): boolean {
    return this.currentLevel.sauces.includes(kind);
  }

  private getActivePlateSlotIndices(): number[] {
    if (this.currentLevel.plateCount === 1) return [1];
    if (this.currentLevel.plateCount === 2) return [0, 2];
    return [0, 1, 2];
  }

  public init(): void {
    this.career = loadCareerProgress();
    this.selectedLevel = 1;
    this.currentLevel = getLevelConfig(this.selectedLevel);
    this.selectedChapter = this.currentLevel.chapter;
    this.setupKitchenForLevel(this.currentLevel);
    this.screen = 'career_map';
    this.overlayAnim = 0;
    this.inputGuard = 0.28;
    this.lockedNotice = '';
    this.lockedNoticeTimer = 0;
  }

  private openCareerMap(): void {
    this.services.audio.stopAllLoops();
    this.career = loadCareerProgress();
    this.selectedChapter = getLevelConfig(this.selectedLevel).chapter;
    this.screen = 'career_map';
    this.overlayAnim = 0;
    this.inputGuard = 0.24;
    this.rematchHoldTimer = 0;
    this.services.audio.play('uiMove', 0.95);
  }

  private openLevelIntro(levelNum: number): void {
    this.services.audio.stopAllLoops();
    this.selectedLevel = Math.max(1, Math.min(CHEF_LEVELS.length, levelNum));
    this.currentLevel = getLevelConfig(this.selectedLevel);
    this.selectedChapter = this.currentLevel.chapter;
    this.setupKitchenForLevel(this.currentLevel);
    this.screen = 'level_intro';
    this.overlayAnim = 0;
    this.inputGuard = 0.24;
    this.rematchHoldTimer = 0;
    this.services.audio.play('uiConfirm', 1.05);
  }

  private startLevel(levelNum: number): void {
    this.services.audio.stopAllLoops();
    this.selectedLevel = Math.max(1, Math.min(CHEF_LEVELS.length, levelNum));
    this.currentLevel = getLevelConfig(this.selectedLevel);
    this.selectedChapter = this.currentLevel.chapter;
    this.setupKitchenForLevel(this.currentLevel);
    this.screen = 'playing';
    this.rematchHoldTimer = 0;
    this.services.audio.play('ding', 1.08);
    const introBanner =
      this.currentLevel.kind === 'goal'
        ? `LVL ${this.currentLevel.level}: SERVE ${this.currentLevel.orderGoal} ORDERS!`
        : `LVL ${this.currentLevel.level}: ${this.currentLevel.title.toUpperCase()}!`;
    this.services.juice.spawnText(
      introBanner,
      LOGICAL_WIDTH * 0.5,
      430,
      this.currentLevel.kind === 'goal' ? PALETTE.emerald : PALETTE.gold,
      50,
      1.35
    );
  }

  private setupKitchenForLevel(cfg: LevelConfig): void {
    this.elapsed = 0;
    this.timeRemaining = cfg.durationSec;
    this.levelPassed = false;
    this.levelStarsEarned = 0;
    this.isNewRecord = false;
    this.newlyUnlockedLevel = null;
    this.reviewQuote = '';
    this.nextEntityId = 1;
    this.ticketSpawnCount = 0;
    this.receiptRoll = 0;
    this.rematchHoldTimer = 0;

    this.score = 0;
    this.dishesServed = 0;
    this.wrongServes = 0;
    this.firesExtinguished = 0;
    this.handSlaps = 0;
    this.floorDrops = 0;
    this.teamworkPasses = 0;
    this.alleyOops = 0;
    this.ratsSlapped = 0;
    this.ordersCompletedCount = 0;
    this.syncStreak = 0;
    this.highestFever = 0;
    this.feverActive = false;
    this.feverFlash = 0;
    this.highFives = 0;

    this.zenTimer = 0;
    this.highFiveActive = false;
    this.highFiveTimer = 0;
    this.nextHighFiveTimer = cfg.kind === 'goal' ? 32 : 36;
    this.highFivePos = { x: 960, y: 545 };

    this.beatTimer = 0;
    this.beatStep = 0;
    this.rushAnnounced = false;

    this.slapCooldown = 0;
    this.chefMood = 'happy';
    this.chefMoodTimer = 0;
    this.chefLookX = 960;
    this.chefLookY = 540;
    this.hatBounce = 0;
    this.hatVel = 0;
    this.burnWarningActive = false;
    this.burnBeepTimer = 0;
    this.knifeChopAnim = 0;
    this.bellBounce = 0;
    this.beltScroll = 0;
    this.rippedTickets.length = 0;
    this.slapBursts.length = 0;

    this.leftHand = {
      id: 1,
      shoulderX: 470,
      shoulderY: 1115,
      targetX: 540,
      targetY: 590,
      x: 540,
      y: 590,
      vx: 0,
      vy: 0,
      grabLerp: 0,
      slapFlash: 0,
      celebrateTimer: 0,
      dizzyTimer: 0,
      wobblePhase: 0,
      color: PALETTE.p1,
      bendDir: -1,
    };

    this.rightHand = {
      id: 2,
      shoulderX: 1450,
      shoulderY: 1115,
      targetX: 1360,
      targetY: 590,
      x: 1360,
      y: 590,
      vx: 0,
      vy: 0,
      grabLerp: 0,
      slapFlash: 0,
      celebrateTimer: 0,
      dizzyTimer: 0,
      wobblePhase: Math.PI,
      color: PALETTE.p2,
      bendDir: 1,
    };

    this.items.length = 0;
    this.plates.length = 0;
    this.plateRespawnTimers[0] = 0;
    this.plateRespawnTimers[1] = 0;
    this.plateRespawnTimers[2] = 0;
    this.tickets.length = 0;
    this.foamPuffs.length = 0;
    this.drinkMachine = {
      filling: false,
      flavor: cfg.drinks[0] ?? 'cola',
      progress: 0,
      readyItemId: null,
    };

    // Initialize only the unlocked squeezable spread bottles in Sauce Caddy
    this.sauceBottles.length = 0;
    const allBottles: Omit<SauceBottle, 'x' | 'y' | 'vx' | 'vy' | 'heldBy' | 'squirtAnim' | 'ignoreGrabTimer'>[] = [
      {
        kind: 'ketchup',
        layer: 'sauce-ketchup',
        label: 'KETCHUP',
        shortLabel: 'KET',
        color: '#E63946',
        stroke: '#7F1D1D',
        homeX: SAUCE_CADDY.x + 48,
        homeY: SAUCE_CADDY.y + 126,
      },
      {
        kind: 'mayo',
        layer: 'sauce-mayo',
        label: 'MAYO',
        shortLabel: 'MAYO',
        color: '#FFF6D6',
        stroke: '#92400E',
        homeX: SAUCE_CADDY.x + 124,
        homeY: SAUCE_CADDY.y + 126,
      },
      {
        kind: 'mustard',
        layer: 'sauce-mustard',
        label: 'MUSTARD',
        shortLabel: 'MUST',
        color: '#F4B400',
        stroke: '#78350F',
        homeX: SAUCE_CADDY.x + 200,
        homeY: SAUCE_CADDY.y + 126,
      },
    ];
    for (const b of allBottles) {
      if (cfg.sauces.includes(b.kind)) {
        this.sauceBottles.push({
          ...b,
          x: b.homeX,
          y: b.homeY,
          vx: 0,
          vy: 0,
          heldBy: 0,
          squirtAnim: 0,
          ignoreGrabTimer: 0,
        });
      }
    }

    this.fireLevel = 0;
    this.grillHeatGlow = 0;
    this.oilTimer = 0;
    this.nextOilSpawn = 36;
    this.nextRatSpawn = 24;

    this.extinguisher = {
      x: EXTINGUISHER_HOME.x,
      y: EXTINGUISHER_HOME.y,
      vx: 0,
      vy: 0,
      heldBy: 0,
      nozzleAngle: Math.PI,
      ignoreGrabTimer: 0,
    };

    this.rat = {
      active: false,
      x: -80,
      y: 420,
      vx: 0,
      vy: 0,
      angle: 0,
      scurryPhase: 0,
      stolenItemId: null,
      escaping: false,
      slapped: false,
      slapSpin: 0,
    };

    // Spawn only the active plates for this level (1 -> 2 -> 3 as campaign progresses!)
    for (const slotIdx of this.getActivePlateSlotIndices()) {
      this.spawnPlate(slotIdx);
    }

    // Spawn initial 1 or 2 level-appropriate orders immediately
    const initialOrders = Math.min(cfg.maxActiveTickets, cfg.kind === 'goal' ? Math.min(2, cfg.orderGoal) : 2);
    for (let i = 0; i < initialOrders; i++) {
      this.spawnTicket(false);
    }
    this.ticketSpawnTimer = cfg.spawnCadenceSec;
    this.services.juice.reset();
  }

  public destroy(): void {
    this.services.audio.stopAllLoops();
    this.items.length = 0;
    this.plates.length = 0;
    this.tickets.length = 0;
    this.rippedTickets.length = 0;
    this.slapBursts.length = 0;
    this.foamPuffs.length = 0;
    this.sauceBottles.length = 0;
    this.backdropCache = null;
  }

  private spawnPlate(slotIndex: number): void {
    const slot = PLATE_SLOTS[slotIndex];
    this.plates.push({
      id: this.nextEntityId++,
      slotIndex,
      x: slot.x,
      y: slot.y,
      vx: 0,
      vy: 0,
      layers: [],
      heldBy: 0,
      liftLerp: 0,
      lastTouchedBy: 0,
      lastTouchTime: 0,
      handoffAwarded: false,
      ignoreGrabTimer: 0,
      bounce: 1,
      delivering: false,
    });
  }

  private spawnTicket(forceVip = false): void {
    const cfg = this.currentLevel;
    if (this.tickets.length >= cfg.maxActiveTickets) return;

    // On relaxed Goal levels, never spawn more total tickets than needed for the goal!
    if (cfg.kind === 'goal' && this.ordersCompletedCount + this.tickets.length >= cfg.orderGoal) {
      return;
    }

    const canVip = cfg.vipChance > 0 && this.ticketSpawnCount >= 1;
    const isVip =
      forceVip ||
      (canVip &&
        (Math.random() < cfg.vipChance ||
          (cfg.kind === 'rush' && this.timeRemaining < 45 && Math.random() < 0.35)));

    const generated = generateOrderForLevel(cfg, this.ticketSpawnCount++, isVip);
    const entries: OrderEntry[] = generated.entries.map((e) => {
      if (e.kind === 'burger') {
        const fillings = [...e.fillings];
        return {
          kind: 'burger',
          label: e.label,
          fillings,
          layers: ['bottom-bun', ...fillings, 'top-bun'],
          completed: false,
        };
      }
      if (e.kind === 'drink') {
        return { kind: 'drink', flavor: e.flavor, completed: false };
      }
      return { kind: 'fries', completed: false };
    });

    this.tickets.push({
      id: this.nextEntityId++,
      name: generated.name,
      entries,
      reward: generated.reward,
      vip: isVip,
      timeLeft: generated.baseTime,
      maxTime: generated.baseTime,
      swayPhase: Math.random() * Math.PI * 2,
      swayAngle: (Math.random() < 0.5 ? -1 : 1) * 0.14,
      swayVel: (Math.random() < 0.5 ? -1 : 1) * 1.1,
      enterAnim: 0,
      urgentBeepCooldown: 0,
    });

    if (isVip) {
      this.services.audio.play('coin', 1.35);
      this.services.juice.spawnText('VIP CRITIC ARRIVED! 2x', LOGICAL_WIDTH * 0.5, 224, PALETTE.gold, 42, 1.1);
    }
  }

  private toggleCozyAssist(): void {
    const { audio, juice } = this.services;
    this.career = { ...this.career, cozyAssist: !this.career.cozyAssist };
    saveCareerProgress(this.career);
    audio.play('uiConfirm', this.career.cozyAssist ? 1.15 : 0.95);
    if (this.career.cozyAssist) {
      this.fireLevel = 0;
      this.oilTimer = 0;
      this.rat.active = false;
      if (this.screen === 'playing') {
        juice.spawnText('COZY ASSIST ON · NO BURN OR EXPIRY!', LOGICAL_WIDTH * 0.5, 340, PALETTE.emerald, 42, 1.2);
      }
    } else if (this.screen === 'playing') {
      juice.spawnText('STANDARD LEVEL CHALLENGE ON!', LOGICAL_WIDTH * 0.5, 340, PALETTE.gold, 42, 1.2);
    }
  }

  // --- MAIN UPDATE LOOP ---
  public update(dt: number): void {
    const { input, audio, juice } = this.services;
    this.elapsed += dt;
    this.overlayAnim = Math.min(1, this.overlayAnim + dt * 5.2);
    this.inputGuard = Math.max(0, this.inputGuard - dt);
    this.lockedNoticeTimer = Math.max(0, this.lockedNoticeTimer - dt);

    // 1. BISTRO CAREER MAP (6 Chapters · 30 Levels)
    if (this.screen === 'career_map') {
      this.updateCareerMap(dt);
      return;
    }

    // 2. PRE-LEVEL BRIEFING & NEW UNLOCK SPOTLIGHT
    if (this.screen === 'level_intro') {
      this.updateLevelIntro();
      return;
    }

    // 3. LEVEL COMPLETE — PRINTED DINER RECEIPT & DUAL-TRIGGER REMATCH
    if (this.screen === 'level_complete') {
      this.updateLevelComplete(dt);
      return;
    }

    // 4. ACTIVE GAMEPLAY (`playing`)
    // Clickable MAP & COZY buttons in top-right HUD
    if (input.pointer.justPressed) {
      if (pointInRect(input.pointer.x, input.pointer.y, 1742, 122, 138, 36)) {
        this.toggleCozyAssist();
        return;
      }
      if (pointInRect(input.pointer.x, input.pointer.y, 1656, 122, 78, 36)) {
        this.openCareerMap();
        return;
      }
    }

    this.zenTimer = Math.max(0, this.zenTimer - dt);
    this.feverFlash = Math.max(0, this.feverFlash - dt * 1.8);
    this.burnBeepTimer = Math.max(0, this.burnBeepTimer - dt);

    const isRush = this.currentLevel.kind === 'rush';
    if (isRush) {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      const isFinalRush = this.timeRemaining <= 30;
      if (isFinalRush && !this.rushAnnounced) {
        this.rushAnnounced = true;
        audio.play('airhorn', 1.15);
        juice.spawnText('LAST CALL · FINAL 30s · 2x TIPS!', LOGICAL_WIDTH * 0.5, 360, PALETTE.gold, 56, 1.45);
        juice.addTrauma(0.2);
        this.hatVel -= 380;
        if (this.tickets.length < this.currentLevel.maxActiveTickets) {
          this.spawnTicket(this.currentLevel.vipChance > 0);
        }
      }
      if (this.timeRemaining <= 0) {
        this.finishLevel(false);
        return;
      }
    }

    // Co-Op High-Five Event (touch hands inside golden ring for Bonus + Zen Pause!)
    if (!this.highFiveActive) {
      this.nextHighFiveTimer -= dt;
      if (this.nextHighFiveTimer <= 0) {
        this.highFiveActive = true;
        this.highFiveTimer = 12.0;
        this.nextHighFiveTimer = 42 + Math.random() * 12;
        this.highFivePos = {
          x: 910 + (Math.random() - 0.5) * 180,
          y: 530 + (Math.random() - 0.5) * 110,
        };
        audio.play('coin', 1.35);
        juice.spawnRing(this.highFivePos.x, this.highFivePos.y, PALETTE.gold, 140, 0.45, 6);
        juice.spawnText('HIGH-FIVE BONUS!', this.highFivePos.x, this.highFivePos.y - 84, PALETTE.gold, 40, 1.15);
      }
    } else {
      this.highFiveTimer -= dt;
      const lIn = Math.hypot(this.leftHand.x - this.highFivePos.x, this.leftHand.y - this.highFivePos.y) < 108;
      const rIn = Math.hypot(this.rightHand.x - this.highFivePos.x, this.rightHand.y - this.highFivePos.y) < 108;
      if (lIn && rIn) {
        this.triggerHighFiveBonus();
      } else if (this.highFiveTimer <= 0) {
        this.highFiveActive = false;
      }
    }

    // Dynamic Bistro Jazz / Marimba Soundtrack Groove!
    // Speeds up 18% during Final 30 Seconds ("LAST CALL!") and adds Fever/VIP percussion!
    const isFinalRush = isRush && this.timeRemaining <= 30;
    const baseBeat =
      !isRush || this.career.cozyAssist
        ? 0.27
        : Math.max(0.21, 0.255 - this.currentLevel.chapter * 0.006);
    const beatInterval = isFinalRush ? baseBeat / 1.18 : this.feverActive ? baseBeat / 1.07 : baseBeat;
    const hasVipTicket = this.tickets.some((t) => t.vip);
    this.beatTimer -= dt;
    if (this.beatTimer <= 0) {
      this.beatTimer = beatInterval;
      audio.playBistroGrooveStep(this.beatStep++, {
        fever: this.feverActive,
        urgent: isFinalRush,
        vipActive: hasVipTicket,
        relaxed: !isRush || this.career.cozyAssist,
      });
    }

    // Timers, Ripped Tickets, Slap Comic Star Bursts & Chef Hat Spring Physics
    this.slapCooldown = Math.max(0, this.slapCooldown - dt);
    this.knifeChopAnim = Math.max(0, this.knifeChopAnim - dt * 6.5);
    this.bellBounce = Math.max(0, this.bellBounce - dt * 5.2);
    this.beltScroll = (this.beltScroll + dt * 95) % 44;
    if (this.chefMoodTimer > 0) {
      this.chefMoodTimer -= dt;
    }

    // Spring-physics Chef Toque Hat!
    const hatSpring = -165 * this.hatBounce - 14 * this.hatVel;
    this.hatVel += hatSpring * dt;
    this.hatBounce += this.hatVel * dt;
    this.hatBounce = Math.max(-28, Math.min(20, this.hatBounce));

    for (let i = this.rippedTickets.length - 1; i >= 0; i--) {
      const rt = this.rippedTickets[i];
      rt.y += rt.vy * dt;
      rt.vy -= 420 * dt;
      rt.rot += rt.vRot * dt;
      rt.alpha -= dt * 1.45;
      if (rt.alpha <= 0) this.rippedTickets.splice(i, 1);
    }

    for (let i = this.slapBursts.length - 1; i >= 0; i--) {
      const sb = this.slapBursts[i];
      sb.life -= dt;
      sb.rotation += dt * 4.5;
      if (sb.life <= 0) this.slapBursts.splice(i, 1);
    }

    // Update both articulated hands
    this.updateHand(this.leftHand, input.p1, dt);
    this.updateHand(this.rightHand, input.p2, dt);

    // Check hand-to-hand collision (gentle brushes nudge smoothly; fast slams trigger comic SLAP!)
    this.checkHandSlapCollision(dt);

    // Update Chef Head eye tracking (tracks the fastest-moving object OR hand!)
    let lookTargetX = this.leftHand.x;
    let lookTargetY = this.leftHand.y;
    let maxSpeed = Math.hypot(this.leftHand.vx, this.leftHand.vy);

    const speedR = Math.hypot(this.rightHand.vx, this.rightHand.vy);
    if (speedR > maxSpeed) {
      maxSpeed = speedR;
      lookTargetX = this.rightHand.x;
      lookTargetY = this.rightHand.y;
    }
    for (const it of this.items) {
      if (it.heldBy !== 0) continue;
      const spd = Math.hypot(it.vx, it.vy) + (it.z > 6 ? 260 : 0);
      if (spd > maxSpeed + 120) {
        maxSpeed = spd;
        lookTargetX = it.x;
        lookTargetY = it.y - it.z;
      }
    }
    if (this.rat.active && !this.rat.slapped) {
      const rSpd = Math.hypot(this.rat.vx, this.rat.vy) + 180;
      if (rSpd > maxSpeed) {
        lookTargetX = this.rat.x;
        lookTargetY = this.rat.y;
      }
    }
    this.chefLookX += (lookTargetX - this.chefLookX) * Math.min(1, dt * 10);
    this.chefLookY += (lookTargetY - this.chefLookY) * Math.min(1, dt * 10);

    if (this.chefMoodTimer <= 0) {
      const urgentTicket = this.isTicketExpiryEnabled() && this.tickets.some((t) => t.timeLeft < 10);
      const lowClock = isRush && this.timeRemaining <= 20;
      if (this.fireLevel > 0.1 || urgentTicket || lowClock || this.burnWarningActive) {
        this.chefMood = 'sweat';
      } else if (this.feverActive) {
        this.chefMood = 'star';
      } else {
        this.chefMood = 'happy';
      }
    }

    // Update all entities
    this.updateItems(dt);
    this.updateSauceBottles(dt);
    this.updateDrinkMachine(dt);
    this.updatePlates(dt);
    this.updateExtinguisherAndFoam(dt);
    this.updateTickets(dt);
    this.updateDisasters(dt);

    // Plate auto-respawn strictly for active slots in this level!
    const activeSlots = this.getActivePlateSlotIndices();
    for (const slotIdx of activeSlots) {
      const exists = this.plates.some((p) => p.slotIndex === slotIdx && !p.delivering);
      if (!exists) {
        this.plateRespawnTimers[slotIdx] -= dt;
        if (this.plateRespawnTimers[slotIdx] <= 0) {
          this.spawnPlate(slotIdx);
          this.plateRespawnTimers[slotIdx] = 0.65;
        }
      } else {
        this.plateRespawnTimers[slotIdx] = 0.65;
      }
    }
  }

  private updateCareerMap(dt: number): void {
    const { input, audio } = this.services;
    void dt;

    // Chapter switching via LB / RB
    if (this.inputGuard <= 0) {
      if (input.p1.secondary.justPressed) {
        const nextChap = Math.max(1, this.selectedChapter - 1) as 1 | 2 | 3 | 4 | 5 | 6;
        if (nextChap !== this.selectedChapter) {
          this.selectedChapter = nextChap;
          this.selectedLevel = (nextChap - 1) * 5 + 1;
          audio.play('uiMove', 0.95);
        }
      } else if (input.p2.secondary.justPressed) {
        const nextChap = Math.min(6, this.selectedChapter + 1) as 1 | 2 | 3 | 4 | 5 | 6;
        if (nextChap !== this.selectedChapter) {
          this.selectedChapter = nextChap;
          this.selectedLevel = (nextChap - 1) * 5 + 1;
          audio.play('uiMove', 1.1);
        }
      }

      // Level browsing via Left/Right stick or arrows
      if (input.system.navLeft) {
        const prev = Math.max(1, this.selectedLevel - 1);
        if (prev !== this.selectedLevel) {
          this.selectedLevel = prev;
          this.selectedChapter = getLevelConfig(prev).chapter;
          audio.play('uiMove', 0.98);
        }
      } else if (input.system.navRight) {
        const next = Math.min(CHEF_LEVELS.length, this.selectedLevel + 1);
        if (next !== this.selectedLevel) {
          this.selectedLevel = next;
          this.selectedChapter = getLevelConfig(next).chapter;
          audio.play('uiMove', 1.06);
        }
      }
    }

    // Pointer clicks on Controls button, Cozy Assist toggle, Chapter Tabs, Level Cards, and CTAs
    if (input.pointer.justPressed) {
      const px = input.pointer.x;
      const py = input.pointer.y;

      // Controls / R-Stick Calibration button (top-right beside Cozy Assist)
      if (pointInRect(px, py, 1396, 52, 212, 52)) {
        audio.play('uiMove', 1.08);
        this.tutorialRequested = true;
        return;
      }

      // Cozy Assist toggle button (top-right)
      if (pointInRect(px, py, 1624, 52, 230, 52)) {
        this.toggleCozyAssist();
        return;
      }

      // 6 Chapter Tabs (y: 162..226)
      const tabStartX = 66;
      const tabW = 286;
      const tabGap = 14;
      for (let c = 0; c < CHEF_CHAPTERS.length; c++) {
        const tx = tabStartX + c * (tabW + tabGap);
        if (pointInRect(px, py, tx, 162, tabW, 64)) {
          this.selectedChapter = (c + 1) as 1 | 2 | 3 | 4 | 5 | 6;
          this.selectedLevel = c * 5 + 1;
          audio.play('uiMove', 1.05);
          return;
        }
      }

      // 5 Level Cards for current chapter (y: 320..760)
      const cardStartX = 66;
      const cardW = 342;
      const cardGap = 19;
      const chapLevels = CHEF_LEVELS.filter((l) => l.chapter === this.selectedChapter);
      for (let i = 0; i < chapLevels.length; i++) {
        const cx = cardStartX + i * (cardW + cardGap);
        if (pointInRect(px, py, cx, 320, cardW, 440)) {
          const lvl = chapLevels[i];
          this.selectedLevel = lvl.level;
          if (lvl.level <= this.career.highestUnlockedLevel) {
            this.openLevelIntro(lvl.level);
          } else {
            this.lockedNotice = `Complete Level ${lvl.level - 1} to unlock Level ${lvl.level}!`;
            this.lockedNoticeTimer = 2.2;
            audio.play('buzz', 0.9);
          }
          return;
        }
      }

      // Primary Bottom CTA: Play Selected Level
      if (pointInRect(px, py, 635, 846, 650, 78)) {
        if (this.selectedLevel <= this.career.highestUnlockedLevel) {
          this.openLevelIntro(this.selectedLevel);
        } else {
          this.lockedNotice = `Complete Level ${this.selectedLevel - 1} to unlock Level ${this.selectedLevel}!`;
          this.lockedNoticeTimer = 2.2;
          audio.play('buzz', 0.9);
        }
        return;
      }

      // Quick Jump to Latest Unlocked Level if browsing another level
      if (
        this.selectedLevel !== this.career.highestUnlockedLevel &&
        pointInRect(px, py, 1320, 854, 330, 62)
      ) {
        this.openLevelIntro(this.career.highestUnlockedLevel);
        return;
      }
    }

    // Confirm with LT/RT, Space, or Enter
    if (
      this.inputGuard <= 0 &&
      (input.system.space.justPressed ||
        input.system.enter.justPressed ||
        input.p1.primary.justPressed ||
        input.p2.primary.justPressed)
    ) {
      if (this.selectedLevel <= this.career.highestUnlockedLevel) {
        this.openLevelIntro(this.selectedLevel);
      } else {
        this.lockedNotice = `Complete Level ${this.selectedLevel - 1} to unlock Level ${this.selectedLevel}!`;
        this.lockedNoticeTimer = 2.2;
        audio.play('buzz', 0.9);
      }
    }
  }

  private updateLevelIntro(): void {
    const { input } = this.services;

    if (input.pointer.justPressed) {
      const px = input.pointer.x;
      const py = input.pointer.y;
      // Back to Career Map button
      if (pointInRect(px, py, 540, 774, 310, 70)) {
        this.openCareerMap();
        return;
      }
      // Start Level primary button
      if (pointInRect(px, py, 886, 774, 494, 70)) {
        this.startLevel(this.currentLevel.level);
        return;
      }
    }

    if (this.inputGuard <= 0) {
      if (input.p1.secondary.justPressed || input.p2.secondary.justPressed) {
        this.openCareerMap();
        return;
      }
      if (
        input.system.space.justPressed ||
        input.system.enter.justPressed ||
        (input.p1.primary.pressed && input.p2.primary.pressed) ||
        input.p1.primary.justPressed ||
        input.p2.primary.justPressed
      ) {
        this.startLevel(this.currentLevel.level);
      }
    }
  }

  private updateLevelComplete(dt: number): void {
    const { input, audio, juice } = this.services;
    const hasNext = this.levelPassed && this.currentLevel.level < CHEF_LEVELS.length;

    // Smooth old-school receipt unroll animation!
    this.receiptRoll = Math.min(1, this.receiptRoll + dt * 1.45);

    if (input.pointer.justPressed && this.receiptRoll > 0.45) {
      const px = input.pointer.x;
      const py = input.pointer.y;

      // Left button: Career Map
      if (pointInRect(px, py, 444, 916, 260, 68)) {
        audio.stopChargeHum();
        this.openCareerMap();
        return;
      }
      // Center button: Replay Level
      if (pointInRect(px, py, 728, 916, 286, 68)) {
        audio.stopChargeHum();
        audio.play('uiConfirm', 1.0);
        this.startLevel(this.currentLevel.level);
        return;
      }
      // Right button: Next Level (or Replay if failed / Career Map if Level 30 complete)
      if (pointInRect(px, py, 1038, 916, 438, 68)) {
        audio.stopChargeHum();
        if (hasNext) {
          this.openLevelIntro(this.currentLevel.level + 1);
        } else if (!this.levelPassed) {
          this.startLevel(this.currentLevel.level);
        } else {
          this.openCareerMap();
        }
        return;
      }
    }

    if (this.inputGuard <= 0 && this.receiptRoll > 0.5) {
      // Instant Dual-Trigger Rematch / Next (Hold LT + RT / L2 + R2 together for 0.65s!)
      if (input.p1.primary.pressed && input.p2.primary.pressed) {
        this.rematchHoldTimer += dt;
        audio.updateChargeHum(Math.min(1, this.rematchHoldTimer / 0.65));
        if (this.rematchHoldTimer >= 0.65) {
          audio.stopChargeHum();
          audio.play('uiConfirm', 1.15);
          input.rumbleDouble(0.5);
          juice.spawnConfetti(LOGICAL_WIDTH * 0.5, 860, 36);
          if (hasNext) {
            this.openLevelIntro(this.currentLevel.level + 1);
          } else {
            this.startLevel(this.currentLevel.level);
          }
          return;
        }
      } else if (this.rematchHoldTimer > 0) {
        this.rematchHoldTimer = Math.max(0, this.rematchHoldTimer - dt * 3.5);
        if (this.rematchHoldTimer <= 0.01) audio.stopChargeHum();
      }

      if (input.p1.secondary.justPressed || input.p2.secondary.justPressed) {
        audio.stopChargeHum();
        this.startLevel(this.currentLevel.level);
        return;
      }
      if (input.system.space.justPressed || input.system.enter.justPressed) {
        audio.stopChargeHum();
        if (hasNext) {
          this.openLevelIntro(this.currentLevel.level + 1);
        } else if (!this.levelPassed) {
          this.startLevel(this.currentLevel.level);
        } else {
          this.openCareerMap();
        }
      }
    }
  }

  private triggerHighFiveBonus(): void {
    const { audio, juice, input } = this.services;
    this.highFiveActive = false;
    this.highFives += 1;
    this.zenTimer = 10.0; // Freeze all order timers for 10 seconds!
    this.oilTimer = 0; // Clear slippery oil!
    this.slapCooldown = 1.2;
    this.score += 150;
    this.setChefMood('star', 3.2);

    audio.play('victoryFanfare', 1.15);
    juice.spawnConfetti(this.highFivePos.x, this.highFivePos.y, 44);
    juice.spawnRing(this.highFivePos.x, this.highFivePos.y, PALETTE.gold, 220, 0.5, 9);
    juice.spawnText('CHEF HIGH-FIVE! +$150', this.highFivePos.x, this.highFivePos.y - 54, PALETTE.gold, 48, 1.3);
    if (this.isTicketExpiryEnabled()) {
      juice.spawnText('CO-OP ZEN: TIMERS PAUSED 10s!', this.highFivePos.x, this.highFivePos.y + 8, PALETTE.emerald, 30, 1.25);
    }
    input.rumble(0.45, 130);
  }

  private setChefMood(mood: ChefMood, duration: number): void {
    this.chefMood = mood;
    this.chefMoodTimer = duration;
  }

  private updateHand(
    hand: ChefHand,
    ctrl: typeof this.services.input.p1,
    dt: number
  ): void {
    // Calibrated, zero-slip hand movement (stops dead where your thumb stops!)
    const moveSpeed = this.currentLevel.kind === 'goal' || this.career.cozyAssist ? 740 : 785;
    const stickMag = Math.hypot(ctrl.moveX, ctrl.moveY);

    if (stickMag > 0.01) {
      hand.targetX += ctrl.moveX * moveSpeed * dt;
      hand.targetY += ctrl.moveY * moveSpeed * dt;
    } else if (hand.id === 1 && this.services.input.pointer.isInside && this.services.input.pointer.isDown) {
      // Seamless direct mouse drag follow for Player 1
      hand.targetX = this.services.input.pointer.x;
      hand.targetY = this.services.input.pointer.y;
    } else {
      // Instant stop on stick release: pull target directly to current hand pos (zero overshoot!)
      hand.targetX = hand.x;
      hand.targetY = hand.y;
    }

    // Keep target comfortably within workspace bounds
    hand.targetX = Math.max(76, Math.min(LOGICAL_WIDTH - 76, hand.targetX));
    hand.targetY = Math.max(198, Math.min(915, hand.targetY));

    // Enforce realistic arm reach (generous overlap in center for cozy co-op!)
    const dx = hand.targetX - hand.shoulderX;
    const dy = hand.targetY - hand.shoulderY;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_ARM_REACH) {
      const scale = MAX_ARM_REACH / dist;
      hand.targetX = hand.shoulderX + dx * scale;
      hand.targetY = hand.shoulderY + dy * scale;
    }

    // Overdamped / critically-damped exponential follow (ZERO slippery sliding or bounce!)
    const prevX = hand.x;
    const prevY = hand.y;
    const follow = 1 - Math.exp(-28 * dt);
    hand.x += (hand.targetX - hand.x) * follow;
    hand.y += (hand.targetY - hand.y) * follow;
    const safeDt = Math.max(0.001, dt);
    hand.vx = (hand.x - prevX) / safeDt;
    hand.vy = (hand.y - prevY) / safeDt;

    // Clamp physical hand inside max reach too
    const pdx = hand.x - hand.shoulderX;
    const pdy = hand.y - hand.shoulderY;
    const pdist = Math.hypot(pdx, pdy);
    if (pdist > MAX_ARM_REACH) {
      const s = MAX_ARM_REACH / pdist;
      hand.x = hand.shoulderX + pdx * s;
      hand.y = hand.shoulderY + pdy * s;
    }

    hand.wobblePhase += dt * (4 + Math.min(10, Math.hypot(hand.vx, hand.vy) * 0.01) + (hand.dizzyTimer > 0 ? 12 : 0));
    hand.slapFlash = Math.max(0, hand.slapFlash - dt * 5);
    hand.celebrateTimer = Math.max(0, hand.celebrateTimer - dt);
    hand.dizzyTimer = Math.max(0, hand.dizzyTimer - dt);

    const isGrabbing = ctrl.primary.pressed;
    hand.grabLerp += ((isGrabbing ? 1 : 0) - hand.grabLerp) * Math.min(1, dt * 18);

    // Grab / Release logic (LT / RT or L2 / R2)
    if (isGrabbing) {
      if (!this.isHandHoldingAnything(hand.id)) {
        this.tryGrabAtHand(hand, ctrl.primary.justPressed);
      }
    } else if (ctrl.primary.justReleased) {
      this.releaseHeldBy(hand, false, ctrl.moveX, ctrl.moveY);
    }

    // Action Flick: LB (Chop/Squirt/Throw) / RB (Flip/Drink/Bell/Squirt/Throw)
    if (ctrl.secondary.justPressed) {
      this.performHandAction(hand, ctrl.moveX, ctrl.moveY);
    }

    // Cheer / Taunt button
    if (ctrl.taunt.justPressed) {
      hand.celebrateTimer = 0.65;
      this.services.audio.play(hand.id === 1 ? 'slap' : 'ding', 1.15);
      const shout = hand.id === 1 ? 'PASSING!' : 'GOT IT!';
      this.services.juice.spawnText(shout, hand.x, hand.y - 54, hand.color, 34, 0.85);
      this.services.juice.spawnConfetti(hand.x, hand.y - 20, 10);
    }
  }

  private isHandHoldingAnything(handId: 1 | 2): boolean {
    if (this.extinguisher.heldBy === handId) return true;
    if (this.sauceBottles.some((b) => b.heldBy === handId)) return true;
    if (this.items.some((it) => it.heldBy === handId)) return true;
    if (this.plates.some((pl) => pl.heldBy === handId)) return true;
    return false;
  }

  private tryGrabAtHand(hand: ChefHand, isFreshPress: boolean): void {
    const { audio, juice, input } = this.services;
    const grabRadius = 125;

    // 0. ALLEY-OOP MID-AIR CATCH! Generous magnetic catch window for flying items tossed by partner!
    let bestAlleyItem: KitchenItem | null = null;
    let bestAlleyDist = 150;
    for (const item of this.items) {
      if (item.delivering || item.heldBy !== 0) continue;
      if (item.thrownBy === 0 || item.thrownBy === hand.id) continue;
      if (item.z <= 2) continue;
      const d = Math.hypot(item.x - hand.x, item.y - hand.y);
      if (d < bestAlleyDist) {
        bestAlleyDist = d;
        bestAlleyItem = item;
      }
    }
    if (bestAlleyItem) {
      bestAlleyItem.heldBy = hand.id;
      bestAlleyItem.x = hand.x;
      bestAlleyItem.y = hand.y;
      bestAlleyItem.z = 16;
      bestAlleyItem.vx = 0;
      bestAlleyItem.vy = 0;
      bestAlleyItem.vz = 0;
      bestAlleyItem.rotation = 0;
      bestAlleyItem.vRot = 0;
      bestAlleyItem.squish = 1;
      bestAlleyItem.liftLerp = 1;
      bestAlleyItem.thrownBy = 0;
      bestAlleyItem.trail = [];
      bestAlleyItem.lastTouchedBy = hand.id;
      bestAlleyItem.lastTouchTime = this.elapsed;
      bestAlleyItem.handoffAwarded = true;

      this.alleyOops += 1;
      this.teamworkPasses += 1;
      this.score += 50;
      this.hatVel -= 260;
      hand.celebrateTimer = Math.max(hand.celebrateTimer, 0.48);
      this.setChefMood('star', 1.2);

      audio.playCatch();
      input.rumbleDouble(0.45);
      juice.spawnBurst(hand.x, hand.y, PALETTE.gold, 22, 110, 320);
      juice.spawnRing(hand.x, hand.y, PALETTE.gold, 130, 0.36, 6);
      juice.spawnText('ALLEY-OOP! +50', hand.x, hand.y - 60, PALETTE.gold, 42, 1.05);
      return;
    }

    // 1. Prioritize Fire Extinguisher if there's an active fire and hand is near it
    if (
      this.fireLevel > 0.05 &&
      this.extinguisher.heldBy === 0 &&
      this.extinguisher.ignoreGrabTimer <= 0 &&
      Math.hypot(this.extinguisher.x - hand.x, this.extinguisher.y - hand.y) < grabRadius + 16
    ) {
      this.extinguisher.heldBy = hand.id;
      audio.play('hitLight', 1.25);
      input.rumbleTick();
      return;
    }

    // 2. Compare nearest loose KitchenItem vs nearest SauceBottle (grab whichever is closest!)
    let bestItem: KitchenItem | null = null;
    let bestItemDist = grabRadius;
    for (const item of this.items) {
      if (item.delivering || item.ignoreGrabTimer > 0) continue;
      if (item.heldBy === hand.id) continue;
      const d = Math.hypot(item.x - hand.x, item.y - hand.y);
      if (d < bestItemDist) {
        bestItemDist = d;
        bestItem = item;
      }
    }

    let bestBottle: SauceBottle | null = null;
    let bestBottleDist = 110;
    for (const bottle of this.sauceBottles) {
      if (bottle.ignoreGrabTimer > 0 || bottle.heldBy === hand.id) continue;
      const d = Math.hypot(bottle.x - hand.x, bottle.y - hand.y);
      if (d < bestBottleDist) {
        bestBottleDist = d;
        bestBottle = bottle;
      }
    }

    if (bestBottle && (!bestItem || bestBottleDist <= bestItemDist)) {
      bestBottle.heldBy = hand.id;
      bestBottle.vx = 0;
      bestBottle.vy = 0;
      audio.play('uiMove', 1.4);
      input.rumbleTick();
      return;
    }

    if (bestItem) {
      const prevOwner = bestItem.heldBy !== 0 ? bestItem.heldBy : bestItem.lastTouchedBy;
      const wasDirectOrRecentPass =
        prevOwner !== 0 &&
        prevOwner !== hand.id &&
        (bestItem.heldBy !== 0 || this.elapsed - bestItem.lastTouchTime < 3.2);

      bestItem.heldBy = hand.id;
      bestItem.z = 16;
      bestItem.vz = 0;
      bestItem.thrownBy = 0;
      bestItem.trail = [];
      bestItem.squish = 0.65;
      bestItem.lastTouchedBy = hand.id;
      bestItem.lastTouchTime = this.elapsed;

      // Clear drink machine ready slot if picking up the fresh drink
      if (this.drinkMachine.readyItemId === bestItem.id) {
        this.drinkMachine.readyItemId = null;
      }

      // If rat was holding it, yank it right back!
      if (this.rat.active && this.rat.stolenItemId === bestItem.id) {
        this.rat.stolenItemId = null;
      }

      audio.play('slap', 1.48);
      input.rumbleTick();

      if (wasDirectOrRecentPass && !bestItem.handoffAwarded) {
        bestItem.handoffAwarded = true;
        this.awardTeamwork(hand.x, hand.y);
      }
      return;
    }

    // 3. Stacked Plate (or any plate)
    let bestPlate: Plate | null = null;
    let bestPlateDist = grabRadius + 24;
    for (const plate of this.plates) {
      if (plate.delivering || plate.ignoreGrabTimer > 0) continue;
      if (plate.heldBy === hand.id) continue;
      const d = Math.hypot(plate.x - hand.x, plate.y - hand.y);
      if (d < bestPlateDist) {
        bestPlateDist = d;
        bestPlate = plate;
      }
    }

    if (bestPlate) {
      const prevOwner = bestPlate.heldBy !== 0 ? bestPlate.heldBy : bestPlate.lastTouchedBy;
      const wasPass =
        prevOwner !== 0 &&
        prevOwner !== hand.id &&
        bestPlate.layers.length > 0 &&
        (bestPlate.heldBy !== 0 || this.elapsed - bestPlate.lastTouchTime < 3.2);

      bestPlate.heldBy = hand.id;
      bestPlate.lastTouchedBy = hand.id;
      bestPlate.lastTouchTime = this.elapsed;
      audio.play('hitLight', 1.35);
      input.rumbleTick();

      if (wasPass && !bestPlate.handoffAwarded) {
        bestPlate.handoffAwarded = true;
        this.awardTeamwork(hand.x, hand.y);
      }
      return;
    }

    // 4. Cold Drink Soda Fountain (if unlocked; fresh grab press starts pouring matching flavor!)
    if (
      this.currentLevel.drinkMachineUnlocked &&
      isFreshPress &&
      pointInRect(hand.x, hand.y, DRINK_RECT.x - 16, DRINK_RECT.y - 16, DRINK_RECT.w + 32, DRINK_RECT.h + 32)
    ) {
      this.startDrinkPour(hand);
      return;
    }

    // 5. Fire Extinguisher (only active when fire hazard is unlocked!)
    if (
      this.isFireEnabled() &&
      this.extinguisher.heldBy === 0 &&
      this.extinguisher.ignoreGrabTimer <= 0 &&
      Math.hypot(this.extinguisher.x - hand.x, this.extinguisher.y - hand.y) < grabRadius + 12
    ) {
      this.extinguisher.heldBy = hand.id;
      audio.play('hitLight', 1.2);
      input.rumbleTick();
      return;
    }

    // 6. Ingredient Dispenser Bins (only unlocked bins dispense!)
    for (const bin of INGREDIENT_BINS) {
      if (!this.isBinUnlocked(bin.kind)) continue;
      const binCenterX = bin.x + bin.w * 0.5;
      const binCenterY = bin.y + bin.h * 0.5;
      const inBox = pointInRect(hand.x, hand.y, bin.x - 24, bin.y - 20, bin.w + 48, bin.h + 40);
      const inRadius = Math.hypot(hand.x - binCenterX, hand.y - binCenterY) < grabRadius + 20;
      if (inBox || inRadius) {
        if (this.items.length < 22) {
          const item: KitchenItem = {
            id: this.nextEntityId++,
            kind: bin.kind,
            x: hand.x,
            y: hand.y,
            z: 16,
            vx: 0,
            vy: 0,
            vz: 0,
            rotation: 0,
            vRot: 0,
            heldBy: hand.id,
            cookProgress: 0,
            burnProgress: 0,
            chopCount: 0,
            lastTouchedBy: hand.id,
            lastTouchTime: this.elapsed,
            handoffAwarded: false,
            ignoreGrabTimer: 0,
            squish: 1,
            liftLerp: 1,
            thrownBy: 0,
            trail: [],
          };
          this.items.push(item);
          audio.play('uiMove', 1.28);
          juice.spawnBurst(hand.x, hand.y, bin.accent, 6, 60, 180);
          input.rumbleTick();
        }
        return;
      }
    }
  }

  private getDrinkFlavorAtPosition(x: number): DrinkFlavor {
    const drinks = this.currentLevel.drinks;
    if (drinks.length <= 1) return drinks[0] ?? 'cola';
    const rel = Math.max(0, Math.min(0.999, (x - DRINK_RECT.x) / DRINK_RECT.w));
    const idx = Math.floor(rel * drinks.length);
    return drinks[idx] ?? drinks[0];
  }

  private startDrinkPour(hand: ChefHand): void {
    if (!this.currentLevel.drinkMachineUnlocked) return;
    const { audio, juice, input } = this.services;
    // Verify if previous ready cup is still sitting on the tray
    if (this.drinkMachine.readyItemId !== null) {
      const stillThere = this.items.some(
        (it) =>
          it.id === this.drinkMachine.readyItemId &&
          !it.delivering &&
          Math.hypot(it.x - DRINK_TRAY_POS.x, it.y - DRINK_TRAY_POS.y) < 60
      );
      if (!stillThere) {
        this.drinkMachine.readyItemId = null;
      } else {
        juice.spawnText('GRAB YOUR DRINK!', DRINK_TRAY_POS.x, DRINK_RECT.y - 16, PALETTE.p1, 26, 0.7);
        return;
      }
    }

    if (this.drinkMachine.filling) return;
    const flavor = this.getDrinkFlavorAtPosition(hand.x);
    const meta = DRINK_FLAVOR_META[flavor];
    this.drinkMachine.filling = true;
    this.drinkMachine.flavor = flavor;
    this.drinkMachine.progress = 0;
    audio.play('sizzle', 1.55);
    juice.spawnBurst(DRINK_TRAY_POS.x, DRINK_TRAY_POS.y - 16, meta.cupColor, 10, 50, 150);
    juice.spawnText(`POURING ${meta.label}...`, DRINK_TRAY_POS.x, DRINK_RECT.y - 16, meta.cupColor, 28, 0.8);
    input.rumbleTick();
  }

  private applySauceToPlate(bottle: SauceBottle, plate: Plate, hand: ChefHand): boolean {
    const { audio, juice, input } = this.services;
    if (plate.layers.length >= 11) {
      juice.spawnText('STACK FULL!', plate.x, plate.y - 72, PALETTE.amber, 26, 0.7);
      return false;
    }

    // Avoid accidental duplicate of the same spread on the same burger
    if (plate.layers.includes(bottle.layer)) {
      bottle.squirtAnim = 1;
      audio.play('slap', 1.6);
      juice.spawnBurst(plate.x, plate.y - plate.layers.length * 10, bottle.color, 6, 40, 130);
      juice.spawnText(`ALREADY HAS ${bottle.label}!`, plate.x, plate.y - 76, bottle.color, 24, 0.75);
      return false;
    }

    // Tuck neatly under top-bun if the burger is already capped!
    if (plate.layers[plate.layers.length - 1] === 'top-bun') {
      plate.layers.splice(plate.layers.length - 1, 0, bottle.layer);
    } else {
      plate.layers.push(bottle.layer);
    }

    plate.bounce = 1;
    plate.lastTouchedBy = hand.id;
    plate.lastTouchTime = this.elapsed;
    bottle.squirtAnim = 1;

    audio.playPlop(plate.layers.length);
    audio.play('coin', 1.35);
    juice.spawnBurst(plate.x, plate.y - plate.layers.length * 9, bottle.color, 14, 70, 220);
    juice.spawnText(`${bottle.label}!`, plate.x, plate.y - 80, bottle.color, 34, 0.85);
    input.rumbleTick();
    return true;
  }

  private awardTeamwork(x: number, y: number): void {
    this.score += 50;
    this.teamworkPasses += 1;
    this.services.audio.play('coin', 1.2);
    this.services.juice.spawnBurst(x, y, PALETTE.gold, 14, 90, 290);
    this.services.juice.spawnRing(x, y, PALETTE.gold, 95, 0.32, 5);
    this.services.juice.spawnText('TEAMWORK! +50', x, y - 48, PALETTE.gold, 38, 0.95);
  }

  private releaseHeldBy(hand: ChefHand, isThrow: boolean, dirX: number, dirY: number): void {
    const { audio, juice } = this.services;

    // Throw speed vector
    let tvx = hand.vx * 0.72;
    let tvy = hand.vy * 0.72;
    if (isThrow) {
      const hasAim = Math.hypot(dirX, dirY) > 0.15;
      const aimX = hasAim ? dirX : hand.id === 1 ? 1 : -1;
      const aimY = hasAim ? dirY : -0.05;
      const mag = Math.hypot(aimX, aimY) || 1;
      tvx = (aimX / mag) * 860 + hand.vx * 0.25;
      tvy = (aimY / mag) * 860 + hand.vy * 0.25;
      audio.play('dash', hand.id === 1 ? 1.15 : 0.98);
      juice.spawnSparks(hand.x, hand.y, hand.color, 8, Math.atan2(tvy, tvx), 0.8);
    }

    // Release Sauce Bottle (auto-squirts if released right over a Plate, then hops smoothly home!)
    const heldBottle = this.sauceBottles.find((b) => b.heldBy === hand.id);
    if (heldBottle) {
      let targetPlate: Plate | null = null;
      let bestDist = 118;
      for (const p of this.plates) {
        if (p.delivering) continue;
        const d = Math.hypot(heldBottle.x - p.x, heldBottle.y - p.y);
        if (d < bestDist) {
          bestDist = d;
          targetPlate = p;
        }
      }
      if (targetPlate) {
        this.applySauceToPlate(heldBottle, targetPlate, hand);
      }
      heldBottle.heldBy = 0;
      heldBottle.vx = 0;
      heldBottle.vy = 0;
      heldBottle.ignoreGrabTimer = 0.2;
      return;
    }

    // Release Extinguisher
    if (this.extinguisher.heldBy === hand.id) {
      this.extinguisher.heldBy = 0;
      this.extinguisher.vx = tvx * 0.5;
      this.extinguisher.vy = tvy * 0.5;
      this.extinguisher.ignoreGrabTimer = 0.22;
      return;
    }

    // Release Item (calm non-sliding placement + forgiving drop magnetism on release; crisp Alley-Oop toss on LB/RB!)
    const heldItem = this.items.find((it) => it.heldBy === hand.id);
    if (heldItem) {
      heldItem.heldBy = 0;
      heldItem.lastTouchedBy = hand.id;
      heldItem.lastTouchTime = this.elapsed;
      heldItem.vx = isThrow ? tvx : tvx * 0.08;
      heldItem.vy = isThrow ? tvy : tvy * 0.08;
      heldItem.vz = isThrow ? 340 : 28;
      heldItem.vRot = isThrow ? (hand.id === 1 ? 10 : -10) : 0;
      heldItem.ignoreGrabTimer = isThrow ? 0.2 : 0.08;
      if (isThrow) {
        heldItem.thrownBy = hand.id;
        heldItem.trail = [{ x: heldItem.x, y: heldItem.y }];
      } else {
        heldItem.thrownBy = 0;
        heldItem.trail = [];
        heldItem.squish = 0.9;

        // Forgiving Drop Magnetism onto nearby Plate for stackable items!
        const isStackable =
          heldItem.kind === 'bun' ||
          heldItem.kind === 'patty-cooked' ||
          heldItem.kind === 'patty-burnt' ||
          heldItem.kind === 'cheese' ||
          heldItem.kind === 'tomato-sliced' ||
          heldItem.kind === 'lettuce-shredded' ||
          heldItem.kind === 'lettuce-whole';
        if (isStackable) {
          let snapPlate: Plate | null = null;
          let bestDist = 135;
          for (const p of this.plates) {
            if (p.delivering || p.layers.length >= 11) continue;
            const d = Math.hypot(heldItem.x - p.x, heldItem.y - p.y);
            if (d < bestDist) {
              bestDist = d;
              snapPlate = p;
            }
          }
          if (snapPlate) {
            heldItem.x = snapPlate.x;
            heldItem.y = snapPlate.y;
            heldItem.vx = 0;
            heldItem.vy = 0;
            heldItem.z = 4;
            // Instantly auto-stack into burger layers!
            if (this.tryStackItemOnPlate(heldItem)) {
              const itemIdx = this.items.indexOf(heldItem);
              if (itemIdx >= 0) {
                this.items.splice(itemIdx, 1);
              }
              return;
            }
          }
        }

        // Forgiving Drop Magnetism onto Deep Fryer basket for raw fries!
        if (
          this.currentLevel.fryerUnlocked &&
          heldItem.kind === 'fries-raw' &&
          pointInRect(heldItem.x, heldItem.y, FRYER_RECT.x - 46, FRYER_RECT.y - 46, FRYER_RECT.w + 92, FRYER_RECT.h + 92)
        ) {
          heldItem.x = Math.max(FRYER_RECT.x + 62, Math.min(FRYER_RECT.x + FRYER_RECT.w - 62, heldItem.x));
          heldItem.y = Math.max(FRYER_RECT.y + 62, Math.min(FRYER_RECT.y + FRYER_RECT.h - 56, heldItem.y));
          heldItem.vx = 0;
          heldItem.vy = 0;
          heldItem.squish = 1;
          this.services.input.rumbleTick();
        }
        // Forgiving Drop Magnetism onto Chopping Board for whole veggies
        if (
          this.currentLevel.chopBoardUnlocked &&
          (heldItem.kind === 'tomato-whole' || heldItem.kind === 'lettuce-whole') &&
          pointInRect(heldItem.x, heldItem.y, CHOP_BOARD.x - 46, CHOP_BOARD.y - 46, CHOP_BOARD.w + 92, CHOP_BOARD.h + 92)
        ) {
          heldItem.x = CHOP_BOARD.x + CHOP_BOARD.w * 0.44;
          heldItem.y = CHOP_BOARD.y + CHOP_BOARD.h * 0.52;
          heldItem.vx = 0;
          heldItem.vy = 0;
          heldItem.squish = 1;
          this.services.input.rumbleTick();
        }
        // Forgiving Drop Magnetism onto Grill Pan for raw patties
        if (
          heldItem.kind === 'patty-raw' &&
          pointInRect(heldItem.x, heldItem.y, GRILL_RECT.x - 42, GRILL_RECT.y - 42, GRILL_RECT.w + 84, GRILL_RECT.h + 84)
        ) {
          heldItem.x = Math.max(GRILL_RECT.x + 56, Math.min(GRILL_RECT.x + GRILL_RECT.w - 56, heldItem.x));
          heldItem.y = Math.max(GRILL_RECT.y + 52, Math.min(GRILL_RECT.y + GRILL_RECT.h - 52, heldItem.y));
          heldItem.vx = 0;
          heldItem.vy = 0;
          heldItem.squish = 1;
          this.services.input.rumbleTick();
        }
        // Forgiving Drop Magnetism onto Serve Belt for Fries / Cold Drinks
        if (
          (heldItem.kind === 'fries-cooked' || getDrinkFlavorFromKind(heldItem.kind) !== null) &&
          pointInRect(heldItem.x, heldItem.y, BELT_RECT.x - 36, BELT_RECT.y - 36, BELT_RECT.w + 72, BELT_RECT.h + 72)
        ) {
          heldItem.x = Math.max(BELT_RECT.x + 48, Math.min(BELT_RECT.x + BELT_RECT.w - 56, heldItem.x));
          heldItem.y = BELT_RECT.y + BELT_RECT.h * 0.5;
          heldItem.vx = 0;
          heldItem.vy = 0;
          heldItem.squish = 1;
        }
      }
      return;
    }

    // Release Plate (sets down steadily + forgiving drop magnetism onto Serve Belt!)
    const heldPlate = this.plates.find((pl) => pl.heldBy === hand.id);
    if (heldPlate) {
      heldPlate.heldBy = 0;
      heldPlate.lastTouchedBy = hand.id;
      heldPlate.lastTouchTime = this.elapsed;
      heldPlate.vx = isThrow ? tvx * 0.65 : tvx * 0.08;
      heldPlate.vy = isThrow ? tvy * 0.65 : tvy * 0.08;
      heldPlate.ignoreGrabTimer = isThrow ? 0.22 : 0.08;
      heldPlate.bounce = 0.7;
      if (
        !isThrow &&
        heldPlate.layers.length > 0 &&
        pointInRect(heldPlate.x, heldPlate.y, BELT_RECT.x - 34, BELT_RECT.y - 34, BELT_RECT.w + 68, BELT_RECT.h + 68)
      ) {
        heldPlate.x = Math.max(BELT_RECT.x + 56, Math.min(BELT_RECT.x + BELT_RECT.w - 56, heldPlate.x));
        heldPlate.y = BELT_RECT.y + BELT_RECT.h * 0.5;
        heldPlate.vx = 0;
        heldPlate.vy = 0;
        heldPlate.bounce = 1;
      }
    }
  }

  private performHandAction(hand: ChefHand, dirX: number, dirY: number): void {
    const { audio, juice, input } = this.services;
    hand.slapFlash = 1;

    // 1. If holding Extinguisher, unleash mega foam blast!
    if (this.extinguisher.heldBy === hand.id) {
      this.sprayExtinguisherFoam(hand, 8);
      audio.playFoam();
      juice.addTrauma(0.14);
      input.rumble(0.4, 90);
      return;
    }

    // 2. If holding a Sauce Bottle -> SQUIRT onto nearest plate (keeps bottle in hand for multi-burgers!)
    const heldBottle = this.sauceBottles.find((b) => b.heldBy === hand.id);
    if (heldBottle) {
      let targetPlate: Plate | null = null;
      let bestDist = 136;
      for (const p of this.plates) {
        if (p.delivering) continue;
        const d = Math.hypot(heldBottle.x - p.x, heldBottle.y - p.y);
        if (d < bestDist) {
          bestDist = d;
          targetPlate = p;
        }
      }
      if (targetPlate) {
        this.applySauceToPlate(heldBottle, targetPlate, hand);
      } else {
        // Fun playful squirt puff if nowhere near a plate
        heldBottle.squirtAnim = 1;
        audio.play('slap', 1.65);
        juice.spawnBurst(heldBottle.x, heldBottle.y, heldBottle.color, 10, 60, 180);
        juice.spawnText('AIM OVER A PLATE!', heldBottle.x, heldBottle.y - 54, heldBottle.color, 24, 0.7);
      }
      return;
    }

    // 3. If holding an item or plate -> THROW IT!
    if (this.isHandHoldingAnything(hand.id)) {
      this.releaseHeldBy(hand, true, dirX, dirY);
      input.rumble(0.28, 70);
      return;
    }

    // 4. Slap the Sneaky Rat!
    if (
      this.rat.active &&
      !this.rat.slapped &&
      Math.hypot(this.rat.x - hand.x, this.rat.y - hand.y) < 128
    ) {
      this.slapRat(hand);
      return;
    }

    // 5. Ring the Shiny Serving Bell!
    if (Math.hypot(hand.x - BELL_POS.x, hand.y - BELL_POS.y) < 96) {
      this.ringServingBell();
      return;
    }

    // 6. Pour Cold Drink at Soda Fountain! (if unlocked)
    if (
      this.currentLevel.drinkMachineUnlocked &&
      pointInRect(hand.x, hand.y, DRINK_RECT.x - 24, DRINK_RECT.y - 24, DRINK_RECT.w + 48, DRINK_RECT.h + 48)
    ) {
      this.startDrinkPour(hand);
      return;
    }

    // 7. Chop on Chopping Board (1 crisp tap slices tomatoes instantly!)
    if (
      this.currentLevel.chopBoardUnlocked &&
      pointInRect(
        hand.x,
        hand.y,
        CHOP_BOARD.x - 30,
        CHOP_BOARD.y - 30,
        CHOP_BOARD.w + 60,
        CHOP_BOARD.h + 60
      )
    ) {
      const choppable = this.items.find(
        (it) =>
          it.heldBy === 0 &&
          !it.delivering &&
          (it.kind === 'tomato-whole' || it.kind === 'lettuce-whole') &&
          pointInRect(
            it.x,
            it.y,
            CHOP_BOARD.x - 28,
            CHOP_BOARD.y - 28,
            CHOP_BOARD.w + 56,
            CHOP_BOARD.h + 56
          )
      );
      if (choppable) {
        this.knifeChopAnim = 1;
        choppable.chopCount += 1;
        choppable.squish = 1;
        const splashColor = choppable.kind === 'tomato-whole' ? '#FF4D6D' : '#52B788';
        choppable.kind = choppable.kind === 'tomato-whole' ? 'tomato-sliced' : 'lettuce-shredded';
        choppable.lastTouchedBy = hand.id;
        choppable.lastTouchTime = this.elapsed;
        audio.playChop(3);
        // Juicy red/green splash droplets!
        juice.spawnBurst(choppable.x, choppable.y, splashColor, 22, 120, 340);
        juice.spawnBurst(choppable.x, choppable.y, '#FFFFFF', 6, 60, 160);
        juice.addTrauma(0.08);
        juice.spawnText('SLICED!', choppable.x, choppable.y - 44, splashColor, 36, 0.8);
        input.rumbleTick();
        return;
      }
    }

    // 8. Flip Patties on Grill Pan!
    if (
      pointInRect(
        hand.x,
        hand.y,
        GRILL_RECT.x - 30,
        GRILL_RECT.y - 30,
        GRILL_RECT.w + 60,
        GRILL_RECT.h + 60
      )
    ) {
      const grillPatty = this.items.find(
        (it) =>
          it.heldBy === 0 &&
          (it.kind === 'patty-raw' || it.kind === 'patty-cooked') &&
          Math.hypot(it.x - hand.x, it.y - hand.y) < 120 &&
          pointInRect(it.x, it.y, GRILL_RECT.x, GRILL_RECT.y, GRILL_RECT.w, GRILL_RECT.h)
      );
      if (grillPatty) {
        grillPatty.vz = 420;
        grillPatty.vRot = 16;
        grillPatty.squish = 1;
        if (grillPatty.kind === 'patty-raw') {
          grillPatty.cookProgress = Math.min(0.98, grillPatty.cookProgress + 0.25);
        } else {
          grillPatty.burnProgress = Math.max(0, grillPatty.burnProgress - 0.35);
        }
        this.score += 15;
        audio.play('sizzle', 1.25);
        audio.play('dash', 1.35);
        juice.spawnSparks(grillPatty.x, grillPatty.y, PALETTE.gold, 10);
        juice.spawnText('NICE FLIP! +15', grillPatty.x, grillPatty.y - 48, PALETTE.gold, 34, 0.75);
        input.rumbleTick();
        return;
      }
    }

    // 9. Hand-to-Hand Slap if near partner's hand! (Only on lively rush levels)
    const otherHand = hand.id === 1 ? this.rightHand : this.leftHand;
    if (this.isSlapEnabled() && Math.hypot(otherHand.x - hand.x, otherHand.y - hand.y) < 125 && this.slapCooldown <= 0) {
      this.triggerHandSlap(hand, otherHand);
      return;
    }

    // Empty air swipe
    audio.play('dash', 1.45);
    juice.spawnRing(hand.x, hand.y, hand.color, 64, 0.2, 4);
  }

  private checkHandSlapCollision(dt: number): void {
    if (this.highFiveActive) return;
    const dx = this.rightHand.x - this.leftHand.x;
    const dy = this.rightHand.y - this.leftHand.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 94 && dist > 0.01) {
      const rvx = this.rightHand.vx - this.leftHand.vx;
      const rvy = this.rightHand.vy - this.leftHand.vy;
      const relSpeed = Math.hypot(rvx, rvy);
      if (this.isSlapEnabled() && this.slapCooldown <= 0 && relSpeed > 860) {
        // High-speed slam -> full comedic SLAP!
        this.triggerHandSlap(this.leftHand, this.rightHand);
      } else {
        // Gentle brush -> smooth playful nudge apart with target displacement!
        const nx = dx / dist;
        const ny = dy / dist;
        const push = (94 - dist) * 0.55;
        this.leftHand.x -= nx * push;
        this.leftHand.y -= ny * push;
        this.leftHand.targetX -= nx * push * 0.75;
        this.leftHand.targetY -= ny * push * 0.75;
        this.rightHand.x += nx * push;
        this.rightHand.y += ny * push;
        this.rightHand.targetX += nx * push * 0.75;
        this.rightHand.targetY += ny * push * 0.75;
      }
    }
  }

  private triggerHandSlap(h1: ChefHand, h2: ChefHand): void {
    const { audio, juice, input } = this.services;
    this.slapCooldown = 0.75;
    this.handSlaps += 1;
    this.setChefMood('dizzy', 1.8);
    this.hatVel -= 420;

    const midX = (h1.x + h2.x) * 0.5;
    const midY = (h1.y + h2.y) * 0.5;
    const ang = Math.atan2(h2.y - h1.y, h2.x - h1.x) || 0;

    // Cartoon recoil bounce + dizzy wobble!
    h1.vx = -Math.cos(ang) * 900;
    h1.vy = -Math.sin(ang) * 900;
    h2.vx = Math.cos(ang) * 900;
    h2.vy = Math.sin(ang) * 900;
    h1.slapFlash = 1;
    h2.slapFlash = 1;
    h1.dizzyTimer = 1.4;
    h2.dizzyTimer = 1.4;

    // Comic jagged impact starburst!
    this.slapBursts.push({
      x: midX,
      y: midY,
      life: 0.42,
      maxLife: 0.42,
      rotation: Math.random() * Math.PI * 2,
      scale: 1,
    });

    // Knock whatever was held flying across the kitchen!
    for (const item of this.items) {
      if (item.heldBy === 1 || item.heldBy === 2) {
        item.heldBy = 0;
        const flyAng = Math.random() * Math.PI * 2;
        item.vx = Math.cos(flyAng) * (540 + Math.random() * 260);
        item.vy = Math.sin(flyAng) * (420 + Math.random() * 200);
        item.vz = 420;
        item.vRot = (Math.random() - 0.5) * 20;
        item.ignoreGrabTimer = 0.35;
        item.thrownBy = 0;
        item.trail = [];
      }
    }
    for (const bottle of this.sauceBottles) {
      if (bottle.heldBy !== 0) {
        bottle.heldBy = 0;
        bottle.ignoreGrabTimer = 0.35;
      }
    }
    for (const plate of this.plates) {
      if (plate.heldBy === 1 || plate.heldBy === 2) {
        plate.heldBy = 0;
        plate.vx = (Math.random() - 0.5) * 650;
        plate.vy = (Math.random() - 0.5) * 450;
        plate.ignoreGrabTimer = 0.35;
      }
    }
    if (this.extinguisher.heldBy !== 0) {
      this.extinguisher.heldBy = 0;
      this.extinguisher.vx = 400;
      this.extinguisher.vy = -200;
      this.extinguisher.ignoreGrabTimer = 0.35;
    }

    audio.play('slap', 0.85);
    audio.play('hitHeavy', 1.15);
    juice.hitStop(0.045); // Crisp 45ms AAA comic hit-stop freeze!
    juice.addTrauma(0.5);
    juice.spawnRing(midX, midY, PALETTE.gold, 150, 0.34, 8);
    juice.spawnSparks(midX, midY, PALETTE.gold, 20);
    const quips = ['SLAP!', 'OWW!', 'WATCH IT!', 'MY HAND!'];
    juice.spawnText(quips[this.handSlaps % quips.length], midX, midY - 46, PALETTE.gold, 52, 0.95);
    input.rumbleHeavy(0.9);
  }

  private slapRat(hand: ChefHand): void {
    const { audio, juice, input } = this.services;
    this.rat.slapped = true;
    this.rat.vx = (this.rat.x < LOGICAL_WIDTH * 0.5 ? -1 : 1) * 980;
    this.rat.vy = -780;
    this.rat.slapSpin = 18;
    if (this.rat.stolenItemId !== null) {
      const stolen = this.items.find((it) => it.id === this.rat.stolenItemId);
      if (stolen) {
        stolen.vz = 260;
        stolen.vx = (Math.random() - 0.5) * 180;
        stolen.vy = (Math.random() - 0.5) * 140;
      }
      this.rat.stolenItemId = null;
    }

    this.score += 75;
    this.ratsSlapped += 1;
    this.hatVel -= 220;
    this.slapBursts.push({
      x: this.rat.x,
      y: this.rat.y,
      life: 0.38,
      maxLife: 0.38,
      rotation: Math.random() * Math.PI * 2,
      scale: 0.85,
    });
    audio.playBonk();
    audio.play('coin', 1.25);
    juice.hitStop(0.035);
    juice.addTrauma(0.28);
    juice.spawnSparks(this.rat.x, this.rat.y, PALETTE.gold, 16);
    juice.spawnText('BONK! RAT GONE! +75', this.rat.x, this.rat.y - 46, PALETTE.emerald, 40, 1.0);
    input.rumbleHeavy(0.85);
    void hand;
  }

  private updateSauceBottles(dt: number): void {
    for (const b of this.sauceBottles) {
      b.ignoreGrabTimer = Math.max(0, b.ignoreGrabTimer - dt);
      b.squirtAnim = Math.max(0, b.squirtAnim - dt * 5.5);

      if (b.heldBy === 1) {
        b.x = this.leftHand.x;
        b.y = this.leftHand.y;
        b.vx = this.leftHand.vx;
        b.vy = this.leftHand.vy;
      } else if (b.heldBy === 2) {
        b.x = this.rightHand.x;
        b.y = this.rightHand.y;
        b.vx = this.rightHand.vx;
        b.vy = this.rightHand.vy;
      } else {
        // Glide smoothly back to home slot in Sauce Caddy so bottles are always tidy & reachable!
        const follow = 1 - Math.exp(-9 * dt);
        b.x += (b.homeX - b.x) * follow;
        b.y += (b.homeY - b.y) * follow;
        b.vx = 0;
        b.vy = 0;
      }
    }
  }

  private updateDrinkMachine(dt: number): void {
    const { audio, juice } = this.services;
    if (!this.drinkMachine.filling) return;

    const meta = DRINK_FLAVOR_META[this.drinkMachine.flavor];
    this.drinkMachine.progress += dt / 1.85; // Crisp fizzy pour!
    if (Math.random() < 0.38) {
      juice.spawnBurst(
        DRINK_TRAY_POS.x + (Math.random() - 0.5) * 18,
        DRINK_TRAY_POS.y - 12,
        meta.cupColor,
        1,
        25,
        75
      );
    }

    if (this.drinkMachine.progress >= 1) {
      this.drinkMachine.filling = false;
      this.drinkMachine.progress = 0;

      const cup: KitchenItem = {
        id: this.nextEntityId++,
        kind: drinkKindFromFlavor(this.drinkMachine.flavor),
        x: DRINK_TRAY_POS.x,
        y: DRINK_TRAY_POS.y,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotation: 0,
        vRot: 0,
        heldBy: 0,
        cookProgress: 1,
        burnProgress: 0,
        chopCount: 0,
        lastTouchedBy: 2,
        lastTouchTime: this.elapsed,
        handoffAwarded: false,
        ignoreGrabTimer: 0,
        squish: 1,
        liftLerp: 0,
        thrownBy: 0,
        trail: [],
      };
      this.items.push(cup);
      this.drinkMachine.readyItemId = cup.id;

      audio.play('coin', 1.45);
      juice.spawnSparks(DRINK_TRAY_POS.x, DRINK_TRAY_POS.y - 18, meta.cupColor, 12);
      juice.spawnText(`${meta.label} READY!`, DRINK_TRAY_POS.x, DRINK_RECT.y - 14, meta.cupColor, 32, 0.9);
    }
  }

  private updateItems(dt: number): void {
    const { audio, juice } = this.services;
    let sizzlingCount = 0;
    let maxBurnDanger = 0;
    let anyImminentBurn = false;

    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.ignoreGrabTimer = Math.max(0, it.ignoreGrabTimer - dt);
      it.squish = Math.max(0, it.squish - dt * 5);
      if (it.hintCooldown && it.hintCooldown > 0) {
        it.hintCooldown = Math.max(0, it.hintCooldown - dt);
      }

      // Smooth 3D grab elevation lerp (0 on counter -> 1 lifted by hand)
      const targetLift = it.heldBy !== 0 ? 1 : 0;
      it.liftLerp += (targetLift - it.liftLerp) * Math.min(1, dt * 16);

      // Riding down Serving Conveyor Belt (Cooked Fries & Cold Drinks!)
      if (it.delivering) {
        it.x += 460 * dt;
        it.z = 0;
        it.trail = [];
        if (it.x > BELT_RECT.x + BELT_RECT.w + 64) {
          const drinkFlavor = getDrinkFlavorFromKind(it.kind);
          this.evaluateServedSide(drinkFlavor ?? 'fries');
          this.items.splice(i, 1);
        }
        continue;
      }

      if (it.heldBy === 1) {
        it.x = this.leftHand.x;
        it.y = this.leftHand.y;
        it.z = 16;
        it.vx = this.leftHand.vx;
        it.vy = this.leftHand.vy;
        continue;
      }
      if (it.heldBy === 2) {
        it.x = this.rightHand.x;
        it.y = this.rightHand.y;
        it.z = 16;
        it.vx = this.rightHand.vx;
        it.vy = this.rightHand.vy;
        continue;
      }

      // Free physics motion + vertical hop arc
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.rotation += it.vRot * dt;

      // Record dotted motion trail while flying through the air from a throw!
      if (it.thrownBy !== 0 && it.z > 2) {
        const last = it.trail[it.trail.length - 1];
        if (!last || Math.hypot(it.x - last.x, it.y - last.y) > 16) {
          it.trail.push({ x: it.x, y: it.y - it.z * 0.85 });
          if (it.trail.length > 10) it.trail.shift();
        }
      }

      if (it.z > 0 || it.vz !== 0) {
        it.vz -= 1280 * dt;
        it.z += it.vz * dt;
        if (it.z <= 0) {
          it.z = 0;
          if (Math.abs(it.vz) > 150) {
            it.vz = -it.vz * 0.36;
            it.squish = 0.8;
            audio.play('hitLight', 1.4);
          } else {
            it.vz = 0;
            it.thrownBy = 0;
            it.trail = [];
          }
        }
      } else if (it.thrownBy !== 0) {
        it.thrownBy = 0;
        it.trail = [];
      }

      // Friction (high counter grip so placed ingredients stay put!)
      const inOil = this.isInOliveOil(it.x, it.y) && it.z < 4;
      const friction = inOil ? 0.992 : it.z > 2 ? 0.98 : 0.76;
      const dragStep = Math.pow(friction, dt * 60);
      it.vx *= dragStep;
      it.vy *= dragStep;
      it.vRot *= Math.pow(0.86, dt * 60);

      // Trash Bin check
      if (Math.hypot(it.x - TRASH_POS.x, it.y - TRASH_POS.y) < TRASH_POS.r + 14) {
        if (this.drinkMachine.readyItemId === it.id) {
          this.drinkMachine.readyItemId = null;
        }
        audio.play('hitLight', 0.78);
        juice.spawnSmoke(TRASH_POS.x, TRASH_POS.y, 'rgba(180, 190, 210, 0.5)', 5);
        this.items.splice(i, 1);
        continue;
      }

      // Serve Cooked Fries or Cold Drinks when dropped onto Delivery Conveyor Belt!
      if (
        (it.kind === 'fries-cooked' || getDrinkFlavorFromKind(it.kind) !== null) &&
        it.z < 28 &&
        pointInRect(it.x, it.y, BELT_RECT.x - 18, BELT_RECT.y - 18, BELT_RECT.w + 36, BELT_RECT.h + 36)
      ) {
        if (this.drinkMachine.readyItemId === it.id) {
          this.drinkMachine.readyItemId = null;
        }
        it.delivering = true;
        it.vx = 0;
        it.vy = 0;
        it.z = 0;
        it.y = BELT_RECT.y + BELT_RECT.h * 0.5;
        this.bellBounce = 1;
        audio.play('ding', 1.1);
        continue;
      }

      // Soft bouncy boundaries for gentle slides; only count Floor Drop if flung hard completely off counter!
      const speed = Math.hypot(it.vx, it.vy);
      if (speed < 580 && it.z < 18) {
        if (it.x < COUNTER_RECT.x + 28) {
          it.x = COUNTER_RECT.x + 28;
          it.vx = Math.abs(it.vx) * 0.55;
        }
        if (it.x > COUNTER_RECT.x + COUNTER_RECT.w - 28) {
          it.x = COUNTER_RECT.x + COUNTER_RECT.w - 28;
          it.vx = -Math.abs(it.vx) * 0.55;
        }
        if (it.y < COUNTER_RECT.y + 28) {
          it.y = COUNTER_RECT.y + 28;
          it.vy = Math.abs(it.vy) * 0.55;
        }
        if (it.y > COUNTER_RECT.y + COUNTER_RECT.h - 28) {
          it.y = COUNTER_RECT.y + COUNTER_RECT.h - 28;
          it.vy = -Math.abs(it.vy) * 0.55;
        }
      }

      // Check Floor Drop (flew completely off counter!)
      if (
        it.x < COUNTER_RECT.x - 24 ||
        it.x > COUNTER_RECT.x + COUNTER_RECT.w + 24 ||
        it.y < COUNTER_RECT.y - 24 ||
        it.y > COUNTER_RECT.y + COUNTER_RECT.h + 36
      ) {
        if (this.drinkMachine.readyItemId === it.id) {
          this.drinkMachine.readyItemId = null;
        }
        this.floorDrops += 1;
        audio.play('buzz', 1.3);
        juice.spawnText('FLOOR DROP!', Math.max(140, Math.min(1780, it.x)), Math.max(220, Math.min(860, it.y)), PALETTE.p2, 30, 0.8);
        this.items.splice(i, 1);
        continue;
      }

      // Bounce off inner counter edges gently if sliding in oil
      if (inOil) {
        if (it.x < COUNTER_RECT.x + 28) it.vx = Math.abs(it.vx) * 0.9;
        if (it.x > COUNTER_RECT.x + COUNTER_RECT.w - 28) it.vx = -Math.abs(it.vx) * 0.9;
        if (it.y < COUNTER_RECT.y + 28) it.vy = Math.abs(it.vy) * 0.9;
        if (it.y > COUNTER_RECT.y + COUNTER_RECT.h - 28) it.vy = -Math.abs(it.vy) * 0.9;
      }

      // Auto-stack onto any nearby Plate!
      if (it.z < 26 && this.tryStackItemOnPlate(it)) {
        this.items.splice(i, 1);
        continue;
      }

      // Deep Fryer logic for Raw Fries -> Crispy Golden Fries!
      const inFryer =
        this.currentLevel.fryerUnlocked &&
        it.z < 12 &&
        pointInRect(it.x, it.y, FRYER_RECT.x + 12, FRYER_RECT.y + 12, FRYER_RECT.w - 24, FRYER_RECT.h - 24);

      if (inFryer && it.kind === 'fries-raw') {
        sizzlingCount += 1;
        it.cookProgress += dt * (1 / 3.8);
        if (Math.random() < 0.34) {
          juice.spawnBurst(it.x + (Math.random() - 0.5) * 32, it.y + (Math.random() - 0.5) * 18, '#FDE047', 1, 20, 65);
        }
        if (it.cookProgress >= 1) {
          it.kind = 'fries-cooked';
          it.cookProgress = 1;
          it.squish = 1;
          audio.play('coin', 1.38);
          juice.spawnSparks(it.x, it.y, PALETTE.gold, 12);
          juice.spawnText('CRISPY FRIES!', it.x, it.y - 44, PALETTE.gold, 34, 0.9);
        }
      }

      // Grilling logic on Sizzling Grill Pan
      const onGrill =
        it.z < 10 &&
        pointInRect(it.x, it.y, GRILL_RECT.x + 14, GRILL_RECT.y + 14, GRILL_RECT.w - 28, GRILL_RECT.h - 28);

      if (onGrill && (it.kind === 'patty-raw' || it.kind === 'patty-cooked')) {
        sizzlingCount += 1;
        if (it.kind === 'patty-raw') {
          it.cookProgress += dt * (1 / 4.4) * (1 + this.fireLevel * 0.45);
          // Popping orange grease sparks while searing!
          if (Math.random() < 0.22) {
            juice.spawnEmbers(it.x + (Math.random() - 0.5) * 36, it.y + (Math.random() - 0.5) * 20, '#FF9F43', 1);
          }
          if (Math.random() < 0.24) {
            juice.spawnSmoke(it.x, it.y - 10, 'rgba(255, 245, 225, 0.35)', 1);
          }
          if (it.cookProgress >= 1) {
            it.kind = 'patty-cooked';
            it.cookProgress = 1;
            it.squish = 1;
            audio.play('coin', 1.3);
            juice.spawnSparks(it.x, it.y, PALETTE.gold, 10);
            juice.spawnText('COOKED!', it.x, it.y - 44, PALETTE.emerald, 34, 0.85);
          }
        } else if (it.kind === 'patty-cooked' && this.isBurnEnabled()) {
          it.burnProgress += dt * (1 / this.currentLevel.burnSeconds) * (1 + this.fireLevel * 0.45);
          maxBurnDanger = Math.max(maxBurnDanger, it.burnProgress);
          const secsLeft = (1 - it.burnProgress) * this.currentLevel.burnSeconds;
          if (secsLeft <= 2.5) {
            anyImminentBurn = true;
          }
          if (it.burnProgress > 0.55 && Math.random() < 0.32) {
            juice.spawnSmoke(it.x, it.y - 14, 'rgba(65, 65, 78, 0.58)', 1);
          }
          if (Math.random() < 0.16) {
            juice.spawnEmbers(it.x + (Math.random() - 0.5) * 32, it.y, '#FF6B35', 1);
          }
          if (it.burnProgress >= 1) {
            it.kind = 'patty-burnt';
            this.syncStreak = 0;
            this.feverActive = false;
            if (this.isFireEnabled()) {
              this.igniteGrillFire(it.x, it.y);
            } else {
              audio.play('buzz', 0.9);
              juice.spawnSmoke(it.x, it.y, 'rgba(40,40,50,0.65)', 8);
              juice.spawnText('OVERCOOKED!', it.x, it.y - 44, PALETTE.p2, 32, 0.9);
            }
          }
        }
      }
    }

    // Continuous reactive Grill Sizzle audio & dynamic orange glow intensity!
    const targetGlow = Math.min(1, sizzlingCount * 0.42 + (this.fireLevel > 0 ? 0.65 : 0));
    this.grillHeatGlow += (targetGlow - this.grillHeatGlow) * Math.min(1, dt * 6);
    audio.updateGrillSizzle(Math.min(1, sizzlingCount * 0.48), maxBurnDanger);

    // Burn Warning Telegraph beep when any patty is <= 2.5s from burning!
    this.burnWarningActive = anyImminentBurn;
    if (anyImminentBurn) {
      this.burnBeepTimer -= dt;
      if (this.burnBeepTimer <= 0) {
        this.burnBeepTimer = Math.max(0.24, 0.52 - maxBurnDanger * 0.25);
        audio.playBurnBeep(maxBurnDanger);
      }
    } else {
      this.burnBeepTimer = 0;
    }
  }

  private tryStackItemOnPlate(item: KitchenItem): boolean {
    const stackable: IngredientKind[] = [
      'bun',
      'patty-cooked',
      'patty-burnt',
      'cheese',
      'tomato-sliced',
      'lettuce-shredded',
      'lettuce-whole',
    ];

    // Check if unchopped tomato was dropped on a plate
    if (item.kind === 'tomato-whole') {
      for (const plate of this.plates) {
        if (plate.delivering) continue;
        if (Math.hypot(item.x - plate.x, item.y - plate.y) <= 92) {
          if (this.career.cozyAssist) {
            item.kind = 'tomato-sliced';
            break;
          } else if (!item.hintCooldown || item.hintCooldown <= 0) {
            item.hintCooldown = 1.6;
            this.services.audio.play('uiMove', 0.85);
            this.services.juice.spawnText('CHOP TOMATO ON BOARD!', plate.x, plate.y - 76, '#FF4D6D', 26, 0.9);
            return false;
          } else {
            return false;
          }
        }
      }
    }

    if (!stackable.includes(item.kind)) return false;

    for (const plate of this.plates) {
      if (plate.delivering) continue;
      const dist = Math.hypot(item.x - plate.x, item.y - plate.y);
      if (dist > 130) continue;

      // Support rich burgers with multiple patties, veggies & spreads (up to 11 layers!)
      if (plate.layers.length >= 11) continue;

      const hasBottomBun = plate.layers[0] === 'bottom-bun';
      const hasTopBun = plate.layers[plate.layers.length - 1] === 'top-bun';

      let layer: StackLayer | null = null;
      let insertMode: 'bottom' | 'under-top' | 'top' = 'top';

      if (item.kind === 'bun') {
        if (!hasBottomBun) {
          layer = 'bottom-bun';
          insertMode = 'bottom';
        } else if (!hasTopBun) {
          layer = 'top-bun';
          insertMode = 'top';
        } else {
          // Already has both buns!
          continue;
        }
      } else {
        // Auto-convert lettuce-whole -> lettuce-shredded so lettuce NEVER misbehaves!
        layer = (item.kind === 'lettuce-whole' ? 'lettuce-shredded' : item.kind) as StackLayer;
        // If burger already has top-bun, smartly tuck the new filling right underneath top-bun!
        insertMode = hasTopBun ? 'under-top' : 'top';
      }

      if (layer) {
        if (insertMode === 'bottom') {
          plate.layers.unshift(layer);
        } else if (insertMode === 'under-top') {
          plate.layers.splice(plate.layers.length - 1, 0, layer);
        } else {
          plate.layers.push(layer);
        }
        plate.bounce = 1;
        plate.lastTouchedBy = item.lastTouchedBy;
        plate.lastTouchTime = this.elapsed;

        const wasSwish = Math.hypot(item.vx, item.vy) > 320;
        this.services.audio.playPlop(plate.layers.length);
        this.services.input.rumbleTick();
        if (wasSwish) {
          this.services.audio.play('coin', 1.35);
        }
        this.services.juice.spawnBurst(plate.x, plate.y - plate.layers.length * 9, PALETTE.gold, 8, 60, 190);
        if (wasSwish) {
          this.score += 30;
          this.services.juice.spawnText('SWISH! +$30', plate.x, plate.y - 78, PALETTE.p1, 34, 0.85);
        } else if (layer === 'top-bun') {
          this.services.juice.spawnText('READY TO SERVE!', plate.x, plate.y - 78, PALETTE.emerald, 32, 0.85);
        }
        return true;
      }
    }

    return false;
  }

  private updatePlates(dt: number): void {
    const { audio, juice } = this.services;

    for (let i = this.plates.length - 1; i >= 0; i--) {
      const p = this.plates[i];
      p.ignoreGrabTimer = Math.max(0, p.ignoreGrabTimer - dt);
      p.bounce = Math.max(0, p.bounce - dt * 5.5);
      p.liftLerp += ((p.heldBy !== 0 ? 1 : 0) - p.liftLerp) * Math.min(1, dt * 16);

      if (p.delivering) {
        p.x += 460 * dt;
        if (p.x > BELT_RECT.x + BELT_RECT.w + 70) {
          this.evaluateServedPlate(p);
          this.plates.splice(i, 1);
        }
        continue;
      }

      if (p.heldBy === 1) {
        p.x = this.leftHand.x;
        p.y = this.leftHand.y;
        p.vx = this.leftHand.vx;
        p.vy = this.leftHand.vy;
        continue;
      }
      if (p.heldBy === 2) {
        p.x = this.rightHand.x;
        p.y = this.rightHand.y;
        p.vx = this.rightHand.vx;
        p.vy = this.rightHand.vy;
        continue;
      }

      // Free slide physics
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const inOil = this.isInOliveOil(p.x, p.y);
      const drag = Math.pow(inOil ? 0.992 : 0.85, dt * 60);
      p.vx *= drag;
      p.vy *= drag;

      // Safety clamp & NaN guard so plates never soft-lock off-screen
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        p.x = PLATE_SLOTS[p.slotIndex].x;
        p.y = PLATE_SLOTS[p.slotIndex].y;
        p.vx = 0;
        p.vy = 0;
      }
      p.x = Math.max(COUNTER_RECT.x + 64, Math.min(COUNTER_RECT.x + COUNTER_RECT.w - 64, p.x));
      p.y = Math.max(COUNTER_RECT.y + 64, Math.min(COUNTER_RECT.y + COUNTER_RECT.h - 64, p.y));

      // Dropped on Trash Bin -> clear ruined burger cleanly!
      if (p.layers.length > 0 && Math.hypot(p.x - TRASH_POS.x, p.y - TRASH_POS.y) < TRASH_POS.r + 22) {
        p.layers.length = 0;
        p.x = PLATE_SLOTS[p.slotIndex].x;
        p.y = PLATE_SLOTS[p.slotIndex].y;
        p.vx = 0;
        p.vy = 0;
        audio.play('hitLight', 0.72);
        juice.spawnSmoke(TRASH_POS.x, TRASH_POS.y, 'rgba(180,190,210,0.55)', 6);
        juice.spawnText('SCRAPPED!', TRASH_POS.x, TRASH_POS.y - 64, PALETTE.textMuted, 28, 0.7);
        continue;
      }

      // Dropped on Delivery Conveyor Belt -> Serve!
      if (
        p.layers.length > 0 &&
        pointInRect(p.x, p.y, BELT_RECT.x - 20, BELT_RECT.y - 20, BELT_RECT.w + 40, BELT_RECT.h + 40)
      ) {
        p.delivering = true;
        p.y = BELT_RECT.y + BELT_RECT.h * 0.5;
        this.bellBounce = 1;
        audio.play('ding', 1.05);
      }
    }
  }

  private ringServingBell(): void {
    const { audio, juice } = this.services;
    this.bellBounce = 1;
    audio.play('ding', 1.0);
    juice.spawnRing(BELL_POS.x, BELL_POS.y, PALETTE.gold, 115, 0.34, 6);

    // 1. Auto-send a completed burger plate first!
    let candidatePlate: Plate | null = null;
    for (const p of this.plates) {
      if (p.delivering || p.layers.length === 0) continue;
      if (p.layers[p.layers.length - 1] === 'top-bun' || p.x > 1050) {
        candidatePlate = p;
        break;
      }
    }
    if (candidatePlate) {
      candidatePlate.heldBy = 0;
      candidatePlate.delivering = true;
      candidatePlate.x = Math.max(candidatePlate.x, BELT_RECT.x + 56);
      candidatePlate.y = BELT_RECT.y + BELT_RECT.h * 0.5;
      return;
    }

    // 2. Otherwise auto-send ready Cooked Fries or any Cold Drink!
    const readySide = this.items.find(
      (it) =>
        !it.delivering &&
        it.heldBy === 0 &&
        (it.kind === 'fries-cooked' || getDrinkFlavorFromKind(it.kind) !== null)
    );
    if (readySide) {
      if (this.drinkMachine.readyItemId === readySide.id) {
        this.drinkMachine.readyItemId = null;
      }
      readySide.delivering = true;
      readySide.vx = 0;
      readySide.vy = 0;
      readySide.x = BELT_RECT.x + 56;
      readySide.y = BELT_RECT.y + BELT_RECT.h * 0.5;
      return;
    }

    juice.spawnText('MAKE AN ORDER FIRST!', BELL_POS.x - 120, BELL_POS.y - 68, PALETTE.amber, 26, 0.85);
  }

  private completeTicketEntry(ticketIdx: number, itemLabel: string): void {
    const { audio, juice, input } = this.services;
    const ticket = this.tickets[ticketIdx];
    const doneCount = ticket.entries.filter((e) => e.completed).length;
    const totalCount = ticket.entries.length;
    this.dishesServed += 1;

    if (doneCount < totalCount) {
      // Partial combo check-off!
      this.score += 50;
      audio.play('coin', 1.32);
      juice.spawnBurst(1580, 300, PALETTE.emerald, 18, 90, 260);
      juice.spawnRing(1580, 300, PALETTE.emerald, 130, 0.34, 6);
      juice.spawnText(`${itemLabel} ✓  (${doneCount}/${totalCount}) +$50`, 1480, 290, PALETTE.emerald, 36, 1.05);
      input.rumbleDouble(0.28);
      this.setChefMood('star', 1.0);
      return;
    }

    // Entire Order Ticket Complete! Rip the ticket upward in a burst of golden confetti!
    const slotCount = Math.max(1, this.tickets.length) <= 2 ? 2 : 3;
    const ticketGap = slotCount === 2 ? 20 : 14;
    const ticketW = Math.floor((1432 - 24 - ticketGap * (slotCount - 1)) / slotCount);
    const ripX = 24 + ticketIdx * (ticketW + ticketGap);
    this.rippedTickets.push({
      x: ripX,
      y: 12,
      w: ticketW,
      vy: -560,
      rot: (Math.random() - 0.5) * 0.14,
      vRot: (Math.random() - 0.5) * 1.4,
      alpha: 1,
      name: ticket.name,
      vip: ticket.vip,
    });
    juice.spawnConfetti(ripX + ticketW * 0.5, 92, 22);

    this.tickets.splice(ticketIdx, 1);
    this.syncStreak += 1;
    this.highestFever = Math.max(this.highestFever, this.syncStreak);
    this.ordersCompletedCount += 1;

    // CHEF'S KISS FEVER MODE! 3+ orders in a row without burning/failing = 2x tips!
    const justIgnitedFever = !this.feverActive && this.syncStreak >= 3;
    if (this.syncStreak >= 3) {
      this.feverActive = true;
      this.feverFlash = 1;
    }

    // Celebratory Jazz-Hands / Thumbs-Up + bouncing Chef Toque Hat!
    this.leftHand.celebrateTimer = 1.05;
    this.rightHand.celebrateTimer = 1.05;
    this.hatVel -= 320;

    const streakBonus = Math.min(120, (this.syncStreak - 1) * 25);
    const speedBonus = Math.round((ticket.timeLeft / ticket.maxTime) * 80);
    const finalRushMult = this.currentLevel.kind === 'rush' && this.timeRemaining <= 30 ? 2 : 1;
    const feverMult = this.feverActive ? 2 : 1;
    const totalMult = Math.max(finalRushMult, feverMult);
    const total = (ticket.reward + speedBonus + streakBonus) * totalMult;
    this.score += total;

    const isBigMeal = totalCount >= 2;
    audio.playServeChing(ticket.vip || isBigMeal || this.feverActive);
    juice.spawnConfetti(1580, 300, ticket.vip || this.feverActive ? 48 : isBigMeal ? 36 : 24);
    juice.spawnRing(1580, 300, ticket.vip || this.feverActive ? PALETTE.gold : PALETTE.emerald, 195, 0.44, 8);
    const label = justIgnitedFever
      ? `CHEF'S KISS FEVER x${this.syncStreak}! +$${total}`
      : this.feverActive
        ? `FEVER 2x TIPS! x${this.syncStreak} +$${total}`
        : finalRushMult > 1
          ? `2x FINALE MEAL! +$${total}`
          : ticket.vip
            ? `VIP FEAST! +$${total}`
            : isBigMeal
              ? `COMBO COMPLETE! +$${total}`
              : `DELICIOUS! +$${total}`;
    juice.spawnText(
      label,
      1460,
      290,
      ticket.vip || totalMult > 1 || isBigMeal ? PALETTE.gold : PALETTE.emerald,
      ticket.vip || isBigMeal || this.feverActive ? 46 : 42,
      1.25
    );
    juice.addTrauma(ticket.vip || justIgnitedFever ? 0.3 : 0.16);
    input.rumbleDouble(ticket.vip || justIgnitedFever ? 0.65 : 0.44);
    this.setChefMood('star', 2.0);

    // Relaxed Goal Level Victory Check!
    if (this.currentLevel.kind === 'goal' && this.ordersCompletedCount >= this.currentLevel.orderGoal) {
      this.finishLevel(true);
      return;
    }

    if (this.tickets.length < Math.min(2, this.currentLevel.maxActiveTickets)) {
      this.spawnTicket();
    }
  }

  private evaluateServedSide(side: 'fries' | DrinkFlavor): void {
    const { audio, juice } = this.services;

    let bestTicketIdx = -1;
    let bestEntryIdx = -1;
    let bestScore = -1;

    for (let ti = 0; ti < this.tickets.length; ti++) {
      const t = this.tickets[ti];
      const ei = t.entries.findIndex((e) => {
        if (e.completed) return false;
        if (side === 'fries') return e.kind === 'fries';
        return e.kind === 'drink' && e.flavor === side;
      });
      if (ei === -1) continue;
      const progressCount = t.entries.filter((e) => e.completed).length;
      const priority = (t.vip ? 100 : 0) + progressCount * 20 - ti;
      if (priority > bestScore) {
        bestScore = priority;
        bestTicketIdx = ti;
        bestEntryIdx = ei;
      }
    }

    if (bestTicketIdx !== -1 && bestEntryIdx !== -1) {
      this.tickets[bestTicketIdx].entries[bestEntryIdx].completed = true;
      const label = side === 'fries' ? 'FRIES' : DRINK_FLAVOR_META[side].label;
      this.completeTicketEntry(bestTicketIdx, label);
    } else {
      // Friendly extra side credit
      this.score += 40;
      this.dishesServed += 1;
      audio.play('coin', 1.1);
      juice.spawnBurst(1580, 300, PALETTE.gold, 10, 60, 180);
      const txt =
        side === 'fries'
          ? 'EXTRA FRIES +$40'
          : `EXTRA ${DRINK_FLAVOR_META[side].label} +$40`;
      juice.spawnText(txt, 1490, 300, PALETTE.amber, 34, 0.95);
    }
  }

  private evaluateServedPlate(plate: Plate): void {
    const { audio, juice } = this.services;

    const hasBottom = plate.layers[0] === 'bottom-bun';
    const hasTop = plate.layers[plate.layers.length - 1] === 'top-bun';
    const hasBurnt = plate.layers.includes('patty-burnt');

    if (hasBurnt) {
      this.wrongServes += 1;
      this.syncStreak = 0;
      this.feverActive = false;
      audio.play('buzz', 0.85);
      juice.addTrauma(0.3);
      juice.spawnText('EW! BURNT CHARCOAL!', 1540, 310, PALETTE.p2, 42, 1.1);
      this.setChefMood('sweat', 1.4);
      return;
    }

    const fillings = plate.layers.slice(hasBottom ? 1 : 0, hasTop ? plate.layers.length - 1 : plate.layers.length);
    const sortedPlate = [...fillings].sort().join('|');

    let bestTicketIdx = -1;
    let bestEntryIdx = -1;
    let bestPriority = -1;

    if (hasBottom && hasTop) {
      for (let ti = 0; ti < this.tickets.length; ti++) {
        const t = this.tickets[ti];
        const progressCount = t.entries.filter((e) => e.completed).length;
        for (let ei = 0; ei < t.entries.length; ei++) {
          const entry = t.entries[ei];
          if (entry.kind !== 'burger' || entry.completed) continue;
          const sortedEntry = [...entry.fillings].sort().join('|');
          if (sortedPlate === sortedEntry) {
            const priority = (t.vip ? 100 : 0) + progressCount * 20 - ti;
            if (priority > bestPriority) {
              bestPriority = priority;
              bestTicketIdx = ti;
              bestEntryIdx = ei;
            }
          }
        }
      }
    }

    if (bestTicketIdx !== -1 && bestEntryIdx !== -1) {
      const entry = this.tickets[bestTicketIdx].entries[bestEntryIdx];
      entry.completed = true;
      const burgerLabel = entry.kind === 'burger' ? `${entry.label.toUpperCase()} BURGER` : 'BURGER';
      this.completeTicketEntry(bestTicketIdx, burgerLabel);
    } else if (hasBottom && hasTop && fillings.includes('patty-cooked')) {
      this.wrongServes += 1;
      this.score += 90;
      this.dishesServed += 1;
      audio.play('coin', 0.95);
      juice.spawnText('CHEF SPECIAL +$90', 1490, 310, PALETTE.amber, 36, 1.0);
    } else if (!hasBottom || !hasTop) {
      this.wrongServes += 1;
      this.syncStreak = 0;
      this.feverActive = false;
      audio.play('buzz', 1.0);
      juice.spawnText('NEEDS TOP & BOTTOM BUN!', 1480, 310, PALETTE.p2, 36, 1.0);
      this.setChefMood('sweat', 1.0);
    } else {
      this.wrongServes += 1;
      this.syncStreak = 0;
      this.feverActive = false;
      audio.play('buzz', 1.0);
      juice.spawnText('WRONG ORDER!', 1520, 310, PALETTE.p2, 42, 1.0);
      this.setChefMood('sweat', 1.2);
    }
  }

  private igniteGrillFire(x: number, y: number): void {
    const { audio, juice, input } = this.services;
    this.fireLevel = Math.min(1.5, this.fireLevel + 0.95);
    this.setChefMood('sweat', 3.0);
    audio.play('explosion', 1.15);
    juice.addTrauma(0.42);
    juice.flash('#FF6B4A', 0.2, 4.0);
    juice.spawnEmbers(x, y, '#FF6B4A', 18);
    juice.spawnText('GREASE FIRE! GRAB EXTINGUISHER!', GRILL_RECT.x + GRILL_RECT.w * 0.5, GRILL_RECT.y - 24, '#FF6B4A', 42, 1.35);
    input.rumble(0.65, 180);
  }

  private updateExtinguisherAndFoam(dt: number): void {
    const { audio, juice, input } = this.services;
    this.extinguisher.ignoreGrabTimer = Math.max(0, this.extinguisher.ignoreGrabTimer - dt);

    const isSpraying = this.extinguisher.heldBy !== 0;
    audio.updateFoamSpray(isSpraying);

    if (isSpraying) {
      const holder = this.extinguisher.heldBy === 1 ? this.leftHand : this.rightHand;
      this.extinguisher.x = holder.x;
      this.extinguisher.y = holder.y;

      // Aim smoothly toward grill fire (or leftward)
      const aimTargetX = GRILL_RECT.x + GRILL_RECT.w * 0.5;
      const aimTargetY = GRILL_RECT.y + GRILL_RECT.h * 0.5;
      this.extinguisher.nozzleAngle = Math.atan2(aimTargetY - holder.y, aimTargetX - holder.x);

      // Spray continuous white foam clouds while holding trigger!
      if (Math.random() < 0.72) {
        this.sprayExtinguisherFoam(holder, 2);
      }
      input.rumbleContinuous(0.28);
    } else {
      if (this.fireLevel > 0.15) {
        input.rumbleContinuous(0.18);
      }
      this.extinguisher.x += this.extinguisher.vx * dt;
      this.extinguisher.y += this.extinguisher.vy * dt;
      const drag = Math.pow(0.84, dt * 60);
      this.extinguisher.vx *= drag;
      this.extinguisher.vy *= drag;

      // Safety guard + gently magnet back to holster if dropped nearby
      if (!Number.isFinite(this.extinguisher.x) || !Number.isFinite(this.extinguisher.y)) {
        this.extinguisher.x = EXTINGUISHER_HOME.x;
        this.extinguisher.y = EXTINGUISHER_HOME.y;
      }
      const homeDist = Math.hypot(
        this.extinguisher.x - EXTINGUISHER_HOME.x,
        this.extinguisher.y - EXTINGUISHER_HOME.y
      );
      if (homeDist < 130) {
        this.extinguisher.x += (EXTINGUISHER_HOME.x - this.extinguisher.x) * Math.min(1, dt * 6);
        this.extinguisher.y += (EXTINGUISHER_HOME.y - this.extinguisher.y) * Math.min(1, dt * 6);
      }
      this.extinguisher.x = Math.max(100, Math.min(LOGICAL_WIDTH - 100, this.extinguisher.x));
      this.extinguisher.y = Math.max(220, Math.min(860, this.extinguisher.y));
    }

    // Update Foam Puffs & put out Grill Fire
    for (let i = this.foamPuffs.length - 1; i >= 0; i--) {
      const f = this.foamPuffs[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.foamPuffs.splice(i, 1);
        continue;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vx *= Math.pow(0.94, dt * 60);
      f.vy *= Math.pow(0.94, dt * 60);
      f.radius += dt * 36;

      if (
        this.fireLevel > 0 &&
        pointInRect(f.x, f.y, GRILL_RECT.x - 36, GRILL_RECT.y - 36, GRILL_RECT.w + 72, GRILL_RECT.h + 72)
      ) {
        this.fireLevel = Math.max(0, this.fireLevel - dt * 0.65);
        if (this.fireLevel <= 0.001) {
          this.fireLevel = 0;
          this.firesExtinguished += 1;
          this.score += 100;
          audio.play('coin', 1.4);
          input.rumbleDouble(0.45);
          juice.spawnConfetti(GRILL_RECT.x + GRILL_RECT.w * 0.5, GRILL_RECT.y + 80, 22);
          juice.spawnText('FIRE OUT! +$100', GRILL_RECT.x + GRILL_RECT.w * 0.5, GRILL_RECT.y + 40, PALETTE.p1, 44, 1.1);
          this.setChefMood('star', 1.3);
        }
      }
    }
  }

  private sprayExtinguisherFoam(holder: ChefHand, count: number): void {
    const baseAng = this.extinguisher.nozzleAngle;
    for (let i = 0; i < count; i++) {
      const ang = baseAng + (Math.random() - 0.5) * 0.36;
      const spd = 560 + Math.random() * 280;
      this.foamPuffs.push({
        x: holder.x + Math.cos(baseAng) * 34,
        y: holder.y + Math.sin(baseAng) * 34,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: 14 + Math.random() * 10,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
      });
    }
  }

  private updateTickets(dt: number): void {
    const cfg = this.currentLevel;
    this.ticketSpawnTimer -= dt;
    if (this.ticketSpawnTimer <= 0 && this.tickets.length < cfg.maxActiveTickets) {
      this.ticketSpawnTimer = cfg.spawnCadenceSec;
      this.spawnTicket();
    }

    const expireActive = this.isTicketExpiryEnabled();
    for (let i = this.tickets.length - 1; i >= 0; i--) {
      const t = this.tickets[i];
      t.enterAnim = Math.min(1, t.enterAnim + dt * 5);

      // Spring-pendulum sway physics on the chrome diner ticket rail!
      const swayAcc = -t.swayAngle * 52 - t.swayVel * 4.8;
      t.swayVel += swayAcc * dt;
      t.swayAngle += t.swayVel * dt;

      if (expireActive && this.zenTimer <= 0) {
        t.timeLeft -= dt;
        const ratio = t.timeLeft / t.maxTime;
        if (ratio < 0.2 && t.timeLeft > 0) {
          t.urgentBeepCooldown -= dt;
          if (t.urgentBeepCooldown <= 0) {
            t.urgentBeepCooldown = 0.95;
            t.swayVel += (Math.random() < 0.5 ? -1 : 1) * 0.16;
            this.services.audio.playBurnBeep(0.35);
          }
        }
      }
      if (t.timeLeft <= 0) {
        this.tickets.splice(i, 1);
        this.syncStreak = 0;
        this.feverActive = false;
        this.score = Math.max(0, this.score - 35);
        this.services.audio.play('buzz', 0.9);
        this.services.juice.spawnText('ORDER EXPIRED! -$35', 220 + i * 320, 175, PALETTE.p2, 34, 1.0);
        this.setChefMood('sweat', 1.4);
      }
    }

    if (this.tickets.length === 0) {
      this.spawnTicket();
    }
  }

  private updateDisasters(dt: number): void {
    const { juice } = this.services;

    // 1. Active Grease Fire embers & smoke
    if (!this.isFireEnabled()) {
      this.fireLevel = 0;
    } else if (this.fireLevel > 0) {
      if (Math.random() < 0.42 * this.fireLevel) {
        juice.spawnEmbers(
          GRILL_RECT.x + 50 + Math.random() * (GRILL_RECT.w - 100),
          GRILL_RECT.y + 40 + Math.random() * (GRILL_RECT.h - 80),
          '#FF9F43',
          1
        );
      }
      if (Math.random() < 0.25) {
        juice.spawnSmoke(
          GRILL_RECT.x + GRILL_RECT.w * 0.5 + (Math.random() - 0.5) * 200,
          GRILL_RECT.y + 50,
          'rgba(45, 42, 58, 0.55)',
          1
        );
      }
    }

    // 2. Spilled Olive Oil disaster (unlocked Chapter 5+ unless Cozy Assist is on)
    if (!this.isOilEnabled()) {
      this.oilTimer = 0;
    } else if (this.oilTimer > 0) {
      this.oilTimer = Math.max(0, this.oilTimer - dt);
    } else {
      this.nextOilSpawn -= dt;
      if (this.nextOilSpawn <= 0) {
        this.oilTimer = 7.5;
        this.nextOilSpawn = 48 + Math.random() * 16;
        this.oilPos.x = 840 + (Math.random() - 0.5) * 200;
        this.oilPos.y = 665 + (Math.random() - 0.5) * 60;
        this.services.audio.play('slap', 0.72);
        juice.spawnBurst(this.oilPos.x, this.oilPos.y, '#F6C945', 16, 80, 260);
        juice.spawnText('SLIPPERY OLIVE OIL!', this.oilPos.x, this.oilPos.y - 70, PALETTE.gold, 40, 1.2);
      }
    }

    // 3. Sneaky Kitchen Rat disaster (unlocked Level 19+ unless Cozy Assist is on)
    if (!this.isRatEnabled()) {
      this.rat.active = false;
    } else if (!this.rat.active) {
      this.nextRatSpawn -= dt;
      if (this.nextRatSpawn <= 0) {
        this.spawnRat();
        this.nextRatSpawn = Math.max(32, 48 - this.currentLevel.chapter * 2);
      }
    } else {
      this.updateRat(dt);
    }
  }

  private spawnRat(): void {
    const fromLeft = Math.random() < 0.5;
    this.rat.active = true;
    this.rat.slapped = false;
    this.rat.escaping = false;
    this.rat.stolenItemId = null;
    this.rat.x = fromLeft ? COUNTER_RECT.x - 20 : COUNTER_RECT.x + COUNTER_RECT.w + 20;
    this.rat.y = 480 + (Math.random() - 0.5) * 220;
    this.rat.vx = fromLeft ? 220 : -220;
    this.rat.vy = 0;
    this.rat.angle = fromLeft ? 0 : Math.PI;
    this.services.audio.playRatSqueak();
    this.services.juice.spawnText('SNEAKY RAT! BONK IT!', this.rat.x + (fromLeft ? 200 : -200), this.rat.y - 50, PALETTE.p2, 34, 1.1);
  }

  private updateRat(dt: number): void {
    const r = this.rat;
    r.scurryPhase += dt * 22;

    if (r.slapped) {
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.vy += 1200 * dt;
      r.angle += r.slapSpin * dt;
      if (r.x < -120 || r.x > LOGICAL_WIDTH + 120 || r.y > LOGICAL_HEIGHT + 120) {
        r.active = false;
      }
      return;
    }

    // Fast hand bonk also slaps the rat!
    for (const h of [this.leftHand, this.rightHand]) {
      if (Math.hypot(h.x - r.x, h.y - r.y) < 62 && Math.hypot(h.vx, h.vy) > 480) {
        this.slapRat(h);
        return;
      }
    }

    if (!r.escaping) {
      // Seek nearest loose item on counter
      let target = this.items.find((it) => it.heldBy === 0 && it.kind !== 'patty-burnt');
      if (target) {
        const ang = Math.atan2(target.y - r.y, target.x - r.x);
        r.vx = Math.cos(ang) * 245;
        r.vy = Math.sin(ang) * 245;
        r.angle = ang;
        if (Math.hypot(target.x - r.x, target.y - r.y) < 34) {
          r.stolenItemId = target.id;
          r.escaping = true;
          this.services.audio.play('uiMove', 2.0);
        }
      } else {
        // Scurry across counter
        r.vx = Math.cos(r.angle) * 230;
        r.vy = Math.sin(r.scurryPhase * 0.2) * 90;
      }
    } else {
      // Bolt to nearest horizontal edge with stolen ingredient!
      const goLeft = r.x < LOGICAL_WIDTH * 0.5;
      r.vx = goLeft ? -290 : 290;
      r.vy = Math.sin(r.scurryPhase * 0.3) * 60;
      r.angle = goLeft ? Math.PI : 0;

      if (r.stolenItemId !== null) {
        const stolen = this.items.find((it) => it.id === r.stolenItemId);
        if (stolen && stolen.heldBy === 0) {
          stolen.x = r.x + Math.cos(r.angle) * 24;
          stolen.y = r.y + Math.sin(r.angle) * 24;
          stolen.vx = 0;
          stolen.vy = 0;
        } else {
          r.stolenItemId = null;
        }
      }
    }

    r.x += r.vx * dt;
    r.y += r.vy * dt;

    if (r.x < COUNTER_RECT.x - 50 || r.x > COUNTER_RECT.x + COUNTER_RECT.w + 50) {
      if (r.stolenItemId !== null) {
        const idx = this.items.findIndex((it) => it.id === r.stolenItemId);
        if (idx !== -1) this.items.splice(idx, 1);
      }
      r.active = false;
    }
  }

  private isInOliveOil(x: number, y: number): boolean {
    if (this.oilTimer <= 0) return false;
    const dx = (x - this.oilPos.x) / this.oilPos.rx;
    const dy = (y - this.oilPos.y) / this.oilPos.ry;
    return dx * dx + dy * dy <= 1;
  }

  private getStarsEarned(): number {
    const [s1, s2, s3] = this.currentLevel.starThresholds;
    const legendThreshold = Math.round(s3 * 1.4);
    if (this.currentLevel.kind === 'goal') {
      const done = this.ordersCompletedCount >= this.currentLevel.orderGoal;
      if (!done) {
        return this.score >= legendThreshold
          ? 4
          : this.score >= s3
            ? 3
            : this.score >= s2
              ? 2
              : this.score >= s1
                ? 1
                : 0;
      }
      if (this.score >= legendThreshold && this.wrongServes === 0) return 4;
      if (this.score >= s3 || (this.score >= s2 && this.wrongServes === 0)) return 3;
      if (this.score >= s2 || this.wrongServes <= 1) return 2;
      return 1;
    }
    if (this.score >= legendThreshold) return 4;
    if (this.score >= s3) return 3;
    if (this.score >= s2) return 2;
    if (this.score >= s1) return 1;
    return 0;
  }

  private finishLevel(goalMet: boolean): void {
    const stars = this.getStarsEarned();
    const passed = this.currentLevel.kind === 'goal' ? goalMet : stars >= 1;
    const prevUnlocked = this.career.highestUnlockedLevel;

    this.services.audio.stopAllLoops();

    this.levelStarsEarned = stars;
    this.levelPassed = passed;
    const result = recordLevelResult(this.career, this.currentLevel.level, stars, this.score, passed, {
      dishesServed: this.dishesServed,
      handSlaps: this.handSlaps,
      alleyOops: this.alleyOops,
    });
    this.career = result.progress;
    this.isNewRecord = result.isNewRecord;
    this.newlyUnlockedLevel =
      passed && this.career.highestUnlockedLevel > prevUnlocked ? this.career.highestUnlockedLevel : null;

    this.screen = 'level_complete';
    this.overlayAnim = 0;
    this.receiptRoll = 0;
    this.rematchHoldTimer = 0;
    this.inputGuard = 0.45;

    if (passed && stars >= 4) {
      this.services.audio.play('victoryFanfare', 1.15);
      this.services.juice.spawnConfetti(LOGICAL_WIDTH * 0.5, 360, 110);
    } else if (passed && stars >= 2) {
      this.services.audio.play('victoryFanfare', 1.0);
      this.services.juice.spawnConfetti(LOGICAL_WIDTH * 0.5, 420, 72);
    } else if (passed) {
      this.services.audio.play('ding', 1.15);
      this.services.juice.spawnConfetti(LOGICAL_WIDTH * 0.5, 420, 32);
    } else {
      this.services.audio.play('buzz', 0.92);
    }

    this.reviewQuote = this.generateFunnyReview(stars);
  }

  private generateFunnyReview(stars: number): string {
    // 16+ context-aware couple food critic reviews based on actual kitchen comedy!
    if (stars >= 4) {
      return this.alleyOops >= 2
        ? `"6/5 CULINARY LEGENDS: They tossed my patty mid-air like NBA champions and plated a masterpiece!"`
        : `"6/5 CULINARY LEGENDS: Michelin invented a secret 4th star just for these two chaotic lovebirds."`;
    }
    if (this.handSlaps >= 5) {
      return `"4/5: The chef kept slapping themselves in the face (${this.handSlaps}x!), yet somehow my burger was divine."`;
    }
    if (this.alleyOops >= 3) {
      return `"5/5: My cheeseburger flew across the counter ${this.alleyOops} times and was caught like magic. Dinner AND circus!"`;
    }
    if (this.firesExtinguished >= 2) {
      return `"4/5: Bold smoky flavor! Watching the chef wrestle a fire extinguisher mid-rush was deeply inspiring."`;
    }
    if (this.ratsSlapped >= 2 && stars >= 2) {
      return `"5/5: Outstanding hygiene reflexes! They bonked ${this.ratsSlapped} rodents into orbit without dropping my cheese."`;
    }
    if (this.floorDrops >= 4 && stars >= 2) {
      return `"3.5/5: Five-second rule clearly in full effect — ${this.floorDrops} ingredients went skydiving, still delicious."`;
    }
    if (this.highestFever >= 4 && stars >= 2) {
      return `"5/5: A blazing ${this.highestFever}x Chef's Kiss Fever streak! Their gloves were literally sparkling with joy."`;
    }
    if (this.handSlaps >= 2 && stars >= 2) {
      return `"4.5/5: Minor left-hand vs right-hand domestic squabble, major flavor. Would definitely watch them cook again!"`;
    }
    if (this.highFives >= 2) {
      return `"5/5: They paused mid-rush for ${this.highFives} adorable high-fives and time itself stood still. Couple goals!"`;
    }
    if (this.alleyOops >= 1 && stars >= 2) {
      return `"5/5: Saw a bun do a full alley-oop across the grill and land right on my plate. Pure romance."`;
    }
    if (stars === 3) {
      const threeStarQuotes = [
        `"5/5: Two hands, one shared brain cell, pure culinary magic. Michelin inspectors wept tears of joy!"`,
        `"5/5: Best bistro date night in town. Zero burnt buns, maximum giggles, immaculate sizzle."`,
      ];
      return threeStarQuotes[(this.dishesServed + this.currentLevel.level) % threeStarQuotes.length];
    }
    if (stars === 2) {
      const twoStarQuotes = [
        `"4/5: Slightly chaotic plating and mild flying lettuce, but honestly the freshest burger on the block."`,
        `"4/5: Both hands clearly had different ideas about ketchup, yet it somehow worked beautifully."`,
      ];
      return twoStarQuotes[(this.dishesServed + this.currentLevel.level) % twoStarQuotes.length];
    }
    if (stars === 1) {
      return `"2.5/5: My burger arrived sideways via airmail. Still ate every bite. Would cautiously return."`;
    }
    if (this.fireLevel > 0 || this.firesExtinguished > 0) {
      return `"1/5: Everything was on fire and the kitchen smelled like victory, foam, and charred dreams."`;
    }
    if (this.floorDrops >= 2) {
      return `"1/5: More buns hit the floor than my plate, but the couple's laughter kept the whole diner entertained."`;
    }
    return `"1/5: The chef mostly waved at their own hands while my stomach growled. 10/10 comedy though!"`;
  }

  // =========================================================================
  // RENDERING — WARM HAND-CRAFTED CARTOON BISTRO
  // =========================================================================
  private renderIn3D(): void {
    if (!this.services.scene3d) return;

    if (this.screen === 'career_map') {
      const hudCtx = this.services.scene3d.getHudContext();
      this.renderKitchenBackdrop(hudCtx);
      this.renderWarmSpotlight(hudCtx);
      this.renderCareerMap(hudCtx);
      return;
    }

    const visualState: KitchenVisualState = {
      fireLevel: this.fireLevel,
      oilTimer: this.oilTimer,
      oilPos: this.oilPos,
      zenTimer: this.zenTimer,
      feverActive: this.feverActive,
      highFiveActive: this.highFiveActive,
      highFivePos: this.highFivePos,
      chefMood: this.chefMood,
      chefMoodTimer: this.chefMoodTimer,
      knifeChopAnim: this.knifeChopAnim,
      bellBounce: this.bellBounce,
      beltScroll: this.beltScroll,
      drinkProgress: this.drinkMachine.progress,
      drinkFilling: this.drinkMachine.filling,
      drinkFlavor: this.drinkMachine.flavor,
    };

    const itemPayloads: RenderItemPayload[] = this.items.map((it) => ({
      id: it.id,
      kind: it.kind,
      x: it.x,
      y: it.y,
      z: it.z,
      vx: it.vx,
      vy: it.vy,
      vz: it.vz,
      rotation: it.rotation,
      heldBy: it.heldBy,
      cookProgress: it.cookProgress,
      burnProgress: it.burnProgress,
      chopCount: it.chopCount,
      squish: it.squish,
      delivering: it.delivering,
    }));

    const platePayloads: RenderPlatePayload[] = this.plates.map((pl) => ({
      id: pl.id,
      slotIndex: pl.slotIndex,
      x: pl.x,
      y: pl.y,
      layers: pl.layers,
      heldBy: pl.heldBy,
      bounce: pl.bounce,
      delivering: pl.delivering,
    }));

    const leftDist = Math.hypot(this.leftHand.x - this.leftHand.shoulderX, this.leftHand.y - this.leftHand.shoulderY);
    const leftLen1 = Math.max(260, Math.min(ARM_LEN_1, leftDist * 0.54));
    const leftLen2 = Math.max(250, Math.min(ARM_LEN_2, leftDist * 0.52));
    const leftIk = solveTwoBoneIK(
      this.leftHand.shoulderX,
      this.leftHand.shoulderY,
      this.leftHand.x,
      this.leftHand.y,
      leftLen1,
      leftLen2,
      this.leftHand.bendDir
    );

    const rightDist = Math.hypot(this.rightHand.x - this.rightHand.shoulderX, this.rightHand.y - this.rightHand.shoulderY);
    const rightLen1 = Math.max(260, Math.min(ARM_LEN_1, rightDist * 0.54));
    const rightLen2 = Math.max(250, Math.min(ARM_LEN_2, rightDist * 0.52));
    const rightIk = solveTwoBoneIK(
      this.rightHand.shoulderX,
      this.rightHand.shoulderY,
      this.rightHand.x,
      this.rightHand.y,
      rightLen1,
      rightLen2,
      this.rightHand.bendDir
    );

    const handPayloads: [RenderHandPayload, RenderHandPayload] = [
      {
        id: 1,
        shoulderX: this.leftHand.shoulderX,
        shoulderY: this.leftHand.shoulderY,
        targetX: this.leftHand.targetX,
        targetY: this.leftHand.targetY,
        x: this.leftHand.x,
        y: this.leftHand.y,
        vx: this.leftHand.vx,
        vy: this.leftHand.vy,
        grabLerp: this.leftHand.grabLerp,
        slapFlash: this.leftHand.slapFlash,
        wobblePhase: this.leftHand.wobblePhase,
        color: this.leftHand.color,
        elbowX: leftIk.elbowX,
        elbowY: leftIk.elbowY,
        elbowAngle: leftIk.elbowAngle,
      },
      {
        id: 2,
        shoulderX: this.rightHand.shoulderX,
        shoulderY: this.rightHand.shoulderY,
        targetX: this.rightHand.targetX,
        targetY: this.rightHand.targetY,
        x: this.rightHand.x,
        y: this.rightHand.y,
        vx: this.rightHand.vx,
        vy: this.rightHand.vy,
        grabLerp: this.rightHand.grabLerp,
        slapFlash: this.rightHand.slapFlash,
        wobblePhase: this.rightHand.wobblePhase,
        color: this.rightHand.color,
        elbowX: rightIk.elbowX,
        elbowY: rightIk.elbowY,
        elbowAngle: rightIk.elbowAngle,
      },
    ];

    const bottlePayloads: RenderSauceBottlePayload[] = this.sauceBottles.map((b) => ({
      kind: b.kind,
      x: b.x,
      y: b.y,
      heldBy: b.heldBy,
      squirtAnim: b.squirtAnim,
    }));

    const extPayload: RenderExtinguisherPayload = {
      x: this.extinguisher.x,
      y: this.extinguisher.y,
      heldBy: this.extinguisher.heldBy,
      nozzleAngle: this.extinguisher.nozzleAngle,
    };

    const ratPayload: RenderRatPayload = {
      active: this.rat.active,
      x: this.rat.x,
      y: this.rat.y,
      angle: this.rat.angle,
      scurryPhase: this.rat.scurryPhase,
      slapped: this.rat.slapped,
    };

    this.services.scene3d.updateScene(
      1 / 60,
      visualState,
      itemPayloads,
      platePayloads,
      handPayloads,
      bottlePayloads,
      extPayload,
      ratPayload
    );

    const hudCtx = this.services.scene3d.getHudContext();

    this.renderHandGrabHints(hudCtx);
    if (this.screen === 'playing' || this.screen === 'level_complete') {
      this.renderTopRailAndTickets(hudCtx);
    }

    if (this.screen === 'level_intro') {
      this.renderLevelIntro(hudCtx);
    } else if (this.screen === 'level_complete') {
      this.renderLevelComplete(hudCtx);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.services.renderMode === '3D' && this.services.scene3d) {
      this.renderIn3D();
      return;
    }

    if (this.screen === 'career_map') {
      this.renderKitchenBackdrop(ctx);
      this.renderWarmSpotlight(ctx);
      this.renderCareerMap(ctx);
      return;
    }

    this.renderKitchenBackdrop(ctx);

    this.renderStations(ctx);
    this.renderOliveOilSlick(ctx);
    this.renderHighFiveZone(ctx);
    this.renderHandGrabHints(ctx);
    this.renderPlates(ctx);
    this.renderItems(ctx);
    this.renderSauceBottles(ctx);
    this.renderGrillFire(ctx);
    if (this.isFireEnabled()) {
      this.renderExtinguisher(ctx);
    }
    this.renderRat(ctx);
    this.renderFoamPuffs(ctx);

    // Articulated 2-Bone IK Cartoon Chef Arms + Expressive Head + Comic Slap Bursts
    this.renderArticulatedArm(ctx, this.leftHand);
    this.renderArticulatedArm(ctx, this.rightHand);
    this.renderChefHead(ctx);
    this.renderSlapBursts(ctx);

    // Overhead warm spotlight vignette, grill glow, fire emergency lighting & Fever border
    this.renderWarmSpotlight(ctx);

    // Top Diner Order Ticket Rail & Level HUD
    if (this.screen === 'playing' || this.screen === 'level_complete') {
      this.renderTopRailAndTickets(ctx);
    }

    if (this.screen === 'level_intro') {
      this.renderLevelIntro(ctx);
    } else if (this.screen === 'level_complete') {
      this.renderLevelComplete(ctx);
    }
  }

  private buildBackdropCache(key: string): void {
    const off = document.createElement('canvas');
    off.width = LOGICAL_WIDTH;
    off.height = LOGICAL_HEIGHT;
    const c = off.getContext('2d');
    if (!c) return;

    // 1. Warm bistro terracotta tile floor perimeter with subtle grout bevels
    c.fillStyle = '#38211C';
    c.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const tile = 54;
    for (let y = 140; y < LOGICAL_HEIGHT; y += tile) {
      for (let x = 0; x < LOGICAL_WIDTH; x += tile) {
        const even = ((Math.floor(x / tile) + Math.floor(y / tile)) & 1) === 0;
        c.fillStyle = even ? '#54352B' : '#432821';
        c.fillRect(x, y, tile, tile);
        // Subtle bevel highlight & shadow on floor tiles
        c.fillStyle = 'rgba(255, 224, 185, 0.045)';
        c.fillRect(x, y, tile, 2);
        c.fillStyle = 'rgba(12, 6, 4, 0.14)';
        c.fillRect(x, y + tile - 2, tile, 2);
      }
    }

    // 2. Deep Ambient Occlusion Shadow beneath Main Butcher-Block Counter
    drawRoundedRect(
      c,
      COUNTER_RECT.x + 12,
      COUNTER_RECT.y + 24,
      COUNTER_RECT.w,
      COUNTER_RECT.h,
      30,
      'rgba(10, 5, 3, 0.42)'
    );
    drawRoundedRect(
      c,
      COUNTER_RECT.x + 6,
      COUNTER_RECT.y + 14,
      COUNTER_RECT.w,
      COUNTER_RECT.h,
      28,
      'rgba(15, 8, 6, 0.56)'
    );

    // 3. Handcrafted Warm Wood-Grain Outer Butcher-Block Frame
    const woodGrad = createLinearGrad(c, 0, COUNTER_RECT.y, 0, COUNTER_RECT.y + COUNTER_RECT.h, [
      { offset: 0, color: '#DDA874' },
      { offset: 0.45, color: '#C48A5A' },
      { offset: 1, color: '#9C663F' },
    ]);
    drawRoundedRect(
      c,
      COUNTER_RECT.x,
      COUNTER_RECT.y,
      COUNTER_RECT.w,
      COUNTER_RECT.h,
      26,
      woodGrad,
      '#52321B',
      5
    );

    // Wood grain lines along frame perimeter
    c.save();
    pathRoundedRect(c, COUNTER_RECT.x + 3, COUNTER_RECT.y + 3, COUNTER_RECT.w - 6, COUNTER_RECT.h - 6, 24);
    c.clip();
    c.strokeStyle = 'rgba(92, 54, 26, 0.16)';
    c.lineWidth = 2;
    for (let gy = COUNTER_RECT.y + 8; gy < COUNTER_RECT.y + COUNTER_RECT.h; gy += 12) {
      c.beginPath();
      c.moveTo(COUNTER_RECT.x, gy);
      c.bezierCurveTo(
        COUNTER_RECT.x + 560,
        gy + Math.sin(gy * 0.08) * 6,
        COUNTER_RECT.x + 1240,
        gy - Math.cos(gy * 0.06) * 6,
        COUNTER_RECT.x + COUNTER_RECT.w,
        gy
      );
      c.stroke();
    }
    // Warm top wood specular edge
    c.strokeStyle = 'rgba(255, 240, 212, 0.34)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(COUNTER_RECT.x + 28, COUNTER_RECT.y + 5);
    c.lineTo(COUNTER_RECT.x + COUNTER_RECT.w - 28, COUNTER_RECT.y + 5);
    c.stroke();
    c.restore();

    // 4. Inner Beveled Cream Ceramic Bistro Countertop
    const innerPad = 18;
    const ix = COUNTER_RECT.x + innerPad;
    const iy = COUNTER_RECT.y + innerPad;
    const iw = COUNTER_RECT.w - innerPad * 2;
    const ih = COUNTER_RECT.h - innerPad * 2;

    c.save();
    pathRoundedRect(c, ix, iy, iw, ih, 18);
    c.clip();
    const check = 64;
    for (let y = iy; y < iy + ih; y += check) {
      for (let x = ix; x < ix + iw; x += check) {
        const even = ((Math.floor((x - ix) / check) + Math.floor((y - iy) / check)) & 1) === 0;
        c.fillStyle = even ? '#FBF2E3' : '#EFE0C7';
        c.fillRect(x, y, check, check);
        // Ceramic tile micro-bevel highlight (top/left) & soft grout shadow (bottom/right)
        c.fillStyle = 'rgba(255, 255, 255, 0.45)';
        c.fillRect(x + 1, y + 1, check - 2, 2);
        c.fillRect(x + 1, y + 1, 2, check - 2);
        c.fillStyle = 'rgba(138, 98, 60, 0.14)';
        c.fillRect(x, y + check - 2, check, 2);
        c.fillRect(x + check - 2, y, 2, check);
      }
    }

    // Inner ambient occlusion rim inside counter lip
    const innerAO = createLinearGrad(c, ix, iy, ix, iy + 24, [
      { offset: 0, color: 'rgba(84, 52, 26, 0.2)' },
      { offset: 1, color: 'rgba(84, 52, 26, 0)' },
    ]);
    c.fillStyle = innerAO;
    c.fillRect(ix, iy, iw, 24);

    // Brushed-metal recessed bezel beneath the Sizzling Grill Pan
    const metalGrad = createLinearGrad(c, GRILL_RECT.x - 10, GRILL_RECT.y - 10, GRILL_RECT.x + GRILL_RECT.w + 10, GRILL_RECT.y + GRILL_RECT.h + 10, [
      { offset: 0, color: '#94A3B8' },
      { offset: 0.5, color: '#CBD5E1' },
      { offset: 1, color: '#64748B' },
    ]);
    drawRoundedRect(
      c,
      GRILL_RECT.x - 10,
      GRILL_RECT.y - 10,
      GRILL_RECT.w + 20,
      GRILL_RECT.h + 20,
      26,
      metalGrad,
      '#475569',
      2.5
    );

    // Subtle Center Overlap Teamwork Zone Indicator
    c.fillStyle = 'rgba(255, 209, 102, 0.13)';
    c.fillRect(530, iy, 818, ih);
    c.strokeStyle = 'rgba(180, 120, 60, 0.24)';
    c.setLineDash([12, 10]);
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(530, iy + 12);
    c.lineTo(530, iy + ih - 12);
    c.moveTo(1348, iy + 12);
    c.lineTo(1348, iy + ih - 12);
    c.stroke();
    c.setLineDash([]);
    c.restore();

    drawRoundedRect(c, ix, iy, iw, ih, 18, undefined, 'rgba(92, 58, 33, 0.42)', 3);

    // Subtle zone labels along bottom counter edge
    c.font = '800 14px "Outfit", sans-serif';
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.fillStyle = 'rgba(0, 145, 178, 0.88)';
    const leftLabel = this.currentLevel.fryerUnlocked
      ? 'P1 PANTRY, FRYER & SPREADS'
      : this.currentLevel.sauces.length > 0
        ? 'P1 PANTRY, CHOP & SPREADS'
        : 'P1 PANTRY & PREP';
    c.fillText(leftLabel, 296, COUNTER_RECT.y + COUNTER_RECT.h - 10);
    c.fillStyle = 'rgba(128, 76, 36, 0.92)';
    const plateWord = this.currentLevel.plateCount === 1 ? '1-PLATE' : `${this.currentLevel.plateCount}-PLATE`;
    c.fillText(`SHARED GRILL & ${plateWord} ASSEMBLY`, 939, COUNTER_RECT.y + COUNTER_RECT.h - 10);
    c.fillStyle = 'rgba(210, 38, 105, 0.88)';
    const rightLabel = this.currentLevel.drinkMachineUnlocked
      ? 'P2 DRINKS, SERVE & SAFETY'
      : 'P2 SERVE BELT & BELL';
    c.fillText(rightLabel, 1604, COUNTER_RECT.y + COUNTER_RECT.h - 10);

    this.backdropCache = off;
    this.backdropCacheKey = key;
  }

  private renderKitchenBackdrop(ctx: CanvasRenderingContext2D): void {
    const key = `${this.currentLevel.level}-${this.currentLevel.plateCount}-${this.currentLevel.fryerUnlocked}-${this.currentLevel.drinkMachineUnlocked}-${this.currentLevel.sauces.length}`;
    if (!this.backdropCache || this.backdropCacheKey !== key) {
      this.buildBackdropCache(key);
    }
    if (this.backdropCache) {
      ctx.drawImage(this.backdropCache, 0, 0);
    }
  }

  private drawStationCover(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    unlockLvl: number,
    compact = false
  ): void {
    // Warm bistro linen cover for stations unlocking in later chapters
    drawRoundedRect(ctx, x + 3, y + 5, w, h, compact ? 14 : 18, 'rgba(30, 16, 8, 0.16)');
    drawRoundedRect(ctx, x, y, w, h, compact ? 14 : 18, '#EFE4D2', '#B79A76', 2.5);

    ctx.save();
    pathRoundedRect(ctx, x + 4, y + 4, w - 8, h - 8, compact ? 10 : 14);
    ctx.clip();
    ctx.strokeStyle = 'rgba(166, 134, 98, 0.16)';
    ctx.lineWidth = 6;
    for (let sx = x - h; sx < x + w + h; sx += 24) {
      ctx.beginPath();
      ctx.moveTo(sx, y);
      ctx.lineTo(sx + h, y + h);
      ctx.stroke();
    }
    ctx.restore();

    // Inner dashed stitching border
    ctx.save();
    ctx.strokeStyle = 'rgba(140, 102, 66, 0.35)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.8;
    pathRoundedRect(ctx, x + 8, y + 8, w - 16, h - 16, compact ? 9 : 12);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#78563A';
    ctx.font = `900 ${compact ? 14 : 16}px "Outfit", sans-serif`;
    ctx.fillText(title, x + w * 0.5, y + h * 0.5 - (compact ? 10 : 12));

    ctx.fillStyle = '#A07855';
    ctx.font = `800 ${compact ? 12 : 13.5}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(`Unlocks Lvl ${unlockLvl}`, x + w * 0.5, y + h * 0.5 + (compact ? 12 : 14));
    ctx.restore();
  }

  private renderStations(ctx: CanvasRenderingContext2D): void {
    const lbl = this.services.input.getButtonLabels();

    // --- 1. Left Ingredient Dispenser Bins (gated by current level) ---
    for (const bin of INGREDIENT_BINS) {
      if (!this.isBinUnlocked(bin.kind)) {
        this.drawStationCover(ctx, bin.x, bin.y, bin.w, bin.h, bin.label, getBinUnlockLevel(bin.kind), true);
        continue;
      }
      drawRoundedRect(ctx, bin.x + 4, bin.y + 6, bin.w, bin.h, 15, 'rgba(30, 16, 8, 0.24)');
      drawRoundedRect(ctx, bin.x, bin.y, bin.w, bin.h, 15, '#FFF7EB', '#7F4F24', 3.2);
      drawRoundedRect(ctx, bin.x + 5, bin.y + 5, bin.w - 10, 24, [10, 10, 4, 4], bin.accent);

      ctx.fillStyle = '#2B1810';
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bin.label, bin.x + bin.w * 0.5, bin.y + 17);

      this.drawIngredientSprite(ctx, bin.kind, bin.x + bin.w * 0.5, bin.y + 65, 0.82, 0);
    }

    // --- 2a. Deep Fryer Station (unlocks Level 16) ---
    if (!this.currentLevel.fryerUnlocked) {
      this.drawStationCover(ctx, FRYER_RECT.x, FRYER_RECT.y, FRYER_RECT.w, FRYER_RECT.h, 'DEEP FRYER', 16);
    } else {
      drawRoundedRect(ctx, FRYER_RECT.x + 6, FRYER_RECT.y + 8, FRYER_RECT.w, FRYER_RECT.h, 18, 'rgba(20, 10, 6, 0.28)');
      drawRoundedRect(ctx, FRYER_RECT.x, FRYER_RECT.y, FRYER_RECT.w, FRYER_RECT.h, 18, '#CBD5E1', '#334155', 4);
      const oilGrad = createLinearGrad(ctx, FRYER_RECT.x, FRYER_RECT.y + 20, FRYER_RECT.x, FRYER_RECT.y + FRYER_RECT.h - 28, [
        { offset: 0, color: '#FDE047' },
        { offset: 0.55, color: '#F59E0B' },
        { offset: 1, color: '#D97706' },
      ]);
      drawRoundedRect(
        ctx,
        FRYER_RECT.x + 18,
        FRYER_RECT.y + 22,
        FRYER_RECT.w - 36,
        FRYER_RECT.h - 54,
        12,
        oilGrad,
        '#92400E',
        3
      );
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = 2;
      for (let bx = FRYER_RECT.x + 36; bx < FRYER_RECT.x + FRYER_RECT.w - 28; bx += 22) {
        ctx.beginPath();
        ctx.moveTo(bx, FRYER_RECT.y + 26);
        ctx.lineTo(bx, FRYER_RECT.y + FRYER_RECT.h - 36);
        ctx.stroke();
      }
      for (let by = FRYER_RECT.y + 42; by < FRYER_RECT.y + FRYER_RECT.h - 38; by += 22) {
        ctx.beginPath();
        ctx.moveTo(FRYER_RECT.x + 24, by);
        ctx.lineTo(FRYER_RECT.x + FRYER_RECT.w - 24, by);
        ctx.stroke();
      }
      for (let b = 0; b < 6; b++) {
        const phase = (this.elapsed * 2.2 + b * 0.77) % 1;
        const rx = FRYER_RECT.x + 42 + ((b * 43) % (FRYER_RECT.w - 84));
        const ry = FRYER_RECT.y + 42 + ((b * 37) % (FRYER_RECT.h - 96));
        ctx.fillStyle = `rgba(255, 253, 230, ${(1 - phase) * 0.72})`;
        ctx.beginPath();
        ctx.arc(rx, ry, 3 + phase * 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      drawRoundedRect(ctx, FRYER_RECT.x + FRYER_RECT.w * 0.5 - 32, FRYER_RECT.y + 6, 64, 12, 5, '#1E293B');
      ctx.fillStyle = '#334155';
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DEEP FRYER · DROP FRIES', FRYER_RECT.x + FRYER_RECT.w * 0.5, FRYER_RECT.y + FRYER_RECT.h - 15);
    }

    // --- 2b. Bamboo Chopping Board + Shiny Chef's Knife (unlocks Level 4) ---
    if (!this.currentLevel.chopBoardUnlocked) {
      this.drawStationCover(ctx, CHOP_BOARD.x, CHOP_BOARD.y, CHOP_BOARD.w, CHOP_BOARD.h, 'CHOP BOARD', 4);
    } else {
      drawRoundedRect(ctx, CHOP_BOARD.x + 6, CHOP_BOARD.y + 8, CHOP_BOARD.w, CHOP_BOARD.h, 18, 'rgba(30, 16, 8, 0.24)');
      const boardGrad = createLinearGrad(ctx, CHOP_BOARD.x, CHOP_BOARD.y, CHOP_BOARD.x + CHOP_BOARD.w, CHOP_BOARD.y + CHOP_BOARD.h, [
        { offset: 0, color: '#E9C48C' },
        { offset: 1, color: '#CCA062' },
      ]);
      drawRoundedRect(ctx, CHOP_BOARD.x, CHOP_BOARD.y, CHOP_BOARD.w, CHOP_BOARD.h, 18, boardGrad, '#7F5539', 4);
      ctx.strokeStyle = 'rgba(127, 85, 57, 0.22)';
      ctx.lineWidth = 2;
      for (let gy = CHOP_BOARD.y + 28; gy < CHOP_BOARD.y + CHOP_BOARD.h - 24; gy += 28) {
        ctx.beginPath();
        ctx.moveTo(CHOP_BOARD.x + 16, gy);
        ctx.lineTo(CHOP_BOARD.x + CHOP_BOARD.w - 16, gy);
        ctx.stroke();
      }
      // Subtle handcrafted knife-scratch marks in the center of the cutting board
      ctx.strokeStyle = 'rgba(112, 68, 38, 0.28)';
      ctx.lineWidth = 1.6;
      const scratches: Array<[number, number, number, number]> = [
        [52, 66, 98, 72],
        [60, 82, 114, 78],
        [46, 98, 102, 104],
        [72, 112, 120, 106],
        [56, 124, 96, 128],
      ];
      for (const [x1, y1, x2, y2] of scratches) {
        ctx.beginPath();
        ctx.moveTo(CHOP_BOARD.x + x1, CHOP_BOARD.y + y1);
        ctx.lineTo(CHOP_BOARD.x + x2, CHOP_BOARD.y + y2);
        ctx.stroke();
      }
      ctx.fillStyle = '#5C3A21';
      ctx.font = '800 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`CHOP BOARD [${lbl.p1Secondary} x1]`, CHOP_BOARD.x + CHOP_BOARD.w * 0.5, CHOP_BOARD.y + CHOP_BOARD.h - 16);

      // Animated Shiny Chef's Knife
      ctx.save();
      const chopSwing = Math.sin(this.knifeChopAnim * Math.PI);
      ctx.translate(
        CHOP_BOARD.x + CHOP_BOARD.w - 34 - chopSwing * 78,
        CHOP_BOARD.y + 80 + chopSwing * 28
      );
      ctx.rotate(-0.35 - chopSwing * 0.95);
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-4, -50);
      ctx.quadraticCurveTo(22, -44, 18, 20);
      ctx.lineTo(-6, 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(4, -36);
      ctx.lineTo(6, 10);
      ctx.stroke();
      drawRoundedRect(ctx, -8, 20, 16, 42, 6, '#3E2723', '#1E110E', 2.5);
      ctx.restore();
    }

    // --- 2c. Wooden Sauce Caddy (Ketchup Lvl 6, Mayo Lvl 7, Mustard Lvl 8) ---
    if (this.currentLevel.sauces.length === 0) {
      this.drawStationCover(ctx, SAUCE_CADDY.x, SAUCE_CADDY.y, SAUCE_CADDY.w, SAUCE_CADDY.h, 'SPREADS BAR', 6);
    } else {
      drawRoundedRect(ctx, SAUCE_CADDY.x + 6, SAUCE_CADDY.y + 8, SAUCE_CADDY.w, SAUCE_CADDY.h, 18, 'rgba(30, 16, 8, 0.24)');
      const caddyGrad = createLinearGrad(ctx, SAUCE_CADDY.x, SAUCE_CADDY.y, SAUCE_CADDY.x, SAUCE_CADDY.y + SAUCE_CADDY.h, [
        { offset: 0, color: '#B07D52' },
        { offset: 1, color: '#7F4F24' },
      ]);
      drawRoundedRect(ctx, SAUCE_CADDY.x, SAUCE_CADDY.y, SAUCE_CADDY.w, SAUCE_CADDY.h, 18, caddyGrad, '#4A2B13', 3.8);
      drawRoundedRect(
        ctx,
        SAUCE_CADDY.x + 10,
        SAUCE_CADDY.y + 38,
        SAUCE_CADDY.w - 20,
        SAUCE_CADDY.h - 74,
        12,
        '#FFF8EE',
        'rgba(127, 79, 36, 0.45)',
        2.5
      );
      ctx.fillStyle = '#FFF7EB';
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SPREADS BAR', SAUCE_CADDY.x + SAUCE_CADDY.w * 0.5, SAUCE_CADDY.y + 21);
      ctx.fillStyle = '#FFE8C2';
      ctx.font = '700 11.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `Grab & Drop / ${lbl.p1Secondary} on Plate`,
        SAUCE_CADDY.x + SAUCE_CADDY.w * 0.5,
        SAUCE_CADDY.y + SAUCE_CADDY.h - 17
      );

      // Show circular slots for all 3 bottle positions (locked ones show subtle unlock level)
      const sauceSlots: Array<{ kind: SauceKind; x: number; y: number }> = [
        { kind: 'ketchup', x: SAUCE_CADDY.x + 52, y: SAUCE_CADDY.y + 114 },
        { kind: 'mayo', x: SAUCE_CADDY.x + 124, y: SAUCE_CADDY.y + 114 },
        { kind: 'mustard', x: SAUCE_CADDY.x + 196, y: SAUCE_CADDY.y + 114 },
      ];
      for (const slot of sauceSlots) {
        const unlocked = this.isSauceUnlocked(slot.kind);
        ctx.save();
        ctx.strokeStyle = unlocked ? 'rgba(127, 79, 36, 0.3)' : 'rgba(148, 118, 86, 0.25)';
        ctx.lineWidth = 2;
        if (!unlocked) ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(slot.x, slot.y + 12, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        if (!unlocked) {
          ctx.fillStyle = '#A07855';
          ctx.font = '800 11px "Outfit", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`Lvl ${getSauceUnlockLevel(slot.kind)}`, slot.x, slot.y + 12);
        }
        ctx.restore();
      }
    }

    // --- 3. Center Sizzling Cast-Iron Grill Pan ---
    drawRoundedRect(ctx, GRILL_RECT.x + 8, GRILL_RECT.y + 10, GRILL_RECT.w, GRILL_RECT.h, 22, 'rgba(20, 10, 6, 0.32)');
    drawRoundedRect(ctx, GRILL_RECT.x, GRILL_RECT.y, GRILL_RECT.w, GRILL_RECT.h, 22, '#2B2D3B', '#181924', 5);

    const coilPulse = 0.72 + 0.28 * Math.sin(this.elapsed * 4.5);
    drawAdditiveGlow(
      ctx,
      GRILL_RECT.x + GRILL_RECT.w * 0.5,
      GRILL_RECT.y + GRILL_RECT.h * 0.5,
      205,
      '#FF6B35',
      0.24 * coilPulse + this.fireLevel * 0.2
    );

    ctx.save();
    for (let cy = GRILL_RECT.y + 38; cy <= GRILL_RECT.y + GRILL_RECT.h - 38; cy += 48) {
      withGlow(ctx, '#FF5722', 12, () => {
        drawRoundedRect(
          ctx,
          GRILL_RECT.x + 28,
          cy,
          GRILL_RECT.w - 56,
          12,
          6,
          `rgba(255, 118, 52, ${0.65 + coilPulse * 0.3})`
        );
      });
    }
    ctx.fillStyle = '#1E202B';
    for (let gx = GRILL_RECT.x + 26; gx < GRILL_RECT.x + GRILL_RECT.w - 20; gx += 32) {
      ctx.fillRect(gx, GRILL_RECT.y + 16, 10, GRILL_RECT.h - 32);
    }
    ctx.restore();

    // Rising curly translucent steam wisps above grill
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 250, 240, 0.24)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let s = 0; s < 4; s++) {
      const sx = GRILL_RECT.x + 75 + s * 95;
      const phase = this.elapsed * 2.6 + s * 1.4;
      const baseY = GRILL_RECT.y + 55 - ((phase * 28) % 60);
      ctx.globalAlpha = Math.max(0, 0.32 - ((phase * 28) % 60) / 190);
      ctx.beginPath();
      ctx.moveTo(sx, baseY + 34);
      ctx.bezierCurveTo(sx - 16, baseY + 20, sx + 16, baseY + 8, sx - 4, baseY - 12);
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = '#7C2D12';
    ctx.font = '800 13px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    const grillHint = this.isBurnEnabled()
      ? `SIZZLING GRILL  ·  FLIP [${lbl.p1Secondary} / ${lbl.p2Secondary}]`
      : `COZY GRILL (NO BURN)  ·  FLIP [${lbl.p1Secondary} / ${lbl.p2Secondary}]`;
    ctx.fillText(grillHint, GRILL_RECT.x + GRILL_RECT.w * 0.5, GRILL_RECT.y + GRILL_RECT.h + 15);

    // --- 3b. Golden Co-Op Pass Tray ---
    drawRoundedRect(
      ctx,
      PASS_ZONE.x,
      PASS_ZONE.y,
      PASS_ZONE.w,
      PASS_ZONE.h,
      18,
      'rgba(255, 215, 102, 0.16)',
      'rgba(217, 119, 6, 0.45)',
      2.5
    );
    ctx.fillStyle = '#92400E';
    ctx.font = '800 13px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CO-OP PASS TRAY', PASS_ZONE.x + PASS_ZONE.w * 0.5, PASS_ZONE.y + 24);
    ctx.fillStyle = 'rgba(146, 64, 14, 0.65)';
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Drop & Scoop +$50 Teamwork!', PASS_ZONE.x + PASS_ZONE.w * 0.5, PASS_ZONE.y + PASS_ZONE.h - 18);

    // --- 4. Center Prep / Assembly Marble Counter (1, 2, or 3 Active Plate Slots!) ---
    drawRoundedRect(
      ctx,
      PREP_RECT.x,
      PREP_RECT.y,
      PREP_RECT.w,
      PREP_RECT.h,
      20,
      'rgba(255, 253, 248, 0.74)',
      'rgba(169, 113, 75, 0.42)',
      3
    );
    ctx.fillStyle = '#8C5E3C';
    ctx.font = '800 14px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    const pCount = this.currentLevel.plateCount;
    const prepLabel =
      pCount === 1
        ? 'ASSEMBLY COUNTER  ·  1 PLATE'
        : pCount === 2
          ? 'ASSEMBLY COUNTER  ·  2 PLATES'
          : 'ASSEMBLY COUNTER  ·  3 PLATES FOR MULTI-BURGER ORDERS';
    ctx.fillText(prepLabel, PREP_RECT.x + PREP_RECT.w * 0.5, PREP_RECT.y + 24);

    const activeSlotIndices = this.getActivePlateSlotIndices();
    for (const slotIdx of activeSlotIndices) {
      const slot = PLATE_SLOTS[slotIdx];
      ctx.strokeStyle = 'rgba(140, 94, 60, 0.24)';
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, 74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // --- 5. Right Side: Delivery Conveyor Belt ---
    drawRoundedRect(ctx, BELT_RECT.x + 6, BELT_RECT.y + 8, BELT_RECT.w, BELT_RECT.h, 18, 'rgba(20, 10, 6, 0.3)');
    drawRoundedRect(ctx, BELT_RECT.x, BELT_RECT.y, BELT_RECT.w, BELT_RECT.h, 18, '#2D3142', '#1B1E2B', 4.5);

    ctx.save();
    pathRoundedRect(ctx, BELT_RECT.x + 12, BELT_RECT.y + 14, BELT_RECT.w - 24, BELT_RECT.h - 28, 12);
    ctx.clip();
    ctx.fillStyle = '#3D4259';
    ctx.fillRect(BELT_RECT.x, BELT_RECT.y, BELT_RECT.w, BELT_RECT.h);

    ctx.strokeStyle = 'rgba(255, 209, 102, 0.38)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const cy = BELT_RECT.y + BELT_RECT.h * 0.5;
    for (let bx = BELT_RECT.x - 44 + this.beltScroll; bx < BELT_RECT.x + BELT_RECT.w + 44; bx += 44) {
      ctx.beginPath();
      ctx.moveTo(bx - 16, cy - 34);
      ctx.lineTo(bx + 12, cy);
      ctx.lineTo(bx - 16, cy + 34);
      ctx.stroke();
    }
    ctx.restore();

    drawRoundedRect(
      ctx,
      BELT_RECT.x + BELT_RECT.w - 30,
      BELT_RECT.y - 6,
      36,
      BELT_RECT.h + 12,
      10,
      '#10B981',
      '#065F46',
      3.5
    );
    const beltLabel =
      this.currentLevel.fryerUnlocked && this.currentLevel.drinkMachineUnlocked
        ? 'SERVE BELT · BURGERS, FRIES & DRINKS'
        : this.currentLevel.drinkMachineUnlocked
          ? 'SERVE BELT · BURGERS & DRINKS'
          : 'SERVE BELT · DROP PLATED BURGERS';
    drawOutlinedText(ctx, beltLabel, BELT_RECT.x + BELT_RECT.w * 0.46, BELT_RECT.y + 30, {
      font: '900 14px "Outfit", sans-serif',
      fill: '#FFD166',
      stroke: '#1B1E2B',
      strokeWidth: 4,
    });

    // --- 5b. Retro 3-Flavor Cold Drink Soda Fountain (Cola Lvl 11, Orange Lvl 13, Berry Lvl 14) ---
    if (!this.currentLevel.drinkMachineUnlocked) {
      this.drawStationCover(ctx, DRINK_RECT.x, DRINK_RECT.y, DRINK_RECT.w, DRINK_RECT.h, 'COLD DRINKS', 11);
    } else {
      const unlockedDrinks = this.currentLevel.drinks;
      // Detect if a hand is hovering over the fountain to highlight the selected flavor tap
      let hoveredFlavor: DrinkFlavor | null = null;
      if (pointInRect(this.rightHand.x, this.rightHand.y, DRINK_RECT.x, DRINK_RECT.y, DRINK_RECT.w, DRINK_RECT.h)) {
        hoveredFlavor = this.getDrinkFlavorAtPosition(this.rightHand.x);
      } else if (
        pointInRect(this.leftHand.x, this.leftHand.y, DRINK_RECT.x, DRINK_RECT.y, DRINK_RECT.w, DRINK_RECT.h)
      ) {
        hoveredFlavor = this.getDrinkFlavorAtPosition(this.leftHand.x);
      }

      drawRoundedRect(ctx, DRINK_RECT.x + 6, DRINK_RECT.y + 8, DRINK_RECT.w, DRINK_RECT.h, 18, 'rgba(20, 10, 6, 0.28)');
      const sodaBodyGrad = createLinearGrad(ctx, DRINK_RECT.x, DRINK_RECT.y, DRINK_RECT.x, DRINK_RECT.y + DRINK_RECT.h, [
        { offset: 0, color: '#0EA5E9' },
        { offset: 0.42, color: '#0369A1' },
        { offset: 1, color: '#1E293B' },
      ]);
      drawRoundedRect(ctx, DRINK_RECT.x, DRINK_RECT.y, DRINK_RECT.w, DRINK_RECT.h, 18, sodaBodyGrad, '#0F172A', 4);

      // Header marquee
      drawRoundedRect(ctx, DRINK_RECT.x + 12, DRINK_RECT.y + 10, DRINK_RECT.w - 24, 28, 8, '#0F172A', '#38BDF8', 2);
      drawOutlinedText(
        ctx,
        unlockedDrinks.length === 1 ? 'COLD COLA FOUNTAIN' : `COLD DRINKS (${unlockedDrinks.length} FLAVORS)`,
        DRINK_RECT.x + DRINK_RECT.w * 0.5,
        DRINK_RECT.y + 25,
        {
          font: '900 13px "Outfit", sans-serif',
          fill: '#7DD3FC',
        }
      );

      // Dynamic wide flavor tap zones matching getDrinkFlavorAtPosition(x)
      const zonePad = 12;
      const zoneGap = 6;
      const tapCount = unlockedDrinks.length;
      const zoneW = (DRINK_RECT.w - zonePad * 2 - zoneGap * (tapCount - 1)) / tapCount;
      for (let i = 0; i < tapCount; i++) {
        const flavor = unlockedDrinks[i];
        const meta = DRINK_FLAVOR_META[flavor];
        const zx = DRINK_RECT.x + zonePad + i * (zoneW + zoneGap);
        const zy = DRINK_RECT.y + 44;
        const zh = 50;
        const isActive =
          (this.drinkMachine.filling && this.drinkMachine.flavor === flavor) || hoveredFlavor === flavor;

        drawRoundedRect(
          ctx,
          zx,
          zy,
          zoneW,
          zh,
          9,
          isActive ? meta.cupColor : '#0F172A',
          isActive ? '#FFFFFF' : meta.cupColor,
          isActive ? 3 : 2
        );
        // Nozzle nub at bottom of tap
        drawRoundedRect(ctx, zx + zoneW * 0.5 - 7, zy + zh - 4, 14, 10, 3, '#E2E8F0', '#0F172A', 1.5);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `900 ${tapCount === 3 ? 12 : 14}px "Outfit", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tapCount === 3 ? meta.label : meta.label, zx + zoneW * 0.5, zy + 22);
      }

      // Recessed stainless drip tray
      drawRoundedRect(
        ctx,
        DRINK_RECT.x + 22,
        DRINK_RECT.y + 108,
        DRINK_RECT.w - 44,
        78,
        12,
        '#1E293B',
        '#64748B',
        2.5
      );
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 2;
      for (let gx = DRINK_RECT.x + 38; gx < DRINK_RECT.x + DRINK_RECT.w - 34; gx += 16) {
        ctx.beginPath();
        ctx.moveTo(gx, DRINK_RECT.y + 162);
        ctx.lineTo(gx, DRINK_RECT.y + 180);
        ctx.stroke();
      }

      // Live pouring animation with active flavor colors!
      if (this.drinkMachine.filling) {
        const meta = DRINK_FLAVOR_META[this.drinkMachine.flavor];
        const flavorIdx = Math.max(0, unlockedDrinks.indexOf(this.drinkMachine.flavor));
        const streamX =
          tapCount === 1
            ? DRINK_TRAY_POS.x
            : DRINK_RECT.x + zonePad + flavorIdx * (zoneW + zoneGap) + zoneW * 0.5;

        ctx.strokeStyle = meta.cupColor;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(streamX, DRINK_RECT.y + 100);
        ctx.lineTo(DRINK_TRAY_POS.x, DRINK_TRAY_POS.y - 6);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(streamX, DRINK_RECT.y + 100);
        ctx.lineTo(DRINK_TRAY_POS.x, DRINK_TRAY_POS.y - 6);
        ctx.stroke();

        const p = Math.min(1, this.drinkMachine.progress);
        drawRoundedRect(
          ctx,
          DRINK_TRAY_POS.x - 18,
          DRINK_TRAY_POS.y - 22,
          36,
          42,
          [4, 4, 8, 8],
          '#F8FAFC',
          meta.strokeColor,
          3
        );
        drawRoundedRect(
          ctx,
          DRINK_TRAY_POS.x - 14,
          DRINK_TRAY_POS.y + 16 - 32 * p,
          28,
          32 * p,
          4,
          meta.cupColor
        );
        drawRoundedRect(ctx, DRINK_RECT.x + 30, DRINK_RECT.y + 193, DRINK_RECT.w - 60, 11, 5.5, '#0F172A');
        drawRoundedRect(ctx, DRINK_RECT.x + 30, DRINK_RECT.y + 193, (DRINK_RECT.w - 60) * p, 11, 5.5, meta.cupColor);
      } else {
        ctx.fillStyle = '#BAE6FD';
        ctx.font = '800 12px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        const hintTxt =
          hoveredFlavor && tapCount > 1
            ? `POUR ${DRINK_FLAVOR_META[hoveredFlavor].label} [${lbl.p2Primary} / ${lbl.p2Secondary}]`
            : tapCount > 1
              ? `HOVER FLAVOR + [${lbl.p2Primary} / ${lbl.p2Secondary}]`
              : `TAP [${lbl.p2Primary} / ${lbl.p2Secondary}] TO POUR`;
        ctx.fillText(hintTxt, DRINK_RECT.x + DRINK_RECT.w * 0.5, DRINK_RECT.y + DRINK_RECT.h - 14);
      }
    }

    // --- 5c. Dynamic Level Kitchen Guide under Drink Fountain ---
    const guideX = 1364;
    const guideY = 640;
    const guideW = 248;
    const guideH = 226;
    drawRoundedRect(ctx, guideX, guideY, guideW, guideH, 16, 'rgba(255, 249, 238, 0.88)', 'rgba(169, 113, 75, 0.48)', 2.5);
    ctx.fillStyle = '#7C2D12';
    ctx.font = '900 13px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`LVL ${this.currentLevel.level} CHEF NOTES`, guideX + guideW * 0.5, guideY + 24);
    ctx.textAlign = 'left';
    ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';

    const tips: Array<{ col: string; text: string }> = [
      { col: '#EA580C', text: 'Grill Patty → Stack on Bun' },
    ];
    if (this.currentLevel.chopBoardUnlocked) {
      tips.push({ col: '#EF4444', text: `Tomato: Chop [${lbl.p1Secondary}] x1` });
    }
    if (this.currentLevel.sauces.length > 0) {
      tips.push({ col: '#DC2626', text: `Spreads: Drop or ${lbl.p1Secondary} Plate` });
    }
    if (this.currentLevel.drinkMachineUnlocked) {
      tips.push({
        col: '#0284C7',
        text:
          this.currentLevel.drinks.length > 1
            ? `Drinks: Aim Tap + ${lbl.p2Primary} → Belt`
            : `Cola: Tap ${lbl.p2Primary}/${lbl.p2Secondary} → Belt`,
      });
    }
    if (this.currentLevel.fryerUnlocked) {
      tips.push({ col: '#D97706', text: 'Fries: Fryer (4s) → Belt' });
    }
    if (this.currentLevel.maxBurgersPerOrder > 1) {
      tips.push({ col: '#9333EA', text: 'Multi-Order: Serve each!' });
    } else if (tips.length < 4 && this.isBinUnlocked('lettuce-shredded')) {
      tips.push({ col: '#059669', text: 'Lettuce: Ready to stack!' });
    }
    if (tips.length < 4) {
      tips.push({ col: '#059669', text: `Serve: Belt or Bell [${lbl.p2Secondary}]` });
    }
    if (tips.length < 5) {
      tips.push({ col: '#D97706', text: 'High-Five Ring = +$150!' });
    }
    tips.slice(0, 5).forEach((tip, idx) => {
      const ty = guideY + 58 + idx * 34;
      ctx.fillStyle = tip.col;
      ctx.beginPath();
      ctx.arc(guideX + 20, ty, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#451A03';
      ctx.fillText(tip.text, guideX + 34, ty);
    });

    // --- 6. Shiny Brass Serving Bell ---
    const bBounce = Math.sin(this.bellBounce * Math.PI) * 12;
    ctx.save();
    ctx.translate(BELL_POS.x, BELL_POS.y - bBounce);
    ctx.fillStyle = 'rgba(20, 10, 6, 0.28)';
    ctx.beginPath();
    ctx.arc(4, 8 + bBounce, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const bellGrad = createLinearGrad(ctx, -30, -30, 30, 30, [
      { offset: 0, color: '#FFF3B0' },
      { offset: 0.45, color: '#FFD166' },
      { offset: 1, color: '#D97706' },
    ]);
    ctx.fillStyle = bellGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 33, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#5C3A21';
    ctx.font = '800 13px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`BELL [${lbl.p2Secondary}]`, BELL_POS.x, BELL_POS.y + 58);

    // --- 7. Extinguisher Holster Ring (active only when fires are enabled) ---
    ctx.save();
    if (this.isFireEnabled()) {
      ctx.strokeStyle = this.fireLevel > 0 ? '#EF4444' : 'rgba(239, 68, 68, 0.35)';
      ctx.lineWidth = this.fireLevel > 0 ? 4 : 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(EXTINGUISHER_HOME.x, EXTINGUISHER_HOME.y, 42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#991B1B';
      ctx.font = '800 12.5px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('FIRE FOAM', EXTINGUISHER_HOME.x, EXTINGUISHER_HOME.y + 56);
    } else {
      ctx.strokeStyle = 'rgba(140, 102, 66, 0.25)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(EXTINGUISHER_HOME.x, EXTINGUISHER_HOME.y, 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#A07855';
      ctx.font = '800 11.5px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FIRE FOAM', EXTINGUISHER_HOME.x, EXTINGUISHER_HOME.y - 7);
      ctx.fillText(this.career.cozyAssist ? 'Cozy Safe' : 'Lvl 25', EXTINGUISHER_HOME.x, EXTINGUISHER_HOME.y + 10);
    }
    ctx.restore();

    // --- 8. Stainless Trash Bin ---
    ctx.save();
    ctx.translate(TRASH_POS.x, TRASH_POS.y);
    ctx.fillStyle = 'rgba(20, 10, 6, 0.3)';
    ctx.beginPath();
    ctx.arc(5, 8, TRASH_POS.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#64748B';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, TRASH_POS.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(0, 0, TRASH_POS.r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.font = '900 14px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TRASH', 0, 1);
    ctx.restore();
  }

  private renderOliveOilSlick(ctx: CanvasRenderingContext2D): void {
    if (this.oilTimer <= 0) return;
    const alpha = Math.min(1, this.oilTimer * 0.6);
    ctx.save();
    ctx.globalAlpha = 0.56 * alpha;
    ctx.translate(this.oilPos.x, this.oilPos.y);

    const oilGrad = createLinearGrad(ctx, -this.oilPos.rx, -this.oilPos.ry, this.oilPos.rx, this.oilPos.ry, [
      { offset: 0, color: '#FDE047' },
      { offset: 0.5, color: '#EAB308' },
      { offset: 1, color: '#CA8A04' },
    ]);
    ctx.fillStyle = oilGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, this.oilPos.rx, this.oilPos.ry, 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Gleaming specular ripples
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(-65, -28, 48, 16, -0.15, 0, Math.PI * 1.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(85, 32, 34, 12, 0.2, 0, Math.PI * 1.3);
    ctx.stroke();
    ctx.restore();
  }

  private renderHighFiveZone(ctx: CanvasRenderingContext2D): void {
    if (!this.highFiveActive) return;
    const { x, y } = this.highFivePos;
    const pulse = 1 + Math.sin(this.elapsed * 9) * 0.08;
    const ratio = Math.max(0, Math.min(1, this.highFiveTimer / 11.5));

    ctx.save();
    drawAdditiveGlow(ctx, x, y, 165 * pulse, PALETTE.gold, 0.32);

    ctx.translate(x, y);
    ctx.scale(pulse, pulse);

    ctx.fillStyle = 'rgba(255, 209, 102, 0.22)';
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 86, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Countdown progress ring
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 96, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
    ctx.stroke();

    drawOutlinedText(ctx, 'HIGH-FIVE!', 0, -10, {
      font: '900 24px "Outfit", sans-serif',
      fill: '#FFFDF7',
      stroke: '#78350F',
      strokeWidth: 5,
    });
    drawOutlinedText(ctx, 'BOTH HANDS HERE', 0, 20, {
      font: '800 14px "Outfit", sans-serif',
      fill: PALETTE.gold,
      stroke: '#1E1B2E',
      strokeWidth: 4,
    });
    ctx.restore();
  }

  private renderHandGrabHints(ctx: CanvasRenderingContext2D): void {
    const pulse = Math.sin(this.elapsed * 10);

    for (const hand of [this.leftHand, this.rightHand]) {
      // --- A. HOLDING AN OBJECT: Draw Forgiving Drop Magnetism Landing Ring! ---
      const heldItem = this.items.find((it) => it.heldBy === hand.id);
      const heldPlate = this.plates.find((p) => p.heldBy === hand.id);
      const heldBottle = this.sauceBottles.find((b) => b.heldBy === hand.id);

      if (heldItem || heldPlate || heldBottle) {
        let dropX = 0;
        let dropY = 0;
        let dropR = 0;
        let dropCol: string = PALETTE.emerald;
        let dropLabel = '';

        if (heldBottle) {
          let bestD = 136;
          for (const p of this.plates) {
            if (p.delivering) continue;
            const d = Math.hypot(hand.x - p.x, hand.y - p.y);
            if (d < bestD) {
              bestD = d;
              dropX = p.x;
              dropY = p.y;
              dropR = 72;
              dropCol = heldBottle.color;
              dropLabel = 'SQUIRT!';
            }
          }
        } else if (heldPlate && heldPlate.layers.length > 0) {
          if (pointInRect(hand.x, hand.y, BELT_RECT.x - 34, BELT_RECT.y - 34, BELT_RECT.w + 68, BELT_RECT.h + 68)) {
            dropX = Math.max(BELT_RECT.x + 56, Math.min(BELT_RECT.x + BELT_RECT.w - 56, hand.x));
            dropY = BELT_RECT.y + BELT_RECT.h * 0.5;
            dropR = 72;
            dropCol = PALETTE.emerald;
            dropLabel = 'SERVE!';
          }
        } else if (heldItem) {
          const isStackable =
            heldItem.kind === 'bun' ||
            heldItem.kind === 'patty-cooked' ||
            heldItem.kind === 'patty-burnt' ||
            heldItem.kind === 'cheese' ||
            heldItem.kind === 'tomato-sliced' ||
            heldItem.kind === 'lettuce-shredded' ||
            heldItem.kind === 'lettuce-whole';

          if (isStackable) {
            let bestD = 112;
            for (const p of this.plates) {
              if (p.delivering || p.layers.length >= 11) continue;
              const d = Math.hypot(hand.x - p.x, hand.y - p.y);
              if (d < bestD) {
                bestD = d;
                dropX = p.x;
                dropY = p.y;
                dropR = 70;
                dropCol = PALETTE.emerald;
                dropLabel = 'STACK!';
              }
            }
          }
          if (
            dropR === 0 &&
            heldItem.kind === 'patty-raw' &&
            pointInRect(hand.x, hand.y, GRILL_RECT.x - 42, GRILL_RECT.y - 42, GRILL_RECT.w + 84, GRILL_RECT.h + 84)
          ) {
            dropX = Math.max(GRILL_RECT.x + 56, Math.min(GRILL_RECT.x + GRILL_RECT.w - 56, hand.x));
            dropY = Math.max(GRILL_RECT.y + 52, Math.min(GRILL_RECT.y + GRILL_RECT.h - 52, hand.y));
            dropR = 46;
            dropCol = '#FF9F43';
            dropLabel = 'GRILL!';
          }
          if (
            dropR === 0 &&
            this.currentLevel.fryerUnlocked &&
            heldItem.kind === 'fries-raw' &&
            pointInRect(hand.x, hand.y, FRYER_RECT.x - 46, FRYER_RECT.y - 46, FRYER_RECT.w + 92, FRYER_RECT.h + 92)
          ) {
            dropX = Math.max(FRYER_RECT.x + 62, Math.min(FRYER_RECT.x + FRYER_RECT.w - 62, hand.x));
            dropY = Math.max(FRYER_RECT.y + 62, Math.min(FRYER_RECT.y + FRYER_RECT.h - 56, hand.y));
            dropR = 48;
            dropCol = '#FACC15';
            dropLabel = 'FRY!';
          }
          if (
            dropR === 0 &&
            this.currentLevel.chopBoardUnlocked &&
            (heldItem.kind === 'tomato-whole' || heldItem.kind === 'lettuce-whole') &&
            pointInRect(hand.x, hand.y, CHOP_BOARD.x - 46, CHOP_BOARD.y - 46, CHOP_BOARD.w + 92, CHOP_BOARD.h + 92)
          ) {
            dropX = CHOP_BOARD.x + CHOP_BOARD.w * 0.44;
            dropY = CHOP_BOARD.y + CHOP_BOARD.h * 0.52;
            dropR = 46;
            dropCol = '#38BDF8';
            dropLabel = 'CHOP!';
          }
          if (
            dropR === 0 &&
            (heldItem.kind === 'fries-cooked' || getDrinkFlavorFromKind(heldItem.kind) !== null) &&
            pointInRect(hand.x, hand.y, BELT_RECT.x - 36, BELT_RECT.y - 36, BELT_RECT.w + 72, BELT_RECT.h + 72)
          ) {
            dropX = Math.max(BELT_RECT.x + 48, Math.min(BELT_RECT.x + BELT_RECT.w - 56, hand.x));
            dropY = BELT_RECT.y + BELT_RECT.h * 0.5;
            dropR = 54;
            dropCol = PALETTE.emerald;
            dropLabel = 'SERVE!';
          }
        }

        if (dropR > 0) {
          ctx.save();
          drawAdditiveGlow(ctx, dropX, dropY, dropR * 1.45, dropCol, 0.24 + pulse * 0.06);
          ctx.strokeStyle = dropCol;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(dropX, dropY, dropR + pulse * 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (dropLabel) {
            drawOutlinedText(ctx, dropLabel, dropX, dropY - dropR - 14, {
              font: '900 15px "Outfit", sans-serif',
              fill: '#FFFFFF',
              stroke: '#0F172A',
              strokeWidth: 4,
            });
          }
          ctx.restore();
        }
        continue;
      }

      // --- B. EMPTY HAND: Check Alley-Oop Mid-Air Catch Window FIRST! ---
      let alleyItem: KitchenItem | null = null;
      let alleyDist = 175;
      for (const item of this.items) {
        if (item.delivering || item.heldBy !== 0) continue;
        if (item.thrownBy === 0 || item.thrownBy === hand.id || item.z <= 2) continue;
        const d = Math.hypot(item.x - hand.x, item.y - hand.y);
        if (d < alleyDist) {
          alleyDist = d;
          alleyItem = item;
        }
      }
      if (alleyItem) {
        ctx.save();
        drawAdditiveGlow(ctx, alleyItem.x, alleyItem.y - alleyItem.z * 0.85, 86, PALETTE.gold, 0.32);
        ctx.strokeStyle = PALETTE.gold;
        ctx.lineWidth = 4.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(alleyItem.x, alleyItem.y - alleyItem.z * 0.85, 52 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        drawOutlinedText(ctx, 'CATCH!', alleyItem.x, alleyItem.y - alleyItem.z * 0.85 - 58, {
          font: '900 18px "Outfit", sans-serif',
          fill: PALETTE.gold,
          stroke: '#451A03',
          strokeWidth: 4,
        });
        ctx.restore();
        continue;
      }

      // --- C. SMART GRAB HIGHLIGHT: Pulsing Cyan (P1) / Coral (P2) Selection Halo ---
      let targetX = 0;
      let targetY = 0;
      let targetR = 0;
      let bestDist = 100;

      for (const item of this.items) {
        if (item.delivering || item.ignoreGrabTimer > 0 || item.heldBy === hand.id) continue;
        const d = Math.hypot(item.x - hand.x, item.y - hand.y);
        if (d < bestDist) {
          bestDist = d;
          targetX = item.x;
          targetY = item.y - item.z * 0.85;
          targetR = 40;
        }
      }

      for (const b of this.sauceBottles) {
        if (b.ignoreGrabTimer > 0 || b.heldBy === hand.id) continue;
        const d = Math.hypot(b.x - hand.x, b.y - hand.y);
        if (d < Math.min(82, bestDist)) {
          bestDist = d;
          targetX = b.x;
          targetY = b.y;
          targetR = 36;
        }
      }

      if (targetR === 0) {
        for (const plate of this.plates) {
          if (plate.delivering || plate.ignoreGrabTimer > 0 || plate.heldBy === hand.id) continue;
          const d = Math.hypot(plate.x - hand.x, plate.y - hand.y);
          if (d < bestDist + 14) {
            bestDist = d;
            targetX = plate.x;
            targetY = plate.y;
            targetR = 68;
          }
        }
      }

      if (
        targetR === 0 &&
        this.isFireEnabled() &&
        this.extinguisher.heldBy === 0 &&
        Math.hypot(this.extinguisher.x - hand.x, this.extinguisher.y - hand.y) < 112
      ) {
        targetX = this.extinguisher.x;
        targetY = this.extinguisher.y;
        targetR = 44;
      }

      if (targetR === 0) {
        for (const bin of INGREDIENT_BINS) {
          if (!this.isBinUnlocked(bin.kind)) continue;
          if (pointInRect(hand.x, hand.y, bin.x - 10, bin.y - 8, bin.w + 20, bin.h + 16)) {
            targetX = bin.x + bin.w * 0.5;
            targetY = bin.y + bin.h * 0.5;
            targetR = 54;
            break;
          }
        }
      }

      if (targetR > 0) {
        ctx.save();
        drawAdditiveGlow(ctx, targetX, targetY, targetR * 1.35, hand.color, 0.2 + pulse * 0.05);
        ctx.strokeStyle = hand.color;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 7]);
        ctx.beginPath();
        ctx.arc(targetX, targetY, targetR + pulse * 3.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }
  }

  private renderPlates(ctx: CanvasRenderingContext2D): void {
    for (const plate of this.plates) {
      ctx.save();
      const lift = plate.liftLerp;
      const liftScale = 1 + lift * 0.12;
      const bounceScale = 1 + Math.sin(plate.bounce * Math.PI) * 0.16;

      // Soft elevated 3D shadow shifts down-right & softens when lifted!
      ctx.fillStyle = `rgba(25, 14, 8, ${0.28 - lift * 0.1})`;
      ctx.beginPath();
      ctx.ellipse(plate.x + 5 + lift * 15, plate.y + 8 + lift * 24, 66 * (1 - lift * 0.06), 62 * (1 - lift * 0.06), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(plate.x, plate.y - lift * 16);
      ctx.scale(bounceScale * liftScale, bounceScale * liftScale);

      // Ceramic plate with subtle cream shading
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 64, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner rim ring
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.stroke();

      // Render stacked burger layers bottom-to-top (cheese melts & droops when stacked on a hot patty!)
      const step = plate.layers.length > 6 ? 10 : 12.5;
      plate.layers.forEach((layer, idx) => {
        const ly = 16 - idx * step;
        const onHotPatty = layer === 'cheese' && idx > 0 && plate.layers[idx - 1] === 'patty-cooked';
        this.drawStackLayer(ctx, layer, 0, ly, 1.02, onHotPatty);
      });

      ctx.restore();
    }
  }

  private renderItems(ctx: CanvasRenderingContext2D): void {
    // Sort by z so flying & lifted items render above counter items
    const sorted = [...this.items].sort((a, b) => a.z - b.z);

    for (const it of sorted) {
      // Subtle dotted motion trail behind Alley-Oop thrown items!
      if (it.trail.length > 1) {
        ctx.save();
        for (let t = 0; t < it.trail.length; t++) {
          const pt = it.trail[t];
          const frac = (t + 1) / it.trail.length;
          ctx.fillStyle = it.thrownBy === 1 ? `rgba(43, 217, 254, ${frac * 0.65})` : `rgba(255, 107, 139, ${frac * 0.65})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3.5 + frac * 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.save();
      const lift = it.liftLerp;
      // Ground shadow shifts down-right & softens smoothly when lifted by a hand or tossed!
      const shadowScale = Math.max(0.55, 1 - it.z / 320);
      const shadowAlpha = Math.max(0.14, 0.28 - lift * 0.11);
      ctx.fillStyle = `rgba(22, 12, 6, ${shadowAlpha})`;
      ctx.beginPath();
      ctx.ellipse(
        it.x + 4 + lift * 14,
        it.y + 10 + lift * 22,
        32 * shadowScale,
        20 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      const scale = 1 + lift * 0.12 + it.z * 0.002;
      const sqX = 1 + Math.sin(it.squish * Math.PI) * 0.22;
      const sqY = 1 - Math.sin(it.squish * Math.PI) * 0.17;

      ctx.translate(it.x, it.y - it.z * 0.85 - lift * 6);
      ctx.scale(scale * sqX, scale * sqY);
      this.drawIngredientSprite(ctx, it.kind, 0, 0, 1.0, it.rotation, it.cookProgress, it.burnProgress);

      // Smooth wispy curling Bezier steam ribbons rising from hot cooked food!
      if ((it.kind === 'patty-cooked' || it.kind === 'fries-cooked') && it.heldBy === 0 && it.z < 4) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 250, 240, 0.42)';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        for (let s = 0; s < 2; s++) {
          const sx = (s === 0 ? -12 : 12);
          const phase = (this.elapsed * 2.4 + it.id * 0.7 + s * 1.1) % 1;
          const sy = -18 - phase * 26;
          ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.55;
          ctx.beginPath();
          ctx.moveTo(sx, sy + 14);
          ctx.bezierCurveTo(sx - 8, sy + 6, sx + 8, sy - 4, sx - 2, sy - 12);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Cook / Fryer / Burn progress rings + Urgent Burn Telegraph!
      if ((it.kind === 'patty-raw' || it.kind === 'fries-raw') && it.cookProgress > 0.02) {
        this.drawProgressRing(ctx, 0, -46, it.cookProgress, PALETTE.amber, PALETTE.emerald);
      } else if (it.kind === 'patty-cooked' && it.burnProgress > 0.05) {
        this.drawProgressRing(ctx, 0, -46, it.burnProgress, PALETTE.gold, '#EF4444');

        // Flashing pulsing red "🔥 FLIP/GRAB!" warning when within 2.5s of burning!
        const secsLeft = (1 - it.burnProgress) * this.currentLevel.burnSeconds;
        if (this.isBurnEnabled() && secsLeft <= 2.5 && it.heldBy === 0) {
          const blink = 0.65 + 0.35 * Math.sin(this.elapsed * 20);
          ctx.save();
          ctx.scale(0.95 + blink * 0.12, 0.95 + blink * 0.12);
          drawRoundedRect(ctx, -56, -88, 112, 26, 8, `rgba(220, 38, 38, ${0.85 + blink * 0.15})`, '#FEF08A', 2.2);
          drawOutlinedText(ctx, '🔥 FLIP/GRAB!', 0, -75, {
            font: '900 13px "Outfit", sans-serif',
            fill: '#FFFFFF',
            stroke: '#450A0A',
            strokeWidth: 3,
          });
          ctx.restore();
        }
      }

      ctx.restore();
    }
  }

  private renderSauceBottles(ctx: CanvasRenderingContext2D): void {
    for (const b of this.sauceBottles) {
      ctx.save();
      const heldLift = b.heldBy !== 0 ? 1 : 0;
      const squeeze = Math.sin(b.squirtAnim * Math.PI);
      const liftScale = 1 + heldLift * 0.12;
      const sx = (1 + squeeze * 0.22) * liftScale;
      const sy = (1 - squeeze * 0.18) * liftScale;

      // Ground shadow shifts further down-right & softens when lifted!
      ctx.fillStyle = `rgba(22, 12, 6, ${0.26 - heldLift * 0.1})`;
      ctx.beginPath();
      ctx.ellipse(b.x + 4 + heldLift * 14, b.y + 26 + heldLift * 20, 22, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(b.x, b.y - heldLift * 18);
      if (b.heldBy !== 0) {
        ctx.rotate(b.heldBy === 1 ? 0.42 : -0.42);
      }
      ctx.scale(sx, sy);

      // Pointed squeeze nozzle cap
      ctx.fillStyle = b.color;
      ctx.strokeStyle = b.stroke;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-10, -24);
      ctx.lineTo(0, -44);
      ctx.lineTo(10, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cap collar
      drawRoundedRect(ctx, -14, -27, 28, 9, 4, '#FFFDF7', b.stroke, 2.5);

      // Chunky bottle body
      drawRoundedRect(ctx, -20, -20, 40, 50, 12, b.color, b.stroke, 3.5);

      // Gloss reflection stripe
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      drawRoundedRect(ctx, -14, -14, 7, 34, 3, 'rgba(255, 255, 255, 0.35)');

      // Crisp center label band
      drawRoundedRect(ctx, -17, -4, 34, 20, 5, '#FFFDF7', b.stroke, 2);
      ctx.fillStyle = b.stroke;
      ctx.font = '900 10.5px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.shortLabel, 0, 6);

      ctx.restore();
    }
  }

  private drawProgressRing(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    progress: number,
    lowColor: string,
    highColor: string
  ): void {
    const r = 15;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.beginPath();
    ctx.arc(x, y, r + 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = progress > 0.72 ? highColor : lowColor;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.min(1, progress) * Math.PI * 2);
    ctx.stroke();
  }

  private drawIngredientSprite(
    ctx: CanvasRenderingContext2D,
    kind: IngredientKind,
    x: number,
    y: number,
    scale: number,
    rotation: number,
    cookProgress = 0,
    burnProgress = 0
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(scale, scale);

    switch (kind) {
      case 'bun': {
        this.drawStackLayer(ctx, 'top-bun', 0, 2, 0.92);
        break;
      }
      case 'patty-raw': {
        // Smoothly interpolate from raw pink (#E07A7A) -> juicy seared brown (#7F3B1F) as it cooks!
        const t = Math.max(0, Math.min(1, cookProgress));
        const r = Math.round(224 + (127 - 224) * t);
        const g = Math.round(122 + (59 - 122) * t);
        const b = Math.round(122 + (31 - 122) * t);
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.strokeStyle = '#4A1D1F';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 35, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Raw marbling speckles fade out as sear builds
        if (t < 0.85) {
          ctx.fillStyle = `rgba(247, 197, 197, ${(1 - t) * 0.9})`;
          ctx.beginPath();
          ctx.arc(-11, -4, 4, 0, Math.PI * 2);
          ctx.arc(9, 5, 3.5, 0, Math.PI * 2);
          ctx.arc(4, -7, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        // Dark grill char marks fade in during searing!
        if (t > 0.22) {
          ctx.strokeStyle = `rgba(59, 24, 11, ${Math.min(1, (t - 0.22) / 0.78)})`;
          ctx.lineWidth = 3.5;
          ctx.lineCap = 'round';
          for (let sx = -16; sx <= 16; sx += 16) {
            ctx.beginPath();
            ctx.moveTo(sx - 5, -9);
            ctx.lineTo(sx + 5, 9);
            ctx.stroke();
          }
        }
        break;
      }
      case 'patty-cooked': {
        // Smoothly darken from juicy seared brown -> blackened charcoal as burnProgress climbs!
        const bt = Math.max(0, Math.min(1, burnProgress));
        if (bt > 0.05) {
          const r = Math.round(127 + (35 - 127) * bt);
          const g = Math.round(59 + (32 - 59) * bt);
          const b = Math.round(31 + (38 - 31) * bt);
          ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
          ctx.strokeStyle = '#240E06';
          ctx.lineWidth = 3.8;
          ctx.beginPath();
          ctx.ellipse(0, 0, 38, 19, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = 'rgba(18, 8, 4, 0.85)';
          ctx.lineWidth = 3.8;
          ctx.lineCap = 'round';
          for (let sx = -18; sx <= 18; sx += 18) {
            ctx.beginPath();
            ctx.moveTo(sx - 6, -9);
            ctx.lineTo(sx + 6, 9);
            ctx.stroke();
          }
          // Subtle glistening sear sheen fades as it chars
          if (bt < 0.7) {
            ctx.fillStyle = `rgba(255, 220, 180, ${(0.7 - bt) * 0.25})`;
            ctx.beginPath();
            ctx.ellipse(-10, -6, 12, 4.5, -0.15, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          this.drawStackLayer(ctx, 'patty-cooked', 0, 0, 1);
        }
        break;
      }
      case 'patty-burnt': {
        this.drawStackLayer(ctx, 'patty-burnt', 0, 0, 1);
        break;
      }
      case 'tomato-whole': {
        ctx.fillStyle = '#EF233C';
        ctx.strokeStyle = '#590D22';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 2, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.52)';
        ctx.beginPath();
        ctx.ellipse(-9, -8, 8.5, 4.5, -0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2D6A4F';
        ctx.beginPath();
        ctx.moveTo(0, -17);
        ctx.lineTo(10, -23);
        ctx.lineTo(4, -11);
        ctx.lineTo(-10, -21);
        ctx.lineTo(-4, -11);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'tomato-sliced': {
        this.drawStackLayer(ctx, 'tomato-sliced', 0, 0, 1);
        break;
      }
      case 'lettuce-whole': {
        ctx.fillStyle = '#52B788';
        ctx.strokeStyle = '#1B4332';
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const rad = k % 2 === 0 ? 30 : 23;
          if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#95D5B2';
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'lettuce-shredded': {
        this.drawStackLayer(ctx, 'lettuce-shredded', 0, 0, 1);
        break;
      }
      case 'cheese': {
        this.drawStackLayer(ctx, 'cheese', 0, 0, 1);
        break;
      }
      case 'fries-raw': {
        // Pale cut potato sticks bundled in parchment scoop
        const sticks = [
          [-16, -18, -0.18],
          [-8, -22, -0.08],
          [0, -24, 0],
          [8, -21, 0.08],
          [16, -17, 0.18],
        ];
        for (const [sx, sy, rot] of sticks) {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(rot);
          drawRoundedRect(ctx, -4.5, -10, 9, 34, 3, '#FEF3C7', '#B45309', 2.4);
          ctx.restore();
        }
        // Kraft paper wrap band
        drawRoundedRect(ctx, -22, -2, 44, 24, [4, 4, 10, 10], '#E2C9A6', '#7F4F24', 3);
        break;
      }
      case 'fries-cooked': {
        // Overflowing crispy golden fries in classic red diner box!
        const goldenSticks = [
          [-19, -20, -0.22],
          [-12, -26, -0.1],
          [-4, -29, -0.03],
          [4, -28, 0.05],
          [12, -25, 0.12],
          [19, -19, 0.22],
        ];
        for (const [sx, sy, rot] of goldenSticks) {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(rot);
          drawRoundedRect(ctx, -4.5, -10, 9, 34, 3, '#FACC15', '#B45309', 2.4);
          ctx.restore();
        }
        // Iconic red fry carton with golden smiley stripe
        ctx.fillStyle = '#DC2626';
        ctx.strokeStyle = '#7F1D1D';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-26, -6);
        ctx.quadraticCurveTo(0, 4, 26, -6);
        ctx.lineTo(20, 26);
        ctx.quadraticCurveTo(0, 30, -20, 26);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Golden M/arc accent
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 12, 9, 0.2, Math.PI - 0.2);
        ctx.stroke();
        break;
      }
      case 'drink-cola':
      case 'drink-orange':
      case 'drink-berry': {
        const flavor = getDrinkFlavorFromKind(kind) ?? 'cola';
        const meta = DRINK_FLAVOR_META[flavor];

        // Bendy striped straw poking out top
        ctx.strokeStyle = meta.cupColor;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(4, -14);
        ctx.lineTo(10, -36);
        ctx.lineTo(24, -40);
        ctx.stroke();
        ctx.strokeStyle = meta.strawColor;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(4, -14);
        ctx.lineTo(10, -36);
        ctx.lineTo(24, -40);
        ctx.stroke();
        ctx.setLineDash([]);

        // Tapered frosty soda cup in flavor color
        ctx.fillStyle = meta.cupColor;
        ctx.strokeStyle = meta.strokeColor;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-22, -16);
        ctx.lineTo(22, -16);
        ctx.lineTo(16, 28);
        ctx.lineTo(-16, 28);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crisp white retro label band + distinct flavor letter
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-18, -1, 36, 13);
        ctx.fillStyle = meta.strokeColor;
        ctx.font = '900 11px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(flavor === 'cola' ? 'COLA' : flavor === 'orange' ? 'ORNG' : 'BERY', 0, 5.5);

        // Fizzy bubbles on cup
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(-8, -8, 3, 0, Math.PI * 2);
        ctx.arc(8, -7, 2.5, 0, Math.PI * 2);
        ctx.arc(0, 20, 2.8, 0, Math.PI * 2);
        ctx.fill();

        // Domed frosty lid rim
        drawRoundedRect(ctx, -26, -22, 52, 9, 4.5, '#F8FAFC', meta.strokeColor, 3);

        // Distinct non-hue silhouette garnish per flavor!
        if (flavor === 'orange') {
          ctx.fillStyle = '#FB923C';
          ctx.strokeStyle = '#9A3412';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(-18, -22, 11, Math.PI * 0.75, Math.PI * 2.05);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FEF3C7';
          ctx.beginPath();
          ctx.arc(-18, -22, 6.5, Math.PI * 0.8, Math.PI * 2.0);
          ctx.closePath();
          ctx.fill();
        } else if (flavor === 'berry') {
          ctx.fillStyle = '#16A34A';
          ctx.beginPath();
          ctx.ellipse(-12, -30, 8, 4, -0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#9D174D';
          ctx.strokeStyle = '#500724';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(-20, -24, 6, 0, Math.PI * 2);
          ctx.arc(-12, -23, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }
    }
    ctx.restore();
  }

  private drawStackLayer(
    ctx: CanvasRenderingContext2D,
    layer: StackLayer,
    x: number,
    y: number,
    scale: number,
    melted = false
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    switch (layer) {
      case 'bottom-bun': {
        const bGrad = createLinearGrad(ctx, 0, -10, 0, 12, [
          { offset: 0, color: '#F3BA70' },
          { offset: 1, color: '#D48C3C' },
        ]);
        drawRoundedRect(ctx, -38, -10, 76, 22, [8, 8, 14, 14], bGrad, '#7F4F24', 3.5);
        ctx.fillStyle = '#FCE1B6';
        ctx.fillRect(-30, -7, 60, 4.5);
        break;
      }
      case 'top-bun': {
        // Golden-brown radial brioche gradient + warm toasted highlight + sesame seeds!
        const bunGrad = ctx.createRadialGradient(-10, -14, 4, 0, -4, 44);
        bunGrad.addColorStop(0, '#FFD089');
        bunGrad.addColorStop(0.55, '#F4A259');
        bunGrad.addColorStop(1, '#C9752D');
        ctx.fillStyle = bunGrad;
        ctx.strokeStyle = '#7F4F24';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.ellipse(0, -2, 40, 24, 0, Math.PI, 0);
        ctx.quadraticCurveTo(40, 11, 0, 11);
        ctx.quadraticCurveTo(-40, 11, -40, -2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glossy toasted brioche highlight arc
        ctx.strokeStyle = 'rgba(255, 250, 232, 0.45)';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-4, -4, 28, Math.PI * 1.15, Math.PI * 1.52);
        ctx.stroke();

        // Toasted sesame seeds
        ctx.fillStyle = '#FFF8DC';
        ctx.strokeStyle = 'rgba(180, 115, 50, 0.55)';
        ctx.lineWidth = 1;
        for (const [sx, sy, rot] of [
          [-18, -11, -0.3],
          [-4, -17, 0.15],
          [11, -15, 0.4],
          [22, -7, 0.2],
          [-10, -4, -0.1],
          [7, -4, 0.3],
        ]) {
          ctx.beginPath();
          ctx.ellipse(sx, sy, 3.8, 2, rot, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }
      case 'patty-cooked': {
        const pattyGrad = createLinearGrad(ctx, 0, -16, 0, 16, [
          { offset: 0, color: '#944726' },
          { offset: 0.65, color: '#78351A' },
          { offset: 1, color: '#582410' },
        ]);
        ctx.fillStyle = pattyGrad;
        ctx.strokeStyle = '#3B180B';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, 38, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Dark grill char marks
        ctx.strokeStyle = '#2B1006';
        ctx.lineWidth = 3.6;
        ctx.lineCap = 'round';
        for (let sx = -18; sx <= 18; sx += 18) {
          ctx.beginPath();
          ctx.moveTo(sx - 6, -9);
          ctx.lineTo(sx + 6, 9);
          ctx.stroke();
        }
        // Juicy specular highlight
        ctx.fillStyle = 'rgba(255, 224, 185, 0.24)';
        ctx.beginPath();
        ctx.ellipse(-12, -6, 11, 3.8, -0.15, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'patty-burnt': {
        ctx.fillStyle = '#232026';
        ctx.strokeStyle = '#09090D';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, 36, 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Ashy cracks
        ctx.strokeStyle = '#47434D';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-16, -4);
        ctx.lineTo(-4, 2);
        ctx.lineTo(14, -5);
        ctx.stroke();
        break;
      }
      case 'cheese': {
        const chzGrad = createLinearGrad(ctx, -36, -12, 36, 16, [
          { offset: 0, color: '#FFE066' },
          { offset: 1, color: '#F59E0B' },
        ]);
        ctx.fillStyle = chzGrad;
        ctx.strokeStyle = '#B45309';
        ctx.lineWidth = 3.2;
        if (melted) {
          // Softened, gently drooping melted cheddar corners hugging the hot patty!
          ctx.beginPath();
          ctx.moveTo(-40, 2);
          ctx.quadraticCurveTo(-24, -14, 0, -14);
          ctx.quadraticCurveTo(24, -14, 40, 2);
          ctx.quadraticCurveTo(42, 13, 30, 14);
          ctx.quadraticCurveTo(16, 8, 4, 20);
          ctx.quadraticCurveTo(-2, 23, -8, 17);
          ctx.quadraticCurveTo(-22, 8, -32, 14);
          ctx.quadraticCurveTo(-42, 12, -40, 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Melted glossy sheen
          ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
          ctx.beginPath();
          ctx.ellipse(-10, -4, 12, 3.5, -0.1, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(-38, -2);
          ctx.lineTo(0, -16);
          ctx.lineTo(38, -2);
          ctx.lineTo(0, 16);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        break;
      }
      case 'tomato-sliced': {
        ctx.fillStyle = '#EF233C';
        ctx.strokeStyle = '#780000';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 33, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Juicy inner pulp chambers
        ctx.fillStyle = '#FF758F';
        ctx.beginPath();
        ctx.ellipse(-9, 0, 8.5, 5, 0, 0, Math.PI * 2);
        ctx.ellipse(9, 0, 8.5, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        // Glistening specular highlight on wet tomato slice!
        ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
        ctx.beginPath();
        ctx.ellipse(-13, -5, 8, 2.6, -0.25, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'lettuce-shredded': {
        const letGrad = createLinearGrad(ctx, 0, -16, 0, 16, [
          { offset: 0, color: '#74C69D' },
          { offset: 1, color: '#40916C' },
        ]);
        ctx.fillStyle = letGrad;
        ctx.strokeStyle = '#1B4332';
        ctx.lineWidth = 3;
        ctx.beginPath();
        // Ruffled crisp multi-lobed lettuce edges
        const lobes = 14;
        for (let k = 0; k < lobes; k++) {
          const a = (k / lobes) * Math.PI * 2;
          const rx = k % 2 === 0 ? 41 : 32;
          const ry = k % 2 === 0 ? 18 : 12;
          if (k === 0) ctx.moveTo(Math.cos(a) * rx, Math.sin(a) * ry);
          else ctx.lineTo(Math.cos(a) * rx, Math.sin(a) * ry);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Crisp pale leaf veins
        ctx.strokeStyle = 'rgba(216, 243, 220, 0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-24, 0);
        ctx.quadraticCurveTo(0, -6, 24, 0);
        ctx.stroke();
        break;
      }
      case 'sauce-ketchup':
      case 'sauce-mayo':
      case 'sauce-mustard': {
        const fillCol =
          layer === 'sauce-ketchup' ? '#E63946' : layer === 'sauce-mayo' ? '#FFF6D6' : '#F4B400';
        const edgeCol =
          layer === 'sauce-ketchup' ? '#7F1D1D' : layer === 'sauce-mayo' ? '#A16207' : '#78350F';
        // Glossy wavy spread ribbon across the burger!
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = edgeCol;
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(-32, 2);
        ctx.bezierCurveTo(-20, -10, -10, 10, 0, -2);
        ctx.bezierCurveTo(10, -12, 20, 10, 32, 0);
        ctx.stroke();

        ctx.strokeStyle = fillCol;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(-32, 2);
        ctx.bezierCurveTo(-20, -10, -10, 10, 0, -2);
        ctx.bezierCurveTo(10, -12, 20, 10, 32, 0);
        ctx.stroke();

        // Specular sheen highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-26, -1);
        ctx.quadraticCurveTo(-15, -6, -6, 0);
        ctx.moveTo(6, -3);
        ctx.quadraticCurveTo(16, -6, 26, -1);
        ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  private renderGrillFire(ctx: CanvasRenderingContext2D): void {
    if (this.fireLevel <= 0.02) return;
    const count = 6;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const fx = GRILL_RECT.x + 65 + (i / (count - 1)) * (GRILL_RECT.w - 130);
      const fy = GRILL_RECT.y + 135 + Math.sin(i * 2.1) * 44;
      const flicker = 0.8 + 0.35 * Math.sin(this.elapsed * 18 + i * 2.3);
      const h = (78 + (i % 2) * 26) * this.fireLevel * flicker;
      const w = 36 * this.fireLevel;

      drawAdditiveGlow(ctx, fx, fy - h * 0.3, h * 1.1, '#FF6B35', 0.32);

      // Outer crimson-orange flame tongue
      ctx.fillStyle = '#FF4D2D';
      ctx.beginPath();
      ctx.moveTo(fx - w, fy + 16);
      ctx.quadraticCurveTo(fx - w * 1.1, fy - h * 0.55, fx + Math.sin(this.elapsed * 15 + i) * 14, fy - h);
      ctx.quadraticCurveTo(fx + w * 1.1, fy - h * 0.55, fx + w, fy + 16);
      ctx.closePath();
      ctx.fill();

      // Inner yellow core
      ctx.fillStyle = '#FFD166';
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.55, fy + 12);
      ctx.quadraticCurveTo(fx - w * 0.5, fy - h * 0.3, fx, fy - h * 0.65);
      ctx.quadraticCurveTo(fx + w * 0.5, fy - h * 0.3, fx + w * 0.55, fy + 12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private renderExtinguisher(ctx: CanvasRenderingContext2D): void {
    if (!this.isFireEnabled()) return;
    const e = this.extinguisher;
    ctx.save();
    ctx.translate(e.x, e.y);

    // Pulse beacon when there is an active fire!
    if (this.fireLevel > 0.05 && e.heldBy === 0) {
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 10);
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.4 + pulse * 0.6})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 50 + pulse * 14, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(20, 10, 6, 0.3)';
    ctx.beginPath();
    ctx.ellipse(4, 10, 26, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Red pressurized canister
    drawRoundedRect(ctx, -20, -34, 40, 64, 14, '#DC2626', '#450A0A', 4);
    // White instruction label stripe
    drawRoundedRect(ctx, -15, -10, 30, 20, 4, '#FEF2F2');
    // Valve & nozzle horn
    drawRoundedRect(ctx, -10, -46, 20, 14, 4, '#334155', '#0F172A', 3);
    ctx.save();
    ctx.rotate(e.heldBy !== 0 ? e.nozzleAngle : -2.6);
    drawRoundedRect(ctx, 8, -5, 28, 10, 4, '#1E293B');
    ctx.restore();
    ctx.restore();
  }

  private renderFoamPuffs(ctx: CanvasRenderingContext2D): void {
    if (this.foamPuffs.length === 0) return;
    ctx.save();
    for (const f of this.foamPuffs) {
      const alpha = Math.max(0, Math.min(0.92, f.life / f.maxLife));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderRat(ctx: CanvasRenderingContext2D): void {
    const r = this.rat;
    if (!r.active) return;

    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.angle);

    const wiggle = Math.sin(r.scurryPhase) * 5;
    // Curly pink tail
    ctx.strokeStyle = '#F472B6';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.quadraticCurveTo(-44, wiggle * 2, -58, -wiggle * 1.5);
    ctx.stroke();

    // Plump grey body
    ctx.fillStyle = '#64748B';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 28, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute pink ears
    ctx.fillStyle = '#F472B6';
    ctx.beginPath();
    ctx.arc(10, -14, 8, 0, Math.PI * 2);
    ctx.arc(10, 14, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Pointy nose + beady eyes
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.arc(28, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(18, -6, 3, 0, Math.PI * 2);
    ctx.arc(18, 6, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private renderArticulatedArm(ctx: CanvasRenderingContext2D, hand: ChefHand): void {
    const dizzyAmp = hand.dizzyTimer > 0 ? 11 : 0;
    const wobbleX = Math.sin(hand.wobblePhase) * (6 + dizzyAmp);
    const wobbleY = Math.cos(hand.wobblePhase * 1.3) * (4 + dizzyAmp * 0.7);
    const ik = solveTwoBoneIK(
      hand.shoulderX,
      hand.shoulderY,
      hand.x + wobbleX * 0.25,
      hand.y + wobbleY * 0.25,
      ARM_LEN_1,
      ARM_LEN_2,
      hand.bendDir
    );

    // Counter drop shadow directly beneath gloved hand
    ctx.save();
    ctx.fillStyle = 'rgba(20, 10, 5, 0.24)';
    ctx.beginPath();
    ctx.ellipse(ik.handX + 8, ik.handY + 18, 42, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle arm drop shadow
    ctx.strokeStyle = 'rgba(20, 10, 5, 0.16)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 42;
    ctx.beginPath();
    ctx.moveTo(hand.shoulderX + 10, hand.shoulderY + 16);
    ctx.lineTo(ik.elbowX + 10, ik.elbowY + 16);
    ctx.lineTo(ik.handX + 10, ik.handY + 16);
    ctx.stroke();

    // Puffy shaded white chef sleeve (Upper Arm)
    ctx.strokeStyle = '#1E1B2E';
    ctx.lineWidth = 52;
    ctx.beginPath();
    ctx.moveTo(hand.shoulderX, hand.shoulderY);
    ctx.lineTo(ik.elbowX, ik.elbowY);
    ctx.stroke();

    ctx.strokeStyle = '#E8E3D9';
    ctx.lineWidth = 40;
    ctx.beginPath();
    ctx.moveTo(hand.shoulderX, hand.shoulderY);
    ctx.lineTo(ik.elbowX, ik.elbowY);
    ctx.stroke();

    ctx.strokeStyle = '#FFFDF9';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(hand.shoulderX - 3, hand.shoulderY - 3);
    ctx.lineTo(ik.elbowX - 3, ik.elbowY - 3);
    ctx.stroke();

    // Forearm sleeve with soft cream shading
    ctx.strokeStyle = '#1E1B2E';
    ctx.lineWidth = 44;
    ctx.beginPath();
    ctx.moveTo(ik.elbowX, ik.elbowY);
    ctx.lineTo(ik.handX, ik.handY);
    ctx.stroke();

    ctx.strokeStyle = '#EBE6DC';
    ctx.lineWidth = 32;
    ctx.beginPath();
    ctx.moveTo(ik.elbowX, ik.elbowY);
    ctx.lineTo(ik.handX, ik.handY);
    ctx.stroke();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(ik.elbowX - 2, ik.elbowY - 2);
    ctx.lineTo(ik.handX - 2, ik.handY - 2);
    ctx.stroke();

    // Shaded Elbow Puff Joint
    ctx.fillStyle = '#F8F5EE';
    ctx.strokeStyle = '#1E1B2E';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(ik.elbowX, ik.elbowY, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(180, 165, 145, 0.25)';
    ctx.beginPath();
    ctx.arc(ik.elbowX + 4, ik.elbowY + 4, 15, 0, Math.PI * 2);
    ctx.fill();

    // Expressive Cartoon Gloved Hand (Open Reach, Tight Pinch, Thumbs-Up/Jazz-Hands, Dizzy Wobble!)
    ctx.save();
    ctx.translate(ik.handX, ik.handY);
    const celebrating = hand.celebrateTimer > 0 && hand.grabLerp < 0.35;
    const dizzySpin = hand.dizzyTimer > 0 ? Math.sin(this.elapsed * 28) * 0.26 : 0;
    const jazzWiggle = celebrating ? Math.sin(this.elapsed * 22 + hand.id) * 0.2 : 0;
    ctx.rotate(ik.elbowAngle + dizzySpin + jazzWiggle);
    const slapPop = 1 + hand.slapFlash * 0.25 + (celebrating ? 0.08 : 0);
    ctx.scale(slapPop, slapPop);

    const grab = hand.grabLerp;
    const gloveColor = hand.slapFlash > 0.35 ? '#FFFFFF' : hand.color;

    // Shaded Puffy Chef Wrist Cuff + Colored Trim Band
    drawRoundedRect(ctx, -32, -24, 20, 48, 8, '#FFFDF9', '#1E1B2E', 4);
    drawRoundedRect(ctx, -22, -21, 7, 42, 3, hand.color);

    // Wrist joint knuckle bridge
    ctx.fillStyle = gloveColor;
    ctx.strokeStyle = '#1E1B2E';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(-10, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Palm
    ctx.fillStyle = gloveColor;
    ctx.strokeStyle = '#1E1B2E';
    ctx.lineWidth = 4.5;
    pathRoundedRect(ctx, -14, -24, 38, 48, 16);
    ctx.fill();
    ctx.stroke();

    // 4 Expressive Fingers (Spread Open, Curled Tight Pinch, or Celebratory Jazz-Hands!)
    const fingerOffsets = [-16, -5.5, 5.5, 16];
    const fingerLen = celebrating ? 31 : 28 - grab * 17;
    const spreadMult = celebrating ? 1.24 : 1 - grab * 0.55;
    for (let f = 0; f < fingerOffsets.length; f++) {
      const fy = fingerOffsets[f] * spreadMult;
      const fAng =
        (f - 1.5) * (celebrating ? 0.28 : 0.16 * (1 - grab)) +
        (celebrating ? Math.sin(this.elapsed * 26 + f) * 0.14 : 0);
      ctx.save();
      ctx.translate(18, fy);
      ctx.rotate(fAng);
      drawRoundedRect(ctx, -4, -5.5, fingerLen, 11, 5.5, gloveColor, '#1E1B2E', 3.5);
      ctx.restore();
    }

    // Thumb (flares high for Thumbs-Up / Jazz-Hands celebration!)
    const thumbSide = hand.id === 1 ? 1 : -1;
    ctx.save();
    ctx.translate(4, thumbSide * (celebrating ? 26 : 22 - grab * 6));
    ctx.rotate(thumbSide * (celebrating ? 0.92 : 0.55 - grab * 0.45));
    drawRoundedRect(ctx, -6, -6, celebrating ? 27 : 22 - grab * 6, 12, 6, gloveColor, '#1E1B2E', 3.5);
    ctx.restore();

    // Sparkling golden aura around gloves during CHEF'S KISS FEVER!
    if (this.feverActive) {
      for (let s = 0; s < 3; s++) {
        const a = this.elapsed * 4.5 + s * ((Math.PI * 2) / 3) + hand.id;
        this.drawTinyStar(ctx, Math.cos(a) * 34, Math.sin(a) * 34, 7.5, PALETTE.gold);
      }
    }

    // Player tag crisp on back of glove
    ctx.rotate(-(ik.elbowAngle + dizzySpin + jazzWiggle));
    drawOutlinedText(ctx, `P${hand.id}`, 0, 1, {
      font: '900 16px "Outfit", sans-serif',
      fill: '#0A0D1E',
    });

    ctx.restore();
    ctx.restore();
  }

  private renderSlapBursts(ctx: CanvasRenderingContext2D): void {
    if (this.slapBursts.length === 0) return;
    ctx.save();
    for (const b of this.slapBursts) {
      const frac = Math.max(0, b.life / b.maxLife);
      const pop = (0.7 + (1 - frac) * 0.65) * b.scale;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rotation);
      ctx.scale(pop, pop);
      ctx.globalAlpha = Math.min(1, frac * 1.6);

      // Outer crimson-orange comic starburst spikes
      const spikes = 12;
      ctx.fillStyle = '#FF5722';
      ctx.strokeStyle = '#1E1B2E';
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const a = (i / (spikes * 2)) * Math.PI * 2;
        const r = i % 2 === 0 ? 74 : 34;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner bright yellow comic starburst core
      ctx.fillStyle = '#FFE066';
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const a = (i / (spikes * 2)) * Math.PI * 2 + 0.14;
        const r = i % 2 === 0 ? 48 : 20;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private renderChefHead(ctx: CanvasRenderingContext2D): void {
    const cx = LOGICAL_WIDTH * 0.5;
    const cy = 1018;
    const bob = Math.sin(this.elapsed * 4.2) * 5;
    const dizzyTilt = this.chefMood === 'dizzy' ? Math.sin(this.elapsed * 22) * 0.14 : 0;
    const lowTimer = this.currentLevel.kind === 'rush' && this.timeRemaining <= 30;
    const isStressed = this.chefMood === 'sweat' || this.burnWarningActive || this.fireLevel > 0.05 || lowTimer;
    const isStarry = this.chefMood === 'star' || this.feverActive;

    ctx.save();
    ctx.translate(cx, cy + bob);
    ctx.rotate(dizzyTilt);

    // Tall Puffy Toque Hat with spring-physics squash & bounce!
    ctx.save();
    const hatSquashY = Math.max(0.75, Math.min(1.28, 1 - this.hatBounce * 0.01));
    const hatSquashX = 1 / Math.sqrt(hatSquashY);
    ctx.translate(0, -54 + this.hatBounce * 0.5);
    ctx.scale(hatSquashX, hatSquashY);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#1E1B2E';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(-44, -44, 36, 0, Math.PI * 2);
    ctx.arc(44, -44, 36, 0, Math.PI * 2);
    ctx.arc(0, -62, 47, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Pleat shading lines inside hat
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-22, -48);
    ctx.lineTo(-18, -28);
    ctx.moveTo(0, -56);
    ctx.lineTo(0, -28);
    ctx.moveTo(22, -48);
    ctx.lineTo(18, -28);
    ctx.stroke();
    drawRoundedRect(ctx, -56, -28, 112, 30, 8, '#FFFFFF', '#1E1B2E', 4.5);
    ctx.restore();

    // Warm cartoon face
    ctx.fillStyle = '#F7C9A6';
    ctx.strokeStyle = '#1E1B2E';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, -4, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rosy cheeks
    ctx.fillStyle = 'rgba(255, 110, 130, 0.35)';
    ctx.beginPath();
    ctx.ellipse(-36, 8, 12, 7, 0, 0, Math.PI * 2);
    ctx.ellipse(36, 8, 12, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes tracking fastest-moving object or hand!
    const dx = this.chefLookX - cx;
    const dy = this.chefLookY - cy;
    const ang = Math.atan2(dy, dx);
    const pupilX = Math.cos(ang) * 5.5;
    const pupilY = Math.sin(ang) * 5.5;

    for (const ex of [-22, 22]) {
      if (this.chefMood === 'dizzy') {
        // Spinning Spiral Eyes!
        ctx.save();
        ctx.translate(ex, -14);
        ctx.rotate(this.elapsed * 12);
        ctx.strokeStyle = '#1E1B2E';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let a = 0; a < Math.PI * 4; a += 0.35) {
          const rad = a * 0.95;
          if (a === 0) ctx.moveTo(0, 0);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.stroke();
        ctx.restore();
      } else if (isStarry && !isStressed) {
        // Golden Star Eyes during combos & Fever!
        this.drawTinyStar(ctx, ex, -14, 13.5, PALETTE.gold);
      } else {
        // Normal or wide worried eyes
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#1E1B2E';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(ex, -14, isStressed ? 14 : 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#1E1B2E';
        ctx.beginPath();
        ctx.arc(ex + pupilX, -14 + pupilY, isStressed ? 4.5 : 6, 0, Math.PI * 2);
        ctx.fill();
        // Tiny bright eye catchlight
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex + pupilX - 2, -14 + pupilY - 2, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Expressive Eyebrows (furrow steeply when patty is near burning or fire breaks out!)
    ctx.strokeStyle = '#4A2C22';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    if (this.burnWarningActive || this.fireLevel > 0.05) {
      // Intense worried/furrowed brows!
      ctx.beginPath();
      ctx.moveTo(-36, -33);
      ctx.lineTo(-10, -25);
      ctx.moveTo(36, -33);
      ctx.lineTo(10, -25);
      ctx.stroke();
    } else if (isStressed) {
      // Nervous upturned brows
      ctx.beginPath();
      ctx.moveTo(-36, -26);
      ctx.lineTo(-12, -33);
      ctx.moveTo(36, -26);
      ctx.lineTo(12, -33);
      ctx.stroke();
    } else if (isStarry) {
      // Joyful arched brows
      ctx.beginPath();
      ctx.moveTo(-34, -32);
      ctx.quadraticCurveTo(-22, -40, -10, -32);
      ctx.moveTo(10, -32);
      ctx.quadraticCurveTo(22, -40, 34, -32);
      ctx.stroke();
    } else {
      // Relaxed friendly brows
      ctx.beginPath();
      ctx.moveTo(-33, -30);
      ctx.quadraticCurveTo(-22, -34, -12, -30);
      ctx.moveTo(12, -30);
      ctx.quadraticCurveTo(22, -34, 33, -30);
      ctx.stroke();
    }

    // Expressive Mustache
    ctx.fillStyle = '#4A2C22';
    ctx.strokeStyle = '#1E1B2E';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(-20, 14, 24, 10, -0.22, 0, Math.PI * 2);
    ctx.ellipse(20, 14, 24, 10, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Animated falling teardrop sweat drops during fires, low timer, or imminent burns!
    if (isStressed) {
      const dropY = -42 + ((this.elapsed * 64) % 34);
      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2;
      for (const [sx, sy, rad] of [
        [54, dropY, 6.5],
        [-52, dropY + 10, 5.2],
      ]) {
        ctx.beginPath();
        ctx.moveTo(sx, sy - rad * 1.5);
        ctx.quadraticCurveTo(sx + rad, sy, sx, sy + rad);
        ctx.quadraticCurveTo(sx - rad, sy, sx, sy - rad * 1.5);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Orbiting dizzy stars when slapped
    if (this.chefMood === 'dizzy') {
      for (let s = 0; s < 3; s++) {
        const sa = this.elapsed * 6 + (s / 3) * Math.PI * 2;
        this.drawTinyStar(ctx, Math.cos(sa) * 66, -72 + Math.sin(sa) * 16, 10, PALETTE.gold);
      }
    }

    ctx.restore();
  }

  private drawTinyStar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: string
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? radius : radius * 0.45;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private renderWarmSpotlight(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    // 1. Dynamic flickering warm-orange grill glow cast onto nearby kitchen surfaces!
    if (this.screen === 'playing' && this.grillHeatGlow > 0.04) {
      const flicker = 0.85 + 0.15 * Math.sin(this.elapsed * 19);
      const gx = GRILL_RECT.x + GRILL_RECT.w * 0.5;
      const gy = GRILL_RECT.y + GRILL_RECT.h * 0.5;
      drawAdditiveGlow(ctx, gx, gy, 380, '#FF7B29', this.grillHeatGlow * 0.22 * flicker);
    }

    // 2. Intense flickering crimson-orange emergency lighting during a Grease Fire!
    if (this.screen === 'playing' && this.fireLevel > 0.05) {
      const firePulse = 0.55 + 0.45 * Math.sin(this.elapsed * 15);
      const fireAlpha = Math.min(0.32, this.fireLevel * 0.22 * firePulse);
      const emg = ctx.createRadialGradient(
        GRILL_RECT.x + GRILL_RECT.w * 0.5,
        GRILL_RECT.y + GRILL_RECT.h * 0.5,
        120,
        LOGICAL_WIDTH * 0.5,
        LOGICAL_HEIGHT * 0.5,
        1120
      );
      emg.addColorStop(0, `rgba(255, 92, 24, ${fireAlpha * 1.15})`);
      emg.addColorStop(0.6, `rgba(239, 68, 68, ${fireAlpha * 0.55})`);
      emg.addColorStop(1, `rgba(185, 28, 28, ${fireAlpha * 1.3})`);
      ctx.fillStyle = emg;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    // 3. Cozy overhead bistro spotlight vignette
    const spot = ctx.createRadialGradient(960, 520, 260, 960, 540, 1180);
    spot.addColorStop(0, 'rgba(255, 224, 150, 0.09)');
    spot.addColorStop(0.65, 'rgba(0, 0, 0, 0)');
    spot.addColorStop(1, 'rgba(24, 12, 8, 0.46)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 4. Warm golden shimmering CHEF'S KISS FEVER viewport border + ribbon!
    if (this.screen === 'playing' && this.feverActive) {
      const shimmer = 0.55 + 0.45 * Math.sin(this.elapsed * 9);
      ctx.strokeStyle = `rgba(255, 209, 102, ${0.42 + shimmer * 0.45})`;
      ctx.lineWidth = 10 + this.feverFlash * 8;
      ctx.strokeRect(5, 5, LOGICAL_WIDTH - 10, LOGICAL_HEIGHT - 10);

      // Subtle glowing Fever indicator badge tucked cleanly at bottom-left counter frame
      drawRoundedRect(ctx, 76, 944, 344, 42, 12, 'rgba(180, 83, 9, 0.92)', PALETTE.gold, 2.5);
      drawOutlinedText(ctx, `★ CHEF'S KISS FEVER x${this.syncStreak} · 2x TIPS!`, 76 + 172, 965, {
        font: '900 15px "Outfit", sans-serif',
        fill: '#FEF3C7',
        stroke: '#451A03',
        strokeWidth: 3.5,
      });
    }

    ctx.restore();
  }

  private renderTopRailAndTickets(ctx: CanvasRenderingContext2D): void {
    // Brushed Steel Diner Ticket Rail
    const railGrad = createLinearGrad(ctx, 0, 0, 0, 20, [
      { offset: 0, color: '#94A3B8' },
      { offset: 0.5, color: '#E2E8F0' },
      { offset: 1, color: '#475569' },
    ]);
    ctx.fillStyle = railGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, 18);

    // Dynamic wide Order Tabs spanning x=24..1432 (huge 694px cards for 1-2 orders, 460px for 3!)
    const railStartX = 24;
    const railEndX = 1432;
    const ticketCount = Math.max(1, this.tickets.length);
    const slotCount = ticketCount <= 2 ? 2 : 3;
    const ticketGap = slotCount === 2 ? 20 : 14;
    const ticketW = Math.floor((railEndX - railStartX - ticketGap * (slotCount - 1)) / slotCount);
    const ticketH = 186;
    const ticketsExpire = this.isTicketExpiryEnabled();

    const getLayerChip = (
      layer: StackLayer,
      wide: boolean
    ): { label: string; bg: string; fg: string; border: string } => {
      switch (layer) {
        case 'patty-cooked':
          return { label: 'PATTY', bg: '#7C2D12', fg: '#FFFBEB', border: '#451A03' };
        case 'cheese':
          return { label: wide ? 'CHEESE' : 'CHZ', bg: '#FBBF24', fg: '#1C1917', border: '#B45309' };
        case 'tomato-sliced':
          return { label: wide ? 'TOMATO' : 'TOM', bg: '#EF4444', fg: '#FFFFFF', border: '#991B1B' };
        case 'lettuce-shredded':
          return { label: wide ? 'LETTUCE' : 'LET', bg: '#16A34A', fg: '#FFFFFF', border: '#14532D' };
        case 'sauce-ketchup':
          return { label: wide ? 'KETCHUP' : 'KET', bg: '#DC2626', fg: '#FFFFFF', border: '#7F1D1D' };
        case 'sauce-mayo':
          return { label: 'MAYO', bg: '#FEF3C7', fg: '#78350F', border: '#D97706' };
        case 'sauce-mustard':
          return { label: wide ? 'MUSTARD' : 'MUST', bg: '#EAB308', fg: '#1C1917', border: '#854D0E' };
        default:
          return { label: 'ITEM', bg: '#475569', fg: '#FFFFFF', border: '#1E293B' };
      }
    };

    this.tickets.forEach((ticket, idx) => {
      const tx = railStartX + idx * (ticketW + ticketGap);
      const ty = 10 - (1 - ticket.enterAnim) * 184;
      const ratio = !ticketsExpire ? 1 : Math.max(0, Math.min(1, ticket.timeLeft / ticket.maxTime));
      const doneCount = ticket.entries.filter((e) => e.completed).length;
      const totalCount = ticket.entries.length;
      const urgentTicket = ticketsExpire && this.zenTimer <= 0 && ratio < 0.2;
      const warnTicket = ticketsExpire && this.zenTimer <= 0 && ratio < 0.45 && !urgentTicket;
      const urgentPulse = urgentTicket ? 0.5 + 0.5 * Math.sin(this.elapsed * 16) : 0;

      ctx.save();
      // Pivot around top-center chrome binder clip for natural spring-pendulum sway!
      ctx.translate(tx + ticketW * 0.5, ty);
      ctx.rotate(ticket.swayAngle);
      ctx.translate(-ticketW * 0.5, 0);

      // Soft drop shadow
      drawRoundedRect(ctx, 4, 7, ticketW, ticketH, 14, 'rgba(10, 6, 4, 0.42)');

      // Textured Cream Diner Paper Slip with Green -> Amber -> Pulsing Red Urgency Border
      const paperBg = ticket.vip ? '#FFFBEB' : '#FFFDF6';
      const borderCol = urgentTicket
        ? urgentPulse > 0.45
          ? '#EF4444'
          : '#FCA5A5'
        : warnTicket
          ? '#F59E0B'
          : ticket.vip
            ? '#F59E0B'
            : '#10B981';
      drawRoundedRect(ctx, 0, 0, ticketW, ticketH, 14, paperBg, borderCol, urgentTicket || ticket.vip ? 4.5 : 3.2);

      // Shiny Chrome Binder Clip clamping slip to the top steel rail
      drawRoundedRect(ctx, ticketW * 0.5 - 22, -10, 44, 16, 5, '#CBD5E1', '#334155', 2);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(ticketW * 0.5 - 15, -7, 30, 4);

      // Bold High-Contrast Header Strip (h = 40px)
      const headerBg = ticket.vip ? '#B45309' : urgentTicket ? '#B91C1C' : '#1E293B';
      drawRoundedRect(ctx, 2, 2, ticketW - 4, 40, [11, 11, 0, 0], headerBg);

      // Ticket Order Number + Name
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${ticketW >= 540 ? 22 : 19}px "Outfit", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`#${idx + 1}  ${ticket.name}`, 14, 23);

      // Reward on far right
      ctx.fillStyle = ticket.vip ? '#FDE68A' : '#6EE7B7';
      ctx.font = `900 ${ticketW >= 540 ? 22 : 19}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(`$${ticket.reward}`, ticketW - 14, 23);

      // Completion progress pill right beside reward for multi-item combos
      if (totalCount > 1) {
        const badgeW = 58;
        const badgeX = ticketW - (ticketW >= 540 ? 148 : 132);
        drawRoundedRect(
          ctx,
          badgeX,
          9,
          badgeW,
          26,
          8,
          doneCount > 0 ? '#10B981' : 'rgba(255, 255, 255, 0.16)',
          doneCount > 0 ? '#A7F3D0' : 'rgba(255, 255, 255, 0.35)',
          1.5
        );
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 16px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${doneCount}/${totalCount}`, badgeX + badgeW * 0.5, 23);
      }

      // Side-by-side Meal Entry Sub-Cards
      const innerX = 10;
      const innerY = 48;
      const innerW = ticketW - 20;
      const innerH = 114;
      const cardGap = 8;

      const weights = ticket.entries.map((e) => (e.kind === 'burger' ? 1.9 : 0.92));
      const totalWeight = weights.reduce((acc, w) => acc + w, 0);
      const availW = innerW - cardGap * Math.max(0, totalCount - 1);

      let cursorX = innerX;
      for (let ei = 0; ei < ticket.entries.length; ei++) {
        const entry = ticket.entries[ei];
        const cw = (availW * weights[ei]) / totalWeight;
        const cardBg = entry.completed
          ? '#D1FAE5'
          : ticket.vip
            ? '#FEF3C7'
            : '#F1F5F9';
        const cardBorder = entry.completed ? '#059669' : '#94A3B8';

        drawRoundedRect(ctx, cursorX, innerY, cw, innerH, 10, cardBg, cardBorder, entry.completed ? 3 : 2);

        ctx.save();
        if (entry.completed) ctx.globalAlpha = 0.42;

        if (entry.kind === 'burger') {
          const showPreview = cw >= 248;

          ctx.fillStyle = '#0F172A';
          ctx.font = `900 ${cw >= 210 ? 15 : 13}px "Outfit", sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(entry.label.toUpperCase(), cursorX + 10, innerY + 15);

          let chipsAreaX = cursorX + 8;
          let chipsAreaW = cw - 16;
          if (showPreview) {
            const stackX = cursorX + 46;
            const layerStep = entry.layers.length > 6 ? 7 : 8.5;
            const stackBaseY = innerY + innerH - 18;
            entry.layers.forEach((layer, li) => {
              this.drawStackLayer(ctx, layer, stackX, stackBaseY - li * layerStep, 0.52);
            });
            chipsAreaX = cursorX + 92;
            chipsAreaW = cw - 102;
          }

          const count = entry.fillings.length;
          const cols = count >= 3 && chipsAreaW >= 122 ? 2 : 1;
          const colGap = 6;
          const rowGap = 5;
          const chipW = (chipsAreaW - colGap * (cols - 1)) / cols;
          const rows = Math.ceil(count / cols);
          const availChipsH = innerH - 32;
          const chipH = Math.min(34, Math.floor((availChipsH - rowGap * (rows - 1)) / Math.max(1, rows)));
          const totalChipsH = rows * chipH + rowGap * (rows - 1);
          const startY = innerY + 28 + Math.max(0, (availChipsH - totalChipsH) * 0.5);
          const useFullWord = chipW >= 88;
          const chipFontSize = chipH >= 28 && chipW >= 96 ? 16 : chipH >= 24 ? 14 : 13;

          entry.fillings.forEach((f, fi) => {
            const col = fi % cols;
            const row = Math.floor(fi / cols);
            const fx = chipsAreaX + col * (chipW + colGap);
            const fy = startY + row * (chipH + rowGap);
            const chip = getLayerChip(f, useFullWord);
            drawRoundedRect(ctx, fx, fy, chipW, chipH, 6, chip.bg, chip.border, 1.5);
            ctx.fillStyle = chip.fg;
            ctx.font = `900 ${chipFontSize}px "Outfit", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(chip.label, fx + chipW * 0.5, fy + chipH * 0.5 + 1);
          });
        } else if (entry.kind === 'fries') {
          this.drawIngredientSprite(ctx, 'fries-cooked', cursorX + cw * 0.5, innerY + 42, 0.66, 0);
          const pillW = Math.min(cw - 12, 92);
          drawRoundedRect(
            ctx,
            cursorX + (cw - pillW) * 0.5,
            innerY + innerH - 31,
            pillW,
            24,
            6,
            '#D97706',
            '#78350F',
            1.5
          );
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '900 15px "Outfit", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('FRIES', cursorX + cw * 0.5, innerY + innerH - 18.5);
        } else {
          const meta = DRINK_FLAVOR_META[entry.flavor];
          this.drawIngredientSprite(ctx, drinkKindFromFlavor(entry.flavor), cursorX + cw * 0.5, innerY + 44, 0.6, 0);
          const pillW = Math.min(cw - 10, 102);
          drawRoundedRect(
            ctx,
            cursorX + (cw - pillW) * 0.5,
            innerY + innerH - 31,
            pillW,
            24,
            6,
            meta.badgeBg,
            meta.badgeBorder,
            1.5
          );
          ctx.fillStyle = meta.badgeFg;
          ctx.font = `900 ${pillW >= 84 ? 14 : 13}px "Outfit", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pillW >= 80 ? meta.label : meta.shortLabel, cursorX + cw * 0.5, innerY + innerH - 18.5);
        }

        ctx.restore();

        if (entry.completed) {
          const stampW = Math.min(cw - 14, 96);
          const stampH = 34;
          const sx = cursorX + (cw - stampW) * 0.5;
          const sy = innerY + (innerH - stampH) * 0.5;
          drawRoundedRect(ctx, sx, sy, stampW, stampH, 10, '#059669', '#FFFFFF', 2.5);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '900 17px "Outfit", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✓ DONE', sx + stampW * 0.5, sy + stampH * 0.5 + 1);
        }

        cursorX += cw + cardGap;
      }

      // High-visibility patience bar at bottom of ticket
      const barColor =
        !ticketsExpire || this.zenTimer > 0
          ? '#10B981'
          : ratio > 0.5
            ? '#10B981'
            : ratio > 0.24
              ? '#F59E0B'
              : '#EF4444';
      drawRoundedRect(ctx, 12, ticketH - 17, ticketW - 24, 10, 5, '#CBD5E1');
      drawRoundedRect(ctx, 12, ticketH - 17, (ticketW - 24) * ratio, 10, 5, barColor);

      ctx.restore();
    });

    // Ripped completed tickets flying upward in celebration!
    for (const rt of this.rippedTickets) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, rt.alpha);
      ctx.translate(rt.x + rt.w * 0.5, rt.y + 80);
      ctx.rotate(rt.rot);
      drawRoundedRect(ctx, -rt.w * 0.5, -80, rt.w, 160, 14, rt.vip ? '#FEF3C7' : '#ECFDF5', '#10B981', 4);
      drawOutlinedText(ctx, `✓ ${rt.name} SERVED!`, 0, 0, {
        font: '900 28px "Outfit", sans-serif',
        fill: '#059669',
        stroke: '#FFFFFF',
        strokeWidth: 5,
      });
      ctx.restore();
    }

    // --- Compact Top-Right Level HUD (Level, Goal/Clock, Score, Stars, MAP & COZY buttons) ---
    const hudX = 1450;
    const hudY = 16;
    const hudW = 446;
    const hudH = 158;

    drawRoundedRect(ctx, hudX, hudY, hudW, hudH, 18, 'rgba(34, 19, 14, 0.94)', this.feverActive ? PALETTE.gold : 'rgba(255, 209, 102, 0.42)', this.feverActive ? 3.5 : 2.5);

    // Top row: Level number + title & chapter
    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 15px "Outfit", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const levelHeader = `LVL ${this.currentLevel.level} · ${this.currentLevel.title.toUpperCase()}`;
    ctx.fillText(levelHeader.length > 29 ? `${levelHeader.slice(0, 28)}…` : levelHeader, hudX + 18, hudY + 23);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '800 13px "Outfit", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      this.currentLevel.kind === 'goal' ? 'RELAXED GOAL' : 'TIMED RUSH',
      hudX + hudW - 18,
      hudY + 23
    );

    // Middle row: Goal Progress or Rush Clock + Tips + 3 Live Michelin Stars (+ secret 4th Legend Star!)
    if (this.currentLevel.kind === 'goal') {
      drawOutlinedText(ctx, `${this.ordersCompletedCount}/${this.currentLevel.orderGoal}`, hudX + 76, hudY + 66, {
        font: '900 38px "JetBrains Mono", monospace',
        fill: PALETTE.emerald,
      });
      ctx.fillStyle = '#A7F3D0';
      ctx.font = '800 11px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ORDERS', hudX + 76, hudY + 95);
    } else {
      const mins = Math.floor(this.timeRemaining / 60);
      const secs = Math.floor(this.timeRemaining % 60);
      const timeStr = `${mins}:${String(secs).padStart(2, '0')}`;
      const urgent = this.timeRemaining <= 30;
      const timerPulse = urgent ? 1 + Math.sin(this.elapsed * 12) * 0.08 : 1;

      ctx.save();
      ctx.translate(hudX + 78, hudY + 69);
      ctx.scale(timerPulse, timerPulse);
      drawOutlinedText(ctx, timeStr, 0, 0, {
        font: '900 38px "JetBrains Mono", monospace',
        fill: urgent ? '#FF4D6D' : '#FFFDF7',
      });
      ctx.restore();
    }

    drawOutlinedText(ctx, `$${this.score}`, hudX + 238, hudY + 69, {
      font: '900 36px "JetBrains Mono", monospace',
      fill: PALETTE.gold,
      align: 'center',
    });

    const stars = this.getStarsEarned();
    const starCount = stars >= 4 ? 4 : 3;
    const starSpacing = starCount === 4 ? 23 : 28;
    const starStartX = starCount === 4 ? hudX + 344 : hudX + 362;
    for (let s = 0; s < starCount; s++) {
      this.drawTinyStar(
        ctx,
        starStartX + s * starSpacing,
        hudY + 68,
        s === 3 ? 13 : 12,
        s === 3 ? '#38BDF8' : s < stars ? PALETTE.gold : '#475569'
      );
    }

    // Bottom row: Status + MAP button (1656,122,78,36) + COZY button (1742,122,138,36)
    const statusLabel =
      this.feverActive
        ? `FEVER 2x · x${this.syncStreak}`
        : this.zenTimer > 0
          ? `ZEN PAUSE ${Math.ceil(this.zenTimer)}s`
          : this.syncStreak >= 2
            ? `${this.syncStreak}x STREAK`
            : `Served ${this.dishesServed} · Hi-5 ${this.highFives}`;
    ctx.fillStyle = this.feverActive ? PALETTE.gold : this.zenTimer > 0 ? PALETTE.emerald : '#CBD5E1';
    ctx.font = '800 15px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(statusLabel, hudX + 18, 140);

    // Clickable MAP button
    drawRoundedRect(ctx, 1656, 122, 78, 36, 9, 'rgba(255, 255, 255, 0.1)', 'rgba(255, 255, 255, 0.3)', 1.8);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '900 14px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MAP', 1656 + 39, 141);

    // Clickable COZY ASSIST button
    const cozyOn = this.career.cozyAssist;
    drawRoundedRect(
      ctx,
      1742,
      122,
      138,
      36,
      9,
      cozyOn ? 'rgba(34, 229, 138, 0.22)' : 'rgba(255, 209, 102, 0.14)',
      cozyOn ? PALETTE.emerald : 'rgba(255, 209, 102, 0.55)',
      2
    );
    drawOutlinedText(ctx, cozyOn ? 'COZY: ON' : 'COZY: OFF', 1742 + 69, 141, {
      font: '900 13.5px "Outfit", sans-serif',
      fill: cozyOn ? PALETTE.emerald : '#FDE68A',
    });
  }

  private drawSpotlightPreview(
    ctx: CanvasRenderingContext2D,
    feature: LevelConfig['spotlightFeature'],
    x: number,
    y: number,
    scale = 1
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    switch (feature) {
      case 'cheese':
        this.drawStackLayer(ctx, 'bottom-bun', 0, 14, 0.86);
        this.drawStackLayer(ctx, 'patty-cooked', 0, 3, 0.86);
        this.drawStackLayer(ctx, 'cheese', 0, -7, 0.92);
        this.drawStackLayer(ctx, 'top-bun', 0, -18, 0.86);
        break;
      case 'lettuce':
        this.drawIngredientSprite(ctx, 'lettuce-shredded', 0, 2, 1.05, 0);
        break;
      case 'tomato':
        this.drawIngredientSprite(ctx, 'tomato-whole', -20, 4, 0.78, -0.15);
        this.drawIngredientSprite(ctx, 'tomato-sliced', 20, 6, 0.88, 0.1);
        break;
      case 'ketchup':
      case 'mayo':
      case 'mustard': {
        const col = feature === 'ketchup' ? '#E63946' : feature === 'mayo' ? '#FFF6D6' : '#F4B400';
        const edge = feature === 'ketchup' ? '#7F1D1D' : feature === 'mayo' ? '#A16207' : '#78350F';
        drawRoundedRect(ctx, -15, -24, 30, 52, 10, col, edge, 3.5);
        ctx.fillStyle = col;
        ctx.strokeStyle = edge;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-7, -24);
        ctx.lineTo(0, -40);
        ctx.lineTo(7, -24);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        drawRoundedRect(ctx, -11, -6, 22, 18, 4, '#FFFFFF');
        break;
      }
      case 'double':
        this.drawStackLayer(ctx, 'bottom-bun', 0, 20, 0.82);
        this.drawStackLayer(ctx, 'patty-cooked', 0, 10, 0.82);
        this.drawStackLayer(ctx, 'cheese', 0, 1, 0.82);
        this.drawStackLayer(ctx, 'patty-cooked', 0, -8, 0.82);
        this.drawStackLayer(ctx, 'top-bun', 0, -20, 0.82);
        break;
      case 'cola':
        this.drawIngredientSprite(ctx, 'drink-cola', 0, 4, 1.0, 0);
        break;
      case 'orange':
        this.drawIngredientSprite(ctx, 'drink-orange', 0, 4, 1.0, 0);
        break;
      case 'berry':
        this.drawIngredientSprite(ctx, 'drink-berry', 0, 4, 1.0, 0);
        break;
      case 'fries':
        this.drawIngredientSprite(ctx, 'fries-cooked', 0, 4, 1.0, 0);
        break;
      case 'combo':
        this.drawStackLayer(ctx, 'bottom-bun', -26, 16, 0.58);
        this.drawStackLayer(ctx, 'patty-cooked', -26, 8, 0.58);
        this.drawStackLayer(ctx, 'cheese', -26, 2, 0.58);
        this.drawStackLayer(ctx, 'top-bun', -26, -6, 0.58);
        this.drawIngredientSprite(ctx, 'fries-cooked', 6, 6, 0.65, 0);
        this.drawIngredientSprite(ctx, 'drink-cola', 32, 6, 0.62, 0);
        break;
      case 'rat':
        ctx.fillStyle = '#94A3B8';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 4, 24, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FDA4AF';
        ctx.beginPath();
        ctx.arc(-14, -10, 8, 0, Math.PI * 2);
        ctx.arc(8, -10, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(16, 1, 3, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'multi2':
        this.drawStackLayer(ctx, 'bottom-bun', -22, 12, 0.62);
        this.drawStackLayer(ctx, 'patty-cooked', -22, 4, 0.62);
        this.drawStackLayer(ctx, 'top-bun', -22, -6, 0.62);
        this.drawStackLayer(ctx, 'bottom-bun', 22, 12, 0.62);
        this.drawStackLayer(ctx, 'patty-cooked', 22, 4, 0.62);
        this.drawStackLayer(ctx, 'cheese', 22, -2, 0.62);
        this.drawStackLayer(ctx, 'top-bun', 22, -10, 0.62);
        break;
      case 'oil':
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#A16207';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 4, 34, 18, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.ellipse(-10, -2, 11, 4.5, -0.2, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'fire':
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.moveTo(-20, 22);
        ctx.quadraticCurveTo(-24, -6, 0, -28);
        ctx.quadraticCurveTo(24, -6, 20, 22);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.moveTo(-10, 20);
        ctx.quadraticCurveTo(-12, 2, 0, -12);
        ctx.quadraticCurveTo(12, 2, 10, 20);
        ctx.closePath();
        ctx.fill();
        break;
      case 'multi3':
        for (const ox of [-30, 0, 30]) {
          this.drawStackLayer(ctx, 'bottom-bun', ox, 12, 0.46);
          this.drawStackLayer(ctx, 'patty-cooked', ox, 6, 0.46);
          this.drawStackLayer(ctx, 'top-bun', ox, -2, 0.46);
        }
        break;
      case 'gala':
        this.drawTinyStar(ctx, -26, 2, 14, PALETTE.gold);
        this.drawTinyStar(ctx, 0, -6, 20, PALETTE.gold);
        this.drawTinyStar(ctx, 26, 2, 14, PALETTE.gold);
        break;
      default:
        this.drawStackLayer(ctx, 'bottom-bun', 0, 14, 0.85);
        this.drawStackLayer(ctx, 'patty-cooked', 0, 3, 0.85);
        this.drawStackLayer(ctx, 'top-bun', 0, -9, 0.85);
        break;
    }

    ctx.restore();
  }

  private renderCareerMap(ctx: CanvasRenderingContext2D): void {
    const ease = 1 - Math.pow(1 - this.overlayAnim, 3);
    const lbl = this.services.input.getButtonLabels();
    const totalStars = getTotalCareerStars(this.career);
    const legendStars = getTotalLegendStars(this.career);
    const activeChap = CHEF_CHAPTERS[this.selectedChapter - 1];
    const chapLevels = CHEF_LEVELS.filter((l) => l.chapter === this.selectedChapter);
    const selLevelCfg = getLevelConfig(this.selectedLevel);
    const selUnlocked = selLevelCfg.level <= this.career.highestUnlockedLevel;

    ctx.save();
    ctx.fillStyle = `rgba(18, 10, 8, ${0.88 * ease})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // --- Header Bar ---
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    drawOutlinedText(ctx, 'TWO HANDS, ONE CLUMSY CHEF', 66, 62, {
      font: '900 44px "Outfit", sans-serif',
      fill: '#FFFDF7',
      align: 'left',
    });

    // Clean unboxed progress & lifetime comedy metadata below title
    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 17px "Plus Jakarta Sans", sans-serif';
    const legendPart = legendStars > 0 ? `   ·   ✦ ${legendStars} Legend` : '';
    const lifetimePart =
      this.career.lifetimeDishes > 0
        ? `   ·   ${this.career.lifetimeDishes} Dishes Served`
        : '   ·   Saved Automatically';
    ctx.fillText(
      `★ ${totalStars} / 90 Stars${legendPart}   ·   Unlocked Level ${this.career.highestUnlockedLevel} / 30${lifetimePart}`,
      66,
      106
    );

    // Top-right Controls & Calibration Button (1396, 52, 212, 52)
    drawRoundedRect(
      ctx,
      1396,
      52,
      212,
      52,
      14,
      'rgba(255, 255, 255, 0.08)',
      'rgba(43, 217, 254, 0.45)',
      2.2
    );
    ctx.fillStyle = '#7DD3FC';
    ctx.font = '900 16px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CONTROLS [T]', 1396 + 106, 78);

    // Top-right Cozy Assist Toggle Button (1624, 52, 230, 52)
    const cozyOn = this.career.cozyAssist;
    drawRoundedRect(
      ctx,
      1624,
      52,
      230,
      52,
      14,
      cozyOn ? 'rgba(16, 185, 129, 0.24)' : 'rgba(255, 255, 255, 0.08)',
      cozyOn ? PALETTE.emerald : 'rgba(255, 255, 255, 0.28)',
      2.5
    );
    ctx.fillStyle = cozyOn ? PALETTE.emerald : '#F8FAFC';
    ctx.font = '900 17px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(cozyOn ? 'COZY ASSIST: ON' : 'COZY ASSIST: OFF', 1624 + 115, 78);

    // --- 6 Chapter Tabs (y: 162..226) ---
    const tabStartX = 66;
    const tabW = 286;
    const tabGap = 14;
    for (let c = 0; c < CHEF_CHAPTERS.length; c++) {
      const chap = CHEF_CHAPTERS[c];
      const tx = tabStartX + c * (tabW + tabGap);
      const isSelected = chap.chapter === this.selectedChapter;
      const chapUnlocked = chap.startLevel <= this.career.highestUnlockedLevel;
      const chapStars = getChapterStars(this.career, chap.chapter);

      drawRoundedRect(
        ctx,
        tx,
        162,
        tabW,
        64,
        14,
        isSelected ? 'rgba(42, 26, 20, 0.98)' : 'rgba(26, 16, 13, 0.84)',
        isSelected ? chap.accent : chapUnlocked ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.08)',
        isSelected ? 3.5 : 1.8
      );

      if (isSelected) {
        drawRoundedRect(ctx, tx + 10, 166, tabW - 20, 5, 3, chap.accent);
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = isSelected ? chap.accent : chapUnlocked ? '#CBD5E1' : '#64748B';
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.fillText(`CH ${chap.chapter} · LVL ${chap.startLevel}-${chap.endLevel}`, tx + 16, 184);

      ctx.fillStyle = isSelected ? '#FFFFFF' : chapUnlocked ? '#F1F5F9' : '#64748B';
      ctx.font = '800 17px "Outfit", sans-serif';
      ctx.fillText(chap.name, tx + 16, 208);

      ctx.textAlign = 'right';
      ctx.fillStyle = chapStars > 0 ? PALETTE.gold : '#64748B';
      ctx.font = '800 14px "JetBrains Mono", monospace';
      ctx.fillText(`★ ${chapStars}/15`, tx + tabW - 14, 196);
    }

    // --- Selected Chapter Banner Strip ---
    ctx.textAlign = 'left';
    ctx.fillStyle = activeChap.accent;
    ctx.font = '900 26px "Outfit", sans-serif';
    ctx.fillText(`Chapter ${activeChap.chapter}: ${activeChap.name}`, 66, 266);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(activeChap.subtitle, 66, 294);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `[${lbl.p1Secondary}/${lbl.p2Secondary}] Switch Chapter  ·  Stick / Click a Level`,
      1854,
      280
    );

    // --- 5 Level Cards (y: 320..760) ---
    const cardStartX = 66;
    const cardW = 342;
    const cardH = 440;
    const cardGap = 19;

    chapLevels.forEach((lvl, idx) => {
      const cx = cardStartX + idx * (cardW + cardGap);
      const cy = 320;
      const unlocked = lvl.level <= this.career.highestUnlockedLevel;
      const isSelected = lvl.level === this.selectedLevel;
      const progress = this.career.stats[lvl.level];
      const earnedStars = progress?.stars ?? 0;
      const bestScore = progress?.bestScore ?? 0;

      if (isSelected) {
        drawAdditiveGlow(ctx, cx + cardW * 0.5, cy + cardH * 0.5, 220, activeChap.accent, 0.18);
      }

      drawRoundedRect(
        ctx,
        cx,
        cy,
        cardW,
        cardH,
        22,
        unlocked
          ? isSelected
            ? 'rgba(46, 29, 22, 0.98)'
            : 'rgba(32, 20, 16, 0.92)'
          : 'rgba(20, 14, 12, 0.78)',
        isSelected
          ? activeChap.accent
          : unlocked
            ? 'rgba(255, 255, 255, 0.2)'
            : 'rgba(255, 255, 255, 0.08)',
        isSelected ? 4 : 2
      );

      // Top metadata row (unboxed)
      ctx.textAlign = 'left';
      ctx.fillStyle = unlocked ? activeChap.accent : '#64748B';
      ctx.font = '900 15px "Outfit", sans-serif';
      ctx.fillText(`LEVEL ${lvl.level}`, cx + 22, cy + 32);

      const paceLabel =
        lvl.kind === 'goal'
          ? `Goal · ${lvl.orderGoal} Orders`
          : `Rush · ${Math.floor(lvl.durationSec / 60)}:${String(lvl.durationSec % 60).padStart(2, '0')}`;
      ctx.textAlign = 'right';
      ctx.fillStyle = lvl.kind === 'goal' ? '#6EE7B7' : '#FDE68A';
      if (!unlocked) ctx.fillStyle = '#64748B';
      ctx.font = '800 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(paceLabel, cx + cardW - 22, cy + 32);

      // Level Title
      ctx.textAlign = 'left';
      ctx.fillStyle = unlocked ? '#FFFFFF' : '#94A3B8';
      ctx.font = '900 24px "Outfit", sans-serif';
      ctx.fillText(lvl.title, cx + 22, cy + 68);

      // Spotlight Preview Emblem Circle
      ctx.save();
      ctx.fillStyle = unlocked ? 'rgba(255, 248, 235, 0.1)' : 'rgba(255, 255, 255, 0.04)';
      ctx.strokeStyle = unlocked ? 'rgba(255, 209, 102, 0.25)' : 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx + cardW * 0.5, cy + 162, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (!unlocked) ctx.globalAlpha = 0.35;
      this.drawSpotlightPreview(ctx, lvl.spotlightFeature, cx + cardW * 0.5, cy + 162, 1.05);
      ctx.restore();

      // Unlock Highlight / Subtitle
      ctx.textAlign = 'center';
      ctx.fillStyle = unlocked ? '#FDE68A' : '#64748B';
      ctx.font = '800 15px "Outfit", sans-serif';
      ctx.fillText(lvl.unlockBadge ?? lvl.subtitle, cx + cardW * 0.5, cy + 252);

      this.drawWrappedText(
        ctx,
        lvl.subtitle,
        cx + cardW * 0.5,
        cy + 292,
        cardW - 44,
        22,
        '600 14px "Plus Jakarta Sans", sans-serif',
        unlocked ? '#CBD5E1' : '#64748B'
      );

      // Divider
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.fillRect(cx + 24, cy + 340, cardW - 48, 1.5);

      // Stars & Best Score or Locked Status (shows sparkling 4th Legend Star when earned!)
      if (unlocked) {
        const hasLegend = earnedStars >= 4;
        const count = hasLegend ? 4 : 3;
        const spread = hasLegend ? 36 : 44;
        for (let s = 0; s < count; s++) {
          const sx = cx + cardW * 0.5 + (s - (count - 1) * 0.5) * spread;
          this.drawTinyStar(
            ctx,
            sx,
            cy + 374,
            s === 3 ? 17 : 16,
            s === 3 ? '#38BDF8' : s < earnedStars ? PALETTE.gold : '#334155'
          );
        }
        ctx.fillStyle = bestScore > 0 ? '#A7F3D0' : '#94A3B8';
        ctx.font = '700 14px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          bestScore > 0 ? `Best $${bestScore}` : lvl.level === this.career.highestUnlockedLevel ? 'Next Up!' : 'Ready to Play',
          cx + cardW * 0.5,
          cy + 412
        );
      } else {
        ctx.fillStyle = '#94A3B8';
        ctx.font = '800 15px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('LOCKED', cx + cardW * 0.5, cy + 376);
        ctx.fillStyle = '#64748B';
        ctx.font = '600 13.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`Complete Level ${lvl.level - 1} to unlock`, cx + cardW * 0.5, cy + 404);
      }
    });

    // --- Locked Notice Toast ---
    if (this.lockedNoticeTimer > 0 && this.lockedNotice) {
      drawRoundedRect(ctx, 640, 782, 640, 44, 12, 'rgba(185, 28, 28, 0.92)', '#FCA5A5', 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 17px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.lockedNotice, LOGICAL_WIDTH * 0.5, 804);
    }

    // --- Bottom Primary CTA (635, 846, 650, 78) ---
    const ctaFill = selUnlocked ? activeChap.accent : '#334155';
    drawRoundedRect(ctx, 635, 846, 650, 78, 18, ctaFill, selUnlocked ? '#FFFFFF' : '#64748B', 3);
    drawOutlinedText(
      ctx,
      selUnlocked
        ? `PLAY LEVEL ${selLevelCfg.level} — ${selLevelCfg.title.toUpperCase()}  [${lbl.p1Primary} / SPACE]`
        : `LOCKED — COMPLETE LEVEL ${selLevelCfg.level - 1} FIRST`,
      635 + 325,
      886,
      {
        font: '900 21px "Outfit", sans-serif',
        fill: selUnlocked ? '#091114' : '#CBD5E1',
      }
    );

    // --- Quick Jump CTA if browsing another level (1320, 854, 330, 62) ---
    if (this.selectedLevel !== this.career.highestUnlockedLevel) {
      drawRoundedRect(ctx, 1320, 854, 330, 62, 14, 'rgba(255, 209, 102, 0.18)', PALETTE.gold, 2.5);
      drawOutlinedText(ctx, `CONTINUE LVL ${this.career.highestUnlockedLevel} →`, 1320 + 165, 886, {
        font: '900 18px "Outfit", sans-serif',
        fill: PALETTE.gold,
      });
    }

    // Cozy Assist explanation footer
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      cozyOn
        ? 'Cozy Assist is ON: Food never burns, tickets never expire, and kitchen hazards stay off on every level.'
        : 'Levels start cozy automatically and gently introduce spreads, drinks, fries, and combos. Toggle Cozy Assist anytime!',
      LOGICAL_WIDTH * 0.5,
      966
    );

    ctx.restore();
  }

  private renderLevelIntro(ctx: CanvasRenderingContext2D): void {
    const ease = 1 - Math.pow(1 - this.overlayAnim, 3);
    const lbl = this.services.input.getButtonLabels();
    const lvl = this.currentLevel;
    const chap = CHEF_CHAPTERS[lvl.chapter - 1];

    ctx.save();
    ctx.fillStyle = `rgba(14, 8, 6, ${0.8 * ease})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Centered Warm Cream Bistro Menu Card (x=440, y=136, w=1040, h=748)
    const cardX = 440;
    const cardY = 136;
    const cardW = 1040;
    const cardH = 748;

    drawRoundedRect(ctx, cardX + 8, cardY + 12, cardW, cardH, 28, 'rgba(0, 0, 0, 0.42)');
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28, '#FFF9EE', chap.accent, 5);
    drawRoundedRect(ctx, cardX + 18, cardY + 18, cardW - 36, cardH - 36, 20, undefined, 'rgba(180, 83, 9, 0.22)', 2);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#B45309';
    ctx.font = '800 17px "Outfit", sans-serif';
    ctx.fillText(
      `CHAPTER ${lvl.chapter}: ${chap.name.toUpperCase()}  ·  LEVEL ${lvl.level} OF 30`,
      LOGICAL_WIDTH * 0.5,
      cardY + 58
    );

    drawOutlinedText(ctx, lvl.title.toUpperCase(), LOGICAL_WIDTH * 0.5, cardY + 114, {
      font: '900 50px "Outfit", sans-serif',
      fill: '#2B1810',
    });

    ctx.fillStyle = '#5C3A21';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(lvl.subtitle, LOGICAL_WIDTH * 0.5, cardY + 164);

    // Objective & Star Targets Bar
    drawRoundedRect(ctx, cardX + 64, cardY + 206, cardW - 128, 92, 16, '#FFFFFF', '#E2E8F0', 2);
    const [s1, s2, s3] = lvl.starThresholds;
    if (lvl.kind === 'goal') {
      ctx.fillStyle = '#059669';
      ctx.font = '900 25px "Outfit", sans-serif';
      ctx.fillText(`RELAXED GOAL · SERVE ${lvl.orderGoal} ORDERS (NO TIMER)`, LOGICAL_WIDTH * 0.5, cardY + 239);
      ctx.fillStyle = '#475569';
      ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `Take your time learning together · Earn bonus stars at $${s2} and $${s3}`,
        LOGICAL_WIDTH * 0.5,
        cardY + 273
      );
    } else {
      const mins = Math.floor(lvl.durationSec / 60);
      const secs = String(lvl.durationSec % 60).padStart(2, '0');
      ctx.fillStyle = '#C2410C';
      ctx.font = '900 25px "Outfit", sans-serif';
      ctx.fillText(`TIMED BISTRO RUSH · ${mins}:${secs} SHIFT`, LOGICAL_WIDTH * 0.5, cardY + 239);
      ctx.fillStyle = '#475569';
      ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `★ Pass: $${s1}   ·   ★★ Great: $${s2}   ·   ★★★ Master: $${s3}`,
        LOGICAL_WIDTH * 0.5,
        cardY + 273
      );
    }

    // "What's New!" Spotlight Panel
    drawRoundedRect(ctx, cardX + 64, cardY + 322, cardW - 128, 210, 18, '#FEF3C7', 'rgba(217, 119, 6, 0.35)', 2.5);

    // Spotlight Sprite Circle on left
    ctx.fillStyle = '#FFFBEB';
    ctx.strokeStyle = chap.accent;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cardX + 162, cardY + 427, 64, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    this.drawSpotlightPreview(ctx, lvl.spotlightFeature, cardX + 162, cardY + 427, 1.2);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#B45309';
    ctx.font = '900 15px "Outfit", sans-serif';
    ctx.fillText(
      lvl.unlockBadge ? "WHAT'S NEW IN THIS LEVEL" : 'KITCHEN BRIEFING',
      cardX + 258,
      cardY + 362
    );

    ctx.fillStyle = '#2B1810';
    ctx.font = '900 30px "Outfit", sans-serif';
    ctx.fillText(lvl.unlockBadge ?? `Level ${lvl.level}: ${lvl.title}`, cardX + 258, cardY + 402);

    // Friendly wrapped tip on left-aligned block
    ctx.fillStyle = '#451A03';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    const tipText =
      lvl.unlockTip ??
      'Pass ingredients through the middle grill & assembly zone and ring the bell to serve!';
    const words = tipText.split(' ');
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(cand).width > 640 && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = cand;
      }
    }
    if (cur) lines.push(cur);
    lines.slice(0, 3).forEach((ln, idx) => {
      ctx.fillText(ln, cardX + 258, cardY + 446 + idx * 28);
    });

    // Active Kitchen Summary Line
    const rules: string[] = [];
    rules.push(`${lvl.plateCount} ${lvl.plateCount === 1 ? 'Plate' : 'Plates'}`);
    rules.push(this.isBurnEnabled() ? 'Grill Can Burn' : 'No Burning');
    if (this.career.cozyAssist) {
      rules.push('Cozy Assist ON');
    } else {
      if (this.isRatEnabled()) rules.push('Kitchen Rat');
      if (this.isOilEnabled()) rules.push('Oil Spills');
      if (this.isFireEnabled()) rules.push('Grease Fires');
      if (!this.isRatEnabled() && !this.isOilEnabled() && !this.isFireEnabled()) {
        rules.push('No Hazards');
      }
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = this.career.cozyAssist ? '#059669' : '#78563A';
    ctx.font = '800 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Kitchen Setup:  ${rules.join('   ·   ')}`, LOGICAL_WIDTH * 0.5, cardY + 576);

    // Buttons matching exact hitboxes in updateLevelIntro():
    // Career Map: (540, 774, 310, 70)
    // Start Level: (886, 774, 494, 70)
    drawRoundedRect(ctx, 540, 774, 310, 70, 16, '#E2E8F0', '#64748B', 3);
    drawOutlinedText(ctx, `CAREER MAP [${lbl.p1Secondary}]`, 540 + 155, 810, {
      font: '900 19px "Outfit", sans-serif',
      fill: '#1E293B',
    });

    drawRoundedRect(ctx, 886, 774, 494, 70, 16, '#059669', '#065F46', 3.5);
    drawOutlinedText(ctx, `START LEVEL ${lvl.level}  [${lbl.p1Primary} / SPACE]`, 886 + 247, 810, {
      font: '900 22px "Outfit", sans-serif',
      fill: '#FFFFFF',
    });

    ctx.restore();
  }

  private renderLevelComplete(ctx: CanvasRenderingContext2D): void {
    const ease = 1 - Math.pow(1 - this.overlayAnim, 3);
    const rollEase = 1 - Math.pow(1 - Math.min(1, this.receiptRoll), 3);
    const lbl = this.services.input.getButtonLabels();
    const lvl = this.currentLevel;
    const stars = this.levelStarsEarned;
    const hasLegend = stars >= 4;
    const hasNext = this.levelPassed && lvl.level < CHEF_LEVELS.length;
    const nextCfg = hasNext ? getLevelConfig(lvl.level + 1) : null;

    ctx.save();
    ctx.fillStyle = `rgba(14, 8, 6, ${0.84 * ease})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Chrome Receipt Printer Dispenser Slot at Top-Center
    const recW = 920;
    const recX = (LOGICAL_WIDTH - recW) * 0.5;
    const recTop = 36;
    const fullRecH = 852;
    const visibleH = Math.max(80, fullRecH * rollEase);

    drawRoundedRect(ctx, recX - 28, recTop - 16, recW + 56, 26, 10, '#334155', '#0F172A', 3);
    drawRoundedRect(ctx, recX - 10, recTop - 6, recW + 20, 10, 4, '#09090D');

    // Clip vertically so the Printed Paper Bistro Receipt unrolls smoothly from top!
    ctx.save();
    ctx.beginPath();
    ctx.rect(recX - 40, recTop, recW + 80, visibleH + 30);
    ctx.clip();

    const paperY = recTop + (visibleH - fullRecH);
    const paperH = fullRecH;
    const zig = 16;

    // Receipt paper drop shadow + serrated zigzag bottom thermal paper shape
    const buildReceiptPath = (ox: number, oy: number): void => {
      ctx.beginPath();
      ctx.moveTo(recX + ox, paperY + oy);
      ctx.lineTo(recX + recW + ox, paperY + oy);
      ctx.lineTo(recX + recW + ox, paperY + paperH - zig + oy);
      const teeth = Math.floor(recW / (zig * 2));
      const stepW = recW / teeth;
      for (let i = teeth; i > 0; i--) {
        const rx = recX + i * stepW + ox;
        ctx.lineTo(rx - stepW * 0.5, paperY + paperH + oy);
        ctx.lineTo(rx - stepW, paperY + paperH - zig + oy);
      }
      ctx.closePath();
    };

    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    buildReceiptPath(8, 12);
    ctx.fill();

    // Warm Cream Thermal Bistro Receipt Paper
    const paperGrad = createLinearGrad(ctx, recX, paperY, recX, paperY + paperH, [
      { offset: 0, color: '#FFFDF7' },
      { offset: 0.75, color: '#FAF2E1' },
      { offset: 1, color: '#F3E6CC' },
    ]);
    ctx.fillStyle = paperGrad;
    ctx.strokeStyle = '#C9B38C';
    ctx.lineWidth = 2.5;
    buildReceiptPath(0, 0);
    ctx.fill();
    ctx.stroke();

    // Subtle horizontal thermal paper grain lines
    ctx.fillStyle = 'rgba(140, 108, 72, 0.045)';
    for (let gy = paperY + 18; gy < paperY + paperH - 22; gy += 14) {
      ctx.fillRect(recX + 18, gy, recW - 36, 2);
    }

    // --- Receipt Header ---
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#78563A';
    ctx.font = '800 15px "JetBrains Mono", monospace';
    ctx.fillText(
      `*** LE CLUMSY CHEF BISTRO · SHIFT RECEIPT #${String(lvl.level).padStart(2, '0')} ***`,
      LOGICAL_WIDTH * 0.5,
      paperY + 38
    );

    drawOutlinedText(
      ctx,
      this.levelPassed
        ? hasLegend
          ? 'CULINARY LEGENDS!'
          : lvl.level === CHEF_LEVELS.length
            ? 'MICHELIN MASTER CHEFS!'
            : `SHIFT COMPLETE — LVL ${lvl.level}`
        : 'SHIFT ENDED — TRY AGAIN!',
      LOGICAL_WIDTH * 0.5,
      paperY + 82,
      {
        font: '900 40px "Outfit", sans-serif',
        fill: this.levelPassed ? '#2B1810' : '#991B1B',
      }
    );

    ctx.fillStyle = '#7C2D12';
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Level ${lvl.level}: ${lvl.title}  ·  ${lvl.kind === 'goal' ? 'Relaxed Goal' : 'Timed Rush'}`,
      LOGICAL_WIDTH * 0.5,
      paperY + 118
    );

    // Flashing Tilted "NEW RECORD!" Rubber Stamp!
    if (this.isNewRecord && this.levelPassed) {
      const stampBlink = 0.78 + 0.22 * Math.sin(this.elapsed * 10);
      ctx.save();
      ctx.translate(recX + recW - 134, paperY + 96);
      ctx.rotate(0.18);
      ctx.scale(stampBlink, stampBlink);
      drawRoundedRect(ctx, -96, -24, 192, 48, 8, 'rgba(220, 38, 38, 0.12)', '#DC2626', 3.5);
      ctx.fillStyle = '#DC2626';
      ctx.font = '900 20px "Outfit", sans-serif';
      ctx.fillText('★ NEW RECORD! ★', 0, 1);
      ctx.restore();
    }

    // --- Animated Bouncing Michelin Stars (+ Secret Sparkling 4th Legend Star!) ---
    const starDisplayCount = hasLegend ? 4 : 3;
    const starGap = hasLegend ? 96 : 104;
    for (let s = 0; s < starDisplayCount; s++) {
      const earned = s < stars;
      const delay = 0.25 + s * 0.14;
      const animT = Math.max(0, Math.min(1, (this.receiptRoll - delay) / 0.28));
      const bounce = earned
        ? (animT < 1 ? 0.2 + Math.sin(animT * Math.PI * 0.65) * 1.15 : 1 + Math.sin(this.elapsed * 4.5 + s) * 0.07)
        : 1;
      const sx = LOGICAL_WIDTH * 0.5 + (s - (starDisplayCount - 1) * 0.5) * starGap;
      const sy = paperY + 186;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(bounce, bounce);
      if (s === 3 && earned) {
        drawAdditiveGlow(ctx, 0, 0, 56, '#38BDF8', 0.48);
        this.drawTinyStar(ctx, 0, 0, 36, '#38BDF8');
      } else {
        if (earned) drawAdditiveGlow(ctx, 0, 0, 44, PALETTE.gold, 0.28);
        this.drawTinyStar(ctx, 0, 0, 32, earned ? PALETTE.gold : '#CBD5E1');
      }
      ctx.restore();
    }

    if (hasLegend) {
      ctx.fillStyle = '#0284C7';
      ctx.font = '900 14px "Outfit", sans-serif';
      ctx.fillText('✦ SECRET 4TH "CULINARY LEGENDS" STAR UNLOCKED! ✦', LOGICAL_WIDTH * 0.5, paperY + 232);
    }

    // Dotted receipt separator
    const drawDottedLine = (ly: number): void => {
      ctx.save();
      ctx.strokeStyle = '#B8A07A';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(recX + 52, ly);
      ctx.lineTo(recX + recW - 52, ly);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    };

    drawDottedLine(paperY + 252);

    // --- Itemized Comedy Receipt Breakdown (2 Clean Monospace Columns) ---
    const leftItems: Array<[string, string, string]> = [
      ['Dishes Served', `${this.dishesServed}`, '#059669'],
      ['Alley-Oop Catches', `${this.alleyOops}`, '#D97706'],
      ['Highest Fever Combo', `${this.highestFever}x`, '#C2410C'],
      ['Teamwork Passes', `${this.teamworkPasses}`, '#0284C7'],
    ];
    const rightItems: Array<[string, string, string]> = [
      ['Hand Slaps', `${this.handSlaps}`, '#DC2626'],
      ['Fires Extinguished', `${this.firesExtinguished}`, '#EA580C'],
      ['Rats Bonked', `${this.ratsSlapped}`, '#7C3AED'],
      ['Floor Drops', `${this.floorDrops}`, '#64748B'],
    ];

    const col1L = recX + 64;
    const col1R = recX + recW * 0.5 - 28;
    const col2L = recX + recW * 0.5 + 28;
    const col2R = recX + recW - 64;

    for (let r = 0; r < leftItems.length; r++) {
      const ry = paperY + 286 + r * 36;
      const [lName, lVal, lCol] = leftItems[r];
      ctx.textAlign = 'left';
      ctx.fillStyle = '#3E2723';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.fillText(lName, col1L, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = lCol;
      ctx.font = '900 20px "JetBrains Mono", monospace';
      ctx.fillText(lVal, col1R, ry);

      const [rName, rVal, rCol] = rightItems[r];
      ctx.textAlign = 'left';
      ctx.fillStyle = '#3E2723';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.fillText(rName, col2L, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = rCol;
      ctx.font = '900 20px "JetBrains Mono", monospace';
      ctx.fillText(rVal, col2R, ry);
    }

    drawDottedLine(paperY + 422);

    // --- TOTAL TIPS Row ---
    ctx.textAlign = 'left';
    ctx.fillStyle = '#2B1810';
    ctx.font = '900 26px "JetBrains Mono", monospace';
    ctx.fillText('TOTAL TIPS EARNED', col1L, paperY + 462);

    ctx.textAlign = 'right';
    drawOutlinedText(ctx, `$${this.score}`, col2R, paperY + 462, {
      font: '900 38px "JetBrains Mono", monospace',
      fill: this.levelPassed ? '#059669' : '#DC2626',
      align: 'right',
    });

    const subLine = this.newlyUnlockedLevel
      ? `★ Unlocked Level ${this.newlyUnlockedLevel}: ${getLevelConfig(this.newlyUnlockedLevel).title}!`
      : !this.levelPassed
        ? `Goal was $${lvl.starThresholds[0]} for 1 Star — give it another shot!`
        : stars < 3
          ? `Next Star at $${lvl.starThresholds[stars]} · Best $${this.career.stats[lvl.level]?.bestScore ?? this.score}`
          : stars === 3
            ? `Secret 4th Legend Star at $${Math.round(lvl.starThresholds[2] * 1.4)} · Saved to Career`
            : 'Absolute Bistro Perfection! Saved to Career';
    ctx.textAlign = 'center';
    ctx.fillStyle = this.newlyUnlockedLevel ? '#059669' : '#78563A';
    ctx.font = '800 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(subLine, LOGICAL_WIDTH * 0.5, paperY + 502);

    // --- Dynamic Couple Food Critic Review Box ---
    drawRoundedRect(ctx, recX + 54, paperY + 528, recW - 108, 120, 14, '#FEF3C7', 'rgba(180, 83, 9, 0.35)', 2);
    ctx.fillStyle = '#B45309';
    ctx.font = '900 13px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('THE BISTRO GAZETTE — COUPLE CRITIC REVIEW', LOGICAL_WIDTH * 0.5, paperY + 550);
    this.drawWrappedText(
      ctx,
      this.reviewQuote,
      LOGICAL_WIDTH * 0.5,
      paperY + 586,
      recW - 160,
      27,
      '700 19px "Plus Jakarta Sans", sans-serif',
      '#451A03'
    );

    // --- Up Next Preview Strip ---
    if (nextCfg) {
      drawRoundedRect(ctx, recX + 54, paperY + 664, recW - 108, 52, 12, '#ECFDF5', '#6EE7B7', 2);
      ctx.fillStyle = '#065F46';
      ctx.font = '900 17px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      const nextExtra = nextCfg.unlockBadge ? `  ·  ${nextCfg.unlockBadge}` : '';
      ctx.fillText(
        `UP NEXT — LEVEL ${nextCfg.level}: ${nextCfg.title.toUpperCase()}${nextExtra}`,
        LOGICAL_WIDTH * 0.5,
        paperY + 691
      );
    }

    // --- Instant Dual-Trigger Rematch Bar (HOLD LT + RT / L2 + R2!) ---
    const barX = recX + 120;
    const barY = paperY + 734;
    const barW = recW - 240;
    const barH = 42;
    const holdRatio = Math.max(0, Math.min(1, this.rematchHoldTimer / 0.65));
    drawRoundedRect(ctx, barX, barY, barW, barH, 12, '#EDE0C8', '#C9B38C', 2);
    if (holdRatio > 0.01) {
      drawRoundedRect(ctx, barX + 3, barY + 3, (barW - 6) * holdRatio, barH - 6, 9, '#10B981');
    }
    ctx.fillStyle = holdRatio > 0.45 ? '#FFFFFF' : '#5C3A21';
    ctx.font = '900 16px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      `HOLD [${lbl.p1Primary} + ${lbl.p2Primary}] TOGETHER FOR INSTANT ${hasNext ? 'NEXT SHIFT!' : 'REMATCH!'}`,
      LOGICAL_WIDTH * 0.5,
      barY + barH * 0.5 + 1
    );

    // Footer barcode line on receipt
    ctx.fillStyle = '#9C8260';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText('THANK YOU FOR COOKING TOGETHER · NO REFUNDS ON FLOOR BURGERS', LOGICAL_WIDTH * 0.5, paperY + 804);

    ctx.restore(); // end receipt unroll clip

    // --- 3 Action Buttons below Receipt matching exact hitboxes in updateLevelComplete() ---
    // Career Map: (444, 916, 260, 68)
    // Replay:     (728, 916, 286, 68)
    // Next/Map:   (1038, 916, 438, 68)
    if (rollEase > 0.35) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (rollEase - 0.35) / 0.35);

      drawRoundedRect(ctx, 444, 916, 260, 68, 16, '#E2E8F0', '#64748B', 3);
      drawOutlinedText(ctx, 'CAREER MAP', 444 + 130, 951, {
        font: '900 19px "Outfit", sans-serif',
        fill: '#1E293B',
      });

      drawRoundedRect(ctx, 728, 916, 286, 68, 16, '#EA580C', '#7C2D12', 3);
      drawOutlinedText(ctx, `REPLAY [${lbl.p1Secondary}]`, 728 + 143, 951, {
        font: '900 19px "Outfit", sans-serif',
        fill: '#FFFFFF',
      });

      drawRoundedRect(
        ctx,
        1038,
        916,
        438,
        68,
        16,
        hasNext ? '#059669' : '#D97706',
        hasNext ? '#065F46' : '#78350F',
        3.5
      );
      drawOutlinedText(
        ctx,
        hasNext ? `NEXT LEVEL ${lvl.level + 1} →` : !this.levelPassed ? 'RETRY SHIFT →' : 'CAREER MAP →',
        1038 + 219,
        951,
        {
          font: '900 21px "Outfit", sans-serif',
          fill: '#FFFFFF',
        }
      );
      ctx.restore();
    }

    ctx.restore();
  }

  private drawWrappedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    centerX: number,
    startY: number,
    maxWidth: number,
    lineHeight: number,
    font: string,
    color: string
  ): void {
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const words = text.split(' ');
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (ctx.measureText(candidate).width > maxWidth && current) {
        lines.push(current);
        current = w;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);

    const offsetY = ((lines.length - 1) * lineHeight) * 0.5;
    lines.forEach((line, idx) => {
      ctx.fillText(line, centerX, startY - offsetY + idx * lineHeight + 12);
    });
    ctx.restore();
  }
}
