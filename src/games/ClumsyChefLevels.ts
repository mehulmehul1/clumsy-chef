// ============================================================================
// CLUMSY CHEF — 30-LEVEL BISTRO CAREER DATA, RECIPE GENERATOR & SAVE STORAGE
// ============================================================================

export type DrinkFlavor = 'cola' | 'orange' | 'berry';
export type SauceKind = 'ketchup' | 'mayo' | 'mustard';
export type ChefHatId = 'classic' | 'spicy-bandana' | 'michelin-beret' | 'gold-crown' | 'bandit-cap';
export type ChefUpgradeId =
  | 'turbo-burners'
  | 'wide-platter'
  | 'express-belt'
  | 'copper-fever'
  | 'rat-bait-bell'
  | 'non-stick'
  | 'twin-fryer';

export interface ChefHatMeta {
  id: ChefHatId;
  name: string;
  unlockHint: string;
  bandColor: string;
  accentColor: string;
}

export const CHEF_HATS: readonly ChefHatMeta[] = [
  {
    id: 'classic',
    name: 'Classic Toque',
    unlockHint: 'Unlocked by default',
    bandColor: '#E11D48',
    accentColor: '#FFFFFF',
  },
  {
    id: 'spicy-bandana',
    name: 'Spicy Bandana',
    unlockHint: 'Serve 3+ dishes or earn 3 Stars',
    bandColor: '#EA580C',
    accentColor: '#FDE047',
  },
  {
    id: 'michelin-beret',
    name: 'Bistro Beret',
    unlockHint: 'Reach 6 Stars or Endless Shift 2',
    bandColor: '#1E3A8A',
    accentColor: '#38BDF8',
  },
  {
    id: 'bandit-cap',
    name: 'Rat Buster Cap',
    unlockHint: 'Earn 9 Stars or survive Endless Shift 3',
    bandColor: '#78350F',
    accentColor: '#F59E0B',
  },
  {
    id: 'gold-crown',
    name: 'Master Crown',
    unlockHint: 'Earn 15 Stars or Endless Shift 4',
    bandColor: '#D97706',
    accentColor: '#FACC15',
  },
];

export interface ChefUpgradeDef {
  id: ChefUpgradeId;
  title: string;
  desc: string;
  badge: string;
  color: string;
  maxStacks: number;
}

export const CHEF_UPGRADES: readonly ChefUpgradeDef[] = [
  {
    id: 'turbo-burners',
    title: 'Turbo Burners',
    desc: '+22% grill cook speed & gentler grease fires',
    badge: 'GRILL+',
    color: '#F97316',
    maxStacks: 3,
  },
  {
    id: 'wide-platter',
    title: 'Wide Platter',
    desc: '+28px plate stack magnetism & generous aim',
    badge: 'STACK+',
    color: '#06B6D4',
    maxStacks: 3,
  },
  {
    id: 'express-belt',
    title: 'Express Conveyor',
    desc: '+35% belt serve speed & drop-zone pull',
    badge: 'BELT+',
    color: '#10B981',
    maxStacks: 2,
  },
  {
    id: 'copper-fever',
    title: 'Copper Fever',
    desc: '+1 bonus streak charge on handoffs & serves',
    badge: 'FEVER+',
    color: '#F59E0B',
    maxStacks: 2,
  },
  {
    id: 'rat-bait-bell',
    title: 'Rat-Scare Bell',
    desc: 'Ringing the Bell panics & chases off the Bandit Rat',
    badge: 'ANTI-RAT',
    color: '#EC4899',
    maxStacks: 2,
  },
  {
    id: 'non-stick',
    title: 'Non-Stick Wax',
    desc: 'Halves slippery olive oil puddles & duration',
    badge: 'GRIP+',
    color: '#8B5CF6',
    maxStacks: 2,
  },
  {
    id: 'twin-fryer',
    title: 'Twin Fryer Coil',
    desc: '+35% crispy fry speed across all shifts',
    badge: 'FRY+',
    color: '#EAB308',
    maxStacks: 2,
  },
];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailySeedKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailySeedInt(dateKey = getDailySeedKey()): number {
  const digits = dateKey.replaceAll('-', '');
  const base = Number(digits) || 20261127;
  return Math.imul(base, 2654435761) >>> 0;
}

export function rollUpgradeChoices(
  currentStacks: Partial<Record<ChefUpgradeId, number>>,
  rng: () => number = Math.random
): ChefUpgradeDef[] {
  const pool = CHEF_UPGRADES.filter((u) => (currentStacks[u.id] ?? 0) < u.maxStacks);
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, 3);
}

export function buildEndlessWaveConfig(shiftNum: number, mode: 'endless' | 'daily'): LevelConfig {
  const s = Math.max(1, Math.floor(shiftNum));
  const durationSec = Math.max(75, Math.min(115, 90 + (s % 2 === 0 ? 10 : 0)));
  const passQuota = Math.round((420 + (s - 1) * 190) / 20) * 20;
  const tag = mode === 'daily' ? `DAILY SHIFT ${s}` : `ENDLESS SHIFT ${s}`;
  return {
    level: Math.min(30, 20 + s),
    chapter: 6,
    title: tag,
    subtitle:
      mode === 'daily'
        ? `Global Daily Seed (${getDailySeedKey()}) · Quota $${passQuota}`
        : `Survive & earn $${passQuota} rent to draft an upgrade!`,
    kind: 'rush',
    orderGoal: 5 + s,
    durationSec,
    starThresholds: [passQuota, Math.round(passQuota * 1.45), Math.round(passQuota * 1.95)],
    bins: ['bun', 'patty-raw', 'cheese', 'lettuce-shredded', 'tomato-whole', 'fries-raw'],
    sauces: ['ketchup', 'mayo', 'mustard'],
    drinks: ['cola', 'orange', 'berry'],
    chopBoardUnlocked: true,
    fryerUnlocked: true,
    drinkMachineUnlocked: true,
    plateCount: s >= 2 ? 3 : 2,
    maxActiveTickets: s >= 3 ? 3 : 2,
    maxBurgersPerOrder: s >= 4 ? 3 : 2,
    minBurgersPerOrder: 1,
    allowDoublePatty: s >= 2,
    allowFries: true,
    allowDrinks: true,
    vipChance: Math.min(0.45, 0.14 + s * 0.05),
    spawnCadenceSec: Math.max(4.6, 8.2 - s * 0.45),
    canBurn: true,
    burnSeconds: Math.max(6.2, 10.5 - s * 0.55),
    ticketsExpire: true,
    enableRat: s >= 2,
    enableOil: s >= 2,
    enableFire: s >= 3,
    enableSlap: true,
  };
}

export type ChefBinKind =
  | 'bun'
  | 'patty-raw'
  | 'tomato-whole'
  | 'cheese'
  | 'lettuce-shredded'
  | 'fries-raw';

export type StackLayer =
  | 'bottom-bun'
  | 'patty-cooked'
  | 'patty-burnt'
  | 'cheese'
  | 'tomato-sliced'
  | 'lettuce-shredded'
  | 'sauce-ketchup'
  | 'sauce-mayo'
  | 'sauce-mustard'
  | 'top-bun';

export interface DrinkFlavorMeta {
  flavor: DrinkFlavor;
  label: string;
  shortLabel: string;
  cupColor: string;
  liquidColor: string;
  strokeColor: string;
  badgeBg: string;
  badgeBorder: string;
  badgeFg: string;
  strawColor: string;
  unlockLevel: number;
}

export const DRINK_FLAVOR_META: Record<DrinkFlavor, DrinkFlavorMeta> = {
  cola: {
    flavor: 'cola',
    label: 'COLA',
    shortLabel: 'COLA',
    cupColor: '#DC2626',
    liquidColor: '#7F1D1D',
    strokeColor: '#450A0A',
    badgeBg: '#B91C1C',
    badgeBorder: '#450A0A',
    badgeFg: '#FFFFFF',
    strawColor: '#FEF2F2',
    unlockLevel: 11,
  },
  orange: {
    flavor: 'orange',
    label: 'ORANGE',
    shortLabel: 'ORNG',
    cupColor: '#F97316',
    liquidColor: '#EA580C',
    strokeColor: '#7C2D12',
    badgeBg: '#EA580C',
    badgeBorder: '#7C2D12',
    badgeFg: '#FFFFFF',
    strawColor: '#FEF08A',
    unlockLevel: 13,
  },
  berry: {
    flavor: 'berry',
    label: 'BERRY',
    shortLabel: 'BERY',
    cupColor: '#EC4899',
    liquidColor: '#BE185D',
    strokeColor: '#831843',
    badgeBg: '#DB2777',
    badgeBorder: '#831843',
    badgeFg: '#FFFFFF',
    strawColor: '#FDE047',
    unlockLevel: 14,
  },
};

export interface ChapterMeta {
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  name: string;
  subtitle: string;
  accent: string;
  startLevel: number;
  endLevel: number;
}

export const CHEF_CHAPTERS: readonly ChapterMeta[] = [
  {
    chapter: 1,
    name: 'First Flame',
    subtitle: 'Cozy burger basics · no rush, no burning',
    accent: '#10B981',
    startLevel: 1,
    endLevel: 5,
  },
  {
    chapter: 2,
    name: 'Sauce & Sizzle',
    subtitle: 'Squeezable spreads & gentle grill warmth',
    accent: '#F59E0B',
    startLevel: 6,
    endLevel: 10,
  },
  {
    chapter: 3,
    name: 'Cool Refreshments',
    subtitle: 'Retro 3-flavor soda fountain & 2nd plate',
    accent: '#0EA5E9',
    startLevel: 11,
    endLevel: 15,
  },
  {
    chapter: 4,
    name: 'Golden Crunch',
    subtitle: 'Deep fryer fries & full 3-item meal combos',
    accent: '#EAB308',
    startLevel: 16,
    endLevel: 20,
  },
  {
    chapter: 5,
    name: 'Double Trouble',
    subtitle: '3 plates & multi-burger couple combos',
    accent: '#F97316',
    startLevel: 21,
    endLevel: 25,
  },
  {
    chapter: 6,
    name: 'Michelin Masters',
    subtitle: 'Triple burgers, VIP critics & grand gala',
    accent: '#EC4899',
    startLevel: 26,
    endLevel: 30,
  },
];

export type LevelObjectiveKind = 'goal' | 'rush';

export interface LevelConfig {
  level: number; // 1..30
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  subtitle: string;
  kind: LevelObjectiveKind;
  orderGoal: number; // Used on 'goal' levels
  durationSec: number; // Used on 'rush' levels
  starThresholds: [number, number, number]; // Score targets for 1, 2, 3 stars on rush (or 2/3 bonus on goal)
  unlockBadge?: string; // Short highlight shown on Career Map & Intro
  unlockTip?: string; // 1-line friendly tip shown on Level Intro
  spotlightFeature?:
    | 'burger'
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
    | 'rat'
    | 'multi2'
    | 'oil'
    | 'fire'
    | 'multi3'
    | 'gala';

  // Station & ingredient gating
  bins: readonly ChefBinKind[];
  sauces: readonly SauceKind[];
  drinks: readonly DrinkFlavor[];
  chopBoardUnlocked: boolean;
  fryerUnlocked: boolean;
  drinkMachineUnlocked: boolean;
  plateCount: 1 | 2 | 3;

  // Order complexity
  maxActiveTickets: 1 | 2 | 3;
  maxBurgersPerOrder: 1 | 2 | 3;
  minBurgersPerOrder: 1 | 2;
  allowDoublePatty: boolean;
  allowFries: boolean;
  allowDrinks: boolean;
  vipChance: number; // 0..0.45
  spawnCadenceSec: number;

  // Gentle difficulty ramping
  canBurn: boolean;
  burnSeconds: number;
  ticketsExpire: boolean;
  enableRat: boolean;
  enableOil: boolean;
  enableFire: boolean;
  enableSlap: boolean;
}

// Helper to build cumulative configs cleanly with zero typos
function makeLevel(
  level: number,
  chapter: 1 | 2 | 3 | 4 | 5 | 6,
  title: string,
  subtitle: string,
  opts: Partial<LevelConfig> & Pick<LevelConfig, 'kind'>
): LevelConfig {
  const bins: ChefBinKind[] = ['bun', 'patty-raw'];
  if (level >= 2) bins.push('cheese');
  if (level >= 3) bins.push('lettuce-shredded');
  if (level >= 4) bins.push('tomato-whole');
  if (level >= 16) bins.push('fries-raw');

  const sauces: SauceKind[] = [];
  if (level >= 6) sauces.push('ketchup');
  if (level >= 7) sauces.push('mayo');
  if (level >= 8) sauces.push('mustard');

  const drinks: DrinkFlavor[] = [];
  if (level >= 11) drinks.push('cola');
  if (level >= 13) drinks.push('orange');
  if (level >= 14) drinks.push('berry');

  const plateCount: 1 | 2 | 3 = level >= 21 ? 3 : level >= 12 ? 2 : 1;
  const maxActiveTickets: 1 | 2 | 3 = level >= 24 ? 3 : level >= 2 ? 2 : 1;

  return {
    level,
    chapter,
    title,
    subtitle,
    kind: opts.kind,
    orderGoal: opts.orderGoal ?? 5,
    durationSec: opts.durationSec ?? 165,
    starThresholds: opts.starThresholds ?? [650, 1250, 1900],
    unlockBadge: opts.unlockBadge,
    unlockTip: opts.unlockTip,
    spotlightFeature: opts.spotlightFeature,
    bins: opts.bins ?? bins,
    sauces: opts.sauces ?? sauces,
    drinks: opts.drinks ?? drinks,
    chopBoardUnlocked: opts.chopBoardUnlocked ?? level >= 4,
    fryerUnlocked: opts.fryerUnlocked ?? level >= 16,
    drinkMachineUnlocked: opts.drinkMachineUnlocked ?? level >= 11,
    plateCount: opts.plateCount ?? plateCount,
    maxActiveTickets: opts.maxActiveTickets ?? maxActiveTickets,
    maxBurgersPerOrder: opts.maxBurgersPerOrder ?? (level >= 26 ? 3 : level >= 21 ? 2 : 1),
    minBurgersPerOrder: opts.minBurgersPerOrder ?? 1,
    allowDoublePatty: opts.allowDoublePatty ?? level >= 10,
    allowFries: opts.allowFries ?? level >= 16,
    allowDrinks: opts.allowDrinks ?? level >= 11,
    vipChance: opts.vipChance ?? (level >= 27 ? 0.35 : level >= 10 ? 0.16 : 0),
    spawnCadenceSec: opts.spawnCadenceSec ?? (opts.kind === 'goal' ? 9 : Math.max(10, 17 - chapter)),
    canBurn: opts.canBurn ?? level >= 9,
    burnSeconds: opts.burnSeconds ?? (level >= 25 ? 12.5 : level >= 15 ? 14.5 : 17.5),
    ticketsExpire: opts.ticketsExpire ?? (opts.kind === 'rush' && level >= 9),
    enableRat: opts.enableRat ?? level >= 19,
    enableOil: opts.enableOil ?? level >= 23,
    enableFire: opts.enableFire ?? level >= 25,
    enableSlap: opts.enableSlap ?? (opts.kind === 'rush' && level >= 15),
  };
}

export const CHEF_LEVELS: readonly LevelConfig[] = [
  // ================= CHAPTER 1: FIRST FLAME (Levels 1-5) =================
  makeLevel(1, 1, 'Plain Burger Basics', 'Grill a juicy patty, stack buns & ring the bell!', {
    kind: 'goal',
    orderGoal: 4,
    maxActiveTickets: 1,
    starThresholds: [500, 950, 1250],
    unlockBadge: 'NEW: Grill, Buns & Patties',
    unlockTip: 'P1 grabs Buns & Patties onto the Grill. P2 stacks the Plate & serves on the Belt or Bell!',
    spotlightFeature: 'burger',
  }),
  makeLevel(2, 1, 'Melted Cheese', 'Golden cheddar joins the kitchen!', {
    kind: 'goal',
    orderGoal: 5,
    starThresholds: [700, 1250, 1650],
    unlockBadge: 'NEW: Cheese Bin',
    unlockTip: 'Drop a Cheese slice right onto any plate — no cooking or chopping needed!',
    spotlightFeature: 'cheese',
  }),
  makeLevel(3, 1, 'Crisp Garden Lettuce', 'Fresh shredded lettuce ready to stack!', {
    kind: 'goal',
    orderGoal: 5,
    starThresholds: [750, 1300, 1750],
    unlockBadge: 'NEW: Crisp Lettuce',
    unlockTip: 'Lettuce comes pre-shredded! Pass it through the center tray for +$50 Teamwork bonuses.',
    spotlightFeature: 'lettuce',
  }),
  makeLevel(4, 1, 'Fresh Tomato Chop', 'Slice juicy tomatoes in 1 snappy chop!', {
    kind: 'goal',
    orderGoal: 6,
    starThresholds: [900, 1600, 2100],
    unlockBadge: 'NEW: Tomato & Chop Board',
    unlockTip: 'Drop a whole Tomato on the Bamboo Chop Board and tap LB/RB once to slice it!',
    spotlightFeature: 'tomato',
  }),
  makeLevel(5, 1, 'Grand Opening Rush', 'Your first lively timed dinner shift — still cozy & burn-free!', {
    kind: 'rush',
    durationSec: 150,
    starThresholds: [750, 1450, 2200],
    canBurn: false,
    ticketsExpire: false,
    unlockBadge: 'CHAPTER 1 FINALE · 2:30 Rush',
    unlockTip: 'Beat the clock with all 4 classic burger toppings! Patties still never burn in Chapter 1.',
  }),

  // ================= CHAPTER 2: SAUCE & SIZZLE (Levels 6-10) =================
  makeLevel(6, 2, 'Ketchup Squeeze', 'Time to add glossy tomato ketchup!', {
    kind: 'goal',
    orderGoal: 5,
    starThresholds: [850, 1450, 1950],
    unlockBadge: 'NEW: Ketchup Bottle',
    unlockTip: 'Grab the Ketchup bottle from Spreads Bar, then press LB/RB or release over a Plate to squirt!',
    spotlightFeature: 'ketchup',
  }),
  makeLevel(7, 2, 'Creamy Mayo', 'Velvety bistro mayo unlocks on the caddy!', {
    kind: 'goal',
    orderGoal: 6,
    starThresholds: [1000, 1750, 2300],
    unlockBadge: 'NEW: Mayo Bottle',
    unlockTip: 'Both Ketchup and Mayo are open! Bottles glide cleanly back to their caddy when released.',
    spotlightFeature: 'mayo',
  }),
  makeLevel(8, 2, 'Tangy Mustard', 'Complete the classic trio of burger spreads!', {
    kind: 'goal',
    orderGoal: 6,
    starThresholds: [1050, 1850, 2450],
    unlockBadge: 'NEW: Mustard Bottle',
    unlockTip: 'All 3 spreads are live! You can even squirt spreads onto an already-capped burger.',
    spotlightFeature: 'mustard',
  }),
  makeLevel(9, 2, 'Saucy Lunch Rush', 'Watch the sizzle — patties now cook hot!', {
    kind: 'rush',
    durationSec: 165,
    starThresholds: [950, 1750, 2600],
    unlockBadge: 'NEW: Hot Grill Timing',
    unlockTip: 'Take cooked patties off the grill before the red ring fills, or tap LB/RB to flip & cool them!',
  }),
  makeLevel(10, 2, 'Double Stack Special', 'Double-patty towers & golden VIP Critics arrive!', {
    kind: 'rush',
    durationSec: 180,
    starThresholds: [1150, 2100, 3100],
    vipChance: 0.25,
    unlockBadge: 'CHAPTER 2 FINALE · Double Burgers & VIPs',
    unlockTip: 'Stack 2 cooked patties for Double Burgers! Golden VIP tickets pay 2x tips!',
    spotlightFeature: 'double',
  }),

  // ================= CHAPTER 3: COOL REFRESHMENTS (Levels 11-15) =================
  makeLevel(11, 3, 'Ice-Cold Cola', 'The retro soda fountain opens with fizzy Cola!', {
    kind: 'goal',
    orderGoal: 5,
    starThresholds: [950, 1650, 2250],
    unlockBadge: 'NEW: Cold Drink Fountain (Cola)',
    unlockTip: 'Move P2 over the Cola fountain and tap RT or RB to pour! Send the cup down the Serve Belt.',
    spotlightFeature: 'cola',
  }),
  makeLevel(12, 3, 'Burgers & Fizzy Cola', 'A 2nd ceramic plate opens for smoother teamwork!', {
    kind: 'goal',
    orderGoal: 6,
    starThresholds: [1200, 2050, 2750],
    unlockBadge: 'NEW: 2nd Assembly Plate',
    unlockTip: 'Build two orders in parallel while P2 pours icy Cola cups to complete each combo!',
  }),
  makeLevel(13, 3, 'Citrus Twist: Orange Soda', 'A sunny Orange Soda tap joins the fountain!', {
    kind: 'goal',
    orderGoal: 6,
    starThresholds: [1250, 2150, 2850],
    unlockBadge: 'NEW: Orange Soda Tap',
    unlockTip: 'Check the order tab for COLA or ORANGE — hover over the matching nozzle and tap RT/RB!',
    spotlightFeature: 'orange',
  }),
  makeLevel(14, 3, 'Berry Lemonade Splash', 'Unlock the 3rd & final fountain flavor!', {
    kind: 'goal',
    orderGoal: 7,
    starThresholds: [1500, 2500, 3300],
    unlockBadge: 'NEW: Berry Lemonade Tap',
    unlockTip: 'All 3 cold drink taps (COLA, ORANGE, BERRY) are live! Match the nozzle color to the ticket.',
    spotlightFeature: 'berry',
  }),
  makeLevel(15, 3, 'Summer Soda Rush', 'Burgers, spreads & 3 icy flavors under the clock!', {
    kind: 'rush',
    durationSec: 180,
    starThresholds: [1300, 2350, 3400],
    unlockBadge: 'CHAPTER 3 FINALE · 3-Flavor Rush',
    unlockTip: 'High-Five in the golden ring whenever it appears to freeze timers for 10 seconds +$150!',
  }),

  // ================= CHAPTER 4: GOLDEN CRUNCH (Levels 16-20) =================
  makeLevel(16, 4, 'Fryer First Batch', 'Golden deep-fried potatoes hit the menu!', {
    kind: 'goal',
    orderGoal: 5,
    starThresholds: [1150, 1950, 2600],
    unlockBadge: 'NEW: Deep Fryer & Fries',
    unlockTip: 'Grab raw Fries (bottom-left bin), drop into the Deep Fryer for 4 seconds, then serve on the Belt!',
    spotlightFeature: 'fries',
  }),
  makeLevel(17, 4, 'Classic Burger & Fries', 'Crispy fries paired with your favorite burgers!', {
    kind: 'goal',
    orderGoal: 6,
    starThresholds: [1450, 2400, 3200],
    unlockBadge: 'Cozy Combo Groove',
    unlockTip: 'Fries never burn in the fryer — drop a batch early so crispy fries are always ready!',
  }),
  makeLevel(18, 4, 'Full Meal Deal', 'First 3-item combos: Burger + Fries + Cold Drink!', {
    kind: 'rush',
    durationSec: 180,
    starThresholds: [1500, 2600, 3750],
    unlockBadge: 'NEW: Full 3-Item Combos',
    unlockTip: 'Serve items in any order — each piece checks off ✓ DONE on the tab until the full combo clears!',
    spotlightFeature: 'combo',
  }),
  makeLevel(19, 4, 'Cheeky Kitchen Rat', 'A tiny pastry thief scurries across the counter!', {
    kind: 'rush',
    durationSec: 180,
    starThresholds: [1550, 2700, 3900],
    unlockBadge: 'NEW: Cheeky Kitchen Rat',
    unlockTip: 'Spot the sneaky rat? Bonk it fast or tap LB/RB nearby to send it flying for +$75 bonus!',
    spotlightFeature: 'rat',
  }),
  makeLevel(20, 4, 'Drive-Thru Frenzy', 'Chapter 4 Finale — full combos flying out nonstop!', {
    kind: 'rush',
    durationSec: 195,
    starThresholds: [1750, 3050, 4350],
    vipChance: 0.24,
    unlockBadge: 'CHAPTER 4 FINALE · Combo Mastery',
    unlockTip: 'Keep the fryer bubbling and drinks pouring while P1 grills patties!',
  }),

  // ================= CHAPTER 5: DOUBLE TROUBLE (Levels 21-25) =================
  makeLevel(21, 5, "Couple's Two-Burger Box", 'Two burgers in one order + 3rd Plate unlocked!', {
    kind: 'goal',
    orderGoal: 5,
    minBurgersPerOrder: 2,
    maxBurgersPerOrder: 2,
    starThresholds: [1550, 2600, 3450],
    unlockBadge: 'NEW: 2-Burger Orders & 3rd Plate',
    unlockTip: 'Use all 3 plates! Build Burger 1 & Burger 2 side-by-side and send each down the belt.',
    spotlightFeature: 'multi2',
  }),
  makeLevel(22, 5, 'Twin Burgers & Drinks', 'Two hearty burgers plus icy soda refreshes!', {
    kind: 'goal',
    orderGoal: 6,
    minBurgersPerOrder: 2,
    maxBurgersPerOrder: 2,
    starThresholds: [1850, 3100, 4100],
    unlockBadge: 'Multi-Burger Flow',
    unlockTip: 'One player preps patties & spreads while the other caps plates and pours the right drink!',
  }),
  makeLevel(23, 5, 'Double Date Feast', 'Two burgers, fries & drinks — watch for olive oil!', {
    kind: 'rush',
    durationSec: 195,
    maxBurgersPerOrder: 2,
    starThresholds: [1850, 3200, 4600],
    unlockBadge: 'NEW: Slippery Olive Oil Spills',
    unlockTip: 'Olive oil puddles make sliding food glide far — a High-Five instantly wipes the oil clean!',
    spotlightFeature: 'oil',
  }),
  makeLevel(24, 5, '3-Tab Dinner Peak', 'Up to 3 active order tabs hang on the rail at once!', {
    kind: 'rush',
    durationSec: 195,
    maxActiveTickets: 3,
    maxBurgersPerOrder: 2,
    starThresholds: [2000, 3450, 4950],
    unlockBadge: 'NEW: 3 Active Order Tabs',
    unlockTip: 'Prioritize tickets with shorter patience bars or golden VIP headers first!',
  }),
  makeLevel(25, 5, 'Party Platter Chaos', 'Chapter 5 Finale — keep the Fire Foam handy!', {
    kind: 'rush',
    durationSec: 210,
    maxActiveTickets: 3,
    maxBurgersPerOrder: 2,
    vipChance: 0.28,
    unlockBadge: 'CHAPTER 5 FINALE · Grease Fires Active',
    unlockTip: 'If a patty burns and sparks a fire, grab the red Fire Foam on the right and spray +$100!',
    spotlightFeature: 'fire',
  }),

  // ================= CHAPTER 6: MICHELIN MASTERS (Levels 26-30) =================
  makeLevel(26, 6, 'Triple Burger Challenge', 'Three unique burgers in one giant party box!', {
    kind: 'goal',
    orderGoal: 5,
    minBurgersPerOrder: 2,
    maxBurgersPerOrder: 3,
    maxActiveTickets: 2,
    starThresholds: [2100, 3500, 4600],
    unlockBadge: 'NEW: Triple-Burger Orders!',
    unlockTip: 'Relaxed pace! Use all 3 plates at once to assemble towering 3-burger orders together.',
    spotlightFeature: 'multi3',
  }),
  makeLevel(27, 6, "Critic's Tasting Menu", 'Golden Michelin critics order your finest combos!', {
    kind: 'rush',
    durationSec: 210,
    maxActiveTickets: 3,
    maxBurgersPerOrder: 3,
    vipChance: 0.42,
    starThresholds: [2300, 3900, 5600],
    unlockBadge: 'VIP Critic Spotlight',
    unlockTip: 'VIP Critics pay 2x tips! Stack Teamwork Passes and High-Fives to shatter 3-star goals.',
  }),
  makeLevel(28, 6, 'Saturday Night Sizzle', 'The full bistro orchestra in peak harmony!', {
    kind: 'rush',
    durationSec: 210,
    maxActiveTickets: 3,
    maxBurgersPerOrder: 3,
    vipChance: 0.32,
    starThresholds: [2400, 4100, 5900],
    unlockBadge: 'Peak Bistro Rhythm',
    unlockTip: 'Every topping, spread, drink flavor, fryer & multi-burger combo is on the menu tonight!',
  }),
  makeLevel(29, 6, "Chef's Gauntlet", 'One step before the Grand Michelin Gala!', {
    kind: 'rush',
    durationSec: 225,
    maxActiveTickets: 3,
    maxBurgersPerOrder: 3,
    vipChance: 0.35,
    starThresholds: [2650, 4500, 6500],
    unlockBadge: 'Penultimate Challenge',
    unlockTip: 'Stay calm, communicate, and hit every High-Five ring for 10 seconds of peaceful Zen!',
  }),
  makeLevel(30, 6, 'Three-Star Michelin Gala', 'The Grand Finale of your 30-level co-op journey!', {
    kind: 'rush',
    durationSec: 240,
    maxActiveTickets: 3,
    maxBurgersPerOrder: 3,
    vipChance: 0.45,
    starThresholds: [3000, 5200, 7500],
    unlockBadge: 'GRAND FINALE · Level 30',
    unlockTip: 'Give it everything you two have learned — earn your permanent Master Chef Crown!',
    spotlightFeature: 'gala',
  }),
];

export function getLevelConfig(level: number): LevelConfig {
  const idx = Math.max(0, Math.min(CHEF_LEVELS.length - 1, Math.floor(level) - 1));
  return CHEF_LEVELS[idx];
}

export function getBinUnlockLevel(kind: ChefBinKind): number {
  switch (kind) {
    case 'bun':
    case 'patty-raw':
      return 1;
    case 'cheese':
      return 2;
    case 'lettuce-shredded':
      return 3;
    case 'tomato-whole':
      return 4;
    case 'fries-raw':
      return 16;
  }
}

export function getSauceUnlockLevel(kind: SauceKind): number {
  switch (kind) {
    case 'ketchup':
      return 6;
    case 'mayo':
      return 7;
    case 'mustard':
      return 8;
  }
}

// ============================================================================
// LEVEL-AWARE PROCEDURAL ORDER GENERATOR
// ============================================================================

export interface GeneratedBurgerEntry {
  kind: 'burger';
  label: string;
  fillings: StackLayer[];
}

export interface GeneratedFriesEntry {
  kind: 'fries';
}

export interface GeneratedDrinkEntry {
  kind: 'drink';
  flavor: DrinkFlavor;
}

export type GeneratedOrderEntry =
  | GeneratedBurgerEntry
  | GeneratedFriesEntry
  | GeneratedDrinkEntry;

export interface GeneratedOrder {
  name: string;
  entries: GeneratedOrderEntry[];
  reward: number;
  baseTime: number;
}

function pick<T>(arr: readonly T[], rng: () => number = Math.random): T {
  return arr[Math.floor(rng() * arr.length)];
}

function buildBurgerForLevel(
  config: LevelConfig,
  mustInclude?: StackLayer,
  preferDouble = false,
  rng: () => number = Math.random
): GeneratedBurgerEntry {
  const fillings: StackLayer[] = ['patty-cooked'];

  const hasCheese = config.bins.includes('cheese');
  const hasLettuce = config.bins.includes('lettuce-shredded');
  const hasTomato = config.bins.includes('tomato-whole');

  const doublePatty =
    (preferDouble || (config.allowDoublePatty && rng() < 0.24)) &&
    config.allowDoublePatty;
  if (doublePatty) {
    fillings.push('patty-cooked');
  }

  // Available extra veggies/cheese
  const extras: StackLayer[] = [];
  if (hasCheese) extras.push('cheese');
  if (hasLettuce) extras.push('lettuce-shredded');
  if (hasTomato) extras.push('tomato-sliced');

  // Available unlocked spreads
  const sauceLayers: StackLayer[] = config.sauces.map((s) =>
    s === 'ketchup' ? 'sauce-ketchup' : s === 'mayo' ? 'sauce-mayo' : 'sauce-mustard'
  );

  // Force spotlight item if requested
  if (mustInclude && mustInclude !== 'patty-cooked' && !fillings.includes(mustInclude)) {
    fillings.push(mustInclude);
  }

  // Pick 0-3 toppings depending on chapter progression
  const maxExtras = config.level === 1 ? 0 : config.level <= 3 ? 1 : config.level <= 8 ? 2 : 3;
  const desiredExtras = Math.min(
    extras.length,
    maxExtras === 0 ? 0 : Math.max(mustInclude ? 1 : 0, Math.floor(rng() * (maxExtras + 1)))
  );

  const shuffledExtras = [...extras].sort(() => rng() - 0.5);
  for (const ex of shuffledExtras) {
    if (fillings.filter((f) => f !== 'patty-cooked' && !f.startsWith('sauce-')).length >= desiredExtras) {
      break;
    }
    if (!fillings.includes(ex)) fillings.push(ex);
  }

  // Add 1 spread frequently once unlocked
  if (
    sauceLayers.length > 0 &&
    !fillings.some((f) => f.startsWith('sauce-')) &&
    rng() < (config.level <= 8 ? 0.8 : 0.65)
  ) {
    fillings.push(pick(sauceLayers, rng));
  }

  // Give the burger a crisp, intuitive label
  let label = 'Classic';
  if (doublePatty) label = 'Double';
  else if (fillings.includes('sauce-mustard')) label = 'Mustard';
  else if (fillings.includes('sauce-mayo') && fillings.includes('lettuce-shredded')) label = 'Bistro';
  else if (fillings.includes('sauce-mayo')) label = 'Mayo';
  else if (fillings.includes('sauce-ketchup') && fillings.includes('cheese')) label = 'Ketchup';
  else if (fillings.includes('tomato-sliced') && fillings.includes('lettuce-shredded')) label = 'Garden';
  else if (fillings.includes('cheese')) label = 'Cheese';
  else if (fillings.includes('lettuce-shredded')) label = 'Crisp';
  else if (fillings.includes('tomato-sliced')) label = 'Tomato';
  else if (fillings.includes('sauce-ketchup')) label = 'Ketchup';

  return { kind: 'burger', label, fillings };
}

export function generateOrderForLevel(
  config: LevelConfig,
  spawnIndex: number,
  isVip: boolean,
  rng: () => number = Math.random
): GeneratedOrder {
  const entries: GeneratedOrderEntry[] = [];

  // Determine how many burgers go into this order
  let burgerCount = 1;
  if (config.maxBurgersPerOrder === 3) {
    // Level 26+ (Triple Burger intro guarantees a 3-burger on spawn 1 and frequently after!)
    if (config.level === 26 && (spawnIndex === 0 || spawnIndex === 2)) {
      burgerCount = 3;
    } else {
      const r = rng();
      burgerCount = r < 0.38 ? 3 : r < 0.78 ? 2 : 1;
    }
  } else if (config.maxBurgersPerOrder === 2) {
    if (config.minBurgersPerOrder === 2 || spawnIndex === 0) {
      burgerCount = 2;
    } else {
      burgerCount = rng() < 0.65 ? 2 : 1;
    }
  }

  // Determine spotlight ingredient to showcase on unlock levels!
  let spotlightLayer: StackLayer | undefined;
  let spotlightDrink: DrinkFlavor | undefined;
  let forceFries = false;
  let forceDrink = false;
  let preferDouble = false;

  if (spawnIndex < 2 || rng() < 0.55) {
    switch (config.spotlightFeature) {
      case 'cheese':
        spotlightLayer = 'cheese';
        break;
      case 'lettuce':
        spotlightLayer = 'lettuce-shredded';
        break;
      case 'tomato':
        spotlightLayer = 'tomato-sliced';
        break;
      case 'ketchup':
        spotlightLayer = 'sauce-ketchup';
        break;
      case 'mayo':
        spotlightLayer = 'sauce-mayo';
        break;
      case 'mustard':
        spotlightLayer = 'sauce-mustard';
        break;
      case 'double':
        preferDouble = true;
        break;
      case 'cola':
        forceDrink = true;
        spotlightDrink = 'cola';
        break;
      case 'orange':
        forceDrink = true;
        spotlightDrink = 'orange';
        break;
      case 'berry':
        forceDrink = true;
        spotlightDrink = 'berry';
        break;
      case 'fries':
        forceFries = true;
        break;
      case 'combo':
        forceFries = true;
        forceDrink = true;
        break;
    }
  }

  // Build burger entries
  for (let b = 0; b < burgerCount; b++) {
    entries.push(
      buildBurgerForLevel(
        config,
        b === 0 ? spotlightLayer : undefined,
        b === 0 && preferDouble,
        rng
      )
    );
  }

  // Keep total entries <= 4 so order tabs always stay super clean & readable!
  const addFries =
    config.allowFries &&
    entries.length < 4 &&
    (forceFries || rng() < (burgerCount >= 2 ? 0.45 : 0.68));
  if (addFries) {
    entries.push({ kind: 'fries' });
  }

  const addDrink =
    config.allowDrinks &&
    config.drinks.length > 0 &&
    entries.length < 4 &&
    (forceDrink || rng() < (burgerCount >= 2 ? 0.52 : 0.72));
  if (addDrink) {
    const flavor = spotlightDrink ?? pick(config.drinks, rng);
    entries.push({ kind: 'drink', flavor });
  }

  // Friendly, appetizing order name
  const hasFries = entries.some((e) => e.kind === 'fries');
  const drinkEntry = entries.find((e): e is GeneratedDrinkEntry => e.kind === 'drink');
  const firstBurger = entries[0] as GeneratedBurgerEntry;

  let name = '';
  if (burgerCount === 3) {
    name = hasFries || drinkEntry ? 'Triple Feast Box' : 'Triple Burger Trio';
  } else if (burgerCount === 2) {
    if (hasFries && drinkEntry) name = 'Grand Party Meal';
    else if (hasFries) name = 'Twin Burger & Fries';
    else if (drinkEntry) name = `Twin & ${DRINK_FLAVOR_META[drinkEntry.flavor].label}`;
    else name = "Couple's Duo";
  } else {
    if (hasFries && drinkEntry) {
      name = `${firstBurger.label} Full Meal`;
    } else if (hasFries) {
      name = `${firstBurger.label} & Fries`;
    } else if (drinkEntry) {
      name = `${firstBurger.label} & ${DRINK_FLAVOR_META[drinkEntry.flavor].label}`;
    } else {
      name = `${firstBurger.label} Burger`;
    }
  }

  // Calculate fair reward & generous patience timer
  let reward = 0;
  let baseTime = 44;
  for (const e of entries) {
    if (e.kind === 'burger') {
      reward += 175 + e.fillings.length * 32;
      baseTime += 22 + e.fillings.length * 3;
    } else if (e.kind === 'fries') {
      reward += 130;
      baseTime += 14;
    } else {
      reward += 110;
      baseTime += 10;
    }
  }
  if (burgerCount >= 2) reward += 65;
  if (burgerCount === 3) reward += 90;
  reward = Math.round(reward / 10) * 10;
  baseTime = Math.min(125, baseTime);

  return {
    name: isVip ? `VIP ${name}` : name,
    entries,
    reward: isVip ? reward * 2 : reward,
    baseTime: isVip ? Math.max(46, baseTime - 8) : baseTime,
  };
}

// ============================================================================
// BROWSER-SAVED CAREER PERSISTENCE (localStorage)
// ============================================================================

const CAREER_STORAGE_KEY = 'one_pad_party_clumsy_chef_career_v1';

export interface CareerLevelStat {
  stars: number; // 0..4 (4th star = secret CULINARY LEGENDS star!)
  bestScore: number;
  completed: boolean;
}

export interface CareerProgress {
  highestUnlockedLevel: number; // 1..30
  cozyAssist: boolean;
  stats: Record<number, CareerLevelStat>;
  lifetimeDishes: number;
  lifetimeSlaps: number;
  lifetimeAlleyOops: number;
  bestOverallScore: number;
  bestOverallStars: number;
  equippedHat: ChefHatId;
  endlessBestShift: number;
  endlessBestScore: number;
  dailyBestDate: string;
  dailyBestScore: number;
  dailyBestShift: number;
}

export interface ShiftTelemetry {
  dishesServed: number;
  handSlaps: number;
  alleyOops: number;
}

export function createDefaultCareerProgress(): CareerProgress {
  return {
    highestUnlockedLevel: CHEF_LEVELS.length, // Dev unlocked: all 30 levels unlocked
    cozyAssist: false,
    stats: {},
    lifetimeDishes: 0,
    lifetimeSlaps: 0,
    lifetimeAlleyOops: 0,
    bestOverallScore: 0,
    bestOverallStars: 0,
    equippedHat: 'classic',
    endlessBestShift: 0,
    endlessBestScore: 0,
    dailyBestDate: '',
    dailyBestScore: 0,
    dailyBestShift: 0,
  };
}

export function getUnlockedHats(progress: CareerProgress): ChefHatId[] {
  const totalStars = getTotalCareerStars(progress);
  const unlocked: ChefHatId[] = ['classic'];
  if (progress.lifetimeDishes >= 3 || totalStars >= 3) unlocked.push('spicy-bandana');
  if (totalStars >= 6 || progress.endlessBestShift >= 2) unlocked.push('michelin-beret');
  if (totalStars >= 9 || progress.endlessBestShift >= 3) unlocked.push('bandit-cap');
  if (totalStars >= 15 || progress.endlessBestShift >= 4) unlocked.push('gold-crown');
  return unlocked;
}

export function recordEndlessRunResult(
  progress: CareerProgress,
  mode: 'endless' | 'daily',
  shiftReached: number,
  totalScore: number,
  telemetry?: ShiftTelemetry
): CareerProgress {
  const cleanScore = Math.max(0, Math.floor(totalScore));
  const cleanShift = Math.max(1, Math.floor(shiftReached));
  const today = getDailySeedKey();
  const updated: CareerProgress = {
    ...progress,
    lifetimeDishes: progress.lifetimeDishes + Math.max(0, telemetry?.dishesServed ?? 0),
    lifetimeSlaps: progress.lifetimeSlaps + Math.max(0, telemetry?.handSlaps ?? 0),
    lifetimeAlleyOops: progress.lifetimeAlleyOops + Math.max(0, telemetry?.alleyOops ?? 0),
    bestOverallScore: Math.max(progress.bestOverallScore, cleanScore),
    endlessBestShift: mode === 'endless' ? Math.max(progress.endlessBestShift, cleanShift) : progress.endlessBestShift,
    endlessBestScore: mode === 'endless' ? Math.max(progress.endlessBestScore, cleanScore) : progress.endlessBestScore,
    dailyBestDate: mode === 'daily' ? today : progress.dailyBestDate,
    dailyBestScore:
      mode === 'daily'
        ? progress.dailyBestDate === today
          ? Math.max(progress.dailyBestScore, cleanScore)
          : cleanScore
        : progress.dailyBestScore,
    dailyBestShift:
      mode === 'daily'
        ? progress.dailyBestDate === today
          ? Math.max(progress.dailyBestShift, cleanShift)
          : cleanShift
        : progress.dailyBestShift,
  };
  saveCareerProgress(updated);
  return updated;
}

export function loadCareerProgress(): CareerProgress {
  try {
    const raw = window.localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return createDefaultCareerProgress();
    const parsed = JSON.parse(raw) as Partial<CareerProgress>;
    const isDev = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
    // Keep all 30 levels unlocked in dev mode; use saved progression in release builds.
    const highest = isDev
      ? CHEF_LEVELS.length
      : Math.max(1, Math.min(CHEF_LEVELS.length, Math.floor(Number(parsed.highestUnlockedLevel ?? 1))));
    const stats: Record<number, CareerLevelStat> = {};
    if (parsed.stats && typeof parsed.stats === 'object') {
      for (const [k, v] of Object.entries(parsed.stats)) {
        const lvl = Number(k);
        if (lvl >= 1 && lvl <= CHEF_LEVELS.length && v && typeof v === 'object') {
          stats[lvl] = {
            stars: Math.max(0, Math.min(4, Math.floor(Number(v.stars) || 0))),
            bestScore: Math.max(0, Math.floor(Number(v.bestScore) || 0)),
            completed: Boolean(v.completed),
          };
        }
      }
    }
    const hatCand = parsed.equippedHat;
    const equippedHat: ChefHatId =
      hatCand === 'spicy-bandana' ||
      hatCand === 'michelin-beret' ||
      hatCand === 'gold-crown' ||
      hatCand === 'bandit-cap'
        ? hatCand
        : 'classic';
    return {
      highestUnlockedLevel: highest,
      cozyAssist: Boolean(parsed.cozyAssist),
      stats,
      lifetimeDishes: Math.max(0, Math.floor(Number(parsed.lifetimeDishes) || 0)),
      lifetimeSlaps: Math.max(0, Math.floor(Number(parsed.lifetimeSlaps) || 0)),
      lifetimeAlleyOops: Math.max(0, Math.floor(Number(parsed.lifetimeAlleyOops) || 0)),
      bestOverallScore: Math.max(0, Math.floor(Number(parsed.bestOverallScore) || 0)),
      bestOverallStars: Math.max(0, Math.min(4, Math.floor(Number(parsed.bestOverallStars) || 0))),
      equippedHat,
      endlessBestShift: Math.max(0, Math.floor(Number(parsed.endlessBestShift) || 0)),
      endlessBestScore: Math.max(0, Math.floor(Number(parsed.endlessBestScore) || 0)),
      dailyBestDate: typeof parsed.dailyBestDate === 'string' ? parsed.dailyBestDate : '',
      dailyBestScore: Math.max(0, Math.floor(Number(parsed.dailyBestScore) || 0)),
      dailyBestShift: Math.max(0, Math.floor(Number(parsed.dailyBestShift) || 0)),
    };
  } catch {
    return createDefaultCareerProgress();
  }
}

export function saveCareerProgress(progress: CareerProgress): void {
  try {
    window.localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore private-browsing quota errors gracefully
  }
}

export function recordLevelResult(
  progress: CareerProgress,
  level: number,
  stars: number,
  score: number,
  passed: boolean,
  telemetry?: ShiftTelemetry
): { progress: CareerProgress; isNewRecord: boolean } {
  const prev = progress.stats[level] ?? { stars: 0, bestScore: 0, completed: false };
  const cleanScore = Math.max(0, Math.floor(score));
  const cleanStars = Math.max(0, Math.min(4, Math.floor(stars)));
  const isNewRecord = cleanScore > 0 && (cleanScore > prev.bestScore || cleanStars > prev.stars);

  const nextStat: CareerLevelStat = {
    stars: Math.max(prev.stars, cleanStars),
    bestScore: Math.max(prev.bestScore, cleanScore),
    completed: prev.completed || passed,
  };
  const nextUnlocked = passed
    ? Math.min(CHEF_LEVELS.length, Math.max(progress.highestUnlockedLevel, level + 1))
    : progress.highestUnlockedLevel;

  const updated: CareerProgress = {
    ...progress,
    highestUnlockedLevel: nextUnlocked,
    cozyAssist: progress.cozyAssist,
    stats: {
      ...progress.stats,
      [level]: nextStat,
    },
    lifetimeDishes: progress.lifetimeDishes + Math.max(0, telemetry?.dishesServed ?? 0),
    lifetimeSlaps: progress.lifetimeSlaps + Math.max(0, telemetry?.handSlaps ?? 0),
    lifetimeAlleyOops: progress.lifetimeAlleyOops + Math.max(0, telemetry?.alleyOops ?? 0),
    bestOverallScore: Math.max(progress.bestOverallScore, cleanScore),
    bestOverallStars: Math.max(progress.bestOverallStars, cleanStars),
  };
  saveCareerProgress(updated);
  return { progress: updated, isNewRecord };
}

export function getTotalCareerStars(progress: CareerProgress): number {
  let total = 0;
  for (const lvl of CHEF_LEVELS) {
    total += Math.min(3, progress.stats[lvl.level]?.stars ?? 0);
  }
  return total;
}

export function getTotalLegendStars(progress: CareerProgress): number {
  let total = 0;
  for (const lvl of CHEF_LEVELS) {
    if ((progress.stats[lvl.level]?.stars ?? 0) >= 4) {
      total += 1;
    }
  }
  return total;
}

export function getChapterStars(progress: CareerProgress, chapter: number): number {
  let total = 0;
  for (const lvl of CHEF_LEVELS) {
    if (lvl.chapter === chapter) {
      total += Math.min(3, progress.stats[lvl.level]?.stars ?? 0);
    }
  }
  return total;
}
