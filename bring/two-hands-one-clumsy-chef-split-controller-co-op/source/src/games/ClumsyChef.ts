import { CommandBuffer, type Command } from '../core/CommandBuffer';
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
  NET_HAND_PACKET_BYTES,
  RAT_EMOTES,
  decodeNetHandInput,
  encodeNetHandInput,
  type NetStateSnapshot,
} from '../net/NetProtocol';
import { drawQrCanvas, generateQrMatrix } from '../net/QrMatrix';
import { clamp01, isGuestPlayableScreen, reconcileById } from '../net/NetSnapshotSync';
import { WebRtcNetProvider } from '../net/WebRtcNetProvider';
import { HEIGHT_SCALE, getStationSurfaceY, logicalToWorld, toWorldX, toWorldZ } from '../render3d/Render3DTypes';
import {
  CHEF_CHAPTERS,
  CHEF_HATS,
  CHEF_LEVELS,
  DRINK_FLAVOR_META,
  buildEndlessWaveConfig,
  generateOrderForLevel,
  getBinUnlockLevel,
  getChapterStars,
  getDailySeedInt,
  getDailySeedKey,
  getLevelConfig,
  getSauceUnlockLevel,
  getTotalCareerStars,
  getTotalLegendStars,
  getUnlockedHats,
  loadCareerProgress,
  mulberry32,
  recordEndlessRunResult,
  recordLevelResult,
  rollUpgradeChoices,
  saveCareerProgress,
  type CareerProgress,
  type ChefBinKind,
  type ChefHatId,
  type ChefUpgradeDef,
  type ChefUpgradeId,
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

// Runtime guards for values arriving over the wire. Backed by exhaustive
// records so a new union member breaks the build instead of slipping through
// a bad snapshot cast.
const INGREDIENT_KIND_KEYS: Record<IngredientKind, true> = {
  bun: true,
  'patty-raw': true,
  'patty-cooked': true,
  'patty-burnt': true,
  'tomato-whole': true,
  'tomato-sliced': true,
  'lettuce-whole': true,
  'lettuce-shredded': true,
  cheese: true,
  'fries-raw': true,
  'fries-cooked': true,
  'drink-cola': true,
  'drink-orange': true,
  'drink-berry': true,
};

const DRINK_FLAVOR_KEYS: Record<DrinkFlavor, true> = {
  cola: true,
  orange: true,
  berry: true,
};

function isIngredientKind(value: string): value is IngredientKind {
  return Object.prototype.hasOwnProperty.call(INGREDIENT_KIND_KEYS, value);
}

function isDrinkFlavor(value: string): value is DrinkFlavor {
  return Object.prototype.hasOwnProperty.call(DRINK_FLAVOR_KEYS, value);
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
type KitchenCommandKind =
  | 'grab'
  | 'drop'
  | 'action'
  | 'cheer'
  | 'rat-bonk'
  | 'rat-steal'
  | 'rat-seek'
  | 'rat-escape';
interface KitchenCommandCtx {
  game: ClumsyChef;
}
type ChefScreen =
  | 'home'
  | 'career_map'
  | 'level_intro'
  | 'playing'
  | 'upgrade_draft'
  | 'online_lobby'
  | 'qr_controller'
  | 'level_complete';

// --- Kitchen Layout Constants (1920x1080) ---
const ARM_LEN_1 = 555;
const ARM_LEN_2 = 550;
const MAX_ARM_REACH = ARM_LEN_1 + ARM_LEN_2 - 14;
const GRAB_BUFFER_WINDOW_SEC = 0.24;
const ACTION_BUFFER_WINDOW_SEC = 0.16;

const COUNTER_RECT = { x: 48, y: 184, w: 1824, h: 706 };
const FRYER_RECT = { x: 268, y: 204, w: 248, h: 192 };
const CHOP_BOARD = { x: 268, y: 414, w: 248, h: 206 };
const SAUCE_CADDY = { x: 268, y: 638, w: 248, h: 230 };
const GRILL_RECT = { x: 542, y: 204, w: 430, h: 256 };
const PASS_ZONE = { x: 996, y: 204, w: 340, h: 256 };
const PREP_RECT = { x: 542, y: 486, w: 794, h: 382 };
const BELT_RECT = { x: 1364, y: 204, w: 476, h: 176 };
const DRINK_RECT = { x: 1364, y: 406, w: 248, h: 224 };
const DRINK_TRAY_POS = { x: 1488, y: 586 };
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

// Unified Tactile Affordance Radii (1:1 parity across pickup, drop/snap, and HUD rings)
const GRAB_RADIUS_ITEM = 135;
const GRAB_RADIUS_BOTTLE = 120;
const GRAB_RADIUS_PLATE = 150;
const SNAP_RADIUS_PLATE_STACK = 145; // Bridges the 131px gap between plate slots cleanly!
const SNAP_RADIUS_SAUCE_SQUIRT = 140; // Unified release & flick squirt range!
const BIN_PICK_RADIUS = 92;

export class ClumsyChef implements IGame {
  public readonly meta = CLUMSY_CHEF_META;

  private readonly services: EngineServices;

  // 30-Level Bistro Career state machine & browser-saved progress
  private screen: ChefScreen = 'home';
  private career: CareerProgress = loadCareerProgress();
  private selectedChapter: 1 | 2 | 3 | 4 | 5 | 6 = 1;
  private selectedLevel = 1;
  private currentLevel: LevelConfig = getLevelConfig(1);
  private runMode: 'career' | 'endless' | 'daily' = 'career';
  private runShift = 1;
  private runScoreCumulative = 0;
  private runRng: () => number = Math.random;
  private runUpgrades: Partial<Record<ChefUpgradeId, number>> = {};
  private draftChoices: ChefUpgradeDef[] = [];
  private selectedDraftIdx = 0;
  public readonly net = new WebRtcNetProvider();
  private emoteP1Text = '';
  private emoteP1Timer = 0;
  private emoteP1Cycle = 0;
  private emoteP2Text = '';
  private emoteP2Timer = 0;
  private emoteP2Cycle = 0;
  private queuedEmoteId = 0;
  private copiedToastTimer = 0;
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
  // False until a kitchen shell (bottles, extinguisher, rat, hands) exists.
  // The online guest never runs `startLevel`, so it must build one explicitly
  // before the first snapshot fold or rendering touches undefined entities.
  private worldReady = false;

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
  private readonly p1Commands = new CommandBuffer<KitchenCommandCtx, KitchenCommandKind>({
    maxSize: 2,
    defaultWindowSec: GRAB_BUFFER_WINDOW_SEC,
    historySize: 64,
    dedupeByKind: true,
  });
  private readonly p2Commands = new CommandBuffer<KitchenCommandCtx, KitchenCommandKind>({
    maxSize: 2,
    defaultWindowSec: GRAB_BUFFER_WINDOW_SEC,
    historySize: 64,
    dedupeByKind: true,
  });
  private readonly ratCommands = new CommandBuffer<KitchenCommandCtx, KitchenCommandKind>({
    maxSize: 2,
    defaultWindowSec: 0.3,
    historySize: 32,
    dedupeByKind: true,
  });
  private lastPointerX = 960;
  private lastPointerY = 540;
  private pointerMoveTimer = 0;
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
    if (this.runMode !== 'career') {
      this.startEndlessRun(this.runMode === 'daily' ? 'daily' : 'endless');
    } else {
      this.startLevel(this.currentLevel.level);
    }
  }

  public returnToCareerMap(): void {
    this.services.audio.stopAllLoops();
    if (this.net.role !== 'local') {
      this.net.disconnect();
      this.services.input.setOnlineRole('local');
    }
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
    this.services.input.registerProvider(this.net);
    this.selectedLevel = 1;
    this.currentLevel = getLevelConfig(this.selectedLevel);
    this.selectedChapter = this.currentLevel.chapter;
    this.setupKitchenForLevel(this.currentLevel);
    this.screen = 'home';
    this.overlayAnim = 0;
    this.inputGuard = 0.28;
    this.lockedNotice = '';
    this.lockedNoticeTimer = 0;

    // Support direct ?join=XXXX and Mode C QR ?join=XXXX&ctrl=p1|p2 launch URLs
    if (typeof window !== 'undefined' && window.location.search) {
      const params = new URLSearchParams(window.location.search);
      const joinCode = params.get('join');
      const ctrl = params.get('ctrl');
      if (joinCode && joinCode.trim().length >= 3) {
        if (ctrl === 'p1' || ctrl === 'p2') {
          const padRole = ctrl === 'p1' ? 'qr-pad-p1' : 'qr-pad-p2';
          this.net.joinRoom(joinCode, padRole);
          this.services.input.setOnlineRole(padRole);
          this.services.input.setTouchMode(ctrl === 'p1' ? 'single-p1' : 'single-p2', false);
          this.screen = 'qr_controller';
        } else {
          this.net.joinRoom(joinCode, 'guest-p2');
          this.services.input.setOnlineRole('guest-p2');
          this.screen = 'playing';
        }
      }
    }
  }

  private openHomeScreen(): void {
    if (this.net.role !== 'local') {
      this.net.disconnect();
      this.services.input.setOnlineRole('local');
    }
    this.services.audio.stopAllLoops();
    this.career = loadCareerProgress();
    this.screen = 'home';
    this.overlayAnim = 0;
    this.inputGuard = 0.24;
    this.rematchHoldTimer = 0;
    this.services.audio.play('uiMove', 0.92);
  }

  private openCareerMap(): void {
    // Leaving a shift ends any online session. Without this the device keeps
    // streaming hand input as P2 and remote inputs stay latched onto the map.
    if (this.net.role !== 'local') {
      this.net.disconnect();
      this.services.input.setOnlineRole('local');
    }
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
    this.runMode = 'career';
    this.runShift = 1;
    this.runScoreCumulative = 0;
    this.runRng = Math.random;
    this.runUpgrades = {};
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

  public startEndlessRun(mode: 'endless' | 'daily', customSeed?: number): void {
    this.services.audio.stopAllLoops();
    this.runMode = mode;
    this.runShift = 1;
    this.runScoreCumulative = 0;
    this.runUpgrades = {};
    const seed =
      typeof customSeed === 'number'
        ? customSeed
        : mode === 'daily'
          ? getDailySeedInt()
          : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    this.runRng = mulberry32(seed);
    this.startEndlessShift(1);
  }

  private startEndlessShift(shiftNum: number): void {
    this.runShift = shiftNum;
    this.currentLevel = buildEndlessWaveConfig(shiftNum, this.runMode === 'daily' ? 'daily' : 'endless');
    this.setupKitchenForLevel(this.currentLevel);
    this.screen = 'playing';
    this.rematchHoldTimer = 0;
    this.services.audio.play('ding', 1.12);
    const label =
      this.runMode === 'daily'
        ? `DAILY SHIFT ${shiftNum} (${getDailySeedKey()})!`
        : `ENDLESS SHIFT ${shiftNum}! QUOTA $${this.currentLevel.starThresholds[0]}`;
    this.services.juice.spawnText(label, LOGICAL_WIDTH * 0.5, 430, PALETTE.gold, 46, 1.4);
  }

  private getUpgradeCount(id: ChefUpgradeId): number {
    return this.runMode === 'career' ? 0 : this.runUpgrades[id] ?? 0;
  }

  private getEffectiveStackRadius(): number {
    return SNAP_RADIUS_PLATE_STACK + this.getUpgradeCount('wide-platter') * 28;
  }

  private cycleEquippedHat(): void {
    const unlocked = getUnlockedHats(this.career);
    const idx = unlocked.indexOf(this.career.equippedHat);
    const nextHat = unlocked[(idx + 1) % unlocked.length] ?? 'classic';
    this.career = { ...this.career, equippedHat: nextHat };
    saveCareerProgress(this.career);
    this.services.audio.play('uiConfirm', 1.18);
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
    this.worldReady = true;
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
    this.pointerMoveTimer = 0;
    this.lastPointerX = this.services.input.pointer.x;
    this.lastPointerY = this.services.input.pointer.y;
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
    this.p1Commands.clear(true);
    this.p2Commands.clear(true);
    this.ratCommands.clear(true);
    this.services.juice.reset();
  }

  /**
   * OpenGame / Automated Playtest Telemetry & Deterministic Self-Test Interface
   */
  public getPlaytestState(): Record<string, unknown> {
    return {
      phase: this.screen === 'playing' ? 'playing' : this.screen,
      running: this.screen === 'playing',
      tick: Math.floor(this.elapsed * 60),
      selfId: 'p1',
      players: {
        p1: { x: this.leftHand.x, y: this.leftHand.y, z: this.leftHand.y, connected: true },
      },
      level: this.currentLevel.level,
      runMode: this.runMode,
      runShift: this.runShift,
      equippedHat: this.career.equippedHat,
      upgrades: { ...this.runUpgrades },
      renderMode: this.services.renderMode,
      touchMode: this.services.input.touch.mode,
      touchGrabMode: this.services.input.touch.grabMode,
      onlineRole: this.net.role,
      netStatus: this.net.status,
      roomCode: this.net.roomCode,
      allowP2LeftStickSteer: this.services.input.allowP2LeftStickSteer,
      emotes: { p1: this.emoteP1Text, p2: this.emoteP2Text },
      score: this.score,
      dishesServed: this.dishesServed,
      timeRemaining: this.timeRemaining,
      hands: [
        { id: 1, x: this.leftHand.x, y: this.leftHand.y, grab: this.leftHand.grabLerp },
        { id: 2, x: this.rightHand.x, y: this.rightHand.y, grab: this.rightHand.grabLerp },
      ],
      commandBuffers: {
        p1: this.p1Commands.getSnapshot(),
        p2: this.p2Commands.getSnapshot(),
        rat: this.ratCommands.getSnapshot(),
      },
      plates: this.plates.map((p) => ({ id: p.id, x: p.x, y: p.y, layers: [...p.layers], heldBy: p.heldBy })),
      items: this.items.map((it) => ({ id: it.id, kind: it.kind, x: it.x, y: it.y, z: it.z, heldBy: it.heldBy })),
    };
  }

  public handlePlaytestAction(action: Record<string, unknown>): Record<string, unknown> {
    const type = String(action.type ?? '');
    if (type === 'startLevel') {
      const lvl = Math.max(1, Math.min(30, Number(action.level ?? 1)));
      if (this.net.role === 'qr-pad-p1' || this.net.role === 'qr-pad-p2') {
        this.net.disconnect();
        this.services.input.setOnlineRole('local');
        this.services.input.setTouchMode('off', false);
      }
      this.startLevel(lvl);
      return { ok: true, level: lvl };
    }
    if (type === 'startEndless') {
      const mode = action.mode === 'daily' ? 'daily' : 'endless';
      const customSeed = typeof action.seed === 'number' ? action.seed : undefined;
      this.startEndlessRun(mode, customSeed);
      return { ok: true, runMode: this.runMode, shift: this.runShift, seed: customSeed ?? null };
    }
    if (type === 'openUpgradeDraft') {
      if (this.runMode === 'career') {
        this.startEndlessRun('endless', 4242);
      }
      this.openUpgradeDraftScreen();
      return { ok: true, choices: this.draftChoices.map((c) => c.id) };
    }
    if (type === 'pickUpgrade') {
      const idx = Math.max(0, Math.min(2, Number(action.index ?? 0)));
      this.selectDraftUpgrade(idx);
      return { ok: true, shift: this.runShift, upgrades: { ...this.runUpgrades } };
    }
    if (type === 'setHat') {
      const hat = String(action.hat ?? 'classic') as ChefHatId;
      if (CHEF_HATS.some((h) => h.id === hat)) {
        this.career = { ...this.career, equippedHat: hat };
        saveCareerProgress(this.career);
        return { ok: true, equippedHat: hat };
      }
      return { ok: false, reason: `Unknown hat: ${hat}` };
    }
    if (type === 'openHome') {
      this.openHomeScreen();
      return { ok: true, screen: this.screen };
    }
    if (type === 'openCareerMap') {
      this.openCareerMap();
      return { ok: true, screen: this.screen };
    }
    if (type === 'openOnlineLobby') {
      if (this.net.role === 'local') {
        this.net.startHost('host-p1', typeof action.code === 'string' ? action.code : undefined);
        this.services.input.setOnlineRole('host-p1');
      }
      this.services.juice.reset();
      this.screen = 'online_lobby';
      return { ok: true, roomCode: this.net.roomCode };
    }
    if (type === 'triggerEmote') {
      const pid: 1 | 2 = Number(action.player ?? 1) === 2 ? 2 : 1;
      const eid = Number(action.emoteId ?? 1);
      this.triggerEmote(pid, eid);
      return { ok: true, p1: this.emoteP1Text, p2: this.emoteP2Text };
    }
    if (type === 'testOnlineLoopback') {
      this.net.startHost('host-p1', 'TEST');
      this.services.input.setOnlineRole('host-p1');
      const packet = encodeNetHandInput(
        {
          seq: 10,
          stickX: 0.75,
          stickY: -0.5,
          grabHeld: true,
          actionPressed: false,
          cheerPressed: true,
          pausePressed: false,
          emoteId: 4,
        },
        true
      );
      this.net.handleBinaryPacket(packet, 2);
      return {
        ok: true,
        byteLength: packet.byteLength,
        remoteP2: this.net.latestRemoteP2,
        pendingEmotes: this.net.pendingEmotes.length,
      };
    }
    if (type === 'enterQrPad') {
      const side = action.side === 'p1' ? 'qr-pad-p1' : 'qr-pad-p2';
      this.net.joinRoom(String(action.code ?? 'TEST'), side);
      this.services.input.setOnlineRole(side);
      this.services.input.setTouchMode(side === 'qr-pad-p1' ? 'single-p1' : 'single-p2', false);
      this.services.input.setTouchMenusActive(false);
      this.services.juice.reset();
      this.screen = 'qr_controller';
      return { ok: true, role: side };
    }
    if (type === 'setHand') {
      const hand = Number(action.id ?? 1) === 2 ? this.rightHand : this.leftHand;
      if (typeof action.x === 'number') {
        hand.x = action.x;
        hand.targetX = action.x;
      }
      if (typeof action.y === 'number') {
        hand.y = action.y;
        hand.targetY = action.y;
      }
      if (action.grab === true) {
        this.tryGrabAtHand(hand, true);
      } else if (action.grab === false) {
        this.releaseHeldBy(hand, false, 0, 0);
      }
      return { ok: true, x: hand.x, y: hand.y };
    }
    if (type === 'spawnPatty') {
      const kind = action.kind === 'patty-raw' ? 'patty-raw' : 'patty-cooked';
      const it: KitchenItem = {
        id: this.nextEntityId++,
        kind,
        x: Number(action.x ?? 800),
        y: Number(action.y ?? 580),
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotation: 0,
        vRot: 0,
        heldBy: 0,
        cookProgress: kind === 'patty-cooked' ? 1 : 0.4,
        burnProgress: 0,
        chopCount: 0,
        lastTouchedBy: 1,
        lastTouchTime: this.elapsed,
        handoffAwarded: false,
        ignoreGrabTimer: 0,
        squish: 0,
        liftLerp: 0,
        thrownBy: 0,
        trail: [],
      };
      this.items.push(it);
      return { ok: true, id: it.id, kind: it.kind };
    }
    if (type === 'spawnRat') {
      this.rat.active = true;
      this.rat.slapped = false;
      this.rat.x = Number(action.x ?? 920);
      this.rat.y = Number(action.y ?? 560);
      return { ok: true };
    }
    if (type === 'setTouchMode') {
      const m = action.mode;
      if (m === 'off' || m === 'split-tabletop' || m === 'single-p1' || m === 'single-p2') {
        this.services.input.setTouchMode(m, false);
      }
      if (action.grabMode === 'tap-toggle' || action.grabMode === 'trigger-claw') {
        this.services.input.setTouchGrabMode(action.grabMode, false);
      }
      if (typeof action.mirrored === 'boolean' && action.mirrored !== this.services.input.touch.mirrored) {
        this.services.input.toggleTouchMirror(false);
      }
      this.services.input.setTouchMenusActive(this.screen !== 'playing');
      return {
        ok: true,
        touchMode: this.services.input.touch.mode,
        touchGrabMode: this.services.input.touch.grabMode,
      };
    }
    if (type === 'simulateTouch') {
      const pid = Number(action.pointerId ?? 1);
      const x = Number(action.x ?? 200);
      const y = Number(action.y ?? 900);
      const phase = String(action.phase ?? 'down');
      if (phase === 'down') {
        this.services.input.touch.handlePointerDown(pid, x, y, 'touch');
      } else if (phase === 'move') {
        this.services.input.touch.handlePointerMove(pid, x, y);
      } else {
        this.services.input.touch.handlePointerUpOrCancel(pid);
      }
      return { ok: true };
    }
    return { ok: false, reason: `Unknown action: ${type}` };
  }

  public runSelfTests(): Record<string, { pass: boolean; detail?: string }> {
    const finiteOk =
      Number.isFinite(this.leftHand.x) &&
      Number.isFinite(this.leftHand.y) &&
      Number.isFinite(this.rightHand.x) &&
      Number.isFinite(this.rightHand.y) &&
      this.plates.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) &&
      this.items.every((it) => Number.isFinite(it.x) && Number.isFinite(it.y) && Number.isFinite(it.z));

    let plateSepOk = true;
    for (let a = 0; a < this.plates.length; a++) {
      for (let b = a + 1; b < this.plates.length; b++) {
        if (this.plates[a].heldBy === 0 && this.plates[b].heldBy === 0 && !this.plates[a].delivering && !this.plates[b].delivering) {
          if (Math.hypot(this.plates[a].x - this.plates[b].x, this.plates[a].y - this.plates[b].y) < 168) {
            plateSepOk = false;
          }
        }
      }
    }

    const cabinetOk =
      !this.currentLevel.drinkMachineUnlocked ||
      [this.leftHand, this.rightHand].every(
        (h) => !(h.x > 1340 && h.x < 1636 && h.y > 390 && h.y < 534)
      );

    // Dry-run stack check on a synthetic plate
    const mockPlate: Plate = {
      id: -1,
      slotIndex: 0,
      x: 934,
      y: 682,
      vx: 0,
      vy: 0,
      layers: ['bottom-bun'],
      heldBy: 0,
      liftLerp: 0,
      lastTouchedBy: 1,
      lastTouchTime: 0,
      handoffAwarded: false,
      ignoreGrabTimer: 0,
      bounce: 0,
      delivering: false,
    };
    const stackDist = Math.hypot(934 - mockPlate.x, 682 - mockPlate.y);
    const stackOk =
      stackDist <= SNAP_RADIUS_PLATE_STACK && this.canStackItemOnPlate('patty-cooked', mockPlate);

    const touchState = this.services.input.getTouchOverlayState();
    const touchSafeOk =
      !touchState.visible ||
      (touchState.sticks.every((s) => s.baseY >= 720) &&
        (touchState.mode !== 'split-tabletop' ||
          touchState.sticks.every((s) => (s.player === 1 ? s.baseX < 960 : s.baseX >= 960))));

    const pkt = encodeNetHandInput(
      { seq: 77, stickX: -0.5, stickY: 0.75, grabHeld: true, actionPressed: false, cheerPressed: true, pausePressed: false, emoteId: 2 },
      true
    );
    const decoded = decodeNetHandInput(pkt);
    const netRoundTripOk =
      pkt.byteLength === NET_HAND_PACKET_BYTES &&
      decoded.seq === 77 &&
      Math.abs(decoded.stickX - -0.5) < 0.002 &&
      Math.abs(decoded.stickY - 0.75) < 0.002 &&
      decoded.grabHeld &&
      decoded.cheerPressed &&
      decoded.emoteId === 2 &&
      decoded.leftStickSteerOverride;

    const qrMat = generateQrMatrix('/?join=TEST&ctrl=p1');
    const qrOk = qrMat.length >= 29 && qrMat[0]?.length === qrMat.length;

    // Verify CommandBuffer holds an early command while blocked and fires it on first unblocked frame
    const testBuf = new CommandBuffer<{ ready: boolean; ran: number }, 'grab'>({
      maxSize: 2,
      defaultWindowSec: 0.24,
    });
    const testCtx = { ready: false, ran: 0 };
    testBuf.enqueue({
      kind: 'grab',
      actorId: 'test',
      canExecute: (c) => c.ready,
      execute: (c) => {
        c.ran += 1;
        return true;
      },
    });
    testBuf.process(testCtx, 0.016);
    const heldWhileBlocked = testCtx.ran === 0 && testBuf.size === 1;
    testCtx.ready = true;
    testBuf.process(testCtx, 0.016);
    const firedOnUnblock = testCtx.ran === 1 && testBuf.bufferedHits === 1 && testBuf.size === 0;

    return {
      finiteTransforms: { pass: finiteOk },
      noPlateOverlap: { pass: plateSepOk },
      sodaCabinetBarrier: { pass: cabinetOk },
      pattyStackRadiusValid: { pass: stackOk, detail: `SNAP=${SNAP_RADIUS_PLATE_STACK}` },
      touchSafeZonesValid: { pass: touchSafeOk, detail: touchState.mode },
      netPacket12ByteRoundTrip: { pass: netRoundTripOk, detail: `${pkt.byteLength}B` },
      qrMatrixGenerated: { pass: qrOk, detail: `${qrMat.length}x${qrMat.length}` },
      emoteTableReady: { pass: RAT_EMOTES.length === 4 },
      commandBufferReady: { pass: heldWhileBlocked && firedOnUnblock },
    };
  }

  public destroy(): void {
    this.services.audio.stopAllLoops();
    this.p1Commands.clear(true);
    this.p2Commands.clear(true);
    this.ratCommands.clear(true);
    this.items.length = 0;
    this.plates.length = 0;
    this.tickets.length = 0;
    this.rippedTickets.length = 0;
    this.slapBursts.length = 0;
    this.foamPuffs.length = 0;
    this.sauceBottles.length = 0;
    this.backdropCache = null;
    this.worldReady = false;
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
        (this.runRng() < cfg.vipChance ||
          (cfg.kind === 'rush' && this.timeRemaining < 45 && this.runRng() < 0.35)));

    const generated = generateOrderForLevel(cfg, this.ticketSpawnCount++, isVip, this.runRng);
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

  private lastFrameDt = 1 / 60;

  // --- MAIN UPDATE LOOP ---
  public update(dt: number): void {
    const { input, audio, juice } = this.services;
    this.lastFrameDt = dt;
    this.elapsed += dt;
    this.overlayAnim = Math.min(1, this.overlayAnim + dt * 5.2);
    this.inputGuard = Math.max(0, this.inputGuard - dt);
    this.lockedNoticeTimer = Math.max(0, this.lockedNoticeTimer - dt);
    this.emoteP1Timer = Math.max(0, this.emoteP1Timer - dt);
    this.emoteP2Timer = Math.max(0, this.emoteP2Timer - dt);
    this.copiedToastTimer = Math.max(0, this.copiedToastTimer - dt);

    // Sync Host/Guest WebRTC inputs & pending Rat-Ear emotes
    while (this.net.pendingEmotes.length > 0) {
      const ev = this.net.pendingEmotes.shift()!;
      this.triggerEmote(ev.player, ev.emoteId, false);
    }
    if (this.net.role === 'host-p1' || this.net.role === 'tv-host') {
      input.setRemotePlayer2(this.net.latestRemoteP2);
      if (this.net.role === 'tv-host') {
        input.setRemotePlayer1(this.net.latestRemoteP1);
      }
      if (this.net.latestRemoteP2Flags.leftStickSteerOverride) {
        input.setAllowP2LeftStickSteer(true);
      }
    }

    // 0. ONLINE CO-OP & QR CONTROLLER LOBBY / PHONE PAD MODE C
    if (this.screen === 'online_lobby') {
      this.updateOnlineLobby();
      return;
    }
    if (this.screen === 'qr_controller') {
      this.updateQrController();
      return;
    }

    // 0. LE PETIT RAT BISTRO HOME SCREEN
    if (this.screen === 'home') {
      this.updateHomeScreen(dt);
      return;
    }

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

    // 3. UPGRADE DRAFT BETWEEN ENDLESS / DAILY SHIFTS
    if (this.screen === 'upgrade_draft') {
      this.updateUpgradeDraft();
      return;
    }

    // 4. LEVEL COMPLETE — PRINTED DINER RECEIPT & DUAL-TRIGGER REMATCH
    if (this.screen === 'level_complete') {
      this.updateLevelComplete(dt);
      return;
    }

    // 5. GUEST P2 ONLINE CLIENT MODE (Local Right-Hand 0ms Prediction + Host State Reconciliation)
    if (this.net.role === 'guest-p2') {
      this.net.sendLocalHandInput(
        {
          stickX: input.p2.rawX,
          stickY: input.p2.rawY,
          grabHeld: input.p2.primary.pressed,
          actionPressed: input.p2.secondary.justPressed,
          cheerPressed: input.p2.taunt.justPressed,
          pausePressed: input.system.pause.justPressed,
          emoteId: this.queuedEmoteId,
        },
        input.allowP2LeftStickSteer,
        2
      );
      this.queuedEmoteId = 0;

      // Predict P2 right hand steering locally at 0ms latency (Host remains authoritative on grabs/physics)
      this.elapsed += dt;
      this.beltScroll = (this.beltScroll + dt * 48) % 56;
      this.chefLookX += ((this.leftHand.x + this.rightHand.x) * 0.5 - this.chefLookX) * Math.min(1, dt * 8);
      this.chefLookY += ((this.leftHand.y + this.rightHand.y) * 0.5 - this.chefLookY) * Math.min(1, dt * 8);
      this.updateHand(this.rightHand, input.p2, dt, true);
      if (this.net.latestStateSnapshot) {
        this.applyNetSnapshot(this.net.latestStateSnapshot);
      }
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
        this.nextHighFiveTimer = 42 + this.runRng() * 12;
        this.highFivePos = {
          x: 910 + (this.runRng() - 0.5) * 180,
          y: 530 + (this.runRng() - 0.5) * 110,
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

    // Always capture player intent into each hand's CommandBuffer (even during hit-stop!)
    // so early presses are remembered and fire on the exact first unblocked frame.
    this.captureHandCommands(this.leftHand, input.p1);
    this.captureHandCommands(this.rightHand, input.p2);

    // Update both articulated hands (movement pauses during per-actor hit-stop while buffer ticks TTL)
    if (!this.services.juice.isActorFrozen('hand-1')) {
      this.updateHand(this.leftHand, input.p1, dt);
    } else {
      this.p1Commands.process({ game: this }, dt);
    }
    if (!this.services.juice.isActorFrozen('hand-2')) {
      this.updateHand(this.rightHand, input.p2, dt);
    } else {
      this.p2Commands.process({ game: this }, dt);
    }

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

    // Host broadcasts authoritative state snapshot (~33Hz) to Guest P2!
    if (this.net.role === 'host-p1' || this.net.role === 'tv-host') {
      this.net.sendStateSnapshot(this.exportNetSnapshot());
    }
  }

  private updateHomeScreen(dt: number): void {
    const { input, audio } = this.services;
    void dt;

    // Gentle idle breathing for Rat Chef behind the Home Screen
    const t = this.elapsed;
    this.leftHand.x = 690 + Math.sin(t * 1.4) * 26;
    this.leftHand.y = 700 + Math.cos(t * 1.9) * 16;
    this.rightHand.x = 1230 + Math.cos(t * 1.35) * 26;
    this.rightHand.y = 700 + Math.sin(t * 1.85) * 16;

    const pointerConfirmBlock = input.pointer.isDown || input.pointer.justPressed;
    if (this.inputGuard <= 0 && !pointerConfirmBlock) {
      if (
        input.system.enter.justPressed ||
        input.system.space.justPressed ||
        input.p1.primary.justPressed ||
        input.p2.primary.justPressed
      ) {
        this.openCareerMap();
        return;
      }
    }

    if (input.pointer.justPressed) {
      const px = input.pointer.x;
      const py = input.pointer.y;

      // Hero PLAY CAREER button (96, 690, 460, 190) & 3 Mode Cards (y: 690, w: 390, h: 190)
      if (pointInRect(px, py, 96, 690, 460, 190)) {
        this.openCareerMap();
        return;
      }
      if (pointInRect(px, py, 584, 690, 390, 190)) {
        this.startEndlessRun('endless');
        return;
      }
      if (pointInRect(px, py, 1002, 690, 390, 190)) {
        this.startEndlessRun('daily');
        return;
      }
      if (pointInRect(px, py, 1420, 690, 390, 190)) {
        if (this.net.role === 'local') {
          this.net.startHost('host-p1');
          this.services.input.setOnlineRole('host-p1');
        }
        this.screen = 'online_lobby';
        this.overlayAnim = 0;
        audio.play('uiConfirm', 1.08);
        return;
      }

      // Bottom Utility Bar (y: 912..972, w: 390, gap: 36, x: 124, 550, 976, 1402)
      if (pointInRect(px, py, 124, 912, 390, 60)) {
        this.cycleEquippedHat();
        return;
      }
      if (pointInRect(px, py, 550, 912, 390, 60)) {
        this.toggleCozyAssist();
        return;
      }
      if (pointInRect(px, py, 976, 912, 390, 60)) {
        audio.play('uiMove', 1.08);
        this.tutorialRequested = true;
        return;
      }
      if (pointInRect(px, py, 1402, 912, 390, 60)) {
        audio.toggleMute();
        audio.play('uiMove', 1.02);
        return;
      }
    }
  }

  private getCareerPlateNodePos(idx: number): { x: number; y: number } {
    const nodes = [
      { x: 210, y: 465 },
      { x: 432, y: 650 },
      { x: 660, y: 430 },
      { x: 888, y: 650 },
      { x: 1110, y: 465 },
    ];
    return nodes[Math.max(0, Math.min(nodes.length - 1, idx))];
  }

  private updateCareerMap(dt: number): void {
    const { input, audio } = this.services;
    void dt;

    // Gentle idle breathing for Rat Chef in 3D backdrop
    const t = this.elapsed;
    this.leftHand.x = 690 + Math.sin(t * 1.2) * 20;
    this.leftHand.y = 700 + Math.cos(t * 1.6) * 12;
    this.rightHand.x = 1230 + Math.cos(t * 1.15) * 20;
    this.rightHand.y = 700 + Math.sin(t * 1.55) * 12;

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

    // Pointer clicks on Home button, Utility pills, Chapter Tabs, Plate Nodes, and Order Slip CTAs
    if (input.pointer.justPressed) {
      const px = input.pointer.x;
      const py = input.pointer.y;

      // Top-left Home Button (66, 52, 168, 52)
      if (pointInRect(px, py, 66, 52, 168, 52)) {
        this.openHomeScreen();
        return;
      }

      // Top-right Hat Selector, Controls, Cozy Assist
      if (pointInRect(px, py, 1174, 52, 208, 52)) {
        this.cycleEquippedHat();
        return;
      }
      if (pointInRect(px, py, 1396, 52, 212, 52)) {
        audio.play('uiMove', 1.08);
        this.tutorialRequested = true;
        return;
      }
      if (pointInRect(px, py, 1624, 52, 230, 52)) {
        this.toggleCozyAssist();
        return;
      }

      // 6 Chapter Tabs (y: 138..206)
      const tabStartX = 66;
      const tabW = 286;
      const tabGap = 14;
      for (let c = 0; c < CHEF_CHAPTERS.length; c++) {
        const tx = tabStartX + c * (tabW + tabGap);
        if (pointInRect(px, py, tx, 138, tabW, 68)) {
          this.selectedChapter = (c + 1) as 1 | 2 | 3 | 4 | 5 | 6;
          this.selectedLevel = c * 5 + 1;
          audio.play('uiMove', 1.05);
          return;
        }
      }

      // 5 Porcelain-Plate Level Medallions along the Winding Route (single-click always selects to preview details)
      const chapLevels = CHEF_LEVELS.filter((l) => l.chapter === this.selectedChapter);
      for (let i = 0; i < chapLevels.length; i++) {
        const pos = this.getCareerPlateNodePos(i);
        const inPlate = Math.hypot(px - pos.x, py - pos.y) <= 88;
        const inLabel = pointInRect(px, py, pos.x - 96, pos.y + 50, 192, 82);
        if (inPlate || inLabel) {
          const lvl = chapLevels[i];
          this.selectedLevel = lvl.level;
          if (lvl.level <= this.career.highestUnlockedLevel) {
            audio.play('uiMove', 1.05);
          } else {
            this.lockedNotice = `Complete Level ${lvl.level - 1} to unlock Level ${lvl.level}!`;
            this.lockedNoticeTimer = 2.2;
            audio.play('buzz', 0.9);
          }
          return;
        }
      }

      // Order Slip Primary CTA: CLOCK IN! (1324, 760, 498, 76)
      if (pointInRect(px, py, 1324, 760, 498, 76)) {
        if (this.selectedLevel <= this.career.highestUnlockedLevel) {
          this.openLevelIntro(this.selectedLevel);
        } else {
          this.lockedNotice = `Complete Level ${this.selectedLevel - 1} to unlock Level ${this.selectedLevel}!`;
          this.lockedNoticeTimer = 2.2;
          audio.play('buzz', 0.9);
        }
        return;
      }

      // Quick Jump to Latest Unlocked Level if browsing another level (1324, 888, 498, 56)
      if (
        this.selectedLevel !== this.career.highestUnlockedLevel &&
        pointInRect(px, py, 1324, 888, 498, 56)
      ) {
        this.openLevelIntro(this.career.highestUnlockedLevel);
        return;
      }
    }

    // Confirm with LT/RT, Space, or Enter (never trigger from mouse click!)
    const pointerConfirmBlock = input.pointer.isDown || input.pointer.justPressed;
    if (
      this.inputGuard <= 0 &&
      !pointerConfirmBlock &&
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
      // Touch Co-Op Mode pill (left)
      if (pointInRect(px, py, 560, 725, 390, 38)) {
        const order = ['off', 'split-tabletop', 'single-p1', 'single-p2'] as const;
        const curIdx = order.indexOf(input.touch.mode);
        const nextMode = order[(curIdx + 1) % order.length];
        input.setTouchMode(nextMode);
        this.services.audio.play('uiMove', 1.12);
        return;
      }
      // Touch Grab / Side pill (right)
      if (pointInRect(px, py, 970, 725, 390, 38)) {
        if (input.touch.mode === 'split-tabletop') {
          input.setTouchGrabMode(input.touch.grabMode === 'tap-toggle' ? 'trigger-claw' : 'tap-toggle');
        } else if (input.touch.mode === 'single-p1' || input.touch.mode === 'single-p2') {
          input.toggleTouchMirror();
        } else {
          input.setTouchMode('split-tabletop');
        }
        this.services.audio.play('uiMove', 1.18);
        return;
      }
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

    const pointerConfirmBlock = input.pointer.isDown || input.pointer.justPressed;
    if (this.inputGuard <= 0 && !pointerConfirmBlock) {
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
      // Replay button -> Restart Level or New Endless/Daily Run
      if (pointInRect(px, py, 728, 916, 286, 68)) {
        audio.stopChargeHum();
        audio.play('uiConfirm', 1.0);
        if (this.runMode !== 'career') {
          this.startEndlessRun(this.runMode === 'daily' ? 'daily' : 'endless');
        } else {
          this.startLevel(this.currentLevel.level);
        }
        return;
      }
      // Right button: Next Level (or Replay if failed / Career Map if Level 30 complete)
      if (pointInRect(px, py, 1038, 916, 438, 68)) {
        audio.stopChargeHum();
        if (this.runMode !== 'career') {
          this.startEndlessRun(this.runMode === 'daily' ? 'daily' : 'endless');
        } else if (hasNext) {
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
          if (this.runMode !== 'career') {
            this.startEndlessRun(this.runMode === 'daily' ? 'daily' : 'endless');
          } else if (hasNext) {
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
        if (this.runMode !== 'career') {
          this.startEndlessRun(this.runMode === 'daily' ? 'daily' : 'endless');
        } else {
          this.startLevel(this.currentLevel.level);
        }
        return;
      }
      if (input.system.space.justPressed || input.system.enter.justPressed) {
        audio.stopChargeHum();
        if (this.runMode !== 'career') {
          this.startEndlessRun(this.runMode === 'daily' ? 'daily' : 'endless');
        } else if (hasNext) {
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
    this.services.scene3d?.vfx.spawnZenPulse(logicalToWorld(this.highFivePos.x, this.highFivePos.y, 18));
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

  private getHandBuffer(handId: 1 | 2): CommandBuffer<KitchenCommandCtx, KitchenCommandKind> {
    return handId === 1 ? this.p1Commands : this.p2Commands;
  }

  private hasGrabbableTarget(hand: ChefHand, isFreshPress: boolean): boolean {
    const grabRadius = GRAB_RADIUS_ITEM;

    // 0. Alley-Oop mid-air catch window
    for (const item of this.items) {
      if (item.delivering || item.heldBy !== 0) continue;
      if (item.thrownBy === 0 || item.thrownBy === hand.id || item.z <= 2) continue;
      if (Math.hypot(item.x - hand.x, item.y - hand.y) < 150) return true;
    }

    // 1. Fire extinguisher during active fire
    if (
      this.fireLevel > 0.05 &&
      this.extinguisher.heldBy === 0 &&
      this.extinguisher.ignoreGrabTimer <= 0 &&
      Math.hypot(this.extinguisher.x - hand.x, this.extinguisher.y - hand.y) < grabRadius + 16
    ) {
      return true;
    }

    // 2. Loose/partner items or sauce bottles
    for (const item of this.items) {
      if (item.delivering || item.ignoreGrabTimer > 0 || item.heldBy === hand.id) continue;
      if (item.heldBy !== 0 && !isFreshPress) continue;
      if (Math.hypot(item.x - hand.x, item.y - hand.y) < grabRadius) return true;
    }
    for (const bottle of this.sauceBottles) {
      if (bottle.ignoreGrabTimer > 0 || bottle.heldBy === hand.id) continue;
      if (bottle.heldBy !== 0 && !isFreshPress) continue;
      if (Math.hypot(bottle.x - hand.x, bottle.y - hand.y) < GRAB_RADIUS_BOTTLE) return true;
    }

    // 3. Plates
    for (const plate of this.plates) {
      if (plate.delivering || plate.ignoreGrabTimer > 0 || plate.heldBy === hand.id) continue;
      if (plate.heldBy !== 0 && !isFreshPress) continue;
      if (Math.hypot(plate.x - hand.x, plate.y - hand.y) < GRAB_RADIUS_PLATE) return true;
    }

    // 4. Cold drink soda fountain (fresh press only)
    if (
      this.currentLevel.drinkMachineUnlocked &&
      isFreshPress &&
      !this.drinkMachine.filling &&
      pointInRect(hand.x, hand.y, DRINK_RECT.x - 18, DRINK_RECT.y - 12, DRINK_RECT.w + 36, DRINK_RECT.h + 44)
    ) {
      return true;
    }

    // 5. Idle fire extinguisher
    if (
      this.isFireEnabled() &&
      this.extinguisher.heldBy === 0 &&
      this.extinguisher.ignoreGrabTimer <= 0 &&
      Math.hypot(this.extinguisher.x - hand.x, this.extinguisher.y - hand.y) < grabRadius + 12
    ) {
      return true;
    }

    // 6. Unlocked ingredient dispenser bins
    if (this.items.length < 24) {
      for (const bin of INGREDIENT_BINS) {
        if (!this.isBinUnlocked(bin.kind)) continue;
        const binCenterX = bin.x + bin.w * 0.5;
        const binCenterY = bin.y + bin.h * 0.5;
        if (
          pointInRect(hand.x, hand.y, bin.x - 10, bin.y - 8, bin.w + 20, bin.h + 16) ||
          Math.hypot(hand.x - binCenterX, hand.y - binCenterY) < BIN_PICK_RADIUS
        ) {
          return true;
        }
      }
    }

    return false;
  }

  private hasImmediateActionTarget(hand: ChefHand): boolean {
    // 1. Extinguisher spray
    if (this.extinguisher.heldBy === hand.id) return true;

    // 2. Sauce bottle over a plate (otherwise buffer briefly so arriving over plate squirts cleanly)
    const heldBottle = this.sauceBottles.find((b) => b.heldBy === hand.id);
    if (heldBottle) {
      return this.plates.some(
        (p) =>
          !p.delivering &&
          Math.min(
            Math.hypot(heldBottle.x - p.x, heldBottle.y - p.y),
            Math.hypot(hand.x - p.x, hand.y - p.y)
          ) < SNAP_RADIUS_SAUCE_SQUIRT
      );
    }

    // 3. Holding any other item/plate (safe-chop over board or throw anywhere)
    if (this.isHandHoldingAnything(hand.id)) return true;

    // 4. Sneaky Kitchen Rat
    if (
      this.rat.active &&
      !this.rat.slapped &&
      Math.hypot(this.rat.x - hand.x, this.rat.y - hand.y) < 128
    ) {
      return true;
    }

    // 5. Serving Bell
    if (Math.hypot(hand.x - BELL_POS.x, hand.y - BELL_POS.y) < 96) return true;

    // 6. Soda Fountain
    if (
      this.currentLevel.drinkMachineUnlocked &&
      !this.drinkMachine.filling &&
      pointInRect(hand.x, hand.y, DRINK_RECT.x - 24, DRINK_RECT.y - 24, DRINK_RECT.w + 48, DRINK_RECT.h + 48)
    ) {
      return true;
    }

    // 7. Whole veggie waiting on Chopping Board
    if (
      this.currentLevel.chopBoardUnlocked &&
      pointInRect(hand.x, hand.y, CHOP_BOARD.x - 30, CHOP_BOARD.y - 30, CHOP_BOARD.w + 60, CHOP_BOARD.h + 60)
    ) {
      const hasChoppable = this.items.some(
        (it) =>
          it.heldBy === 0 &&
          !it.delivering &&
          (it.kind === 'tomato-whole' || it.kind === 'lettuce-whole') &&
          pointInRect(it.x, it.y, CHOP_BOARD.x - 28, CHOP_BOARD.y - 28, CHOP_BOARD.w + 56, CHOP_BOARD.h + 56)
      );
      if (hasChoppable) return true;
    }

    // 8. Grounded patty ready to flip on Grill Pan
    if (
      pointInRect(hand.x, hand.y, GRILL_RECT.x - 30, GRILL_RECT.y - 30, GRILL_RECT.w + 60, GRILL_RECT.h + 60)
    ) {
      const hasFlippable = this.items.some(
        (it) =>
          it.heldBy === 0 &&
          it.z < 8 &&
          Math.abs(it.vz) < 40 &&
          (it.kind === 'patty-raw' || it.kind === 'patty-cooked') &&
          Math.hypot(it.x - hand.x, it.y - hand.y) < 120 &&
          pointInRect(it.x, it.y, GRILL_RECT.x + 14, GRILL_RECT.y + 14, GRILL_RECT.w - 28, GRILL_RECT.h - 28)
      );
      if (hasFlippable) return true;
    }

    // 9. Partner hand within slap range
    const otherHand = hand.id === 1 ? this.rightHand : this.leftHand;
    if (this.isSlapEnabled() && this.slapCooldown <= 0 && Math.hypot(otherHand.x - hand.x, otherHand.y - hand.y) < 125) {
      return true;
    }

    return false;
  }

  private playEmptyActionFeedback(hand: ChefHand): void {
    const { audio, juice } = this.services;
    const heldBottle = this.sauceBottles.find((b) => b.heldBy === hand.id);
    if (heldBottle) {
      heldBottle.squirtAnim = 1;
      audio.play('slap', 1.65);
      juice.spawnBurst(heldBottle.x, heldBottle.y, heldBottle.color, 10, 60, 180);
      juice.spawnText('AIM OVER A PLATE!', heldBottle.x, heldBottle.y - 54, heldBottle.color, 24, 0.7);
      return;
    }
    if (this.isHandHoldingAnything(hand.id)) return;
    hand.slapFlash = 1;
    audio.play('dash', 1.45);
    juice.spawnRing(hand.x, hand.y, hand.color, 64, 0.2, 4);
  }

  private makeGrabCommand(hand: ChefHand, isFreshPress: boolean): Command<KitchenCommandCtx, KitchenCommandKind> {
    const actorId = `hand-${hand.id}`;
    return {
      kind: 'grab',
      actorId,
      label: 'GRAB',
      windowSec: GRAB_BUFFER_WINDOW_SEC,
      meta: { handId: hand.id, isFreshPress },
      canExecute: () =>
        !this.services.juice.isActorFrozen(actorId) &&
        !this.isHandHoldingAnything(hand.id) &&
        this.hasGrabbableTarget(hand, isFreshPress),
      execute: () => this.tryGrabAtHand(hand, isFreshPress),
    };
  }

  private makeDropCommand(
    hand: ChefHand,
    dirX: number,
    dirY: number
  ): Command<KitchenCommandCtx, KitchenCommandKind> {
    const actorId = `hand-${hand.id}`;
    return {
      kind: 'drop',
      actorId,
      label: 'DROP',
      windowSec: GRAB_BUFFER_WINDOW_SEC,
      meta: { handId: hand.id },
      canExecute: () =>
        !this.services.juice.isActorFrozen(actorId) && this.isHandHoldingAnything(hand.id),
      execute: () => {
        this.releaseHeldBy(hand, false, dirX, dirY);
        return true;
      },
    };
  }

  private makeActionCommand(
    hand: ChefHand,
    dirX: number,
    dirY: number
  ): Command<KitchenCommandCtx, KitchenCommandKind> {
    const actorId = `hand-${hand.id}`;
    return {
      kind: 'action',
      actorId,
      label: 'ACT',
      windowSec: ACTION_BUFFER_WINDOW_SEC,
      meta: { handId: hand.id, dirX, dirY },
      canExecute: () =>
        !this.services.juice.isActorFrozen(actorId) && this.hasImmediateActionTarget(hand),
      execute: () => this.performHandAction(hand, dirX, dirY),
      onExpire: () => {
        if (!this.services.juice.isActorFrozen(actorId)) {
          this.playEmptyActionFeedback(hand);
        }
      },
    };
  }

  private makeCheerCommand(hand: ChefHand): Command<KitchenCommandCtx, KitchenCommandKind> {
    const actorId = `hand-${hand.id}`;
    return {
      kind: 'cheer',
      actorId,
      label: 'CHEER',
      windowSec: GRAB_BUFFER_WINDOW_SEC,
      meta: { handId: hand.id },
      canExecute: () => !this.services.juice.isActorFrozen(actorId),
      execute: () => {
        hand.celebrateTimer = 0.65;
        this.triggerEmote(hand.id);
        this.services.audio.play(hand.id === 1 ? 'slap' : 'ding', 1.15);
        this.services.juice.spawnConfetti(hand.x, hand.y - 20, 10);
        return true;
      },
    };
  }

  private captureHandCommands(hand: ChefHand, ctrl: typeof this.services.input.p1): void {
    const buffer = this.getHandBuffer(hand.id);
    if (ctrl.primary.justPressed) {
      buffer.cancel('drop');
      buffer.enqueue(this.makeGrabCommand(hand, true));
    } else if (ctrl.primary.justReleased) {
      buffer.cancel('grab');
      if (this.isHandHoldingAnything(hand.id)) {
        buffer.enqueue(this.makeDropCommand(hand, ctrl.moveX, ctrl.moveY));
      }
    }

    if (ctrl.secondary.justPressed) {
      buffer.enqueue(this.makeActionCommand(hand, ctrl.moveX, ctrl.moveY));
    }

    if (ctrl.taunt.justPressed) {
      buffer.enqueue(this.makeCheerCommand(hand));
    }
  }

  private updateHand(
    hand: ChefHand,
    ctrl: typeof this.services.input.p1,
    dt: number,
    steeringOnly = false
  ): void {
    // Calibrated, zero-slip hand movement (stops dead where your thumb stops!)
    const moveSpeed = this.currentLevel.kind === 'goal' || this.career.cozyAssist ? 740 : 785;
    const stickMag = Math.hypot(ctrl.moveX, ctrl.moveY);

    // Track active mouse movement with hysteresis so a stationary cursor or HUD hover never pulls or stretches the arm
    if (hand.id === 1) {
      const ptr = this.services.input.pointer;
      const inCounterZone = ptr.y >= 168 || this.isHandHoldingAnything(1);
      if (stickMag > 0.01) {
        this.pointerMoveTimer = 0;
      } else if (ptr.isInside && inCounterZone) {
        const moveDist = Math.hypot(ptr.x - this.lastPointerX, ptr.y - this.lastPointerY);
        if (ptr.isDown || moveDist > 4.0) {
          this.pointerMoveTimer = 0.14;
        } else {
          this.pointerMoveTimer = Math.max(0, this.pointerMoveTimer - dt);
        }
      } else {
        this.pointerMoveTimer = 0;
      }
      this.lastPointerX = ptr.x;
      this.lastPointerY = ptr.y;
    }

    if (stickMag > 0.01) {
      hand.targetX += ctrl.moveX * moveSpeed * dt;
      hand.targetY += ctrl.moveY * moveSpeed * dt;
    } else if (hand.id === 1 && this.pointerMoveTimer > 0 && this.services.input.pointer.isInside) {
      const ptr = this.services.input.pointer;
      if (this.services.renderMode === '3D' && this.services.scene3d) {
        // Project onto ONE fixed countertop height (Y = 0.20) so station elevation steps never oscillate cursor tracking!
        const mapped = this.services.scene3d.screenToCounterLogical(ptr.x, ptr.y, 0.20);
        hand.targetX = mapped.x;
        hand.targetY = mapped.y;
      } else {
        hand.targetX = ptr.x;
        hand.targetY = ptr.y;
      }
    } else {
      // Instant stop on stick/mouse release: pull target directly to current hand pos (zero drift or creeping!)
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

    // Physical tabletop station barriers so hands slide cleanly around the Soda Fountain housing & Trash Can!
    if (this.currentLevel.drinkMachineUnlocked) {
      // Cabinet + overhanging canopy + neon bar occupies x: 1338..1638, y: 388..536 (front tray starts at y: 536)
      const left = 1338;
      const right = 1638;
      const top = 388;
      const bottom = 536;
      if (hand.x > left && hand.x < right && hand.y > top && hand.y < bottom) {
        const dLeft = hand.x - left;
        const dRight = right - hand.x;
        const dTop = hand.y - top;
        const dBot = bottom - hand.y;
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dBot) {
          hand.y = bottom;
          hand.targetY = Math.max(hand.targetY, bottom);
        } else if (m === dTop) {
          hand.y = top;
          hand.targetY = Math.min(hand.targetY, top);
        } else if (m === dLeft) {
          hand.x = left;
          hand.targetX = Math.min(hand.targetX, left);
        } else {
          hand.x = right;
          hand.targetX = Math.max(hand.targetX, right);
        }
      }
    }
    if (!this.isHandHoldingAnything(hand.id)) {
      const tdx = hand.x - TRASH_POS.x;
      const tdy = hand.y - TRASH_POS.y;
      const tdist = Math.hypot(tdx, tdy);
      const trashR = 72;
      if (tdist < trashR && tdist > 0.01) {
        const nx = tdx / tdist;
        const ny = tdy / tdist;
        hand.x = TRASH_POS.x + nx * trashR;
        hand.y = TRASH_POS.y + ny * trashR;
        hand.targetX = hand.x;
        hand.targetY = hand.y;
      }
    }

    const moveSpd = Math.hypot(hand.vx, hand.vy);
    if (moveSpd > 25 || hand.dizzyTimer > 0) {
      hand.wobblePhase += dt * (Math.min(10, moveSpd * 0.012) + (hand.dizzyTimer > 0 ? 14 : 0));
    }
    hand.slapFlash = Math.max(0, hand.slapFlash - dt * 5);
    hand.celebrateTimer = Math.max(0, hand.celebrateTimer - dt);
    hand.dizzyTimer = Math.max(0, hand.dizzyTimer - dt);

    const isGrabbing = ctrl.primary.pressed;
    hand.grabLerp += ((isGrabbing ? 1 : 0) - hand.grabLerp) * Math.min(1, dt * 18);

    if (steeringOnly) return;

    // Drain buffered player commands (grab, drop, action, cheer) on the exact first valid frame
    const buffer = this.getHandBuffer(hand.id);
    buffer.process({ game: this }, dt);

    // Continuous hold-to-grab fallback after any fresh-press buffered grab finishes
    if (ctrl.primary.pressed && !this.isHandHoldingAnything(hand.id) && !buffer.hasPending('grab')) {
      this.tryGrabAtHand(hand, false);
    }
  }

  private isHandHoldingAnything(handId: 1 | 2): boolean {
    if (this.extinguisher.heldBy === handId) return true;
    if (this.sauceBottles.some((b) => b.heldBy === handId)) return true;
    if (this.items.some((it) => it.heldBy === handId)) return true;
    if (this.plates.some((pl) => pl.heldBy === handId)) return true;
    return false;
  }

  private tryGrabAtHand(hand: ChefHand, isFreshPress: boolean): boolean {
    const { audio, juice, input } = this.services;
    const grabRadius = GRAB_RADIUS_ITEM;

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
      this.services.scene3d?.vfx.spawnCatchStarburst(logicalToWorld(hand.x, hand.y, 18), 1.15);
      return true;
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
      return true;
    }

    // 2. Compare nearest loose KitchenItem vs nearest SauceBottle (prioritize cooked/burning patties over raw on grill!)
    let bestItem: KitchenItem | null = null;
    let bestItemScore = grabRadius;
    let bestItemDist = grabRadius;
    for (const item of this.items) {
      if (item.delivering || item.ignoreGrabTimer > 0) continue;
      if (item.heldBy === hand.id) continue;
      // Require fresh trigger press to snatch an item already held by the partner hand (prevents 60Hz swap ping-pong!)
      if (item.heldBy !== 0 && !isFreshPress) continue;
      const d = Math.hypot(item.x - hand.x, item.y - hand.y);
      if (d >= grabRadius) continue;
      // Subtle priority bonus so cooked/burning patties are snatched off crowded grills cleanly
      let score = d;
      if (item.kind === 'patty-cooked') score -= 24 + item.burnProgress * 22;
      if (score < bestItemScore) {
        bestItemScore = score;
        bestItemDist = d;
        bestItem = item;
      }
    }

    let bestBottle: SauceBottle | null = null;
    let bestBottleDist = GRAB_RADIUS_BOTTLE;
    for (const bottle of this.sauceBottles) {
      if (bottle.ignoreGrabTimer > 0 || bottle.heldBy === hand.id) continue;
      if (bottle.heldBy !== 0 && !isFreshPress) continue;
      const d = Math.hypot(bottle.x - hand.x, bottle.y - hand.y);
      if (d < bestBottleDist) {
        bestBottleDist = d;
        bestBottle = bottle;
      }
    }

    if (bestBottle && (!bestItem || bestBottleDist <= bestItemDist)) {
      if (bestBottle.heldBy !== 0) bestBottle.ignoreGrabTimer = 0.25;
      bestBottle.heldBy = hand.id;
      bestBottle.vx = 0;
      bestBottle.vy = 0;
      audio.play('uiMove', 1.4);
      input.rumbleTick();
      return true;
    }

    if (bestItem) {
      const prevOwner = bestItem.heldBy !== 0 ? bestItem.heldBy : bestItem.lastTouchedBy;
      const wasDirectOrRecentPass =
        prevOwner !== 0 &&
        prevOwner !== hand.id &&
        (bestItem.heldBy !== 0 || this.elapsed - bestItem.lastTouchTime < 3.2);

      if (bestItem.heldBy !== 0) bestItem.ignoreGrabTimer = 0.25;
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
      return true;
    }

    // 3. Stacked Plate (or any plate)
    let bestPlate: Plate | null = null;
    let bestPlateDist = GRAB_RADIUS_PLATE;
    for (const plate of this.plates) {
      if (plate.delivering || plate.ignoreGrabTimer > 0) continue;
      if (plate.heldBy === hand.id) continue;
      if (plate.heldBy !== 0 && !isFreshPress) continue;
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
      return true;
    }

    // 4. Cold Drink Soda Fountain (if unlocked; fresh grab press on open front dispenser starts pouring matching flavor!)
    if (
      this.currentLevel.drinkMachineUnlocked &&
      isFreshPress &&
      pointInRect(hand.x, hand.y, DRINK_RECT.x - 18, DRINK_RECT.y - 12, DRINK_RECT.w + 36, DRINK_RECT.h + 44)
    ) {
      this.startDrinkPour(hand);
      return true;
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
      return true;
    }

    // 6. Ingredient Dispenser Bins (pick true nearest unlocked bin so top bins never steal lower picks!)
    let bestBin: BinConfig | null = null;
    let bestBinDist = 9999;
    for (const bin of INGREDIENT_BINS) {
      if (!this.isBinUnlocked(bin.kind)) continue;
      const binCenterX = bin.x + bin.w * 0.5;
      const binCenterY = bin.y + bin.h * 0.5;
      const inBox = pointInRect(hand.x, hand.y, bin.x - 10, bin.y - 8, bin.w + 20, bin.h + 16);
      const d = Math.hypot(hand.x - binCenterX, hand.y - binCenterY);
      if ((inBox || d < BIN_PICK_RADIUS) && d < bestBinDist) {
        bestBinDist = d;
        bestBin = bin;
      }
    }
    if (bestBin && this.items.length < 24) {
      const item: KitchenItem = {
        id: this.nextEntityId++,
        kind: bestBin.kind,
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
      juice.spawnBurst(hand.x, hand.y, bestBin.accent, 6, 60, 180);
      input.rumbleTick();
      return true;
    }
    return false;
  }

  private getDrinkFlavorAtPosition(x: number): DrinkFlavor {
    const drinks = this.currentLevel.drinks;
    if (drinks.length <= 1) return drinks[0] ?? 'cola';
    const laneFlavor: DrinkFlavor = x < 1446 ? 'cola' : x <= 1530 ? 'orange' : 'berry';
    if (drinks.includes(laneFlavor)) return laneFlavor;
    const rel = Math.max(0, Math.min(0.999, (x - DRINK_RECT.x) / DRINK_RECT.w));
    const idx = Math.floor(rel * drinks.length);
    return drinks[idx] ?? drinks[0];
  }

  private getDrinkTrayXForFlavor(flavor: DrinkFlavor): number {
    return flavor === 'cola' ? DRINK_TRAY_POS.x - 82 : flavor === 'orange' ? DRINK_TRAY_POS.x : DRINK_TRAY_POS.x + 82;
  }

  private startDrinkPour(hand: ChefHand): void {
    if (!this.currentLevel.drinkMachineUnlocked) return;
    const { audio, juice, input } = this.services;
    // Verify if previous ready cup is still sitting on the front tray
    if (this.drinkMachine.readyItemId !== null) {
      const stillThere = this.items.some(
        (it) =>
          it.id === this.drinkMachine.readyItemId &&
          !it.delivering &&
          Math.hypot(it.x - DRINK_TRAY_POS.x, it.y - DRINK_TRAY_POS.y) < 120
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
    const trayX = this.getDrinkTrayXForFlavor(flavor);
    const meta = DRINK_FLAVOR_META[flavor];
    this.drinkMachine.filling = true;
    this.drinkMachine.flavor = flavor;
    this.drinkMachine.progress = 0;
    audio.play('sizzle', 1.55);
    juice.spawnBurst(trayX, DRINK_TRAY_POS.y - 16, meta.cupColor, 10, 50, 150);
    this.services.scene3d?.vfx.spawnSodaFizz(logicalToWorld(trayX, DRINK_TRAY_POS.y, 16), meta.cupColor, 8);
    juice.spawnText(`POURING ${meta.label}...`, trayX, DRINK_RECT.y - 16, meta.cupColor, 28, 0.8);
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
      this.services.scene3d?.vfx.spawnSauceSquirt(
        logicalToWorld(bottle.x, bottle.y, 32),
        logicalToWorld(plate.x, plate.y, 10 + plate.layers.length * 4),
        bottle.color,
        6
      );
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
    this.services.scene3d?.vfx.spawnSauceSquirt(
      logicalToWorld(bottle.x, bottle.y, 34),
      logicalToWorld(plate.x, plate.y, 10 + plate.layers.length * 4),
      bottle.color,
      14
    );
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
      this.services.scene3d?.vfx.spawnThrowRing(logicalToWorld(hand.x, hand.y, 18), hand.color);
    }

    // Release Sauce Bottle (auto-squirts if released right over a Plate, then hops smoothly home!)
    const heldBottle = this.sauceBottles.find((b) => b.heldBy === hand.id);
    if (heldBottle) {
      let targetPlate: Plate | null = null;
      let bestDist = SNAP_RADIUS_SAUCE_SQUIRT;
      for (const p of this.plates) {
        if (p.delivering) continue;
        const d = Math.min(Math.hypot(heldBottle.x - p.x, heldBottle.y - p.y), Math.hypot(hand.x - p.x, hand.y - p.y));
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
          const stackRadius = this.getEffectiveStackRadius();
          let snapPlate: Plate | null = null;
          let bestDist = stackRadius + 18;
          // Account for 3D visual forwardOffset (~52px north of hand anchor) so what visually looks over a plate always snaps!
          const visY = heldItem.y - 52;
          for (const p of this.plates) {
            if (!this.canStackItemOnPlate(heldItem.kind, p)) continue;
            const dAnchor = Math.hypot(heldItem.x - p.x, heldItem.y - p.y);
            const dVisual = Math.hypot(heldItem.x - p.x, visY - p.y);
            const d = Math.min(dAnchor, dVisual);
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
          } else if (heldItem.kind === 'bun') {
            // Dropped extra bun near an already-capped plate: warn clearly and nudge clear of plate center
            for (const p of this.plates) {
              if (p.delivering) continue;
              const d = Math.min(Math.hypot(heldItem.x - p.x, heldItem.y - p.y), Math.hypot(heldItem.x - p.x, visY - p.y));
              if (d <= stackRadius && (!heldItem.hintCooldown || heldItem.hintCooldown <= 0)) {
                heldItem.hintCooldown = 1.4;
                audio.play('uiMove', 0.88);
                juice.spawnText(
                  p.layers.length >= 11 ? 'STACK FULL!' : 'ALREADY HAS BUNS!',
                  p.x,
                  p.y - 76,
                  PALETTE.amber,
                  26,
                  0.85
                );
                if (Math.hypot(heldItem.x - p.x, heldItem.y - p.y) < 64) {
                  heldItem.y = p.y + 84;
                }
                break;
              }
            }
          }
        } else if (heldItem.kind === 'patty-raw') {
          const stackRadius = this.getEffectiveStackRadius();
          const visY = heldItem.y - 52;
          const overPlate = this.plates.some(
            (p) =>
              !p.delivering &&
              Math.min(Math.hypot(heldItem.x - p.x, heldItem.y - p.y), Math.hypot(heldItem.x - p.x, visY - p.y)) <=
                stackRadius + 18
          );
          if (overPlate && (!heldItem.hintCooldown || heldItem.hintCooldown <= 0)) {
            heldItem.hintCooldown = 1.6;
            audio.play('uiMove', 0.85);
            juice.spawnText('COOK PATTY ON GRILL!', heldItem.x, heldItem.y - 76, '#FF6B4A', 26, 0.9);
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
          heldItem.vz = 0;
          heldItem.z = 0;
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
          heldItem.vz = 0;
          heldItem.z = 0;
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
          heldItem.vz = 0;
          heldItem.z = 0;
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

  private performHandAction(hand: ChefHand, dirX: number, dirY: number): boolean {
    const { audio, juice, input } = this.services;
    hand.slapFlash = 1;

    // 1. If holding Extinguisher, unleash mega foam blast!
    if (this.extinguisher.heldBy === hand.id) {
      this.sprayExtinguisherFoam(hand, 8);
      audio.playFoam();
      juice.addTrauma(0.14);
      input.rumble(0.4, 90);
      return true;
    }

    // 2. If holding a Sauce Bottle -> SQUIRT onto nearest plate (keeps bottle in hand for multi-burgers!)
    const heldBottle = this.sauceBottles.find((b) => b.heldBy === hand.id);
    if (heldBottle) {
      let targetPlate: Plate | null = null;
      let bestDist = SNAP_RADIUS_SAUCE_SQUIRT;
      for (const p of this.plates) {
        if (p.delivering) continue;
        const d = Math.min(Math.hypot(heldBottle.x - p.x, heldBottle.y - p.y), Math.hypot(hand.x - p.x, hand.y - p.y));
        if (d < bestDist) {
          bestDist = d;
          targetPlate = p;
        }
      }
      if (targetPlate) {
        this.applySauceToPlate(heldBottle, targetPlate, hand);
        return true;
      }
      return false;
    }

    // 2.5 Safe Chop: Holding a whole tomato/lettuce over the chop board & pressing Action sets down and slices immediately!
    const heldVeggie = this.items.find(
      (it) => it.heldBy === hand.id && (it.kind === 'tomato-whole' || it.kind === 'lettuce-whole')
    );
    if (
      heldVeggie &&
      this.currentLevel.chopBoardUnlocked &&
      pointInRect(hand.x, hand.y, CHOP_BOARD.x - 36, CHOP_BOARD.y - 36, CHOP_BOARD.w + 72, CHOP_BOARD.h + 72)
    ) {
      heldVeggie.heldBy = 0;
      heldVeggie.x = CHOP_BOARD.x + CHOP_BOARD.w * 0.44;
      heldVeggie.y = CHOP_BOARD.y + CHOP_BOARD.h * 0.52;
      heldVeggie.vx = 0;
      heldVeggie.vy = 0;
      heldVeggie.vz = 0;
      heldVeggie.z = 0;
      this.knifeChopAnim = 1;
      heldVeggie.chopCount += 1;
      heldVeggie.squish = 1;
      const splashColor = heldVeggie.kind === 'tomato-whole' ? '#FF4D6D' : '#52B788';
      heldVeggie.kind = heldVeggie.kind === 'tomato-whole' ? 'tomato-sliced' : 'lettuce-shredded';
      heldVeggie.lastTouchedBy = hand.id;
      heldVeggie.lastTouchTime = this.elapsed;
      audio.playChop(3);
      juice.spawnBurst(heldVeggie.x, heldVeggie.y, splashColor, 22, 120, 340);
      juice.spawnBurst(heldVeggie.x, heldVeggie.y, '#FFFFFF', 6, 60, 160);
      this.services.scene3d?.vfx.spawnChopSplash(logicalToWorld(heldVeggie.x, heldVeggie.y, 14), splashColor, 16);
      juice.addTrauma(0.08);
      juice.spawnText('SLICED!', heldVeggie.x, heldVeggie.y - 44, splashColor, 36, 0.8);
      input.rumbleTick();
      return true;
    }

    // 3. If holding an item or plate -> THROW IT!
    if (this.isHandHoldingAnything(hand.id)) {
      this.releaseHeldBy(hand, true, dirX, dirY);
      input.rumble(0.28, 70);
      return true;
    }

    // 4. Slap the Sneaky Rat!
    if (
      this.rat.active &&
      !this.rat.slapped &&
      Math.hypot(this.rat.x - hand.x, this.rat.y - hand.y) < 128
    ) {
      this.slapRat(hand);
      return true;
    }

    // 5. Ring the Shiny Serving Bell!
    if (Math.hypot(hand.x - BELL_POS.x, hand.y - BELL_POS.y) < 96) {
      this.ringServingBell();
      return true;
    }

    // 6. Pour Cold Drink at Soda Fountain! (if unlocked)
    if (
      this.currentLevel.drinkMachineUnlocked &&
      pointInRect(hand.x, hand.y, DRINK_RECT.x - 24, DRINK_RECT.y - 24, DRINK_RECT.w + 48, DRINK_RECT.h + 48)
    ) {
      this.startDrinkPour(hand);
      return true;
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
        this.services.scene3d?.vfx.spawnChopSplash(logicalToWorld(choppable.x, choppable.y, 14), splashColor, 16);
        juice.addTrauma(0.08);
        juice.spawnText('SLICED!', choppable.x, choppable.y - 44, splashColor, 36, 0.8);
        input.rumbleTick();
        return true;
      }
    }

    // 8. Flip Patties resting on Grill Pan (require z < 8 & resting so mid-air patties can't be multi-flipped!)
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
          it.z < 8 &&
          Math.abs(it.vz) < 40 &&
          (it.kind === 'patty-raw' || it.kind === 'patty-cooked') &&
          Math.hypot(it.x - hand.x, it.y - hand.y) < 120 &&
          pointInRect(it.x, it.y, GRILL_RECT.x + 14, GRILL_RECT.y + 14, GRILL_RECT.w - 28, GRILL_RECT.h - 28)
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
        return true;
      }
    }

    // 9. Hand-to-Hand Slap if near partner's hand! (Only on lively rush levels)
    const otherHand = hand.id === 1 ? this.rightHand : this.leftHand;
    if (this.isSlapEnabled() && Math.hypot(otherHand.x - hand.x, otherHand.y - hand.y) < 125 && this.slapCooldown <= 0) {
      this.triggerHandSlap(hand, otherHand);
      return true;
    }

    // No valid target matched; caller's CommandBuffer buffers briefly before firing empty air swipe
    return false;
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
    const nx = Math.cos(ang);
    const ny = Math.sin(ang);

    // Real comic knockback displacement + dizzy wobble!
    const knock = 95;
    h1.x = Math.max(76, Math.min(LOGICAL_WIDTH - 76, h1.x - nx * knock));
    h1.y = Math.max(198, Math.min(915, h1.y - ny * knock));
    h1.targetX = h1.x;
    h1.targetY = h1.y;
    h2.x = Math.max(76, Math.min(LOGICAL_WIDTH - 76, h2.x + nx * knock));
    h2.y = Math.max(198, Math.min(915, h2.y + ny * knock));
    h2.targetX = h2.x;
    h2.targetY = h2.y;
    h1.vx = -nx * 900;
    h1.vy = -ny * 900;
    h2.vx = nx * 900;
    h2.vy = ny * 900;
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
    this.services.scene3d?.vfx.spawnHandSlapStarburst(logicalToWorld(midX, midY, 22), 1.15);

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
    juice.triggerFeedbackTier('heavy', midX, midY, PALETTE.gold, {
      actorId: 'hand-1',
      secondaryActorId: 'hand-2',
    });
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
        stolen.x = Math.max(COUNTER_RECT.x + 36, Math.min(COUNTER_RECT.x + COUNTER_RECT.w - 36, stolen.x));
        stolen.y = Math.max(COUNTER_RECT.y + 36, Math.min(COUNTER_RECT.y + COUNTER_RECT.h - 36, stolen.y));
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
    juice.triggerFeedbackTier('medium', this.rat.x, this.rat.y, PALETTE.gold, {
      actorId: 'rat',
      secondaryActorId: `hand-${hand.id}`,
    });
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
    const trayX = this.getDrinkTrayXForFlavor(this.drinkMachine.flavor);
    this.drinkMachine.progress += dt / 1.85; // Crisp fizzy pour!
    if (Math.random() < 0.38) {
      juice.spawnBurst(
        trayX + (Math.random() - 0.5) * 18,
        DRINK_TRAY_POS.y - 12,
        meta.cupColor,
        1,
        25,
        75
      );
      this.services.scene3d?.vfx.spawnSodaFizz(logicalToWorld(trayX, DRINK_TRAY_POS.y, 18), meta.cupColor, 2);
    }

    if (this.drinkMachine.progress >= 1) {
      this.drinkMachine.filling = false;
      this.drinkMachine.progress = 0;

      const cup: KitchenItem = {
        id: this.nextEntityId++,
        kind: drinkKindFromFlavor(this.drinkMachine.flavor),
        x: trayX,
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
      juice.spawnSparks(trayX, DRINK_TRAY_POS.y - 18, meta.cupColor, 12);
      this.services.scene3d?.vfx.spawnSodaFizz(logicalToWorld(trayX, DRINK_TRAY_POS.y, 24), meta.cupColor, 10);
      this.services.scene3d?.vfx.spawnCatchStarburst(logicalToWorld(trayX, DRINK_TRAY_POS.y, 26), 0.75);
      juice.spawnText(`${meta.label} READY!`, trayX, DRINK_RECT.y - 14, meta.cupColor, 32, 0.9);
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
        it.x += 460 * (1 + this.getUpgradeCount('express-belt') * 0.35) * dt;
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
          this.services.scene3d?.vfx.spawnAlleyOopStar(logicalToWorld(it.x, it.y, it.z));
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

      // Trash Bin check (only settled items drop in so high-flying throws pass cleanly overhead)
      if (it.z < 24 && Math.hypot(it.x - TRASH_POS.x, it.y - TRASH_POS.y) < TRASH_POS.r + 14) {
        if (this.drinkMachine.readyItemId === it.id) {
          this.drinkMachine.readyItemId = null;
        }
        if (this.rat.stolenItemId === it.id) {
          this.rat.stolenItemId = null;
        }
        audio.play('hitLight', 0.78);
        juice.spawnSmoke(TRASH_POS.x, TRASH_POS.y, 'rgba(180, 190, 210, 0.5)', 5);
        this.services.scene3d?.vfx.spawnTrashPoof(logicalToWorld(TRASH_POS.x, TRASH_POS.y, 45), 10);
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
      if (it.z < 26 && !(this.rat.active && this.rat.stolenItemId === it.id) && this.tryStackItemOnPlate(it)) {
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
        it.cookProgress += dt * (1 / 3.8) * (1 + this.getUpgradeCount('twin-fryer') * 0.35);
        if (Math.random() < 0.65) {
          const rx = it.x + (Math.random() - 0.5) * 34;
          const ry = it.y + (Math.random() - 0.5) * 24;
          juice.spawnBurst(rx, ry, '#FFF9D6', 1, 12, 36);
          this.services.scene3d?.vfx.spawnFryerBoil(logicalToWorld(rx, ry, 18), 3);
        }
        if (Math.random() < 0.35) {
          this.services.scene3d?.vfx.spawnSteamRibbon(
            logicalToWorld(it.x + (Math.random() - 0.5) * 26, it.y + (Math.random() - 0.5) * 18, 22),
            1
          );
        }
        if (it.cookProgress >= 1) {
          it.kind = 'fries-cooked';
          it.cookProgress = 1;
          it.squish = 1;
          audio.play('coin', 1.38);
          juice.spawnSparks(it.x, it.y, PALETTE.gold, 12);
          juice.spawnText('CRISPY FRIES!', it.x, it.y - 44, PALETTE.gold, 34, 0.9);
          this.services.scene3d?.vfx.spawnEmberBurst(logicalToWorld(it.x, it.y, 26), '#FFD700', 10);
          this.services.scene3d?.vfx.spawnSteamRibbon(logicalToWorld(it.x, it.y, 26), 2);
          this.services.scene3d?.vfx.spawnCatchStarburst(logicalToWorld(it.x, it.y, 28), 0.95);
        }
      }

      // Grilling logic on Sizzling Grill Pan
      const onGrill =
        it.z < 10 &&
        pointInRect(it.x, it.y, GRILL_RECT.x + 14, GRILL_RECT.y + 14, GRILL_RECT.w - 28, GRILL_RECT.h - 28);

      if (onGrill && (it.kind === 'patty-raw' || it.kind === 'patty-cooked')) {
        sizzlingCount += 1;
        if (it.kind === 'patty-raw') {
          it.cookProgress +=
            dt * (1 / 4.4) * (1 + this.fireLevel * 0.45) * (1 + this.getUpgradeCount('turbo-burners') * 0.22);
          // Per-patty 3D grease sizzle droplets, hollow white sizzle rings & steam ribbons!
          if (Math.random() < 0.28) {
            juice.spawnEmbers(it.x + (Math.random() - 0.5) * 36, it.y + (Math.random() - 0.5) * 20, '#FF9F43', 1);
            const pPos = logicalToWorld(it.x + (Math.random() - 0.5) * 24, it.y + (Math.random() - 0.5) * 16, 22);
            this.services.scene3d?.vfx.spawnGreaseSizzle(pPos, 2);
            this.services.scene3d?.vfx.spawnSizzleBubbles(pPos, 2);
          }
          if (Math.random() < 0.26) {
            juice.spawnSmoke(it.x, it.y - 10, 'rgba(255, 245, 225, 0.35)', 1);
            this.services.scene3d?.vfx.spawnSteamRibbon(
              logicalToWorld(it.x + (Math.random() - 0.5) * 18, it.y + (Math.random() - 0.5) * 14, 24),
              1
            );
          }
          if (it.cookProgress >= 1) {
            it.kind = 'patty-cooked';
            it.cookProgress = 1;
            it.squish = 1;
            audio.play('coin', 1.3);
            juice.spawnSparks(it.x, it.y, PALETTE.gold, 10);
            juice.spawnText('COOKED!', it.x, it.y - 44, PALETTE.emerald, 34, 0.85);
            this.services.scene3d?.vfx.spawnCatchStarburst(logicalToWorld(it.x, it.y, 26), 0.82);
            this.services.scene3d?.vfx.spawnGreaseSizzle(logicalToWorld(it.x, it.y, 22), 5);
          }
        } else if (it.kind === 'patty-cooked' && this.isBurnEnabled()) {
          it.burnProgress += dt * (1 / this.currentLevel.burnSeconds) * (1 + this.fireLevel * 0.45);
          maxBurnDanger = Math.max(maxBurnDanger, it.burnProgress);
          const secsLeft = (1 - it.burnProgress) * this.currentLevel.burnSeconds;
          if (secsLeft <= 2.5) {
            anyImminentBurn = true;
          }
          if (it.burnProgress > 0.45 && Math.random() < 0.34) {
            juice.spawnSmoke(it.x, it.y - 14, 'rgba(65, 65, 78, 0.58)', 1);
            this.services.scene3d?.vfx.spawnBurnSmoke(logicalToWorld(it.x, it.y, 26), 2);
          }
          if (Math.random() < 0.20) {
            juice.spawnEmbers(it.x + (Math.random() - 0.5) * 32, it.y, '#FF6B35', 1);
            this.services.scene3d?.vfx.spawnEmberBurst(logicalToWorld(it.x, it.y, 22), '#FF6B35', 2);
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

    // Solid Item-vs-Item & Item-vs-Soda-Cabinet separation so loose ingredients never merge into the same spot
    for (let a = 0; a < this.items.length; a++) {
      const itA = this.items[a];
      if (itA.heldBy !== 0 || itA.delivering || itA.z >= 10) continue;

      for (let b = a + 1; b < this.items.length; b++) {
        const itB = this.items[b];
        if (itB.heldBy !== 0 || itB.delivering || itB.z >= 10) continue;
        const dx = itB.x - itA.x;
        const dy = itB.y - itA.y;
        const dist = Math.hypot(dx, dy);
        const minDist = 48;
        if (dist < minDist) {
          const nx = dist > 0.01 ? dx / dist : 1;
          const ny = dist > 0.01 ? dy / dist : 0;
          const overlap = (minDist - dist) * 0.5;
          itA.x -= nx * overlap;
          itA.y -= ny * overlap;
          itB.x += nx * overlap;
          itB.y += ny * overlap;
        }
      }
    }

    if (this.currentLevel.drinkMachineUnlocked) {
      for (const it of this.items) {
        if (it.heldBy !== 0 || it.delivering || it.z >= 10) continue;
        if (it.x > 1338 && it.x < 1638 && it.y > 388 && it.y < 536) {
          const penLeft = it.x - 1338;
          const penRight = 1638 - it.x;
          const penTop = it.y - 388;
          const penBot = 536 - it.y;
          const minPen = Math.min(penLeft, penRight, penTop, penBot);
          if (minPen === penBot) {
            it.y = 536;
            if (it.vy < 0) it.vy = 0;
          } else if (minPen === penTop) {
            it.y = 388;
            if (it.vy > 0) it.vy = 0;
          } else if (minPen === penLeft) {
            it.x = 1338;
            if (it.vx > 0) it.vx = 0;
          } else {
            it.x = 1638;
            if (it.vx < 0) it.vx = 0;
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

  private canStackItemOnPlate(kind: IngredientKind, plate: Plate): boolean {
    if (plate.delivering || plate.layers.length >= 11) return false;
    if (kind === 'bun') {
      const hasBottomBun = plate.layers[0] === 'bottom-bun';
      const hasTopBun = plate.layers[plate.layers.length - 1] === 'top-bun';
      return !hasBottomBun || !hasTopBun;
    }
    return true;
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

    // Check if unchopped tomato or raw patty was dropped on a plate
    if (item.kind === 'patty-raw') {
      for (const plate of this.plates) {
        if (plate.delivering) continue;
        if (Math.hypot(item.x - plate.x, item.y - plate.y) <= SNAP_RADIUS_PLATE_STACK) {
          if (!item.hintCooldown || item.hintCooldown <= 0) {
            item.hintCooldown = 1.6;
            this.services.audio.play('uiMove', 0.85);
            this.services.juice.spawnText('COOK PATTY ON GRILL!', plate.x, plate.y - 76, '#FF6B4A', 26, 0.9);
          }
          return false;
        }
      }
    }

    if (item.kind === 'tomato-whole') {
      for (const plate of this.plates) {
        if (plate.delivering) continue;
        if (Math.hypot(item.x - plate.x, item.y - plate.y) <= SNAP_RADIUS_PLATE_STACK) {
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

    const stackRadius = this.getEffectiveStackRadius();
    for (const plate of this.plates) {
      if (!this.canStackItemOnPlate(item.kind, plate)) continue;
      const dist = Math.hypot(item.x - plate.x, item.y - plate.y);
      if (dist > stackRadius) continue;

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
        this.services.scene3d?.vfx.spawnStackRing(
          logicalToWorld(plate.x, plate.y, 8 + plate.layers.length * 3),
          layer === 'top-bun'
        );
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
        p.x += 460 * (1 + this.getUpgradeCount('express-belt') * 0.35) * dt;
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
        this.services.scene3d?.vfx.spawnTrashPoof(logicalToWorld(TRASH_POS.x, TRASH_POS.y, 45), 12);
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

    // Solid Plate-vs-Plate & Plate-vs-Cabinet collision so resting plates bump & never overlap each other!
    for (let a = 0; a < this.plates.length; a++) {
      const pA = this.plates[a];
      if (pA.delivering || pA.heldBy !== 0) continue;

      for (let b = a + 1; b < this.plates.length; b++) {
        const pB = this.plates[b];
        if (pB.delivering || pB.heldBy !== 0) continue;
        const dx = pB.x - pA.x;
        const dy = pB.y - pA.y;
        const dist = Math.hypot(dx, dy);
        const minPlateDist = 174; // Outer ceramic diameter (2 * 84px = 168px) + crisp 6px cushion
        if (dist < minPlateDist) {
          const nx = dist > 0.01 ? dx / dist : 1;
          const ny = dist > 0.01 ? dy / dist : 0;
          const overlap = (minPlateDist - dist) * 0.5;
          pA.x -= nx * overlap;
          pA.y -= ny * overlap;
          pB.x += nx * overlap;
          pB.y += ny * overlap;

          // Damp relative inward velocity so pushed plates bump solidly
          const relVn = (pB.vx - pA.vx) * nx + (pB.vy - pA.vy) * ny;
          if (relVn < 0) {
            const impulse = relVn * 0.65;
            pA.vx += nx * impulse;
            pA.vy += ny * impulse;
            pB.vx -= nx * impulse;
            pB.vy -= ny * impulse;
          }
        }
      }
    }

    if (this.currentLevel.drinkMachineUnlocked) {
      for (const p of this.plates) {
        if (p.delivering || p.heldBy !== 0) continue;
        if (p.x > 1320 && p.x < 1656 && p.y > 370 && p.y < 560) {
          const penLeft = p.x - 1320;
          const penRight = 1656 - p.x;
          const penTop = p.y - 370;
          const penBot = 560 - p.y;
          const minPen = Math.min(penLeft, penRight, penTop, penBot);
          if (minPen === penBot) {
            p.y = 560;
            p.vy = Math.max(0, p.vy);
          } else if (minPen === penTop) {
            p.y = 370;
            p.vy = Math.min(0, p.vy);
          } else if (minPen === penLeft) {
            p.x = 1320;
            p.vx = Math.min(0, p.vx);
          } else {
            p.x = 1656;
            p.vx = Math.max(0, p.vx);
          }
        }
      }
    }
  }

  private ringServingBell(): void {
    const { audio, juice } = this.services;
    this.bellBounce = 1;
    audio.play('ding', 1.0);
    juice.spawnRing(BELL_POS.x, BELL_POS.y, PALETTE.gold, 115, 0.34, 6);
    this.services.scene3d?.vfx.spawnBellWaves(logicalToWorld(BELL_POS.x, BELL_POS.y, 26));

    // Upgrade perk: Rat-Scare Bell chases away active Bandit Rat cleanly!
    if (this.getUpgradeCount('rat-bait-bell') > 0 && this.rat.active && !this.rat.slapped) {
      this.rat.escaping = true;
      this.rat.stolenItemId = null;
      audio.playRatSqueak();
      juice.spawnText('BELL SCARED RAT!', this.rat.x, this.rat.y - 54, '#F472B6', 32, 0.9);
    }

    // 1. Auto-send a completed burger plate first!
    let candidatePlate: Plate | null = null;
    for (const p of this.plates) {
      if (p.delivering || p.layers.length === 0) continue;
      if (
        p.layers[p.layers.length - 1] === 'top-bun' ||
        pointInRect(p.x, p.y, PASS_ZONE.x, PASS_ZONE.y, PASS_ZONE.w + 500, PASS_ZONE.h)
      ) {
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
    this.syncStreak += 1 + this.getUpgradeCount('copper-fever');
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
    this.services.scene3d?.vfx.spawnOrderConfetti(logicalToWorld(1580, 300, 18), ticket.vip || this.feverActive ? 60 : 40);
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
        if (this.services.scene3d) {
          const dir = logicalToWorld(aimTargetX, aimTargetY, 12).sub(logicalToWorld(holder.x, holder.y, 18)).normalize();
          this.services.scene3d.vfx.spawnExtinguisherFoam(logicalToWorld(holder.x, holder.y, 24), dir, 2);
        }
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
        const fx = GRILL_RECT.x + 50 + Math.random() * (GRILL_RECT.w - 100);
        const fy = GRILL_RECT.y + 40 + Math.random() * (GRILL_RECT.h - 80);
        juice.spawnEmbers(fx, fy, '#FF9F43', 1);
        this.services.scene3d?.vfx.spawnEmberBurst(logicalToWorld(fx, fy, 28), '#FF9F43', 2);
      }
      if (Math.random() < 0.25) {
        const sx = GRILL_RECT.x + GRILL_RECT.w * 0.5 + (Math.random() - 0.5) * 200;
        const sy = GRILL_RECT.y + 50;
        juice.spawnSmoke(sx, sy, 'rgba(45, 42, 58, 0.55)', 1);
        this.services.scene3d?.vfx.spawnBurnSmoke(logicalToWorld(sx, sy, 36), 2);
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
        const waxFactor = Math.pow(0.55, this.getUpgradeCount('non-stick'));
        this.oilTimer = 7.5 * waxFactor;
        this.nextOilSpawn = 48 + this.runRng() * 16;
        this.oilPos.rx = Math.round(240 * (0.7 + 0.3 * waxFactor));
        this.oilPos.ry = Math.round(120 * (0.7 + 0.3 * waxFactor));
        this.oilPos.x = 840 + (this.runRng() - 0.5) * 200;
        this.oilPos.y = 665 + (this.runRng() - 0.5) * 60;
        this.services.audio.play('slap', 0.72);
        juice.spawnBurst(this.oilPos.x, this.oilPos.y, '#F6C945', 16, 80, 260);
        juice.spawnText('SLIPPERY OLIVE OIL!', this.oilPos.x, this.oilPos.y - 70, PALETTE.gold, 40, 1.2);
      }
    }

    // 3. Sneaky Kitchen Rat disaster (unlocked Level 19+ or Endless Shift 2+ unless Cozy Assist is on)
    if (!this.isRatEnabled()) {
      this.rat.active = false;
    } else if (!this.rat.active) {
      this.nextRatSpawn -= dt;
      if (this.nextRatSpawn <= 0) {
        this.spawnRat();
        const chaosBonus = this.runMode !== 'career' ? Math.max(0, (this.runShift - 2) * 3.5) : 0;
        this.nextRatSpawn = Math.max(18, 48 - this.currentLevel.chapter * 2 - chaosBonus);
      }
    } else {
      this.updateRat(dt);
    }
  }

  private spawnRat(): void {
    const fromLeft = this.runRng() < 0.5;
    this.rat.active = true;
    this.rat.slapped = false;
    this.rat.escaping = false;
    this.rat.stolenItemId = null;
    this.rat.x = fromLeft ? COUNTER_RECT.x - 20 : COUNTER_RECT.x + COUNTER_RECT.w + 20;
    this.rat.y = 480 + (this.runRng() - 0.5) * 220;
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
        this.ratCommands.clear();
      }
      return;
    }

    // AI brain picks a Command and executes it through the same CommandBuffer pipeline as players.
    const bonkingHand = [this.leftHand, this.rightHand].find(
      (h) => Math.hypot(h.x - r.x, h.y - r.y) < 62 && Math.hypot(h.vx, h.vy) > 480
    );
    if (bonkingHand) {
      this.ratCommands.clear();
      this.ratCommands.enqueue({
        kind: 'rat-bonk',
        actorId: 'rat',
        label: 'BONK',
        windowSec: 0.12,
        canExecute: () => r.active && !r.slapped,
        execute: () => {
          this.slapRat(bonkingHand);
          return true;
        },
      });
      this.ratCommands.process({ game: this }, dt);
      return;
    }

    if (!r.escaping) {
      let target: KitchenItem | null = null;
      let bestRatDist = Infinity;
      for (const it of this.items) {
        if (it.delivering || it.heldBy !== 0 || it.z >= 18 || it.kind === 'patty-burnt') continue;
        const d = Math.hypot(it.x - r.x, it.y - r.y);
        if (d < bestRatDist) {
          bestRatDist = d;
          target = it;
        }
      }

      if (target && bestRatDist < 34) {
        const targetId = target.id;
        this.ratCommands.enqueue({
          kind: 'rat-steal',
          actorId: 'rat',
          label: 'STEAL',
          windowSec: 0.25,
          meta: { itemId: targetId },
          canExecute: () =>
            !this.services.juice.isActorFrozen('rat') &&
            r.active &&
            !r.slapped &&
            !r.escaping &&
            this.items.some((it) => it.id === targetId && !it.delivering && it.heldBy === 0),
          execute: () => {
            r.stolenItemId = targetId;
            r.escaping = true;
            this.services.audio.play('uiMove', 2.0);
            return true;
          },
        });
      } else {
        const targetId = target?.id ?? null;
        this.ratCommands.enqueue({
          kind: 'rat-seek',
          actorId: 'rat',
          label: 'SEEK',
          windowSec: 0.2,
          meta: targetId !== null ? { itemId: targetId } : undefined,
          canExecute: () => !this.services.juice.isActorFrozen('rat') && r.active && !r.slapped && !r.escaping,
          execute: () => {
            const liveTarget =
              targetId !== null
                ? this.items.find((it) => it.id === targetId && !it.delivering && it.heldBy === 0)
                : null;
            if (liveTarget) {
              const ang = Math.atan2(liveTarget.y - r.y, liveTarget.x - r.x);
              r.vx = Math.cos(ang) * 245;
              r.vy = Math.sin(ang) * 245;
              r.angle = ang;
            } else {
              r.vx = Math.cos(r.angle) * 230;
              r.vy = Math.sin(r.scurryPhase * 0.2) * 90;
            }
            return true;
          },
        });
      }
    } else {
      this.ratCommands.enqueue({
        kind: 'rat-escape',
        actorId: 'rat',
        label: 'ESCAPE',
        windowSec: 0.2,
        canExecute: () => !this.services.juice.isActorFrozen('rat') && r.active && !r.slapped && r.escaping,
        execute: () => {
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
          return true;
        },
      });
    }

    this.ratCommands.process({ game: this }, dt);
    if (this.services.juice.isActorFrozen('rat') || r.slapped) return;

    r.x += r.vx * dt;
    r.y += r.vy * dt;

    if (r.x < COUNTER_RECT.x - 50 || r.x > COUNTER_RECT.x + COUNTER_RECT.w + 50) {
      if (r.stolenItemId !== null) {
        const idx = this.items.findIndex((it) => it.id === r.stolenItemId);
        if (idx !== -1) this.items.splice(idx, 1);
      }
      r.active = false;
      this.ratCommands.clear();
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

  private openUpgradeDraftScreen(): void {
    this.draftChoices = rollUpgradeChoices(this.runUpgrades, this.runRng);
    if (this.draftChoices.length === 0) {
      this.startEndlessShift(this.runShift);
      return;
    }
    this.selectedDraftIdx = 0;
    this.screen = 'upgrade_draft';
    this.overlayAnim = 0;
    this.inputGuard = 0.25;
    this.services.audio.play('victoryFanfare', 1.1);
    this.services.juice.spawnConfetti(LOGICAL_WIDTH * 0.5, 420, 48);
  }

  private selectDraftUpgrade(idx: number): void {
    const choice = this.draftChoices[idx];
    if (!choice) {
      this.startEndlessShift(this.runShift);
      return;
    }
    this.runUpgrades[choice.id] = (this.runUpgrades[choice.id] ?? 0) + 1;
    this.services.audio.play('uiConfirm', 1.18);
    this.services.juice.spawnText(
      `UPGRADE: ${choice.title.toUpperCase()}!`,
      LOGICAL_WIDTH * 0.5,
      360,
      choice.color,
      44,
      1.3
    );
    this.startEndlessShift(this.runShift);
  }

  private updateUpgradeDraft(): void {
    const { input, audio } = this.services;
    if (this.inputGuard <= 0) {
      if (input.system.navLeft) {
        this.selectedDraftIdx = (this.selectedDraftIdx + this.draftChoices.length - 1) % Math.max(1, this.draftChoices.length);
        audio.play('uiMove', 1.0);
      } else if (input.system.navRight) {
        this.selectedDraftIdx = (this.selectedDraftIdx + 1) % Math.max(1, this.draftChoices.length);
        audio.play('uiMove', 1.05);
      }
      if (input.system.space.justPressed || input.system.enter.justPressed || input.p1.primary.justPressed || input.p2.primary.justPressed) {
        this.selectDraftUpgrade(this.selectedDraftIdx);
        return;
      }
    }

    if (input.pointer.justPressed && this.draftChoices.length > 0) {
      const cardW = 360;
      const gap = 36;
      const totalW = this.draftChoices.length * cardW + (this.draftChoices.length - 1) * gap;
      const startX = (LOGICAL_WIDTH - totalW) * 0.5;
      for (let i = 0; i < this.draftChoices.length; i++) {
        const cx = startX + i * (cardW + gap);
        if (pointInRect(input.pointer.x, input.pointer.y, cx, 350, cardW, 430)) {
          this.selectDraftUpgrade(i);
          return;
        }
      }
    }
  }

  private finishLevel(goalMet: boolean): void {
    const stars = this.getStarsEarned();
    const passed = this.currentLevel.kind === 'goal' ? goalMet : stars >= 1;
    this.services.audio.stopAllLoops();

    if (this.runMode !== 'career') {
      const mode = this.runMode === 'daily' ? 'daily' : 'endless';
      const telemetry = {
        dishesServed: this.dishesServed,
        handSlaps: this.handSlaps,
        alleyOops: this.alleyOops,
      };
      if (passed) {
        this.runScoreCumulative += this.score;
        this.career = recordEndlessRunResult(this.career, mode, this.runShift, this.runScoreCumulative, telemetry);
        this.runShift += 1;
        this.openUpgradeDraftScreen();
        return;
      }
      this.runScoreCumulative += this.score;
      const shiftsCleared = Math.max(0, this.runShift - 1);
      this.career = recordEndlessRunResult(this.career, mode, Math.max(1, shiftsCleared), this.runScoreCumulative, telemetry);
      this.levelStarsEarned =
        shiftsCleared === 0 ? 0 : Math.max(1, Math.min(4, Math.floor((shiftsCleared + 1) / 2)));
      this.levelPassed = false;
      this.screen = 'level_complete';
      this.overlayAnim = 0;
      this.receiptRoll = 0;
      this.rematchHoldTimer = 0;
      this.inputGuard = 0.45;
      this.services.audio.play('buzz', 0.92);
      this.reviewQuote =
        mode === 'daily'
          ? `"${getDailySeedKey()} DAILY SEED: Reached Shift ${this.runShift} with $${this.runScoreCumulative} total!"`
          : `"ENDLESS BISTRO RUN: Survived ${this.runShift} chaotic shifts for $${this.runScoreCumulative}!"`;
      return;
    }

    const prevUnlocked = this.career.highestUnlockedLevel;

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

    const isFrontEndScreen =
      this.screen === 'home' ||
      this.screen === 'career_map' ||
      this.screen === 'online_lobby' ||
      this.screen === 'qr_controller';

    const visualState: KitchenVisualState = {
      fireLevel: this.fireLevel,
      grillHeatGlow: isFrontEndScreen
        ? 0.55
        : this.items.some(
              (it) =>
                (it.kind === 'patty-raw' || it.kind === 'patty-cooked') &&
                it.z < 5 &&
                pointInRect(it.x, it.y, GRILL_RECT.x, GRILL_RECT.y, GRILL_RECT.w, GRILL_RECT.h)
            )
          ? 0.9
          : 0.35,
      oilTimer: this.oilTimer,
      oilPos: this.oilPos,
      zenTimer: this.zenTimer,
      feverActive: this.feverActive,
      lastCallActive: this.currentLevel.kind === 'rush' && this.timeRemaining > 0 && this.timeRemaining <= 30,
      highFiveActive: this.highFiveActive,
      highFivePos: this.highFivePos,
      chefMood: this.chefMood,
      chefMoodTimer: this.chefMoodTimer,
      chefHat: this.career.equippedHat,
      knifeChopAnim: this.knifeChopAnim,
      bellBounce: this.bellBounce,
      beltScroll: this.beltScroll,
      drinkProgress: this.drinkMachine.progress,
      drinkFilling: this.drinkMachine.filling,
      drinkFlavor: this.drinkMachine.flavor,
      unlockedBins: isFrontEndScreen
        ? INGREDIENT_BINS.map((b) => b.kind)
        : INGREDIENT_BINS.filter((b) => this.isBinUnlocked(b.kind)).map((b) => b.kind),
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
      thrownBy: it.thrownBy,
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
        celebrateTimer: this.leftHand.celebrateTimer,
        dizzyTimer: this.leftHand.dizzyTimer,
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
        celebrateTimer: this.rightHand.celebrateTimer,
        dizzyTimer: this.rightHand.dizzyTimer,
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
      enabled: this.isFireEnabled(),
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
      this.lastFrameDt,
      visualState,
      itemPayloads,
      platePayloads,
      handPayloads,
      bottlePayloads,
      extPayload,
      ratPayload
    );

    const hudCtx = this.services.scene3d.getHudContext();

    if (this.screen === 'home') {
      this.renderHomeScreen(hudCtx);
      return;
    }
    if (this.screen === 'career_map') {
      this.renderCareerMap(hudCtx);
      return;
    }
    if (this.screen === 'online_lobby') {
      this.renderOnlineLobby(hudCtx);
      return;
    }
    if (this.screen === 'qr_controller') {
      this.renderQrController(hudCtx);
      return;
    }

    this.render3DStationLabels(hudCtx);
    this.renderHandGrabHints(hudCtx);
    this.renderRatEarEmotes(hudCtx);
    if (this.screen === 'playing' || this.screen === 'level_complete') {
      this.renderTopRailAndTickets(hudCtx);
    }

    if (this.screen === 'level_intro') {
      this.renderLevelIntro(hudCtx);
    } else if (this.screen === 'upgrade_draft') {
      this.renderUpgradeDraft(hudCtx);
    } else if (this.screen === 'level_complete') {
      this.renderLevelComplete(hudCtx);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.services.renderMode === '3D' && this.services.scene3d) {
      this.renderIn3D();
      return;
    }

    if (
      this.screen === 'home' ||
      this.screen === 'career_map' ||
      this.screen === 'online_lobby' ||
      this.screen === 'qr_controller'
    ) {
      this.renderKitchenBackdrop(ctx);
      this.renderWarmSpotlight(ctx);
      if (this.screen === 'home') {
        this.renderHomeScreen(ctx);
      } else if (this.screen === 'online_lobby') {
        this.renderOnlineLobby(ctx);
      } else if (this.screen === 'qr_controller') {
        this.renderQrController(ctx);
      } else {
        this.renderCareerMap(ctx);
      }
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
    this.renderRatEarEmotes(ctx);
    this.renderSlapBursts(ctx);

    // Overhead warm spotlight vignette, grill glow, fire emergency lighting & Fever border
    this.renderWarmSpotlight(ctx);

    // Top Diner Order Ticket Rail & Level HUD
    if (this.screen === 'playing' || this.screen === 'level_complete') {
      this.renderTopRailAndTickets(ctx);
    }

    if (this.screen === 'level_intro') {
      this.renderLevelIntro(ctx);
    } else if (this.screen === 'upgrade_draft') {
      this.renderUpgradeDraft(ctx);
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

  /**
   * Projects razor-sharp 2D HUD flavor badges directly onto the 3D Spreads Caddy & Cold Drink Fountain
   * so players immediately read KETCHUP / MAYO / MUSTARD and COLA / ORANGE / BERRY + live pour state.
   */
  private render3DStationLabels(ctx: CanvasRenderingContext2D): void {
    if (this.screen !== 'playing' || !this.services.scene3d) return;
    const proj = (lx: number, ly: number, extraWorldY = 0) =>
      this.services.scene3d!.projectToScreen(toWorldX(lx), getStationSurfaceY(lx, ly) + extraWorldY, toWorldZ(ly));

    const drawPill = (
      px: number,
      py: number,
      text: string,
      bg: string,
      fg: string,
      border: string,
      highlight = false
    ) => {
      ctx.save();
      ctx.font = '900 12px "Outfit", sans-serif';
      const w = Math.max(54, ctx.measureText(text).width + 16);
      const h = 21;
      drawRoundedRect(ctx, px - w * 0.5, py - h * 0.5, w, h, 8, bg, highlight ? '#FFFFFF' : border, highlight ? 2.6 : 1.8);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, px, py + 0.5);
      ctx.restore();
    };

    // 1. Spreads Bar flavor badges (KETCHUP / MAYO / MUSTARD)
    const sauceSpecs: Array<{
      kind: SauceKind;
      label: string;
      x: number;
      bg: string;
      fg: string;
      border: string;
    }> = [
      { kind: 'ketchup', label: 'KETCHUP', x: SAUCE_CADDY.x + 48, bg: '#E82132', fg: '#FFFFFF', border: '#7F1D1D' },
      { kind: 'mayo', label: 'MAYO', x: SAUCE_CADDY.x + 124, bg: '#0284C7', fg: '#FFFFFF', border: '#0C4A6E' },
      { kind: 'mustard', label: 'MUSTARD', x: SAUCE_CADDY.x + 200, bg: '#FACC15', fg: '#291507', border: '#78350F' },
    ];
    for (const sp of sauceSpecs) {
      const bottle = this.sauceBottles.find((b) => b.kind === sp.kind);
      const unlocked = Boolean(bottle);
      const pos = proj(sp.x, SAUCE_CADDY.y + 196, 0.04);
      if (unlocked) {
        const hovered =
          bottle!.heldBy !== 0 ||
          Math.hypot(this.leftHand.x - bottle!.x, this.leftHand.y - bottle!.y) < GRAB_RADIUS_BOTTLE ||
          Math.hypot(this.rightHand.x - bottle!.x, this.rightHand.y - bottle!.y) < GRAB_RADIUS_BOTTLE;
        drawPill(pos.x, pos.y, sp.label, sp.bg, sp.fg, sp.border, hovered);
        // Float flavor badge above a carried bottle so player always knows which bottle is in hand!
        if (bottle!.heldBy !== 0) {
          const carryPos = proj(bottle!.x, bottle!.y, 1.48);
          drawPill(carryPos.x, carryPos.y, sp.label, sp.bg, sp.fg, '#FFFFFF', true);
        }
      } else if (this.currentLevel.sauces.length > 0) {
        drawPill(pos.x, pos.y, `LVL ${getSauceUnlockLevel(sp.kind)}`, '#334155', '#CBD5E1', '#64748B', false);
      }
    }

    // 2. Cold Drink Soda Fountain flavor badges (COLA / ORANGE / BERRY) + active pour bar
    if (this.currentLevel.drinkMachineUnlocked) {
      const drinkSpecs: Array<{
        flavor: DrinkFlavor;
        label: string;
        bg: string;
        border: string;
      }> = [
        { flavor: 'cola', label: 'COLA', bg: '#D91620', border: '#7F1D1D' },
        { flavor: 'orange', label: 'ORANGE', bg: '#FF6A00', border: '#9A3412' },
        { flavor: 'berry', label: 'BERRY', bg: '#E61C82', border: '#831843' },
      ];

      let hoveredFlavor: DrinkFlavor | null = null;
      if (pointInRect(this.rightHand.x, this.rightHand.y, DRINK_RECT.x - 16, DRINK_RECT.y, DRINK_RECT.w + 32, DRINK_RECT.h + 44)) {
        hoveredFlavor = this.getDrinkFlavorAtPosition(this.rightHand.x);
      } else if (
        pointInRect(this.leftHand.x, this.leftHand.y, DRINK_RECT.x - 16, DRINK_RECT.y, DRINK_RECT.w + 32, DRINK_RECT.h + 44)
      ) {
        hoveredFlavor = this.getDrinkFlavorAtPosition(this.leftHand.x);
      }

      for (const ds of drinkSpecs) {
        const unlocked = this.currentLevel.drinks.includes(ds.flavor);
        const laneX = this.getDrinkTrayXForFlavor(ds.flavor);
        const coasterPos = proj(laneX, DRINK_TRAY_POS.y + 42, 0.06);
        if (unlocked) {
          const isHot =
            hoveredFlavor === ds.flavor || (this.drinkMachine.filling && this.drinkMachine.flavor === ds.flavor);
          drawPill(coasterPos.x, coasterPos.y, ds.label, ds.bg, '#FFFFFF', ds.border, isHot);
        } else {
          const unlockLvl = CHEF_LEVELS.find((l) => l.drinks.includes(ds.flavor))?.level ?? 11;
          drawPill(coasterPos.x, coasterPos.y, `LVL ${unlockLvl}`, '#1E293B', '#94A3B8', '#475569', false);
        }
      }

      if (this.drinkMachine.filling) {
        const meta = DRINK_FLAVOR_META[this.drinkMachine.flavor];
        const trayX = this.getDrinkTrayXForFlavor(this.drinkMachine.flavor);
        const barPos = proj(trayX, DRINK_TRAY_POS.y - 36, 1.55);
        const bw = 96;
        drawRoundedRect(ctx, barPos.x - bw * 0.5, barPos.y - 8, bw, 16, 7, '#0F172A', '#FFFFFF', 2);
        drawRoundedRect(
          ctx,
          barPos.x - bw * 0.5 + 3,
          barPos.y - 5,
          Math.max(8, (bw - 6) * Math.min(1, this.drinkMachine.progress)),
          10,
          5,
          meta.cupColor
        );
      }
    }
  }

  private renderHandGrabHints(ctx: CanvasRenderingContext2D): void {
    const pulse = Math.sin(this.elapsed * 10);
    const toHudPos = (lx: number, ly: number, extraZ = 0): { x: number; y: number } => {
      if (this.services.renderMode === '3D' && this.services.scene3d) {
        const sy = getStationSurfaceY(lx, ly) + Math.max(0, extraZ) * HEIGHT_SCALE;
        return this.services.scene3d.projectToScreen(toWorldX(lx), sy, toWorldZ(ly));
      }
      return { x: lx, y: ly - extraZ * 0.85 };
    };

    for (const hand of [this.leftHand, this.rightHand]) {
      // Subtle diegetic halo when an early button press is queued in the input buffer
      const pendingCmd = this.getHandBuffer(hand.id).peek();
      if (pendingCmd) {
        const frac = pendingCmd.maxWindowSec > 0 ? Math.max(0, pendingCmd.remainingSec / pendingCmd.maxWindowSec) : 0;
        const hudHand = toHudPos(hand.x, hand.y, 14);
        ctx.save();
        ctx.strokeStyle = hand.color;
        ctx.globalAlpha = 0.35 + frac * 0.5;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.arc(hudHand.x, hudHand.y, 38 + frac * 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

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
          let bestD = SNAP_RADIUS_SAUCE_SQUIRT;
          for (const p of this.plates) {
            if (p.delivering) continue;
            const d = Math.min(Math.hypot(heldBottle.x - p.x, heldBottle.y - p.y), Math.hypot(hand.x - p.x, hand.y - p.y));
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
            let bestD = SNAP_RADIUS_PLATE_STACK + 18;
            const visY = hand.y - 52;
            for (const p of this.plates) {
              if (p.delivering || p.layers.length >= 11) continue;
              const d = Math.min(Math.hypot(hand.x - p.x, hand.y - p.y), Math.hypot(hand.x - p.x, visY - p.y));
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
          const hudDrop = toHudPos(dropX, dropY, 4);
          ctx.save();
          drawAdditiveGlow(ctx, hudDrop.x, hudDrop.y, dropR * 1.45, dropCol, 0.24 + pulse * 0.06);
          ctx.strokeStyle = dropCol;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(hudDrop.x, hudDrop.y, dropR + pulse * 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (dropLabel) {
            drawOutlinedText(ctx, dropLabel, hudDrop.x, hudDrop.y - dropR - 14, {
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
        const hudAlley = toHudPos(alleyItem.x, alleyItem.y, alleyItem.z);
        ctx.save();
        drawAdditiveGlow(ctx, hudAlley.x, hudAlley.y, 86, PALETTE.gold, 0.32);
        ctx.strokeStyle = PALETTE.gold;
        ctx.lineWidth = 4.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(hudAlley.x, hudAlley.y, 52 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        drawOutlinedText(ctx, 'CATCH!', hudAlley.x, hudAlley.y - 58, {
          font: '900 18px "Outfit", sans-serif',
          fill: PALETTE.gold,
          stroke: '#451A03',
          strokeWidth: 4,
        });
        ctx.restore();
        continue;
      }

      // --- C. SMART GRAB HIGHLIGHT: Pulsing Cyan (P1) / Coral (P2) Selection Halo (1:1 unified radii) ---
      let targetX = 0;
      let targetY = 0;
      let targetZ = 0;
      let targetR = 0;
      let bestScore = GRAB_RADIUS_ITEM;
      let bestDist = GRAB_RADIUS_ITEM;

      for (const item of this.items) {
        if (item.delivering || item.ignoreGrabTimer > 0 || item.heldBy === hand.id) continue;
        const d = Math.hypot(item.x - hand.x, item.y - hand.y);
        if (d >= GRAB_RADIUS_ITEM) continue;
        let score = d;
        if (item.kind === 'patty-cooked') score -= 24 + item.burnProgress * 22;
        if (score < bestScore) {
          bestScore = score;
          bestDist = d;
          targetX = item.x;
          targetY = item.y;
          targetZ = item.z;
          targetR = 40;
        }
      }

      for (const b of this.sauceBottles) {
        if (b.ignoreGrabTimer > 0 || b.heldBy === hand.id) continue;
        const d = Math.hypot(b.x - hand.x, b.y - hand.y);
        if (d < Math.min(GRAB_RADIUS_BOTTLE, bestDist)) {
          bestDist = d;
          targetX = b.x;
          targetY = b.y;
          targetZ = 10;
          targetR = 36;
        }
      }

      if (targetR === 0) {
        let bestPlateD = GRAB_RADIUS_PLATE;
        for (const plate of this.plates) {
          if (plate.delivering || plate.ignoreGrabTimer > 0 || plate.heldBy === hand.id) continue;
          const d = Math.hypot(plate.x - hand.x, plate.y - hand.y);
          if (d < bestPlateD) {
            bestPlateD = d;
            targetX = plate.x;
            targetY = plate.y;
            targetZ = 6;
            targetR = 68;
          }
        }
      }

      if (
        targetR === 0 &&
        this.isFireEnabled() &&
        this.extinguisher.heldBy === 0 &&
        Math.hypot(this.extinguisher.x - hand.x, this.extinguisher.y - hand.y) < GRAB_RADIUS_ITEM + 12
      ) {
        targetX = this.extinguisher.x;
        targetY = this.extinguisher.y;
        targetZ = 10;
        targetR = 44;
      }

      if (targetR === 0) {
        let bestBinDist = 9999;
        for (const bin of INGREDIENT_BINS) {
          if (!this.isBinUnlocked(bin.kind)) continue;
          const cx = bin.x + bin.w * 0.5;
          const cy = bin.y + bin.h * 0.5;
          const inBox = pointInRect(hand.x, hand.y, bin.x - 10, bin.y - 8, bin.w + 20, bin.h + 16);
          const d = Math.hypot(hand.x - cx, hand.y - cy);
          if ((inBox || d < BIN_PICK_RADIUS) && d < bestBinDist) {
            bestBinDist = d;
            targetX = cx;
            targetY = cy;
            targetZ = 8;
            targetR = 54;
          }
        }
      }

      if (targetR > 0) {
        const hudTarget = toHudPos(targetX, targetY, targetZ);
        ctx.save();
        drawAdditiveGlow(ctx, hudTarget.x, hudTarget.y, targetR * 1.35, hand.color, 0.2 + pulse * 0.05);
        ctx.strokeStyle = hand.color;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 7]);
        ctx.beginPath();
        ctx.arc(hudTarget.x, hudTarget.y, targetR + pulse * 3.5, 0, Math.PI * 2);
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

        // Flashing pulsing red "🔥 FLIP/GRAB!" warning when within 2.5s of burning on grill!
        const secsLeft = (1 - it.burnProgress) * this.currentLevel.burnSeconds;
        const onGrill =
          it.z < 10 &&
          pointInRect(it.x, it.y, GRILL_RECT.x + 14, GRILL_RECT.y + 14, GRILL_RECT.w - 28, GRILL_RECT.h - 28);
        if (onGrill && this.isBurnEnabled() && secsLeft <= 2.5 && it.heldBy === 0) {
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

    // Tall Puffy Toque Hat & Unlockable Cosmetics with spring-physics squash & bounce!
    ctx.save();
    const hatSquashY = Math.max(0.75, Math.min(1.28, 1 - this.hatBounce * 0.01));
    const hatSquashX = 1 / Math.sqrt(hatSquashY);
    ctx.translate(0, -54 + this.hatBounce * 0.5);
    ctx.scale(hatSquashX, hatSquashY);
    const hatId = this.career.equippedHat;
    if (hatId === 'gold-crown') {
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-48, 0);
      ctx.lineTo(-52, -52);
      ctx.lineTo(-22, -26);
      ctx.lineTo(0, -64);
      ctx.lineTo(22, -26);
      ctx.lineTo(52, -52);
      ctx.lineTo(48, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawRoundedRect(ctx, -50, -14, 100, 18, 6, '#D97706', '#78350F', 3.5);
    } else if (hatId === 'michelin-beret') {
      ctx.fillStyle = '#1E3A8A';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.ellipse(4, -22, 62, 26, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawRoundedRect(ctx, -4, -52, 8, 12, 3, '#FACC15', '#0F172A', 2);
    } else if (hatId === 'bandit-cap') {
      ctx.fillStyle = '#78350F';
      ctx.strokeStyle = '#1E1B2E';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, -10, 48, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawRoundedRect(ctx, -52, -14, 104, 16, 7, '#F59E0B', '#1E1B2E', 3.5);
    } else {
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
      drawRoundedRect(
        ctx,
        -56,
        -28,
        112,
        30,
        8,
        hatId === 'spicy-bandana' ? '#EA580C' : '#FFFFFF',
        hatId === 'spicy-bandana' ? '#7C2D12' : '#1E1B2E',
        4.5
      );
    }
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
    // Warm Brushed Brass / Bronze Bistro Ticket Rail
    const railGrad = createLinearGrad(ctx, 0, 0, 0, 20, [
      { offset: 0, color: '#78533A' },
      { offset: 0.5, color: '#C2956E' },
      { offset: 1, color: '#4A2F1D' },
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

      // Soft warm umber drop shadow
      drawRoundedRect(ctx, 4, 7, ticketW, ticketH, 12, 'rgba(38, 18, 12, 0.36)');

      // Warm Cream Serrated Bistro Paper Slip with Green -> Amber -> Pulsing Red Urgency Border
      const paperBg = ticket.vip ? '#FDF3D7' : '#FFF9EB';
      const borderCol = urgentTicket
        ? urgentPulse > 0.45
          ? '#DC2626'
          : '#F87171'
        : warnTicket
          ? '#D97706'
          : ticket.vip
            ? '#D97706'
            : '#5D8B75';
      // Draw serrated torn-paper slip body
      const teeth = Math.max(12, Math.floor(ticketW / 18));
      const toothW = ticketW / teeth;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(ticketW - 12, 0);
      ctx.quadraticCurveTo(ticketW, 0, ticketW, 12);
      ctx.lineTo(ticketW, ticketH - 6);
      for (let t = teeth; t >= 1; t--) {
        ctx.lineTo((t - 0.5) * toothW, ticketH + 2);
        ctx.lineTo((t - 1) * toothW, ticketH - 6);
      }
      ctx.lineTo(0, 12);
      ctx.quadraticCurveTo(0, 0, 12, 0);
      ctx.closePath();
      ctx.fillStyle = paperBg;
      ctx.fill();
      ctx.lineWidth = urgentTicket || ticket.vip ? 4.0 : 3.0;
      ctx.strokeStyle = borderCol;
      ctx.stroke();

      // Warm Brass Binder Clip clamping slip to the top rail
      drawRoundedRect(ctx, ticketW * 0.5 - 22, -10, 44, 16, 5, '#D4A574', '#4A2F1D', 2);
      ctx.fillStyle = '#FFF3D2';
      ctx.fillRect(ticketW * 0.5 - 15, -7, 30, 4);

      // Bold Espresso-Ink Header Strip (h = 40px)
      const headerBg = ticket.vip ? '#B45309' : urgentTicket ? '#991B1B' : '#2B1810';
      drawRoundedRect(ctx, 2, 2, ticketW - 4, 40, [10, 10, 0, 0], headerBg);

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

    // Rule 2 / Upgrade 5: Prefer baked 1:1 3D sprite atlas icon when WebGPU/WebGL2 atlas is ready
    const scene3d = this.services.scene3d;
    const atlasMap: Record<string, Parameters<NonNullable<typeof scene3d>['drawUiIcon3D']>[1]> = {
      cheese: 'cheese',
      lettuce: 'lettuce',
      tomato: 'tomato',
      ketchup: 'ketchup',
      mayo: 'mayo',
      mustard: 'mustard',
      double: 'double',
      cola: 'cola',
      orange: 'orange',
      berry: 'berry',
      fries: 'fries',
      combo: 'combo',
      rat: 'rat',
      fire: 'fire',
      classic: 'classic',
      multi2: 'double',
      multi3: 'combo',
    };
    const mapped = feature ? atlasMap[feature] : undefined;
    if (mapped && scene3d?.drawUiIcon3D(ctx, mapped, 0, 0, 98)) {
      ctx.restore();
      return;
    }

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

  private drawHandcrafted3DIcon(
    ctx: CanvasRenderingContext2D,
    kind: 'cloche' | 'flame' | 'calendar' | 'coop' | 'hat' | 'cozy' | 'gamepad' | 'sound' | 'sound_muted' | 'star',
    cx: number,
    cy: number,
    scale = 1
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    switch (kind) {
      case 'cloche': {
        // Drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.ellipse(0, 22, 34, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        // Porcelain plate base
        const plateGrad = ctx.createLinearGradient(-34, 14, 34, 22);
        plateGrad.addColorStop(0, '#E2E8F0');
        plateGrad.addColorStop(0.5, '#FFFDF7');
        plateGrad.addColorStop(1, '#CBD5E1');
        ctx.fillStyle = plateGrad;
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 16, 34, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 3D Silver/Gold Dome
        const domeGrad = ctx.createRadialGradient(-10, -8, 4, 0, 4, 34);
        domeGrad.addColorStop(0, '#FFFBEB');
        domeGrad.addColorStop(0.35, '#FDE68A');
        domeGrad.addColorStop(0.75, '#D97706');
        domeGrad.addColorStop(1, '#78350F');
        ctx.fillStyle = domeGrad;
        ctx.beginPath();
        ctx.arc(0, 14, 28, Math.PI, 0, false);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        // Specular highlight arc
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 14, 21, Math.PI * 1.15, Math.PI * 1.48);
        ctx.stroke();
        // Top knob
        ctx.fillStyle = '#FEF08A';
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -16, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'flame': {
        // 3D Glowing Skillet Base + Layered Flame
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.ellipse(0, 23, 24, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        const outer = ctx.createLinearGradient(0, -28, 0, 22);
        outer.addColorStop(0, '#FEF08A');
        outer.addColorStop(0.45, '#F97316');
        outer.addColorStop(1, '#B91C1C');
        ctx.fillStyle = outer;
        ctx.strokeStyle = '#450A0A';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, -28);
        ctx.bezierCurveTo(18, -14, 26, 4, 18, 18);
        ctx.quadraticCurveTo(0, 26, -18, 18);
        ctx.bezierCurveTo(-26, 4, -14, -10, -6, -16);
        ctx.quadraticCurveTo(-2, -6, 0, -28);
        ctx.fill();
        ctx.stroke();
        // Inner bright core
        const inner = ctx.createRadialGradient(0, 8, 2, 0, 6, 16);
        inner.addColorStop(0, '#FFFFFF');
        inner.addColorStop(0.55, '#FDE047');
        inner.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = inner;
        ctx.beginPath();
        ctx.ellipse(0, 9, 10, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'calendar': {
        // 3D Desk Calendar with Brass Rings
        drawRoundedRect(ctx, -23, -18, 46, 42, 8, '#3B0764', '#1E1B4B', 2.2);
        drawRoundedRect(ctx, -23, -21, 46, 40, 8, '#FFFDF7', '#4C1D95', 2.2);
        // Header bar
        const hdr = ctx.createLinearGradient(-23, -21, 23, -7);
        hdr.addColorStop(0, '#8B5CF6');
        hdr.addColorStop(1, '#6D28D9');
        ctx.fillStyle = hdr;
        ctx.beginPath();
        ctx.roundRect(-22, -20, 44, 14, [7, 7, 0, 0]);
        ctx.fill();
        // Brass rings
        for (const rx of [-11, 11]) {
          drawRoundedRect(ctx, rx - 3, -26, 6, 11, 3, '#FDE047', '#78350F', 1.6);
        }
        // Star stamp in center
        this.drawTinyStar(ctx, 0, 7, 11, '#F59E0B');
        break;
      }
      case 'coop': {
        // 3D Dual Cyan & Coral Link Nodes
        ctx.strokeStyle = '#67E8F9';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-14, 4);
        ctx.quadraticCurveTo(0, -16, 14, 4);
        ctx.stroke();
        // P1 Cyan Orb
        const g1 = ctx.createRadialGradient(-17, 1, 2, -14, 5, 14);
        g1.addColorStop(0, '#CFFAFE');
        g1.addColorStop(0.55, '#06B6D4');
        g1.addColorStop(1, '#164E63');
        ctx.fillStyle = g1;
        ctx.strokeStyle = '#083344';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-14, 5, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // P2 Coral Orb
        const g2 = ctx.createRadialGradient(11, 1, 2, 14, 5, 14);
        g2.addColorStop(0, '#FFE4E6');
        g2.addColorStop(0.55, '#FB7185');
        g2.addColorStop(1, '#881337');
        ctx.fillStyle = g2;
        ctx.strokeStyle = '#4C0519';
        ctx.beginPath();
        ctx.arc(14, 5, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Center spark node
        ctx.fillStyle = '#FFFDF7';
        ctx.beginPath();
        ctx.arc(0, -7, 4.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'hat': {
        // 3D Chef Toque
        const puff = ctx.createRadialGradient(-4, -8, 2, 0, -4, 18);
        puff.addColorStop(0, '#FFFFFF');
        puff.addColorStop(0.7, '#F1F5F9');
        puff.addColorStop(1, '#94A3B8');
        ctx.fillStyle = puff;
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-8, -4, 8, 0, Math.PI * 2);
        ctx.arc(0, -8, 9.5, 0, Math.PI * 2);
        ctx.arc(8, -4, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        drawRoundedRect(ctx, -11, 0, 22, 10, 3, '#FEF3C7', '#451A03', 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(-10, 6, 20, 3);
        break;
      }
      case 'cozy': {
        // 3D Plush Heart Emblem
        const hGrad = ctx.createRadialGradient(-4, -4, 2, 0, 2, 18);
        hGrad.addColorStop(0, '#A7F3D0');
        hGrad.addColorStop(0.55, '#10B981');
        hGrad.addColorStop(1, '#065F46');
        ctx.fillStyle = hGrad;
        ctx.strokeStyle = '#022C22';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 12);
        ctx.bezierCurveTo(-18, 2, -16, -13, -6, -12);
        ctx.bezierCurveTo(-2, -12, 0, -8, 0, -6);
        ctx.bezierCurveTo(0, -8, 2, -12, 6, -12);
        ctx.bezierCurveTo(16, -13, 18, 2, 0, 12);
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'gamepad': {
        // 3D Dual-Stick Controller
        const cGrad = ctx.createLinearGradient(0, -10, 0, 12);
        cGrad.addColorStop(0, '#E0F2FE');
        cGrad.addColorStop(0.5, '#38BDF8');
        cGrad.addColorStop(1, '#0369A1');
        drawRoundedRect(ctx, -17, -9, 34, 19, 9, '#0369A1', '#082F49', 2);
        drawRoundedRect(ctx, -17, -11, 34, 18, 9, cGrad, '#082F49', 2);
        ctx.fillStyle = '#06B6D4';
        ctx.beginPath();
        ctx.arc(-8, -2, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FB7185';
        ctx.beginPath();
        ctx.arc(8, -2, 4, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'sound':
      case 'sound_muted': {
        // 3D Brass Bistro Service Bell
        const bGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, 15);
        bGrad.addColorStop(0, '#FEF08A');
        bGrad.addColorStop(0.6, '#F59E0B');
        bGrad.addColorStop(1, '#92400E');
        ctx.fillStyle = kind === 'sound_muted' ? '#94A3B8' : bGrad;
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 5, 12, Math.PI, 0, false);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        drawRoundedRect(ctx, -14, 5, 28, 5, 2.5, '#78350F', '#451A03', 1.6);
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(0, -8, 3, 0, Math.PI * 2);
        ctx.fill();
        if (kind === 'sound_muted') {
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(-13, -11);
          ctx.lineTo(13, 11);
          ctx.stroke();
        }
        break;
      }
      case 'star': {
        // 3D Faceted Gold Star
        const sGrad = ctx.createRadialGradient(-3, -4, 1, 0, 0, 15);
        sGrad.addColorStop(0, '#FFFBEB');
        sGrad.addColorStop(0.5, '#FACC15');
        sGrad.addColorStop(1, '#B45309');
        ctx.fillStyle = sGrad;
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? 13 : 5.8;
          const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
    }

    ctx.restore();
  }

  private renderHomeScreen(ctx: CanvasRenderingContext2D): void {
    const ease = 1 - Math.pow(1 - this.overlayAnim, 3);
    const { input, audio } = this.services;
    const lbl = input.getButtonLabels();
    const totalStars = getTotalCareerStars(this.career);
    const legendStars = getTotalLegendStars(this.career);
    const t = this.elapsed;
    const px = input.pointer.x;
    const py = input.pointer.y;

    ctx.save();

    // Cinematic top & bottom scrims ONLY — keeps the live 3D sunlit kitchen & Rat Chef open in the center!
    const topScrim = ctx.createLinearGradient(0, 0, 0, 270);
    topScrim.addColorStop(0, `rgba(18, 10, 8, ${0.76 * ease})`);
    topScrim.addColorStop(1, 'rgba(18, 10, 8, 0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, 270);

    const botScrim = ctx.createLinearGradient(0, 620, 0, LOGICAL_HEIGHT);
    botScrim.addColorStop(0, 'rgba(14, 8, 6, 0)');
    botScrim.addColorStop(0.45, `rgba(14, 8, 6, ${0.65 * ease})`);
    botScrim.addColorStop(1, `rgba(14, 8, 6, ${0.88 * ease})`);
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, 620, LOGICAL_WIDTH, LOGICAL_HEIGHT - 620);

    // --- Top Scalloped Bistro Awning ---
    const stripeW = 80;
    const awningH = 34;
    for (let x = 0; x < LOGICAL_WIDTH; x += stripeW) {
      const isRed = Math.floor(x / stripeW) % 2 === 0;
      ctx.fillStyle = isRed ? '#B91C1C' : '#FEF3C7';
      ctx.fillRect(x, 0, stripeW, awningH);
      ctx.beginPath();
      ctx.arc(x + stripeW * 0.5, awningH, stripeW * 0.48, 0, Math.PI);
      ctx.fillStyle = isRed ? '#991B1B' : '#FDE68A';
      ctx.fill();
    }
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, awningH - 3, LOGICAL_WIDTH, 3);

    // --- Top-Right Career Star Medallion Pill ---
    drawRoundedRect(ctx, 1490, 56, 364, 46, 23, 'rgba(24, 14, 11, 0.86)', 'rgba(255, 209, 102, 0.55)', 2);
    this.drawHandcrafted3DIcon(ctx, 'star', 1518, 79, 0.9);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 15px "Outfit", sans-serif';
    const legendBit = legendStars > 0 ? ` · ${legendStars} LEGEND` : '';
    ctx.fillText(
      `${totalStars}/90 STARS${legendBit} · ${this.career.highestUnlockedLevel}/30 SHIFTS`,
      1542,
      80
    );

    // --- Floating Sculpted Bistro Title Crest (No heavy opaque box!) ---
    const bob = Math.sin(t * 2.2) * 3;
    drawAdditiveGlow(ctx, LOGICAL_WIDTH * 0.5, 130, 420, '#F59E0B', 0.14 * ease);
    this.drawHandcrafted3DIcon(ctx, 'hat', LOGICAL_WIDTH * 0.5 - 315, 116 + bob, 1.35);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FCD34D';
    ctx.font = '900 14px "JetBrains Mono", monospace';
    ctx.fillText('LE PETIT RAT BISTRO  ·  3D WEBGPU KITCHEN', LOGICAL_WIDTH * 0.5, 72);

    drawOutlinedText(ctx, 'CLUMSY CHEF', LOGICAL_WIDTH * 0.5 + 14, 126, {
      font: '900 84px "Outfit", sans-serif',
      fill: '#FFFDF7',
      strokeWidth: 9,
    });

    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 20px "Outfit", sans-serif';
    ctx.fillText('TWO HANDS  ·  ONE CLUMSY CHEF', LOGICAL_WIDTH * 0.5, 178);

    // Live P1 Cyan & P2 Coral Input Pills
    const p1Active = Math.hypot(input.p1.rawX, input.p1.rawY) > 0.15 || input.p1.primary.pressed;
    const p2Active = Math.hypot(input.p2.rawX, input.p2.rawY) > 0.15 || input.p2.primary.pressed;
    drawRoundedRect(
      ctx,
      548,
      204,
      396,
      36,
      18,
      p1Active ? 'rgba(6, 182, 212, 0.34)' : 'rgba(20, 14, 12, 0.78)',
      PALETTE.p1,
      p1Active ? 3 : 1.8
    );
    ctx.fillStyle = '#A5F3FC';
    ctx.font = '800 13.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`P1 LEFT HAND: WASD / L-Stick · Grab [${lbl.p1Primary}]`, 548 + 198, 222);

    drawRoundedRect(
      ctx,
      976,
      204,
      396,
      36,
      18,
      p2Active ? 'rgba(255, 107, 107, 0.34)' : 'rgba(20, 14, 12, 0.78)',
      PALETTE.p2,
      p2Active ? 3 : 1.8
    );
    ctx.fillStyle = '#FECACA';
    ctx.font = '800 13.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`P2 RIGHT HAND: Arrows / R-Stick · Grab [${lbl.p2Primary}]`, 976 + 198, 222);

    // --- Bottom-Anchored Tactile Mode Dock (y: 690..880) ---
    // 1. Hero Primary 3D Button: PLAY CAREER (96, 690, 460, 190)
    const careerHover = pointInRect(px, py, 96, 690, 460, 190);
    const cY = careerHover ? 684 : 690;
    if (careerHover) {
      drawAdditiveGlow(ctx, 326, 785, 250, '#FACC15', 0.24);
    }
    // 3D Extruded Bottom Lip
    drawRoundedRect(ctx, 96, cY + 9, 460, 190, 24, '#92400E');
    const heroGrad = ctx.createLinearGradient(96, cY, 96, cY + 190);
    heroGrad.addColorStop(0, careerHover ? '#FEF08A' : '#FDE047');
    heroGrad.addColorStop(1, '#F59E0B');
    ctx.fillStyle = heroGrad;
    ctx.strokeStyle = '#FFFBEB';
    ctx.lineWidth = careerHover ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.roundRect(96, cY, 460, 190, 24);
    ctx.fill();
    ctx.stroke();

    // Handcrafted 3D-rendered Cloche/Burger or fallback Cloche Icon on left of Hero Button
    ctx.beginPath();
    ctx.arc(176, cY + 95, 48, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(27, 16, 12, 0.14)';
    ctx.fill();
    if (!this.services.scene3d?.drawUiIcon3D(ctx, 'classic', 176, cY + 93, 92)) {
      this.drawHandcrafted3DIcon(ctx, 'cloche', 176, cY + 92, 1.15);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#78350F';
    ctx.font = '900 12.5px "JetBrains Mono", monospace';
    ctx.fillText('30 SHIFTS · 6 CHAPTERS', 242, cY + 46);
    ctx.fillStyle = '#1B100C';
    ctx.font = '900 34px "Outfit", sans-serif';
    ctx.fillText('PLAY CAREER', 242, cY + 84);
    ctx.fillStyle = '#451A03';
    ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Browse the menu & unlock recipes', 242, cY + 116);

    drawRoundedRect(ctx, 242, cY + 136, 276, 36, 12, '#1B100C');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FDE047';
    ctx.font = '900 14px "Outfit", sans-serif';
    ctx.fillText('OPEN CAREER MENU [SPACE]', 242 + 138, cY + 154);

    // 2. Three Sleek Secondary Mode Cards (y: 690, w: 390, h: 190)
    const todayKey = getDailySeedKey().slice(5);
    const bestShift = this.career.endlessBestShift;
    const secondaryCards: Array<{
      x: number;
      title: string;
      eyebrow: string;
      desc: string;
      cta: string;
      accent: string;
      lip: string;
      icon: 'flame' | 'calendar' | 'coop';
    }> = [
      {
        x: 584,
        title: 'ENDLESS RUSH',
        eyebrow: bestShift > 0 ? `BEST · SHIFT ${bestShift}` : 'INFINITE WAVES',
        desc: 'Escalating rushes + upgrade drafts.',
        cta: 'START RUSH',
        accent: '#FB923C',
        lip: '#7C2D12',
        icon: 'flame',
      },
      {
        x: 1002,
        title: 'DAILY SEED',
        eyebrow: `SEED · ${todayKey}`,
        desc: "Today's shared kitchen challenge.",
        cta: 'PLAY DAILY',
        accent: '#A78BFA',
        lip: '#4C1D95',
        icon: 'calendar',
      },
      {
        x: 1420,
        title: 'ONLINE / QR CO-OP',
        eyebrow: 'REMOTE OR PHONE PAD',
        desc: 'Host a room or steer via QR.',
        cta: 'OPEN LOBBY',
        accent: '#22D3EE',
        lip: '#164E63',
        icon: 'coop',
      },
    ];

    for (const card of secondaryCards) {
      const hovered = pointInRect(px, py, card.x, 690, 390, 190);
      const cy = hovered ? 684 : 690;
      if (hovered) {
        drawAdditiveGlow(ctx, card.x + 195, 785, 200, card.accent, 0.22);
      }
      drawRoundedRect(ctx, card.x, cy + 8, 390, 190, 22, card.lip);
      drawRoundedRect(
        ctx,
        card.x,
        cy,
        390,
        190,
        22,
        hovered ? 'rgba(42, 24, 18, 0.96)' : 'rgba(26, 15, 11, 0.92)',
        hovered ? card.accent : 'rgba(255, 243, 220, 0.22)',
        hovered ? 3 : 2
      );
      drawRoundedRect(ctx, card.x + 16, cy + 10, 358, 5, 3, card.accent);

      // Left 3D Icon Pedestal
      ctx.beginPath();
      ctx.arc(card.x + 68, cy + 92, 40, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
      ctx.strokeStyle = card.accent;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      const atlasCardKey = card.icon === 'flame' ? 'fries' : null;
      if (!atlasCardKey || !this.services.scene3d?.drawUiIcon3D(ctx, atlasCardKey, card.x + 68, cy + 92, 74)) {
        this.drawHandcrafted3DIcon(ctx, card.icon, card.x + 68, cy + 92, 1.0);
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = card.accent;
      ctx.font = '800 12px "JetBrains Mono", monospace';
      ctx.fillText(card.eyebrow, card.x + 124, cy + 44);

      ctx.fillStyle = '#FFFDF7';
      ctx.font = '900 24px "Outfit", sans-serif';
      ctx.fillText(card.title, card.x + 124, cy + 78);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 13.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(card.desc, card.x + 124, cy + 106);

      drawRoundedRect(
        ctx,
        card.x + 124,
        cy + 132,
        236,
        36,
        11,
        hovered ? card.accent : 'rgba(255, 255, 255, 0.08)',
        card.accent,
        1.8
      );
      ctx.textAlign = 'center';
      ctx.fillStyle = hovered ? '#1B100C' : '#FFFDF7';
      ctx.font = '900 13.5px "Outfit", sans-serif';
      ctx.fillText(card.cta, card.x + 124 + 118, cy + 150);
    }

    // --- Bottom Utility Bar with Handcrafted 3D Icons (y: 912..972) ---
    const curHat = CHEF_HATS.find((h) => h.id === this.career.equippedHat) ?? CHEF_HATS[0];
    const unlockedHats = getUnlockedHats(this.career).length;
    const cozyOn = this.career.cozyAssist;
    const muted = audio.isMuted;

    const utils: Array<{
      x: number;
      label: string;
      fill: string;
      stroke: string;
      text: string;
      icon: 'hat' | 'cozy' | 'gamepad' | 'sound' | 'sound_muted';
    }> = [
      {
        x: 124,
        label: `HAT: ${curHat.name.split(' ')[0].toUpperCase()} (${unlockedHats}/${CHEF_HATS.length})`,
        fill: 'rgba(250, 204, 21, 0.14)',
        stroke: '#FACC15',
        text: '#FEF08A',
        icon: 'hat',
      },
      {
        x: 550,
        label: cozyOn ? 'COZY ASSIST: ON' : 'COZY ASSIST: OFF',
        fill: cozyOn ? 'rgba(16, 185, 129, 0.24)' : 'rgba(26, 15, 11, 0.88)',
        stroke: cozyOn ? PALETTE.emerald : 'rgba(255, 255, 255, 0.26)',
        text: cozyOn ? '#6EE7B7' : '#F8FAFC',
        icon: 'cozy',
      },
      {
        x: 976,
        label: 'CONTROLS & CALIBRATION [T]',
        fill: 'rgba(26, 15, 11, 0.88)',
        stroke: 'rgba(56, 189, 248, 0.55)',
        text: '#7DD3FC',
        icon: 'gamepad',
      },
      {
        x: 1402,
        label: muted ? 'SOUND: MUTED [M]' : 'SOUND: ON [M]',
        fill: muted ? 'rgba(239, 68, 68, 0.2)' : 'rgba(26, 15, 11, 0.88)',
        stroke: muted ? '#FCA5A5' : 'rgba(255, 255, 255, 0.26)',
        text: muted ? '#FECACA' : '#F8FAFC',
        icon: muted ? 'sound_muted' : 'sound',
      },
    ];

    for (const u of utils) {
      const hovered = pointInRect(px, py, u.x, 912, 390, 60);
      drawRoundedRect(ctx, u.x, 912, 390, 60, 16, u.fill, u.stroke, hovered ? 3 : 2);
      const utilAtlasKey = u.icon === 'hat' ? 'toque' : null;
      if (!utilAtlasKey || !this.services.scene3d?.drawUiIcon3D(ctx, utilAtlasKey, u.x + 36, 942, 48)) {
        this.drawHandcrafted3DIcon(ctx, u.icon, u.x + 36, 942, 0.92);
      }
      ctx.fillStyle = u.text;
      ctx.font = '900 15.5px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(u.label, u.x + 212, 942);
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
    const selStats = this.career.stats[selLevelCfg.level];
    const px = this.services.input.pointer.x;
    const py = this.services.input.pointer.y;

    ctx.save();
    const vig = ctx.createRadialGradient(
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      280,
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      1180
    );
    vig.addColorStop(0, `rgba(18, 10, 8, ${0.52 * ease})`);
    vig.addColorStop(1, `rgba(14, 8, 6, ${0.80 * ease})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // --- Top-left Back to Home Button (66, 52, 168, 52) ---
    const homeHover = pointInRect(px, py, 66, 52, 168, 52);
    drawRoundedRect(
      ctx,
      66,
      52,
      168,
      52,
      14,
      homeHover ? 'rgba(254, 243, 199, 0.2)' : 'rgba(28, 17, 13, 0.9)',
      '#FDE68A',
      homeHover ? 3 : 2
    );
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FEF3C7';
    ctx.font = '900 17px "Outfit", sans-serif';
    ctx.fillText('← HOME', 66 + 84, 78);

    // --- Header Title & Progress ---
    ctx.textAlign = 'left';
    drawOutlinedText(ctx, "CHEF'S CAREER MENU", 260, 66, {
      font: '900 40px "Outfit", sans-serif',
      fill: '#FFFDF7',
      align: 'left',
    });

    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 16px "Plus Jakarta Sans", sans-serif';
    const legendPart = legendStars > 0 ? `   ·   ✦ ${legendStars} Legend` : '';
    const lifetimePart =
      this.career.lifetimeDishes > 0 ? `   ·   ${this.career.lifetimeDishes} Dishes Served` : '';
    ctx.fillText(
      `★ ${totalStars} / 90 Stars${legendPart}   ·   Unlocked ${this.career.highestUnlockedLevel} / 30${lifetimePart}`,
      260,
      104
    );

    // --- Top-right Utility Pills (1174, 1396, 1624) ---
    const curHat = CHEF_HATS.find((h) => h.id === this.career.equippedHat) ?? CHEF_HATS[0];
    const unlockedCount = getUnlockedHats(this.career).length;
    drawRoundedRect(ctx, 1174, 52, 208, 52, 14, 'rgba(250, 204, 21, 0.16)', '#FACC15', 2.2);
    ctx.fillStyle = '#FEF08A';
    ctx.font = '900 14px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`HAT: ${curHat.name.split(' ')[0].toUpperCase()} (${unlockedCount}/${CHEF_HATS.length})`, 1174 + 104, 78);

    drawRoundedRect(ctx, 1396, 52, 212, 52, 14, 'rgba(28, 17, 13, 0.85)', 'rgba(43, 217, 254, 0.45)', 2.2);
    ctx.fillStyle = '#7DD3FC';
    ctx.font = '900 16px "Outfit", sans-serif';
    ctx.fillText('CONTROLS [T]', 1396 + 106, 78);

    const cozyOn = this.career.cozyAssist;
    drawRoundedRect(
      ctx,
      1624,
      52,
      230,
      52,
      14,
      cozyOn ? 'rgba(16, 185, 129, 0.24)' : 'rgba(28, 17, 13, 0.85)',
      cozyOn ? PALETTE.emerald : 'rgba(255, 255, 255, 0.28)',
      2.5
    );
    ctx.fillStyle = cozyOn ? PALETTE.emerald : '#F8FAFC';
    ctx.font = '900 17px "Outfit", sans-serif';
    ctx.fillText(cozyOn ? 'COZY ASSIST: ON' : 'COZY ASSIST: OFF', 1624 + 115, 78);

    // --- 6 Bistro Chapter Tabs (y: 138..206) ---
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
        138,
        tabW,
        68,
        16,
        isSelected ? 'rgba(46, 28, 21, 0.97)' : 'rgba(24, 15, 12, 0.86)',
        isSelected ? chap.accent : chapUnlocked ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.08)',
        isSelected ? 3.5 : 1.8
      );
      if (isSelected) {
        drawRoundedRect(ctx, tx + 12, 142, tabW - 24, 5, 3, chap.accent);
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = isSelected ? chap.accent : chapUnlocked ? '#CBD5E1' : '#64748B';
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.fillText(`CH ${chap.chapter} · LVL ${chap.startLevel}-${chap.endLevel}`, tx + 16, 162);

      ctx.fillStyle = isSelected ? '#FFFFFF' : chapUnlocked ? '#F1F5F9' : '#64748B';
      ctx.font = '800 17px "Outfit", sans-serif';
      ctx.fillText(chap.name, tx + 16, 186);

      ctx.textAlign = 'right';
      ctx.fillStyle = chapStars > 0 ? PALETTE.gold : '#64748B';
      ctx.font = '800 14px "JetBrains Mono", monospace';
      ctx.fillText(`★ ${chapStars}/15`, tx + tabW - 14, 174);
    }

    // --- Left Winding Plate Route Panel (66, 232, 1200, 642) ---
    drawRoundedRect(ctx, 66, 232, 1200, 642, 24, 'rgba(24, 14, 11, 0.88)', 'rgba(254, 243, 199, 0.18)', 2.2);
    drawRoundedRect(ctx, 78, 244, 1176, 618, 18, 'rgba(0,0,0,0)', 'rgba(255, 255, 255, 0.06)', 1);

    ctx.textAlign = 'left';
    ctx.fillStyle = activeChap.accent;
    ctx.font = '900 26px "Outfit", sans-serif';
    ctx.fillText(`Chapter ${activeChap.chapter}: ${activeChap.name}`, 100, 278);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(activeChap.subtitle, 100, 308);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `[${lbl.p1Secondary}/${lbl.p2Secondary}] Switch Chapter  ·  Click Plate to Select / Clock In`,
      1232,
      284
    );

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < chapLevels.length - 1; i++) {
      const a = this.getCareerPlateNodePos(i);
      const b = this.getCareerPlateNodePos(i + 1);
      const ctrlX = (a.x + b.x) * 0.5;
      const ctrlY = i % 2 === 0 ? Math.max(a.y, b.y) + 46 : Math.min(a.y, b.y) - 46;
      const segUnlocked = chapLevels[i + 1].level <= this.career.highestUnlockedLevel;

      ctx.beginPath();
      ctx.setLineDash([12, 12]);
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, b.x, b.y);
      ctx.strokeStyle = segUnlocked ? 'rgba(253, 230, 138, 0.48)' : 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 6;
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    chapLevels.forEach((lvl, idx) => {
      const pos = this.getCareerPlateNodePos(idx);
      const unlocked = lvl.level <= this.career.highestUnlockedLevel;
      const isSelected = lvl.level === this.selectedLevel;
      const hovered = Math.hypot(px - pos.x, py - pos.y) <= 84;
      const progress = this.career.stats[lvl.level];
      const earnedStars = progress?.stars ?? 0;

      if (isSelected || hovered) {
        drawAdditiveGlow(ctx, pos.x, pos.y, 118, activeChap.accent, isSelected ? 0.28 : 0.16);
      }

      ctx.beginPath();
      ctx.arc(pos.x, pos.y + 8, 70, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 68, 0, Math.PI * 2);
      ctx.fillStyle = unlocked ? (isSelected ? '#FFFDF7' : '#F3EBDD') : '#2C221E';
      ctx.fill();
      ctx.lineWidth = isSelected ? 5 : 2.5;
      ctx.strokeStyle = isSelected ? activeChap.accent : unlocked ? '#D6C7B2' : 'rgba(255,255,255,0.12)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 52, 0, Math.PI * 2);
      ctx.fillStyle = unlocked ? '#1E130F' : '#18110E';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = unlocked ? 'rgba(245, 158, 11, 0.35)' : 'rgba(255,255,255,0.06)';
      ctx.stroke();

      ctx.save();
      if (!unlocked) ctx.globalAlpha = 0.3;
      this.drawSpotlightPreview(ctx, lvl.spotlightFeature, pos.x, pos.y, 0.9);
      ctx.restore();

      if (unlocked) {
        const hasLegend = earnedStars >= 4;
        const count = hasLegend ? 4 : 3;
        for (let s = 0; s < count; s++) {
          const angle = -Math.PI * 0.5 + (s - (count - 1) * 0.5) * 0.42;
          const sx = pos.x + Math.cos(angle) * 79;
          const sy = pos.y + Math.sin(angle) * 79;
          this.drawTinyStar(
            ctx,
            sx,
            sy,
            s === 3 ? 14 : 13,
            s === 3 ? '#38BDF8' : s < earnedStars ? PALETTE.gold : '#334155'
          );
        }
      }

      drawRoundedRect(
        ctx,
        pos.x - 42,
        pos.y + 56,
        84,
        24,
        12,
        isSelected ? activeChap.accent : '#2A1A14',
        isSelected ? '#FFFDF7' : 'rgba(255,255,255,0.22)',
        1.8
      );
      ctx.textAlign = 'center';
      ctx.fillStyle = isSelected ? '#1B100C' : unlocked ? '#FEF3C7' : '#64748B';
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.fillText(`LVL ${lvl.level}`, pos.x, pos.y + 68);

      ctx.fillStyle = unlocked ? '#FFFDF7' : '#64748B';
      ctx.font = '800 16px "Outfit", sans-serif';
      ctx.fillText(lvl.title, pos.x, pos.y + 98);

      ctx.fillStyle = progress?.bestScore
        ? '#A7F3D0'
        : unlocked
          ? '#94A3B8'
          : '#475569';
      ctx.font = '700 12.5px "JetBrains Mono", monospace';
      ctx.fillText(
        progress?.bestScore ? `Best $${progress.bestScore}` : unlocked ? 'Ready' : 'Locked',
        pos.x,
        pos.y + 118
      );
    });

    // --- Right-Side Parchment Diner Order-Slip Preview (1292, 232, 562, 642) ---
    const slipX = 1292;
    const slipY = 232;
    const slipW = 562;
    const slipH = 642;

    drawRoundedRect(ctx, slipX + 6, slipY + 10, slipW, slipH, 16, 'rgba(0, 0, 0, 0.42)');
    drawRoundedRect(ctx, slipX, slipY, slipW, slipH, 16, '#FFFDF5', '#E2D4B7', 2.5);

    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(slipX + 20, slipY + 18, slipW - 40, 5);
    ctx.beginPath();
    ctx.arc(slipX + slipW * 0.5, slipY + 20, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#94A3B8';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#B91C1C';
    ctx.font = '900 14px "JetBrains Mono", monospace';
    ctx.fillText(`ORDER TICKET · LEVEL ${selLevelCfg.level}`, slipX + 32, slipY + 52);

    const paceLabel =
      selLevelCfg.kind === 'goal'
        ? `GOAL · ${selLevelCfg.orderGoal} ORDERS`
        : `RUSH · ${Math.floor(selLevelCfg.durationSec / 60)}:${String(selLevelCfg.durationSec % 60).padStart(2, '0')}`;
    drawRoundedRect(ctx, slipX + slipW - 196, slipY + 36, 164, 30, 8, '#FEF3C7', '#D97706', 1.5);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#92400E';
    ctx.font = '900 13px "Outfit", sans-serif';
    ctx.fillText(paceLabel, slipX + slipW - 114, slipY + 51);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1C1917';
    ctx.font = '900 34px "Outfit", sans-serif';
    ctx.fillText(selLevelCfg.title, slipX + 32, slipY + 96);

    drawRoundedRect(ctx, slipX + 32, slipY + 128, slipW - 64, 150, 16, '#231510', activeChap.accent, 2.5);
    this.drawSpotlightPreview(ctx, selLevelCfg.spotlightFeature, slipX + 122, slipY + 203, 1.15);
    ctx.textAlign = 'left';
    ctx.fillStyle = activeChap.accent;
    ctx.font = '900 14px "JetBrains Mono", monospace';
    ctx.fillText('SHIFT HIGHLIGHT', slipX + 216, slipY + 168);
    ctx.fillStyle = '#FFFDF7';
    ctx.font = '800 20px "Outfit", sans-serif';
    ctx.fillText(selLevelCfg.unlockBadge ?? selLevelCfg.title, slipX + 216, slipY + 198);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Chapter ${activeChap.chapter}: ${activeChap.name}`, slipX + 216, slipY + 230);

    ctx.textAlign = 'center';
    this.drawWrappedText(
      ctx,
      selLevelCfg.subtitle,
      slipX + slipW * 0.5,
      slipY + 312,
      slipW - 72,
      24,
      '600 16px "Plus Jakarta Sans", sans-serif',
      '#44403C'
    );

    drawRoundedRect(ctx, slipX + 32, slipY + 392, slipW - 64, 114, 14, '#F5EFE0', '#D6C7B2', 1.8);
    const earned = selStats?.stars ?? 0;
    for (let s = 0; s < 4; s++) {
      this.drawTinyStar(
        ctx,
        slipX + 76 + s * 40,
        slipY + 428,
        s === 3 ? 16 : 15,
        s === 3 ? (earned >= 4 ? '#0284C7' : '#CBD5E1') : s < earned ? '#D97706' : '#CBD5E1'
      );
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = selStats?.bestScore ? '#047857' : '#78716C';
    ctx.font = '900 18px "JetBrains Mono", monospace';
    ctx.fillText(
      selStats?.bestScore ? `BEST: $${selStats.bestScore}` : 'NO RECORD YET',
      slipX + slipW - 52,
      slipY + 428
    );

    ctx.textAlign = 'left';
    ctx.fillStyle = '#57534E';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    const [s1, s2, s3] = selLevelCfg.starThresholds;
    ctx.fillText(`1★ $${s1}   ·   2★ $${s2}   ·   3★ $${s3}`, slipX + 56, slipY + 474);

    const clockHover = pointInRect(px, py, 1324, 760, 498, 76);
    drawRoundedRect(
      ctx,
      1324,
      760,
      498,
      76,
      18,
      selUnlocked ? (clockHover ? '#F59E0B' : activeChap.accent) : '#64748B',
      '#1C1917',
      3
    );
    drawOutlinedText(
      ctx,
      selUnlocked
        ? `CLOCK IN! · LVL ${selLevelCfg.level} [${lbl.p1Primary} / SPACE]`
        : `LOCKED · COMPLETE LVL ${selLevelCfg.level - 1}`,
      1324 + 249,
      798,
      {
        font: '900 21px "Outfit", sans-serif',
        fill: '#FFFDF7',
        strokeWidth: 4,
      }
    );

    if (this.selectedLevel !== this.career.highestUnlockedLevel) {
      drawRoundedRect(ctx, 1324, 888, 498, 56, 14, 'rgba(255, 209, 102, 0.18)', PALETTE.gold, 2.2);
      drawOutlinedText(ctx, `JUMP TO LATEST: LVL ${this.career.highestUnlockedLevel} →`, 1324 + 249, 916, {
        font: '900 17px "Outfit", sans-serif',
        fill: PALETTE.gold,
      });
    }

    if (this.lockedNoticeTimer > 0 && this.lockedNotice) {
      drawRoundedRect(ctx, 640, 892, 640, 44, 12, 'rgba(185, 28, 28, 0.94)', '#FCA5A5', 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 17px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.lockedNotice, LOGICAL_WIDTH * 0.5, 914);
    }

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      cozyOn
        ? 'Cozy Assist is ON: Food never burns, tickets never expire, and kitchen hazards stay off on every level.'
        : 'Levels start cozy automatically and gently introduce spreads, drinks, fries, and combos. Toggle Cozy Assist anytime!',
      LOGICAL_WIDTH * 0.5,
      972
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
    ctx.textBaseline = 'middle';
    ctx.fillStyle = this.career.cozyAssist ? '#059669' : '#78563A';
    ctx.font = '800 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Kitchen Setup:  ${rules.join('   ·   ')}`, LOGICAL_WIDTH * 0.5, cardY + 566);

    // Compact Touch Co-Op Mode Selector Pills (Modes A & B + Tap-Toggle vs Trigger-Claw)
    const touchMode = this.services.input.touch.mode;
    const touchGrabMode = this.services.input.touch.grabMode;
    const touchLabel =
      touchMode === 'off'
        ? 'TOUCH PAD: OFF (AUTO ON TAP)'
        : touchMode === 'split-tabletop'
          ? 'TOUCH: 1-DEVICE SPLIT (2P)'
          : touchMode === 'single-p1'
            ? 'TOUCH: 2-PHONE LEFT (P1)'
            : 'TOUCH: 2-PHONE RIGHT (P2)';
    const subTouchLabel =
      touchMode === 'split-tabletop'
        ? `GRAB: ${touchGrabMode === 'tap-toggle' ? 'TAP TO PICK/DROP' : 'TRIGGER CLAW (LT/RT)'}`
        : touchMode === 'off'
          ? 'TAP FOR 1-PHONE SPLIT MODE'
          : `HANDS: ${this.services.input.touch.mirrored ? 'MIRRORED' : 'STANDARD'}`;
    drawRoundedRect(
      ctx,
      560,
      725,
      390,
      38,
      11,
      touchMode === 'off' ? '#F1F5F9' : '#ECFEFF',
      touchMode === 'off' ? '#94A3B8' : '#06B6D4',
      2
    );
    ctx.fillStyle = touchMode === 'off' ? '#475569' : '#0E7490';
    ctx.font = '800 14px "Outfit", sans-serif';
    ctx.fillText(touchLabel, 560 + 195, 745);

    drawRoundedRect(
      ctx,
      970,
      725,
      390,
      38,
      11,
      touchMode === 'off' ? '#F8FAFC' : '#FFF1F2',
      touchMode === 'off' ? '#CBD5E1' : '#FB7185',
      2
    );
    ctx.fillStyle = touchMode === 'off' ? '#64748B' : '#BE123C';
    ctx.font = '800 14px "Outfit", sans-serif';
    ctx.fillText(subTouchLabel, 970 + 195, 745);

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

  private triggerEmote(playerId: 1 | 2, explicitId?: number, queueNet = true): void {
    const id =
      explicitId && explicitId >= 1 && explicitId <= RAT_EMOTES.length
        ? explicitId
        : playerId === 1
          ? (this.emoteP1Cycle++ % RAT_EMOTES.length) + 1
          : (this.emoteP2Cycle++ % RAT_EMOTES.length) + 1;
    const def = RAT_EMOTES.find((e) => e.id === id) ?? RAT_EMOTES[0];
    if (playerId === 1) {
      this.emoteP1Text = def.label;
      this.emoteP1Timer = 2.8;
    } else {
      this.emoteP2Text = def.label;
      this.emoteP2Timer = 2.8;
    }
    this.hatVel -= 140;
    if (queueNet && this.net.role === 'guest-p2') {
      this.queuedEmoteId = def.id;
    }
  }

  private exportNetSnapshot(): NetStateSnapshot {
    return {
      type: 'state',
      tick: Math.floor(this.elapsed * 60),
      ackSeqP2: this.net.getLastAckSeqP2(),
      screen: this.screen,
      level: this.currentLevel.level,
      runMode: this.runMode,
      runShift: this.runShift,
      equippedHat: this.career.equippedHat,
      upgrades: { ...this.runUpgrades },
      score: this.score,
      dishesServed: this.dishesServed,
      timeRemaining: this.timeRemaining,
      fireLevel: this.fireLevel,
      oilTimer: this.oilTimer,
      zenTimer: this.zenTimer,
      feverActive: this.feverActive,
      hands: [
        {
          x: this.leftHand.x,
          y: this.leftHand.y,
          vx: this.leftHand.vx,
          vy: this.leftHand.vy,
          grabLerp: this.leftHand.grabLerp,
          dizzyTimer: this.leftHand.dizzyTimer,
          celebrateTimer: this.leftHand.celebrateTimer,
        },
        {
          x: this.rightHand.x,
          y: this.rightHand.y,
          vx: this.rightHand.vx,
          vy: this.rightHand.vy,
          grabLerp: this.rightHand.grabLerp,
          dizzyTimer: this.rightHand.dizzyTimer,
          celebrateTimer: this.rightHand.celebrateTimer,
        },
      ],
      items: this.items.map((it) => ({
        id: it.id,
        kind: it.kind,
        x: it.x,
        y: it.y,
        z: it.z,
        heldBy: it.heldBy,
        cookProgress: it.cookProgress,
        burnProgress: it.burnProgress,
        delivering: Boolean(it.delivering),
      })),
      plates: this.plates.map((p) => ({
        id: p.id,
        slotIndex: p.slotIndex,
        x: p.x,
        y: p.y,
        layers: [...p.layers],
        heldBy: p.heldBy,
        delivering: p.delivering,
      })),
      bottles: this.sauceBottles.map((b) => ({
        kind: b.kind,
        x: b.x,
        y: b.y,
        heldBy: b.heldBy,
        squirtAnim: b.squirtAnim,
      })),
      extinguisher: {
        x: this.extinguisher.x,
        y: this.extinguisher.y,
        heldBy: this.extinguisher.heldBy,
        nozzleAngle: this.extinguisher.nozzleAngle,
      },
      rat: {
        active: this.rat.active,
        x: this.rat.x,
        y: this.rat.y,
        angle: this.rat.angle,
        slapped: this.rat.slapped,
      },
      tickets: this.tickets.map((t) => ({
        id: t.id,
        name: t.name,
        vip: t.vip,
        reward: t.reward,
        timeLeft: t.timeLeft,
        maxTime: t.maxTime,
        entries: t.entries.map((e) =>
          e.kind === 'burger'
            ? { kind: 'burger', label: e.label, fillings: [...e.fillings], completed: e.completed }
            : e.kind === 'drink'
              ? { kind: 'drink', flavor: e.flavor, completed: e.completed }
              : { kind: 'fries', completed: e.completed }
        ),
      })),
      drink: {
        filling: this.drinkMachine.filling,
        flavor: this.drinkMachine.flavor,
        progress: this.drinkMachine.progress,
      },
      emotes: {
        p1Text: this.emoteP1Text,
        p1Timer: this.emoteP1Timer,
        p2Text: this.emoteP2Text,
        p2Timer: this.emoteP2Timer,
      },
    };
  }

  private applyNetSnapshot(snap: NetStateSnapshot): void {
    const levelChanged =
      snap.level !== this.currentLevel.level || snap.runMode !== this.runMode || snap.runShift !== this.runShift;
    if (levelChanged) {
      this.runMode = snap.runMode;
      this.runShift = snap.runShift;
      this.currentLevel =
        snap.runMode === 'career'
          ? getLevelConfig(snap.level)
          : buildEndlessWaveConfig(snap.runShift, snap.runMode === 'daily' ? 'daily' : 'endless');
    }
    // Rebuild the kitchen shell whenever the host's shift changed, or if the
    // guest never had one built (fresh join / reconnect).
    if (levelChanged || !this.worldReady) {
      this.setupKitchenForLevel(this.currentLevel);
    }

    // The guest only ever runs the shared gameplay screen. Host-only menus
    // (career map, receipt, upgrade draft) carry local input handlers that
    // would let the guest start or restart shifts on its own.
    if (isGuestPlayableScreen(snap.screen)) this.screen = 'playing';

    this.score = snap.score;
    this.dishesServed = snap.dishesServed;
    this.timeRemaining = snap.timeRemaining;
    this.fireLevel = snap.fireLevel;
    this.oilTimer = snap.oilTimer;
    this.zenTimer = snap.zenTimer;
    this.feverActive = snap.feverActive;
    this.runUpgrades = { ...snap.upgrades };
    this.career = { ...this.career, equippedHat: snap.equippedHat };

    // Left Hand (Host authoritative)
    const h1 = snap.hands[0];
    this.leftHand.x = h1.x;
    this.leftHand.y = h1.y;
    this.leftHand.vx = h1.vx;
    this.leftHand.vy = h1.vy;
    this.leftHand.grabLerp = h1.grabLerp;
    this.leftHand.dizzyTimer = h1.dizzyTimer;
    this.leftHand.celebrateTimer = h1.celebrateTimer;

    // Right Hand (Guest own-hand predicted + gentle Host reconciliation)
    const h2 = snap.hands[1];
    const err = Math.hypot(h2.x - this.rightHand.x, h2.y - this.rightHand.y);
    if (err > 65) {
      this.rightHand.x = h2.x;
      this.rightHand.y = h2.y;
      this.rightHand.targetX = h2.x;
      this.rightHand.targetY = h2.y;
    } else if (err > 2) {
      this.rightHand.x += (h2.x - this.rightHand.x) * 0.22;
      this.rightHand.y += (h2.y - this.rightHand.y) * 0.22;
    }
    this.rightHand.dizzyTimer = h2.dizzyTimer;
    this.rightHand.celebrateTimer = h2.celebrateTimer;

    // Authoritative Kitchen Props, Items, Plates, Bottles, Drink & Tickets Sync
    this.items.length = 0;
    for (const it of snap.items) {
      this.items.push({
        id: it.id,
        kind: it.kind as KitchenItem['kind'],
        x: it.x,
        y: it.y,
        z: it.z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotation: 0,
        vRot: 0,
        heldBy: it.heldBy,
        liftLerp: it.heldBy !== 0 ? 1 : 0,
        thrownBy: 0,
        trail: [],
        cookProgress: it.cookProgress,
        burnProgress: it.burnProgress,
        chopCount: 0,
        lastTouchedBy: 0,
        lastTouchTime: 0,
        handoffAwarded: false,
        ignoreGrabTimer: 0,
        squish: 0,
        delivering: it.delivering,
      });
    }

    this.plates.length = 0;
    for (const p of snap.plates) {
      this.plates.push({
        id: p.id,
        slotIndex: p.slotIndex,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        layers: [...p.layers],
        heldBy: p.heldBy,
        liftLerp: p.heldBy !== 0 ? 1 : 0,
        lastTouchedBy: 0,
        lastTouchTime: 0,
        handoffAwarded: false,
        ignoreGrabTimer: 0,
        bounce: 0,
        delivering: p.delivering,
      });
    }

    for (const sb of snap.bottles) {
      const localB = this.sauceBottles.find((b) => b.kind === sb.kind);
      if (localB) {
        localB.x = sb.x;
        localB.y = sb.y;
        localB.heldBy = sb.heldBy;
        localB.squirtAnim = sb.squirtAnim;
      }
    }

    this.extinguisher.x = snap.extinguisher.x;
    this.extinguisher.y = snap.extinguisher.y;
    this.extinguisher.heldBy = snap.extinguisher.heldBy;
    this.extinguisher.nozzleAngle = snap.extinguisher.nozzleAngle;

    this.drinkMachine.filling = snap.drink.filling;
    this.drinkMachine.flavor = snap.drink.flavor;
    this.drinkMachine.progress = snap.drink.progress;

    const prevSways = this.tickets.map((t) => ({ swayPhase: t.swayPhase, swayAngle: t.swayAngle, swayVel: t.swayVel }));
    this.tickets.length = 0;
    snap.tickets.forEach((st, idx) => {
      this.tickets.push({
        id: st.id,
        name: st.name,
        vip: st.vip,
        reward: st.reward,
        timeLeft: st.timeLeft,
        maxTime: st.maxTime,
        enterAnim: 1,
        swayPhase: prevSways[idx]?.swayPhase ?? idx * 1.1,
        swayAngle: prevSways[idx]?.swayAngle ?? 0,
        swayVel: prevSways[idx]?.swayVel ?? 0,
        urgentBeepCooldown: 1,
        entries: st.entries.map((e) =>
          e.kind === 'burger'
            ? {
                kind: 'burger',
                label: e.label ?? 'BURGER',
                fillings: [...(e.fillings ?? [])],
                layers: ['bottom-bun', ...(e.fillings ?? []), 'top-bun'],
                completed: e.completed,
              }
            : e.kind === 'drink'
              ? { kind: 'drink', flavor: e.flavor ?? 'cola', completed: e.completed }
              : { kind: 'fries', completed: e.completed }
        ),
      });
    });

    if (snap.screen === 'upgrade_draft' || snap.screen === 'level_complete') {
      this.screen = snap.screen;
    }

    // --- World entities: the guest does not simulate, so every array below is
    // folded straight from the host snapshot (id-keyed reconcile) ---
    const items = reconcileById(
      this.items,
      snap.items,
      (it, s) => {
        if (isIngredientKind(s.kind)) it.kind = s.kind;
        it.x = s.x;
        it.y = s.y;
        it.z = s.z;
        it.heldBy = s.heldBy;
        it.liftLerp = s.heldBy === 0 ? 0 : 1;
        it.cookProgress = clamp01(s.cookProgress);
        it.burnProgress = clamp01(s.burnProgress);
        it.delivering = s.delivering;
      },
      (s) => ({
        id: s.id,
        kind: isIngredientKind(s.kind) ? s.kind : 'bun',
        x: s.x,
        y: s.y,
        z: s.z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotation: 0,
        vRot: 0,
        heldBy: s.heldBy,
        liftLerp: s.heldBy === 0 ? 0 : 1,
        thrownBy: 0 as const,
        trail: [],
        cookProgress: clamp01(s.cookProgress),
        burnProgress: clamp01(s.burnProgress),
        chopCount: 0,
        lastTouchedBy: s.heldBy,
        lastTouchTime: this.elapsed,
        handoffAwarded: true,
        ignoreGrabTimer: 0,
        squish: 0,
        delivering: s.delivering,
      })
    );

    const plates = reconcileById(
      this.plates,
      snap.plates,
      (p, s) => {
        p.slotIndex = s.slotIndex;
        p.x = s.x;
        p.y = s.y;
        p.layers = [...s.layers];
        p.heldBy = s.heldBy;
        p.liftLerp = s.heldBy === 0 ? 0 : 1;
        p.delivering = s.delivering;
      },
      (s) => ({
        id: s.id,
        slotIndex: s.slotIndex,
        x: s.x,
        y: s.y,
        vx: 0,
        vy: 0,
        layers: [...s.layers],
        heldBy: s.heldBy,
        liftLerp: s.heldBy === 0 ? 0 : 1,
        lastTouchedBy: s.heldBy,
        lastTouchTime: this.elapsed,
        handoffAwarded: true,
        ignoreGrabTimer: 0,
        bounce: 0,
        delivering: s.delivering,
      })
    );

    const tickets = reconcileById(
      this.tickets,
      snap.tickets,
      (t, s) => {
        t.name = s.name;
        t.vip = s.vip;
        t.reward = s.reward;
        t.timeLeft = s.timeLeft;
        t.maxTime = s.maxTime;
        t.entries = this.orderEntriesFromSnapshot(s.entries);
      },
      (s) => ({
        id: s.id,
        name: s.name,
        entries: this.orderEntriesFromSnapshot(s.entries),
        reward: s.reward,
        vip: s.vip,
        timeLeft: s.timeLeft,
        maxTime: s.maxTime,
        swayPhase: 0,
        swayAngle: 0.14,
        swayVel: 0,
        enterAnim: 1,
        urgentBeepCooldown: 0,
      })
    );

    // Bottles are keyed by sauce kind, not id — the caddy is rebuilt from the
    // same level config on both peers, so only transforms need folding.
    for (const b of snap.bottles) {
      const local = this.sauceBottles.find((x) => x.kind === b.kind);
      if (!local) continue;
      local.x = b.x;
      local.y = b.y;
      local.vx = 0;
      local.vy = 0;
      local.heldBy = b.heldBy;
      local.squirtAnim = b.squirtAnim;
    }

    this.extinguisher.x = snap.extinguisher.x;
    this.extinguisher.y = snap.extinguisher.y;
    this.extinguisher.vx = 0;
    this.extinguisher.vy = 0;
    this.extinguisher.heldBy = snap.extinguisher.heldBy;
    this.extinguisher.nozzleAngle = snap.extinguisher.nozzleAngle;

    this.drinkMachine.filling = snap.drink.filling;
    this.drinkMachine.flavor = snap.drink.flavor;
    this.drinkMachine.progress = clamp01(snap.drink.progress);
    if (
      this.drinkMachine.readyItemId !== null &&
      !this.items.some((it) => it.id === this.drinkMachine.readyItemId)
    ) {
      this.drinkMachine.readyItemId = null;
    }

    // Keep the local id allocator ahead of anything the host has handed out.
    const maxSeen = Math.max(items.maxId, plates.maxId, tickets.maxId);
    if (this.nextEntityId <= maxSeen) this.nextEntityId = maxSeen + 1;

    this.emoteP1Text = snap.emotes.p1Text;
    this.emoteP1Timer = snap.emotes.p1Timer;
    this.emoteP2Text = snap.emotes.p2Text;
    this.emoteP2Timer = snap.emotes.p2Timer;

    this.rat.active = snap.rat.active;
    this.rat.x = snap.rat.x;
    this.rat.y = snap.rat.y;
    this.rat.angle = snap.rat.angle;
    this.rat.slapped = snap.rat.slapped;
  }

  private orderEntriesFromSnapshot(entries: NetStateSnapshot['tickets'][number]['entries']): OrderEntry[] {
    return entries.map((e) => {
      if (e.kind === 'burger') {
        const fillings = [...(e.fillings ?? [])];
        return {
          kind: 'burger',
          label: e.label ?? 'BURGER',
          fillings,
          layers: ['bottom-bun', ...fillings, 'top-bun'],
          completed: e.completed,
        };
      }
      if (e.kind === 'drink') {
        const flavor: DrinkFlavor = e.flavor !== undefined && isDrinkFlavor(e.flavor) ? e.flavor : 'cola';
        return { kind: 'drink', flavor, completed: e.completed };
      }
      return { kind: 'fries', completed: e.completed };
    });
  }

  private updateOnlineLobby(): void {
    const { input, audio } = this.services;
    if (this.inputGuard <= 0 && (input.system.pause.justPressed || input.p1.secondary.justPressed)) {
      this.net.disconnect();
      input.setOnlineRole('local');
      this.screen = 'career_map';
      return;
    }
    if (!input.pointer.justPressed) return;
    const px = input.pointer.x;
    const py = input.pointer.y;

    // Copy Invite URL (340, 295, 290, 56)
    if (pointInRect(px, py, 340, 295, 290, 56)) {
      const invite = this.net.getInviteUrl();
      void navigator.clipboard?.writeText(invite).catch(() => {});
      this.copiedToastTimer = 2.0;
      audio.play('coin', 1.2);
      return;
    }
    // Host Online Shift (P1 Left Hand) (340, 368, 290, 56)
    if (pointInRect(px, py, 340, 368, 290, 56)) {
      if (this.net.role !== 'host-p1') {
        this.net.startHost('host-p1', this.net.roomCode || undefined);
      }
      input.setOnlineRole('host-p1');
      this.startLevel(this.selectedLevel);
      return;
    }
    // Join Room Code (P2 Guest) (340, 441, 290, 56)
    if (pointInRect(px, py, 340, 441, 290, 56)) {
      const entered = window.prompt('Enter 4-character Room Code (e.g. BISTRO-ABCD or ABCD):', this.net.roomCode || 'TEST');
      if (entered && entered.trim().length >= 3) {
        this.net.joinRoom(entered, 'guest-p2');
        input.setOnlineRole('guest-p2');
        // Build the kitchen shell locally before the first frame: the guest
        // never calls startLevel, but rendering touches extinguisher/rat.
        this.setupKitchenForLevel(this.currentLevel);
        this.screen = 'playing';
        audio.play('uiConfirm', 1.15);
      }
      return;
    }
    // P2 Left-Stick Assist Toggle (340, 514, 290, 52)
    if (pointInRect(px, py, 340, 514, 290, 52)) {
      input.setAllowP2LeftStickSteer(!input.allowP2LeftStickSteer);
      audio.play('uiMove', 1.12);
      return;
    }
    // Launch TV + QR Mode C Host (770, 580, 485, 56)
    if (pointInRect(px, py, 770, 580, 485, 56)) {
      this.net.startHost('tv-host', this.net.roomCode || undefined);
      input.setOnlineRole('tv-host');
      this.startLevel(this.selectedLevel);
      return;
    }
    // Quick Preview P1/P2 QR Phone Pad locally
    if (pointInRect(px, py, 770, 522, 185, 40)) {
      this.net.joinRoom(this.net.roomCode || 'TEST', 'qr-pad-p1');
      input.setOnlineRole('qr-pad-p1');
      input.setTouchMode('single-p1', false);
      this.screen = 'qr_controller';
      return;
    }
    if (pointInRect(px, py, 1070, 522, 185, 40)) {
      this.net.joinRoom(this.net.roomCode || 'TEST', 'qr-pad-p2');
      input.setOnlineRole('qr-pad-p2');
      input.setTouchMode('single-p2', false);
      this.screen = 'qr_controller';
      return;
    }
    // Back to Career Map (810, 815, 300, 62)
    if (pointInRect(px, py, 810, 815, 300, 62)) {
      this.net.disconnect();
      input.setOnlineRole('local');
      this.screen = 'career_map';
      audio.play('uiMove', 0.95);
    }
  }

  private updateQrController(): void {
    const { input, audio } = this.services;
    const isP1 = this.net.role === 'qr-pad-p1';
    const handChannel = isP1 ? input.p1 : input.p2;
    this.net.sendLocalHandInput(
      {
        stickX: handChannel.rawX,
        stickY: handChannel.rawY,
        grabHeld: handChannel.primary.pressed,
        actionPressed: handChannel.secondary.justPressed,
        cheerPressed: handChannel.taunt.justPressed,
        pausePressed: input.system.pause.justPressed,
        emoteId: this.queuedEmoteId,
      },
      false,
      isP1 ? 1 : 2
    );
    this.queuedEmoteId = 0;

    if (input.pointer.justPressed) {
      const px = input.pointer.x;
      const py = input.pointer.y;
      // 4 Quick Emote Buttons centered across upper deck
      for (let i = 0; i < RAT_EMOTES.length; i++) {
        const bx = 420 + i * 275;
        if (pointInRect(px, py, bx, 210, 240, 74)) {
          this.queuedEmoteId = RAT_EMOTES[i].id;
          input.rumbleTick();
          audio.play('uiConfirm', 1.2);
          return;
        }
      }
      // Exit controller button
      if (pointInRect(px, py, 810, 70, 300, 54)) {
        this.net.disconnect();
        input.setOnlineRole('local');
        input.setTouchMode('off', false);
        this.screen = 'career_map';
      }
    }
  }

  private renderRatEarEmotes(ctx: CanvasRenderingContext2D): void {
    const drawBubble = (x: number, y: number, text: string, color: string, timer: number) => {
      if (timer <= 0 || !text) return;
      ctx.save();
      ctx.globalAlpha = Math.min(1, timer * 2.2);
      drawRoundedRect(ctx, x - 92, y - 26, 184, 44, 16, '#0F172A', color, 3);
      drawOutlinedText(ctx, text, x, y - 4, {
        font: '900 18px "Outfit", sans-serif',
        fill: '#FFFFFF',
      });
      ctx.restore();
    };
    drawBubble(LOGICAL_WIDTH * 0.5 - 125, 912, this.emoteP1Text, '#00E5FF', this.emoteP1Timer);
    drawBubble(LOGICAL_WIDTH * 0.5 + 125, 912, this.emoteP2Text, '#FF2E7E', this.emoteP2Timer);
  }

  private renderOnlineLobby(ctx: CanvasRenderingContext2D): void {
    const code = this.net.roomCode || 'ABCD';
    ctx.save();
    ctx.fillStyle = 'rgba(14, 8, 6, 0.88)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    drawRoundedRect(ctx, 280, 130, 1360, 770, 26, '#1E120E', '#00E5FF', 3.5);
    drawOutlinedText(ctx, `ONLINE CO-OP & QR CONTROLLERS  ·  ROOM BISTRO-${code}`, LOGICAL_WIDTH * 0.5, 190, {
      font: '900 34px "Outfit", sans-serif',
      fill: '#FFFFFF',
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Connection: ${this.net.status.toUpperCase()}   ·   One Half Each, Anywhere (12-Byte 60Hz WebRTC UDP)`,
      LOGICAL_WIDTH * 0.5,
      235
    );

    // Left Column: Host / Join / Accessibility
    drawRoundedRect(ctx, 340, 295, 290, 56, 14, '#0284C7', '#7DD3FC', 2.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 17px "Outfit", sans-serif';
    ctx.fillText(this.copiedToastTimer > 0 ? 'COPIED INVITE LINK!' : 'COPY INVITE LINK', 485, 323);

    drawRoundedRect(ctx, 340, 368, 290, 56, 14, '#059669', '#6EE7B7', 2.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('HOST ONLINE SHIFT (P1 LEFT)', 485, 396);

    drawRoundedRect(ctx, 340, 441, 290, 56, 14, '#BE185D', '#FDA4AF', 2.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('JOIN CODE (P2 RIGHT)', 485, 469);

    const steerOn = this.services.input.allowP2LeftStickSteer;
    drawRoundedRect(ctx, 340, 514, 290, 52, 14, steerOn ? '#B45309' : '#334155', '#FBBF24', 2);
    ctx.fillStyle = '#FEF08A';
    ctx.font = '800 14px "Outfit", sans-serif';
    ctx.fillText(`P2 L-STICK ASSIST: ${steerOn ? 'ON' : 'OFF (DEFAULT)'}`, 485, 540);

    // Right Column: Mode C QR Phone-as-Controller
    ctx.fillStyle = '#FDE047';
    ctx.font = '900 22px "Outfit", sans-serif';
    ctx.fillText('MODE C: PHONES AS SPLIT CONTROLLERS (SCAN QR)', 1012, 298);
    drawQrCanvas(ctx, this.net.getInviteUrl('p1'), 770, 325, 185);
    drawQrCanvas(ctx, this.net.getInviteUrl('p2'), 1070, 325, 185);

    drawRoundedRect(ctx, 770, 522, 185, 40, 10, '#0E7490', '#22D3EE', 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 14px "Outfit", sans-serif';
    ctx.fillText('P1 LEFT PAD →', 862, 542);

    drawRoundedRect(ctx, 1070, 522, 185, 40, 10, '#9D174D', '#FB7185', 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('P2 RIGHT PAD →', 1162, 542);

    drawRoundedRect(ctx, 770, 580, 485, 56, 14, '#D97706', '#FEF08A', 2.5);
    ctx.fillStyle = '#0F172A';
    ctx.font = '900 18px "Outfit", sans-serif';
    ctx.fillText('START TV HOST KITCHEN (BOTH PHONES) →', 1012, 608);

    drawRoundedRect(ctx, 810, 815, 300, 62, 16, '#334155', '#94A3B8', 2.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 18px "Outfit", sans-serif';
    ctx.fillText('← BACK TO MAP', 960, 846);
    ctx.restore();
  }

  private renderQrController(ctx: CanvasRenderingContext2D): void {
    const isP1 = this.net.role === 'qr-pad-p1';
    const accent = isP1 ? '#00E5FF' : '#FF2E7E';
    ctx.save();
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    drawRoundedRect(ctx, 810, 70, 300, 54, 14, '#1E293B', '#64748B', 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '800 16px "Outfit", sans-serif';
    ctx.fillText('← EXIT PAD MODE', 960, 97);

    drawOutlinedText(
      ctx,
      `ROOM ${this.net.roomCode}  ·  ${isP1 ? 'PLAYER 1 LEFT HAND CONTROLLER' : 'PLAYER 2 RIGHT HAND CONTROLLER'}`,
      LOGICAL_WIDTH * 0.5,
      165,
      { font: '900 30px "Outfit", sans-serif', fill: accent }
    );

    // 4 Quick Emote Buttons above main touch zone
    for (let i = 0; i < RAT_EMOTES.length; i++) {
      const em = RAT_EMOTES[i];
      const bx = 420 + i * 275;
      drawRoundedRect(ctx, bx, 210, 240, 74, 16, '#1E293B', em.color, 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 20px "Outfit", sans-serif';
      ctx.fillText(em.label, bx + 120, 247);
    }

    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Use Floating Thumb Joystick + GRAB / ACT / CHEER below — 12-Byte UDP @ 60Hz', LOGICAL_WIDTH * 0.5, 330);
    ctx.restore();
  }

  private renderUpgradeDraft(ctx: CanvasRenderingContext2D): void {
    const ease = 1 - Math.pow(1 - this.overlayAnim, 3);
    ctx.save();
    ctx.fillStyle = `rgba(14, 8, 6, ${0.86 * ease})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawOutlinedText(ctx, `SHIFT ${this.runShift - 1} CLEARED! PICK A KITCHEN UPGRADE`, LOGICAL_WIDTH * 0.5, 175, {
      font: '900 44px "Outfit", sans-serif',
      fill: '#FEF08A',
    });
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Total Bank: $${this.runScoreCumulative}   ·   Up Next: ${this.runMode === 'daily' ? 'Daily' : 'Endless'} Shift ${this.runShift}   ·   Click or Press [A/D + Space]`,
      LOGICAL_WIDTH * 0.5,
      235
    );

    const cardW = 360;
    const cardH = 430;
    const gap = 36;
    const totalW = this.draftChoices.length * cardW + Math.max(0, this.draftChoices.length - 1) * gap;
    const startX = (LOGICAL_WIDTH - totalW) * 0.5;
    const cardY = 350;

    this.draftChoices.forEach((u, idx) => {
      const cx = startX + idx * (cardW + gap);
      const selected = idx === this.selectedDraftIdx;
      const curStacks = this.runUpgrades[u.id] ?? 0;

      drawRoundedRect(ctx, cx + 8, cardY + 12, cardW, cardH, 24, 'rgba(0,0,0,0.45)');
      drawRoundedRect(
        ctx,
        cx,
        cardY,
        cardW,
        cardH,
        24,
        selected ? '#261813' : '#1B110E',
        selected ? '#FFFFFF' : u.color,
        selected ? 4.5 : 2.5
      );

      drawRoundedRect(ctx, cx + cardW * 0.5 - 78, cardY + 34, 156, 36, 10, u.color);
      ctx.fillStyle = '#0F172A';
      ctx.font = '900 15px "Outfit", sans-serif';
      ctx.fillText(`${u.badge} · LV ${curStacks + 1}/${u.maxStacks}`, cx + cardW * 0.5, cardY + 52);

      drawOutlinedText(ctx, u.title.toUpperCase(), cx + cardW * 0.5, cardY + 135, {
        font: '900 28px "Outfit", sans-serif',
        fill: '#FFFFFF',
      });

      this.drawWrappedText(
        ctx,
        u.desc,
        cx + cardW * 0.5,
        cardY + 238,
        cardW - 56,
        30,
        '700 20px "Plus Jakarta Sans", sans-serif',
        '#E2E8F0'
      );

      drawRoundedRect(ctx, cx + 44, cardY + 346, cardW - 88, 52, 14, u.color);
      ctx.fillStyle = '#0F172A';
      ctx.font = '900 18px "Outfit", sans-serif';
      ctx.fillText('EQUIP UPGRADE →', cx + cardW * 0.5, cardY + 373);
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
