import type { PlayerInput } from '../core/InputManager';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PALETTE,
  createLinearGrad,
  drawAdditiveGlow,
  drawOutlinedText,
  drawRoundedRect,
  pointInRect,
  withGlow,
} from '../core/RenderUtils';
import { GAME_CATALOG, type EngineServices, type IGame } from './IGame';

type ModifierId =
  | 'controls-swapped'
  | 'black-hole'
  | 'ice-rink'
  | 'ricochet-lasers'
  | 'giant-tiny'
  | 'bumper-pinball'
  | 'meteor-shower'
  | 'super-turbo'
  | 'hot-potato'
  | 'gravity-pulse';

interface ModifierDef {
  id: ModifierId;
  name: string;
  desc: string;
  color: string;
}

const MODIFIERS: readonly ModifierDef[] = [
  {
    id: 'controls-swapped',
    name: 'CONTROLS SWAPPED!',
    desc: 'P1 drives CORAL  ·  P2 drives CYAN!',
    color: '#F43F5E',
  },
  {
    id: 'black-hole',
    name: 'BLACK HOLE CENTER',
    desc: 'Gravity vortex pulls bots & bends blaster shots!',
    color: '#A855F7',
  },
  {
    id: 'ice-rink',
    name: 'SLIPPERY ICE RINK',
    desc: 'Zero friction neon ice — drift or slide off!',
    color: '#38BDF8',
  },
  {
    id: 'ricochet-lasers',
    name: 'ONE-HIT RICOCHET LASERS',
    desc: 'Lasers bounce 4x off walls — ONE TOUCH = KO!',
    color: '#FF2E7E',
  },
  {
    id: 'giant-tiny',
    name: 'GIANT & TINY',
    desc: 'Swap between Heavy Juggernaut & Tiny Speedster every 3s!',
    color: '#F59E0B',
  },
  {
    id: 'bumper-pinball',
    name: 'BUMPER PINBALL',
    desc: '6 hyper-bouncy neon bumpers launch bots everywhere!',
    color: '#FFD166',
  },
  {
    id: 'meteor-shower',
    name: 'METEOR SHOWER',
    desc: 'Dodge red target zones before explosive meteors strike!',
    color: '#FB7185',
  },
  {
    id: 'super-turbo',
    name: 'SUPER TURBO',
    desc: '1.7x speed, half dash cooldowns, maximum adrenaline!',
    color: '#22E58A',
  },
  {
    id: 'hot-potato',
    name: 'HOT POTATO BOMB',
    desc: 'Dash into your rival to pass the 6s ticking bomb!',
    color: '#FF6B4A',
  },
  {
    id: 'gravity-pulse',
    name: 'GRAVITY REVERSAL PULSE',
    desc: 'Center shockwave blasts everyone outward every 4s!',
    color: '#00E5FF',
  },
];

type RoundPhase = 'ROULETTE' | 'FIGHT' | 'KO_REPLAY' | 'MATCH_OVER';

interface HexTile {
  q: number;
  r: number;
  ring: number;
  x: number;
  y: number;
  glowP1: number;
  glowP2: number;
  state: 'solid' | 'warning' | 'shattered';
  warnTimer: number;
  crackSeed: number;
}

interface FallingShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  size: number;
  scale: number;
  color: string;
  alpha: number;
}

interface Afterimage {
  x: number;
  y: number;
  radius: number;
  color: string;
  alpha: number;
}

interface Projectile {
  ownerId: 1 | 2;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  bouncesLeft: number;
  isLaser: boolean;
  life: number;
  trail: { x: number; y: number }[];
}

interface PinballBumper {
  x: number;
  y: number;
  radius: number;
  flash: number;
}

interface MeteorStrike {
  x: number;
  y: number;
  radius: number;
  timer: number;
  maxTimer: number;
}

interface Star {
  x: number;
  y: number;
  size: number;
  speed: number;
  alpha: number;
  color: string;
}

interface HoverBot {
  id: 1 | 2;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  radius: number;
  mass: number;
  color: string;
  hp: number;
  maxHp: number;
  aimAngle: number;
  // Squash & stretch
  scaleX: number;
  scaleY: number;
  // Dash state
  windupTimer: number;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  // Blaster ammo (3 pips)
  ammo: number;
  ammoRecharge: number;
  fireCooldown: number;
  // Status & expressions
  panicLevel: number;
  falling: boolean;
  fallScale: number;
  lastHitByRivalTime: number;
  nearEdgeRecently: number;
  tauntText: string;
  tauntTimer: number;
  // Match stats
  crowns: number;
  dashesUsed: number;
  selfKOs: number;
  clutches: number;
}

const ARENA_CX = LOGICAL_WIDTH * 0.5;
const ARENA_CY = LOGICAL_HEIGHT * 0.55;
const HEX_RINGS = 5;
const HEX_SIZE = 49;
const CROWNS_TO_WIN = 4;
const TAUNT_QUIPS = ['NOPE!', 'GG', 'SORRY!', '😈', 'BONK!', 'LATER!'];

export class ChaosArena implements IGame {
  public readonly meta = GAME_CATALOG[1];

  private readonly services: EngineServices;

  private elapsed = 0;
  private roundNumber = 1;
  private roundTimer = 0;
  private phase: RoundPhase = 'ROULETTE';
  private phaseTimer = 0;
  private matchWinnerId: 1 | 2 = 1;

  // Modifier Roulette
  private activeMod: ModifierDef = MODIFIERS[0];
  private rouletteDisplayIdx = 0;
  private rouletteTickTimer = 0;
  private readonly usedModIds: ModifierId[] = [];
  private swapBannerTimer = 0;

  // Arena Hex Grid & Shards
  private readonly tiles: HexTile[] = [];
  private readonly shards: FallingShard[] = [];
  private readonly stars: Star[] = [];
  private nextShrinkRing = HEX_RINGS;
  private shrinkTimer = 15;
  private activeArenaRadius = HEX_RINGS * HEX_SIZE * 1.65;

  // Entities
  private p1!: HoverBot;
  private p2!: HoverBot;
  private readonly projectiles: Projectile[] = [];
  private readonly afterimages: Afterimage[] = [];
  private readonly bumpers: PinballBumper[] = [];
  private readonly meteors: MeteorStrike[] = [];

  // Modifier-specific timers
  private giantTimer = 3;
  private giantPlayerId: 1 | 2 = 1;
  private meteorSpawnTimer = 1.2;
  private gravityPulseTimer = 4.0;
  private hotPotatoHolder: 1 | 2 = 1;
  private hotPotatoTimer = 6.0;
  private hotPotatoPassCooldown = 0;

  // Match stats & rematch
  private totalClashes = 0;
  private rematchHoldTimer = 0;
  private victoryAnim = 0;

  constructor(services: EngineServices) {
    this.services = services;
    this.initStars();
  }

  private initStars(): void {
    const colors = ['#FFFFFF', '#BAE6FD', '#FBCFE8', '#DDD6FE', '#FDE68A'];
    for (let i = 0; i < 110; i++) {
      this.stars.push({
        x: Math.random() * LOGICAL_WIDTH,
        y: Math.random() * LOGICAL_HEIGHT,
        size: 1.2 + Math.random() * 2.8,
        speed: 8 + Math.random() * 26,
        alpha: 0.25 + Math.random() * 0.7,
        color: colors[i % colors.length],
      });
    }
  }

  public init(): void {
    this.elapsed = 0;
    this.roundNumber = 1;
    this.totalClashes = 0;
    this.usedModIds.length = 0;
    this.rematchHoldTimer = 0;
    this.victoryAnim = 0;

    this.p1 = this.createBot(1, ARENA_CX - 210, ARENA_CY, PALETTE.p1);
    this.p2 = this.createBot(2, ARENA_CX + 210, ARENA_CY, PALETTE.p2);

    this.services.juice.reset();
    this.beginRoulette();
  }

  public destroy(): void {
    this.tiles.length = 0;
    this.shards.length = 0;
    this.projectiles.length = 0;
    this.afterimages.length = 0;
    this.bumpers.length = 0;
    this.meteors.length = 0;
  }

  private createBot(id: 1 | 2, x: number, y: number, color: string): HoverBot {
    return {
      id,
      x,
      y,
      vx: 0,
      vy: 0,
      baseRadius: 34,
      radius: 34,
      mass: 1,
      color,
      hp: 100,
      maxHp: 100,
      aimAngle: id === 1 ? 0 : Math.PI,
      scaleX: 1,
      scaleY: 1,
      windupTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: id === 1 ? 1 : -1,
      dashDirY: 0,
      ammo: 3,
      ammoRecharge: 0,
      fireCooldown: 0,
      panicLevel: 0,
      falling: false,
      fallScale: 1,
      lastHitByRivalTime: -10,
      nearEdgeRecently: 0,
      tauntText: '',
      tauntTimer: 0,
      crowns: 0,
      dashesUsed: 0,
      selfKOs: 0,
      clutches: 0,
    };
  }

  private buildHexArena(): void {
    this.tiles.length = 0;
    this.shards.length = 0;
    const sqrt3 = Math.sqrt(3);
    for (let q = -HEX_RINGS; q <= HEX_RINGS; q++) {
      const r1 = Math.max(-HEX_RINGS, -q - HEX_RINGS);
      const r2 = Math.min(HEX_RINGS, -q + HEX_RINGS);
      for (let r = r1; r <= r2; r++) {
        const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(-q - r));
        const x = ARENA_CX + HEX_SIZE * (sqrt3 * q + (sqrt3 * 0.5) * r);
        const y = ARENA_CY + HEX_SIZE * (1.5 * r);
        this.tiles.push({
          q,
          r,
          ring,
          x,
          y,
          glowP1: 0,
          glowP2: 0,
          state: 'solid',
          warnTimer: 0,
          crackSeed: Math.random() * 100,
        });
      }
    }
    this.nextShrinkRing = HEX_RINGS;
    this.shrinkTimer = 15;
    this.activeArenaRadius = HEX_RINGS * HEX_SIZE * 1.72;
  }

  private pickNextModifier(): ModifierDef {
    let candidates = MODIFIERS.filter((m) => !this.usedModIds.includes(m.id));
    if (candidates.length === 0) {
      this.usedModIds.length = 0;
      candidates = [...MODIFIERS];
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    this.usedModIds.push(chosen.id);
    return chosen;
  }

  private beginRoulette(): void {
    this.phase = 'ROULETTE';
    this.phaseTimer = 3.0;
    this.roundTimer = 0;
    this.activeMod = this.pickNextModifier();
    this.rouletteDisplayIdx = Math.floor(Math.random() * MODIFIERS.length);
    this.rouletteTickTimer = 0.05;

    this.buildHexArena();
    this.resetBotForRound(this.p1, ARENA_CX - 210, ARENA_CY, 0);
    this.resetBotForRound(this.p2, ARENA_CX + 210, ARENA_CY, Math.PI);

    this.projectiles.length = 0;
    this.afterimages.length = 0;
    this.bumpers.length = 0;
    this.meteors.length = 0;
    this.swapBannerTimer = 0;
    this.services.juice.setZoom(1, ARENA_CX, ARENA_CY, 7);
    this.services.audio.play('uiMove', 1.1);
  }

  private resetBotForRound(bot: HoverBot, x: number, y: number, aim: number): void {
    bot.x = x;
    bot.y = y;
    bot.vx = 0;
    bot.vy = 0;
    bot.radius = bot.baseRadius;
    bot.mass = 1;
    bot.hp = bot.maxHp;
    bot.aimAngle = aim;
    bot.scaleX = 1;
    bot.scaleY = 1;
    bot.windupTimer = 0;
    bot.dashTimer = 0;
    bot.dashCooldown = 0;
    bot.ammo = 3;
    bot.ammoRecharge = 0;
    bot.fireCooldown = 0;
    bot.panicLevel = 0;
    bot.falling = false;
    bot.fallScale = 1;
    bot.lastHitByRivalTime = -10;
    bot.nearEdgeRecently = 0;
    bot.tauntText = '';
    bot.tauntTimer = 0;
  }

  private startRoundFight(): void {
    const { audio, juice } = this.services;
    this.phase = 'FIGHT';
    this.roundTimer = 0;

    // Activate modifier setup
    if (this.activeMod.id === 'controls-swapped') {
      this.swapBannerTimer = 2.2;
      audio.play('airhorn', 1.15);
    } else if (this.activeMod.id === 'bumper-pinball') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const dist = 205;
        this.bumpers.push({
          x: ARENA_CX + Math.cos(a) * dist,
          y: ARENA_CY + Math.sin(a) * dist,
          radius: 28,
          flash: 1,
        });
      }
    } else if (this.activeMod.id === 'giant-tiny') {
      this.giantTimer = 3.0;
      this.giantPlayerId = Math.random() < 0.5 ? 1 : 2;
      this.applyGiantTinySizes();
    } else if (this.activeMod.id === 'hot-potato') {
      this.hotPotatoHolder = Math.random() < 0.5 ? 1 : 2;
      this.hotPotatoTimer = 6.0;
      this.hotPotatoPassCooldown = 0;
    } else if (this.activeMod.id === 'meteor-shower') {
      this.meteorSpawnTimer = 0.8;
    } else if (this.activeMod.id === 'gravity-pulse') {
      this.gravityPulseTimer = 4.0;
    }

    audio.play('countdown', 1.6);
    juice.spawnRing(ARENA_CX, ARENA_CY, this.activeMod.color, 260, 0.4, 8);
    juice.spawnText('FIGHT!', ARENA_CX, ARENA_CY - 40, '#FFFFFF', 74, 0.85);
  }

  private applyGiantTinySizes(): void {
    const giant = this.giantPlayerId === 1 ? this.p1 : this.p2;
    const tiny = this.giantPlayerId === 1 ? this.p2 : this.p1;
    giant.radius = giant.baseRadius * 1.62;
    giant.mass = 2.25;
    giant.scaleX = 1.25;
    giant.scaleY = 0.82;

    tiny.radius = tiny.baseRadius * 0.64;
    tiny.mass = 0.62;
    tiny.scaleX = 0.78;
    tiny.scaleY = 1.25;

    this.services.audio.play('coin', 1.35);
    this.services.juice.spawnRing(giant.x, giant.y, giant.color, 130, 0.3, 6);
    this.services.juice.spawnText('GIANT!', giant.x, giant.y - 74, PALETTE.gold, 34, 0.75);
    this.services.juice.spawnText('TINY!', tiny.x, tiny.y - 48, tiny.color, 30, 0.75);
  }

  // =========================================================================
  // UPDATE
  // =========================================================================
  public update(dt: number): void {
    const { input, audio, juice } = this.services;
    this.elapsed += dt;

    // Parallax starfield drift
    for (const s of this.stars) {
      s.x -= s.speed * dt;
      if (s.x < -10) {
        s.x = LOGICAL_WIDTH + 10;
        s.y = Math.random() * LOGICAL_HEIGHT;
      }
    }

    // Falling glass shards always update
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.vy += 420 * dt;
      sh.rot += sh.vRot * dt;
      sh.scale = Math.max(0, sh.scale - dt * 0.65);
      sh.alpha = Math.max(0, sh.alpha - dt * 0.75);
      if (sh.alpha <= 0.01) this.shards.splice(i, 1);
    }

    // Afterimages decay
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].alpha -= dt * 3.8;
      if (this.afterimages[i].alpha <= 0) this.afterimages.splice(i, 1);
    }

    if (this.phase === 'ROULETTE') {
      this.phaseTimer -= dt;
      const progress = 1 - Math.max(0, this.phaseTimer / 3.0);

      if (progress < 0.7) {
        this.rouletteTickTimer -= dt;
        if (this.rouletteTickTimer <= 0) {
          this.rouletteDisplayIdx = (this.rouletteDisplayIdx + 1) % MODIFIERS.length;
          this.rouletteTickTimer = 0.045 + progress * 0.22;
          audio.play('uiMove', 0.9 + progress * 0.4);
        }
      } else {
        const targetIdx = MODIFIERS.findIndex((m) => m.id === this.activeMod.id);
        if (this.rouletteDisplayIdx !== targetIdx) {
          this.rouletteDisplayIdx = targetIdx;
          audio.play('uiConfirm', 1.15);
          juice.addTrauma(0.25);
          juice.flash(this.activeMod.color, 0.2, 4.0);
        }
      }

      if (this.phaseTimer <= 0) {
        this.startRoundFight();
      }
      return;
    }

    if (this.phase === 'KO_REPLAY') {
      this.phaseTimer -= dt;
      this.updateFallingBot(this.p1, dt);
      this.updateFallingBot(this.p2, dt);
      if (this.phaseTimer <= 0) {
        juice.setZoom(1, ARENA_CX, ARENA_CY, 6);
        if (this.p1.crowns >= CROWNS_TO_WIN || this.p2.crowns >= CROWNS_TO_WIN) {
          this.phase = 'MATCH_OVER';
          this.matchWinnerId = this.p1.crowns >= CROWNS_TO_WIN ? 1 : 2;
          this.victoryAnim = 0;
          audio.play('victoryFanfare', 1.0);
          juice.spawnConfetti(ARENA_CX, 340, 80);
        } else {
          this.roundNumber += 1;
          this.beginRoulette();
        }
      }
      return;
    }

    if (this.phase === 'MATCH_OVER') {
      this.victoryAnim = Math.min(1, this.victoryAnim + dt * 2.2);
      if (Math.random() < 0.14) {
        juice.spawnConfetti(420 + Math.random() * 1080, 140, 2);
      }

      const clickRematch =
        input.pointer.justPressed &&
        pointInRect(input.pointer.x, input.pointer.y, 730, 782, 460, 72);

      if (this.victoryAnim > 0.5 && (input.system.space.justPressed || clickRematch)) {
        audio.stopChargeHum();
        audio.play('uiConfirm', 1);
        this.init();
        return;
      }

      if (this.victoryAnim > 0.4 && input.p1.primary.pressed && input.p2.primary.pressed) {
        this.rematchHoldTimer += dt;
        audio.updateChargeHum(Math.min(1, this.rematchHoldTimer / 0.65));
        if (this.rematchHoldTimer >= 0.65) {
          audio.stopChargeHum();
          audio.play('uiConfirm', 1.1);
          this.init();
        }
      } else {
        if (this.rematchHoldTimer > 0) {
          this.rematchHoldTimer = Math.max(0, this.rematchHoldTimer - dt * 3);
          if (this.rematchHoldTimer <= 0.01) audio.stopChargeHum();
        }
      }
      return;
    }

    // --- ACTIVE FIGHT PHASE ---
    this.roundTimer += dt;
    this.swapBannerTimer = Math.max(0, this.swapBannerTimer - dt);

    // Controls Swapped Modifier!
    const ctrl1 = this.activeMod.id === 'controls-swapped' ? input.p2 : input.p1;
    const ctrl2 = this.activeMod.id === 'controls-swapped' ? input.p1 : input.p2;

    this.updateBot(this.p1, ctrl1, this.p2, dt);
    this.updateBot(this.p2, ctrl2, this.p1, dt);
    this.resolveBotCollision();
    this.updateProjectiles(dt);
    this.updateModifiers(dt);
    this.updateArenaTiles(dt);

    // Check Ring-Out or 0 HP KOs
    this.checkBotKO(this.p1, this.p2);
    if (this.phase === 'FIGHT') {
      this.checkBotKO(this.p2, this.p1);
    }
  }

  private updateFallingBot(bot: HoverBot, dt: number): void {
    if (!bot.falling) return;
    bot.x += bot.vx * dt * 0.45;
    bot.y += bot.vy * dt * 0.45;
    bot.fallScale = Math.max(0, bot.fallScale - dt * 1.5);
  }

  private updateBot(bot: HoverBot, ctrl: PlayerInput, rival: HoverBot, dt: number): void {
    const { audio, juice, input } = this.services;

    const isTurbo = this.activeMod.id === 'super-turbo';
    const isIce = this.activeMod.id === 'ice-rink';
    const isTiny = this.activeMod.id === 'giant-tiny' && this.giantPlayerId !== bot.id;
    const isGiant = this.activeMod.id === 'giant-tiny' && this.giantPlayerId === bot.id;

    bot.dashCooldown = Math.max(0, bot.dashCooldown - dt);
    bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
    bot.tauntTimer = Math.max(0, bot.tauntTimer - dt);
    bot.nearEdgeRecently = Math.max(0, bot.nearEdgeRecently - dt);

    // Smooth squash-and-stretch recovery
    bot.scaleX += (1 - bot.scaleX) * Math.min(1, dt * 14);
    bot.scaleY += (1 - bot.scaleY) * Math.min(1, dt * 14);

    // Ammo recharge (3 pips)
    if (bot.ammo < 3) {
      bot.ammoRecharge += dt * (isTurbo ? 1.85 : 0.92);
      if (bot.ammoRecharge >= 1) {
        bot.ammoRecharge = 0;
        bot.ammo += 1;
      }
    }

    // Aim direction
    const moveMag = Math.hypot(ctrl.moveX, ctrl.moveY);
    if (moveMag > 0.1) {
      bot.aimAngle = Math.atan2(ctrl.moveY, ctrl.moveX);
    }

    // Taunt Speech Bubble (D-Pad Up / A Button)
    if (ctrl.taunt.justPressed) {
      bot.tauntText = TAUNT_QUIPS[Math.floor(Math.random() * TAUNT_QUIPS.length)];
      bot.tauntTimer = 1.45;
      audio.play('airhorn', bot.id === 1 ? 1.42 : 1.24);
      bot.scaleX = 1.25;
      bot.scaleY = 0.78;
    }

    // Power Dash / Sumo Slam Wind-up & Lunge (L2 / R2)
    if (ctrl.primary.justPressed && bot.dashCooldown <= 0 && bot.windupTimer <= 0 && bot.dashTimer <= 0) {
      bot.windupTimer = 0.085;
      bot.dashesUsed += 1;
      if (moveMag > 0.14) {
        bot.dashDirX = ctrl.moveX / moveMag;
        bot.dashDirY = ctrl.moveY / moveMag;
      } else {
        const ang = Math.atan2(rival.y - bot.y, rival.x - bot.x);
        bot.dashDirX = Math.cos(ang);
        bot.dashDirY = Math.sin(ang);
      }
      bot.aimAngle = Math.atan2(bot.dashDirY, bot.dashDirX);
      bot.scaleX = 0.74;
      bot.scaleY = 1.32;
    }

    if (bot.windupTimer > 0) {
      bot.windupTimer -= dt;
      bot.scaleX = 0.76;
      bot.scaleY = 1.28;
      if (bot.windupTimer <= 0) {
        // Explosive Dash Lunge!
        bot.dashTimer = 0.21;
        bot.dashCooldown = isTurbo ? 0.44 : 0.88;
        const dashSpeed = (isTurbo ? 1320 : 1120) * (isTiny ? 1.18 : isGiant ? 0.94 : 1);
        bot.vx = bot.dashDirX * dashSpeed;
        bot.vy = bot.dashDirY * dashSpeed;
        bot.scaleX = 1.42;
        bot.scaleY = 0.68;
        audio.play('dash', bot.id === 1 ? 1.08 : 0.94);
        juice.spawnSparks(bot.x, bot.y, bot.color, 12, bot.aimAngle + Math.PI, 0.9);
        juice.addTrauma(0.14);
        input.rumble(0.35, 70);
      }
    } else if (bot.dashTimer > 0) {
      bot.dashTimer -= dt;
      if (Math.random() < 0.75) {
        this.afterimages.push({
          x: bot.x,
          y: bot.y,
          radius: bot.radius,
          color: bot.color,
          alpha: 0.55,
        });
      }
    } else {
      // Standard hover-bot acceleration
      const speedMult = (isTurbo ? 1.7 : 1) * (isTiny ? 1.38 : isGiant ? 0.82 : 1);
      const accel = (isIce ? 760 : 2100) * speedMult;
      bot.vx += ctrl.moveX * accel * dt;
      bot.vy += ctrl.moveY * accel * dt;
    }

    // Energy Blaster (L1 / R1)
    if (ctrl.secondary.justPressed && bot.ammo > 0 && bot.fireCooldown <= 0) {
      bot.ammo -= 1;
      bot.fireCooldown = 0.16;
      const isLaser = this.activeMod.id === 'ricochet-lasers';
      const spd = isLaser ? 1180 : 860;
      const muzzleDist = bot.radius + 12;
      const px = bot.x + Math.cos(bot.aimAngle) * muzzleDist;
      const py = bot.y + Math.sin(bot.aimAngle) * muzzleDist;

      this.projectiles.push({
        ownerId: bot.id,
        x: px,
        y: py,
        vx: Math.cos(bot.aimAngle) * spd,
        vy: Math.sin(bot.aimAngle) * spd,
        radius: isLaser ? 10 : 12,
        color: bot.color,
        bouncesLeft: isLaser ? 4 : 2,
        isLaser,
        life: isLaser ? 3.2 : 1.7,
        trail: [{ x: px, y: py }],
      });

      // Tiny recoil squash
      bot.vx -= Math.cos(bot.aimAngle) * 75;
      bot.vy -= Math.sin(bot.aimAngle) * 75;
      bot.scaleX = 0.88;
      bot.scaleY = 1.14;
      audio.play('laser', isLaser ? 1.35 : bot.id === 1 ? 1.05 : 0.9);
      juice.spawnSparks(px, py, bot.color, 6, bot.aimAngle, 0.7);
    }

    // Friction
    const friction = bot.dashTimer > 0 ? 0.96 : isIce ? 0.986 : 0.865;
    const dragStep = Math.pow(friction, dt * 60);
    bot.vx *= dragStep;
    bot.vy *= dragStep;

    bot.x += bot.vx * dt;
    bot.y += bot.vy * dt;

    // Ricochet Lasers temporary arena walls keep bots slightly contained until sudden death
    if (this.activeMod.id === 'ricochet-lasers') {
      const distC = Math.hypot(bot.x - ARENA_CX, bot.y - ARENA_CY);
      const wallR = this.activeArenaRadius - bot.radius - 10;
      if (distC > wallR && distC > 1) {
        const nx = (bot.x - ARENA_CX) / distC;
        const ny = (bot.y - ARENA_CY) / distC;
        bot.x = ARENA_CX + nx * wallR;
        bot.y = ARENA_CY + ny * wallR;
        const dot = bot.vx * nx + bot.vy * ny;
        if (dot > 0) {
          bot.vx -= 1.6 * dot * nx;
          bot.vy -= 1.6 * dot * ny;
        }
      }
    }

    // Panic detection (near crumbling void edge or flying fast!)
    const distFromCenter = Math.hypot(bot.x - ARENA_CX, bot.y - ARENA_CY);
    const speed = Math.hypot(bot.vx, bot.vy);
    const nearEdge = distFromCenter > this.activeArenaRadius - 95;
    if (nearEdge) bot.nearEdgeRecently = 1.8;
    const targetPanic = nearEdge || (speed > 760 && bot.dashTimer <= 0) ? 1 : 0;
    bot.panicLevel += (targetPanic - bot.panicLevel) * Math.min(1, dt * 10);
  }

  private resolveBotCollision(): void {
    const { audio, juice, input } = this.services;
    const dx = this.p2.x - this.p1.x;
    const dy = this.p2.y - this.p1.y;
    const dist = Math.hypot(dx, dy);
    const minDist = this.p1.radius + this.p2.radius;

    if (dist <= 0.001 || dist >= minDist) return;

    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;
    const totalMass = this.p1.mass + this.p2.mass;
    this.p1.x -= nx * overlap * (this.p2.mass / totalMass);
    this.p1.y -= ny * overlap * (this.p2.mass / totalMass);
    this.p2.x += nx * overlap * (this.p1.mass / totalMass);
    this.p2.y += ny * overlap * (this.p1.mass / totalMass);

    const midX = (this.p1.x + this.p2.x) * 0.5;
    const midY = (this.p1.y + this.p2.y) * 0.5;
    const p1Dash = this.p1.dashTimer > 0;
    const p2Dash = this.p2.dashTimer > 0;

    // Hot Potato Bomb Pass!
    if (this.activeMod.id === 'hot-potato' && this.hotPotatoPassCooldown <= 0) {
      this.hotPotatoHolder = this.hotPotatoHolder === 1 ? 2 : 1;
      this.hotPotatoPassCooldown = 0.45;
      audio.play('coin', 1.45);
      juice.spawnRing(midX, midY, PALETTE.gold, 110, 0.28, 6);
      juice.spawnText('PASSED BOMB!', midX, midY - 52, PALETTE.gold, 38, 0.75);
    }

    // HEAD-ON CLASH!
    if (p1Dash && p2Dash) {
      this.totalClashes += 1;
      this.p1.dashTimer = 0;
      this.p2.dashTimer = 0;
      this.p1.vx = -nx * 780;
      this.p1.vy = -ny * 780;
      this.p2.vx = nx * 780;
      this.p2.vy = ny * 780;
      this.p1.scaleX = 0.7;
      this.p1.scaleY = 1.35;
      this.p2.scaleX = 0.7;
      this.p2.scaleY = 1.35;

      audio.play('hitHeavy', 0.85);
      audio.play('explosion', 1.3);
      juice.hitStop(0.11);
      juice.addTrauma(0.62);
      juice.flash('#FFFFFF', 0.3, 4.5);
      juice.spawnRing(midX, midY, '#FFFFFF', 220, 0.4, 12);
      juice.spawnSparks(midX, midY, PALETTE.gold, 28);
      juice.spawnText('CLASH!', midX, midY - 48, PALETTE.gold, 62, 0.95);
      input.rumble(0.95, 200);
      return;
    }

    // One-sided Dash Sumo Slam!
    if (p1Dash || p2Dash) {
      const attacker = p1Dash ? this.p1 : this.p2;
      const victim = p1Dash ? this.p2 : this.p1;
      const sign = p1Dash ? 1 : -1;
      const knock = 960 * (attacker.mass / victim.mass);

      victim.vx = nx * sign * knock;
      victim.vy = ny * sign * knock;
      victim.lastHitByRivalTime = this.elapsed;
      victim.hp = Math.max(10, victim.hp - 15);
      victim.scaleX = 0.65;
      victim.scaleY = 1.4;

      attacker.vx *= 0.25;
      attacker.vy *= 0.25;
      attacker.dashTimer = 0;

      audio.play('hitHeavy', 1.0);
      juice.hitStop(0.065);
      juice.addTrauma(0.48);
      juice.spawnRing(midX, midY, attacker.color, 160, 0.34, 8);
      juice.spawnSparks(midX, midY, PALETTE.gold, 20);
      juice.spawnText('SLAM!', midX, midY - 40, attacker.color, 46, 0.75);
      input.rumble(0.75, 145);
      return;
    }

    // Standard elastic bump
    const rvx = this.p2.vx - this.p1.vx;
    const rvy = this.p2.vy - this.p1.vy;
    const velAlong = rvx * nx + rvy * ny;
    if (velAlong < 0) {
      const impulse = (-(1 + 1.15) * velAlong) / totalMass;
      this.p1.vx -= impulse * this.p2.mass * nx;
      this.p1.vy -= impulse * this.p2.mass * ny;
      this.p2.vx += impulse * this.p1.mass * nx;
      this.p2.vy += impulse * this.p1.mass * ny;
      this.p1.lastHitByRivalTime = this.elapsed;
      this.p2.lastHitByRivalTime = this.elapsed;

      audio.play('hitLight', 1.1);
      juice.spawnSparks(midX, midY, '#FFFFFF', 8);
      juice.addTrauma(0.14);
      input.rumble(0.25, 55);
    }
  }

  private updateProjectiles(dt: number): void {
    const { audio, juice, input } = this.services;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Black Hole gravity bends projectiles into crazy orbits!
      if (this.activeMod.id === 'black-hole') {
        const dx = ARENA_CX - pr.x;
        const dy = ARENA_CY - pr.y;
        const d = Math.max(45, Math.hypot(dx, dy));
        const pull = 360000 / (d * d);
        pr.vx += (dx / d) * pull * dt;
        pr.vy += (dy / d) * pull * dt;
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      pr.trail.push({ x: pr.x, y: pr.y });
      if (pr.trail.length > (pr.isLaser ? 12 : 6)) pr.trail.shift();

      // Bounce off Pinball Bumpers
      for (const b of this.bumpers) {
        const dx = pr.x - b.x;
        const dy = pr.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d < pr.radius + b.radius && d > 0.01) {
          const nx = dx / d;
          const ny = dy / d;
          const dot = pr.vx * nx + pr.vy * ny;
          pr.vx -= 2 * dot * nx;
          pr.vy -= 2 * dot * ny;
          pr.x = b.x + nx * (pr.radius + b.radius + 2);
          pr.y = b.y + ny * (pr.radius + b.radius + 2);
          b.flash = 1;
          audio.play('coin', 1.4);
        }
      }

      // Ricochet Lasers temporary arena walls
      if (pr.isLaser) {
        const dx = pr.x - ARENA_CX;
        const dy = pr.y - ARENA_CY;
        const distC = Math.hypot(dx, dy);
        const wallR = this.activeArenaRadius - 12;
        if (distC > wallR && distC > 1) {
          if (pr.bouncesLeft > 0) {
            pr.bouncesLeft -= 1;
            const nx = dx / distC;
            const ny = dy / distC;
            const dot = pr.vx * nx + pr.vy * ny;
            pr.vx -= 2 * dot * nx;
            pr.vy -= 2 * dot * ny;
            pr.x = ARENA_CX + nx * (wallR - 2);
            pr.y = ARENA_CY + ny * (wallR - 2);
            audio.play('uiMove', 1.5);
            juice.spawnSparks(pr.x, pr.y, pr.color, 8);
          } else {
            this.projectiles.splice(i, 1);
            continue;
          }
        }
      } else if (
        pr.x < -80 ||
        pr.x > LOGICAL_WIDTH + 80 ||
        pr.y < -80 ||
        pr.y > LOGICAL_HEIGHT + 80
      ) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Bot Hit Check (Ricochet Lasers can hit self after first bounce for hilarious betrayal!)
      for (const target of [this.p1, this.p2]) {
        const canHitSelf = pr.isLaser && pr.bouncesLeft < 4;
        if (target.id === pr.ownerId && !canHitSelf) continue;

        if (Math.hypot(pr.x - target.x, pr.y - target.y) < target.radius + pr.radius) {
          const ang = Math.atan2(pr.vy, pr.vx);
          this.projectiles.splice(i, 1);

          if (pr.isLaser) {
            const winner = target.id === 1 ? this.p2 : this.p1;
            target.hp = 0;
            this.triggerKO(target, winner, target.id === pr.ownerId ? 'BETRAYAL!' : 'ZAPPED!');
            return;
          }

          // Interrupt dashes + light knockback + chip HP
          target.dashTimer = 0;
          target.windupTimer = 0;
          target.vx += Math.cos(ang) * 440;
          target.vy += Math.sin(ang) * 440;
          target.hp = Math.max(0, target.hp - 20);
          target.lastHitByRivalTime = this.elapsed;
          target.scaleX = 0.78;
          target.scaleY = 1.24;

          audio.play('hitLight', 1.25);
          juice.spawnSparks(pr.x, pr.y, pr.color, 10);
          juice.addTrauma(0.18);
          input.rumble(0.3, 65);
          break;
        }
      }
    }
  }

  private updateModifiers(dt: number): void {
    const { audio, juice, input } = this.services;

    switch (this.activeMod.id) {
      case 'black-hole': {
        for (const bot of [this.p1, this.p2]) {
          const dx = ARENA_CX - bot.x;
          const dy = ARENA_CY - bot.y;
          const d = Math.hypot(dx, dy);
          if (d > 28) {
            const pull = Math.min(720, 145000 / Math.max(60, d * 1.1));
            bot.vx += (dx / d) * pull * dt;
            bot.vy += (dy / d) * pull * dt;
          } else {
            // Slingshot spit-out if sucked into core!
            const outAng = Math.random() * Math.PI * 2;
            bot.vx = Math.cos(outAng) * 920;
            bot.vy = Math.sin(outAng) * 920;
            audio.play('dash', 0.7);
            juice.spawnRing(ARENA_CX, ARENA_CY, '#A855F7', 160, 0.35, 8);
            juice.addTrauma(0.28);
          }
        }
        break;
      }

      case 'giant-tiny': {
        this.giantTimer -= dt;
        if (this.giantTimer <= 0) {
          this.giantTimer = 3.0;
          this.giantPlayerId = this.giantPlayerId === 1 ? 2 : 1;
          this.applyGiantTinySizes();
        }
        break;
      }

      case 'bumper-pinball': {
        for (const b of this.bumpers) {
          b.flash = Math.max(0, b.flash - dt * 4);
          for (const bot of [this.p1, this.p2]) {
            const dx = bot.x - b.x;
            const dy = bot.y - b.y;
            const d = Math.hypot(dx, dy);
            const minD = bot.radius + b.radius;
            if (d > 0.01 && d < minD) {
              const nx = dx / d;
              const ny = dy / d;
              bot.x = b.x + nx * minD;
              bot.y = b.y + ny * minD;
              const launchSpd = Math.max(820, Math.hypot(bot.vx, bot.vy) * 1.35);
              bot.vx = nx * launchSpd;
              bot.vy = ny * launchSpd;
              bot.scaleX = 1.35;
              bot.scaleY = 0.7;
              b.flash = 1;
              audio.play('coin', 1.3);
              juice.spawnRing(b.x, b.y, PALETTE.gold, 110, 0.25, 6);
              juice.addTrauma(0.2);
              input.rumble(0.4, 75);
            }
          }
        }
        break;
      }

      case 'meteor-shower': {
        this.meteorSpawnTimer -= dt;
        if (this.meteorSpawnTimer <= 0) {
          this.meteorSpawnTimer = 1.55;
          const ang = Math.random() * Math.PI * 2;
          const r = Math.random() * Math.max(120, this.activeArenaRadius - 90);
          this.meteors.push({
            x: ARENA_CX + Math.cos(ang) * r,
            y: ARENA_CY + Math.sin(ang) * r,
            radius: 78,
            timer: 1.15,
            maxTimer: 1.15,
          });
        }
        for (let i = this.meteors.length - 1; i >= 0; i--) {
          const m = this.meteors[i];
          m.timer -= dt;
          if (m.timer <= 0) {
            this.meteors.splice(i, 1);
            audio.play('explosion', 1.15);
            juice.addTrauma(0.35);
            juice.spawnBurst(m.x, m.y, '#FF6B4A', 22, 120, 480);
            juice.spawnRing(m.x, m.y, PALETTE.gold, m.radius * 1.6, 0.35, 8);
            input.rumble(0.5, 100);

            for (const bot of [this.p1, this.p2]) {
              const dx = bot.x - m.x;
              const dy = bot.y - m.y;
              const d = Math.hypot(dx, dy);
              if (d < m.radius + bot.radius + 25) {
                const ang = d > 1 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2;
                bot.vx += Math.cos(ang) * 920;
                bot.vy += Math.sin(ang) * 920;
                bot.hp = Math.max(0, bot.hp - 35);
              }
            }
          }
        }
        break;
      }

      case 'hot-potato': {
        this.hotPotatoPassCooldown = Math.max(0, this.hotPotatoPassCooldown - dt);
        const prevSec = Math.ceil(this.hotPotatoTimer);
        this.hotPotatoTimer -= dt;
        const curSec = Math.ceil(this.hotPotatoTimer);
        if (curSec < prevSec && curSec > 0) {
          audio.play('countdown', curSec <= 2 ? 1.25 : 0.95);
        }
        if (this.hotPotatoTimer <= 0) {
          const victim = this.hotPotatoHolder === 1 ? this.p1 : this.p2;
          const winner = this.hotPotatoHolder === 1 ? this.p2 : this.p1;
          victim.hp = 0;
          this.triggerKO(victim, winner, 'KA-BOOM!');
        }
        break;
      }

      case 'gravity-pulse': {
        this.gravityPulseTimer -= dt;
        if (this.gravityPulseTimer <= 0) {
          this.gravityPulseTimer = 4.0;
          audio.play('explosion', 1.35);
          juice.spawnRing(ARENA_CX, ARENA_CY, PALETTE.p1, this.activeArenaRadius + 80, 0.55, 14);
          juice.addTrauma(0.38);
          input.rumble(0.55, 120);

          for (const bot of [this.p1, this.p2]) {
            const ang = Math.atan2(bot.y - ARENA_CY, bot.x - ARENA_CX);
            bot.vx += Math.cos(ang) * 760;
            bot.vy += Math.sin(ang) * 760;
          }
        }
        break;
      }
    }
  }

  private updateArenaTiles(dt: number): void {
    const { audio, juice } = this.services;

    // Sudden Death Shrink after 15s!
    if (this.nextShrinkRing >= 2) {
      this.shrinkTimer -= dt;
      if (this.shrinkTimer <= 0) {
        const ringToWarn = this.nextShrinkRing;
        this.nextShrinkRing -= 1;
        this.shrinkTimer = 4.4;
        for (const tile of this.tiles) {
          if (tile.ring === ringToWarn && tile.state === 'solid') {
            tile.state = 'warning';
            tile.warnTimer = 1.9;
          }
        }
        audio.play('buzz', 1.3);
        juice.spawnText('SUDDEN DEATH SHRINK!', ARENA_CX, 210, PALETTE.amber, 40, 1.0);
      }
    }

    let maxIntactRing = 1;
    let shatteredAny = false;
    for (const tile of this.tiles) {
      if (tile.state === 'shattered') continue;
      if (tile.ring > maxIntactRing) maxIntactRing = tile.ring;

      // Floor tiles light up brightly beneath players!
      const d1 = Math.hypot(tile.x - this.p1.x, tile.y - this.p1.y);
      const d2 = Math.hypot(tile.x - this.p2.x, tile.y - this.p2.y);
      if (d1 < HEX_SIZE * 1.45) tile.glowP1 = Math.min(1, tile.glowP1 + dt * 9);
      else tile.glowP1 = Math.max(0, tile.glowP1 - dt * 2.4);

      if (d2 < HEX_SIZE * 1.45) tile.glowP2 = Math.min(1, tile.glowP2 + dt * 9);
      else tile.glowP2 = Math.max(0, tile.glowP2 - dt * 2.4);

      if (tile.state === 'warning') {
        tile.warnTimer -= dt;
        if (tile.warnTimer <= 0) {
          tile.state = 'shattered';
          shatteredAny = true;
          for (let s = 0; s < 3; s++) {
            this.shards.push({
              x: tile.x + (Math.random() - 0.5) * 32,
              y: tile.y + (Math.random() - 0.5) * 32,
              vx: (tile.x - ARENA_CX) * 0.45 + (Math.random() - 0.5) * 90,
              vy: -60 + Math.random() * 80,
              rot: Math.random() * Math.PI * 2,
              vRot: (Math.random() - 0.5) * 8,
              size: 14 + Math.random() * 14,
              scale: 1,
              color: s === 0 ? '#FF4D6D' : '#6366F1',
              alpha: 0.9,
            });
          }
        }
      }
    }

    if (shatteredAny) {
      audio.play('hitHeavy', 1.35);
      juice.addTrauma(0.26);
    }

    this.activeArenaRadius = (maxIntactRing + 0.5) * HEX_SIZE * 1.62;
  }

  private isBotOverSolidTile(bot: HoverBot): boolean {
    for (const tile of this.tiles) {
      if (tile.state === 'shattered') continue;
      if (Math.hypot(bot.x - tile.x, bot.y - tile.y) < HEX_SIZE * 1.06) {
        return true;
      }
    }
    return false;
  }

  private checkBotKO(victim: HoverBot, winner: HoverBot): void {
    if (this.phase !== 'FIGHT') return;
    if (victim.hp <= 0) {
      this.triggerKO(victim, winner, 'BONKED!');
      return;
    }
    if (!this.isBotOverSolidTile(victim)) {
      const isSelfKO = this.elapsed - victim.lastHitByRivalTime > 2.4;
      if (isSelfKO) victim.selfKOs += 1;
      const label = isSelfKO
        ? 'SELF-KO!'
        : this.activeMod.id === 'controls-swapped'
          ? 'BETRAYAL!'
          : 'RING OUT!';
      this.triggerKO(victim, winner, label);
    }
  }

  private triggerKO(victim: HoverBot, winner: HoverBot, label: string): void {
    const { audio, juice, input } = this.services;
    this.phase = 'KO_REPLAY';
    this.phaseTimer = 1.65;
    victim.falling = true;
    winner.crowns += 1;

    if (winner.nearEdgeRecently > 0 || winner.hp <= 30) {
      winner.clutches += 1;
    }

    // 0.6s dramatic slow-motion zoom + huge confetti/spark burst + booming KO SFX!
    juice.setSlowMo(0.28, 0.6);
    juice.setZoom(1.26, victim.x, victim.y, 7);
    juice.addTrauma(0.75);
    juice.flash(winner.color, 0.32, 3.2);
    juice.spawnBurst(victim.x, victim.y, victim.color, 34, 180, 720);
    juice.spawnConfetti(victim.x, victim.y, 44);
    juice.spawnRing(victim.x, victim.y, winner.color, 260, 0.5, 12);
    juice.spawnText(label, victim.x, Math.max(210, victim.y - 54), PALETTE.gold, 70, 1.35);

    audio.play('explosion', 0.82);
    audio.play('airhorn', 1.05);
    input.rumble(0.95, 320);
  }

  // =========================================================================
  // RENDERING — TACTILE NEO-ARCADE GLASS STADIUM
  // =========================================================================
  public render(ctx: CanvasRenderingContext2D): void {
    this.renderCosmicVoid(ctx);
    this.renderHexStadium(ctx);
    this.renderFallingShards(ctx);
    this.renderModifierArenaEffects(ctx);
    this.renderAfterimages(ctx);
    this.renderProjectiles(ctx);
    this.renderHoverBot(ctx, this.p1);
    this.renderHoverBot(ctx, this.p2);
    this.renderHotPotatoBomb(ctx);
    this.renderSwappedArrows(ctx);
    this.renderTopHUD(ctx);

    if (this.phase === 'ROULETTE') {
      this.renderRouletteBanner(ctx);
    } else if (this.phase === 'MATCH_OVER') {
      this.renderVictoryCeremony(ctx);
    }
  }

  private renderCosmicVoid(ctx: CanvasRenderingContext2D): void {
    const bg = ctx.createRadialGradient(ARENA_CX, ARENA_CY, 60, ARENA_CX, ARENA_CY, 1250);
    bg.addColorStop(0, '#1A1142');
    bg.addColorStop(0.55, '#0A0921');
    bg.addColorStop(1, '#040510');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Animated Cosmic Nebula Clouds
    const nebX1 = 520 + Math.sin(this.elapsed * 0.22) * 140;
    const nebY1 = 360 + Math.cos(this.elapsed * 0.18) * 90;
    drawAdditiveGlow(ctx, nebX1, nebY1, 460, '#7C3AED', 0.14);

    const nebX2 = 1420 + Math.cos(this.elapsed * 0.2) * 130;
    const nebY2 = 700 + Math.sin(this.elapsed * 0.25) * 90;
    drawAdditiveGlow(ctx, nebX2, nebY2, 440, '#EC4899', 0.12);

    drawAdditiveGlow(ctx, ARENA_CX, ARENA_CY, 560, this.activeMod.color, 0.08);

    // Parallax stars
    for (const s of this.stars) {
      ctx.save();
      ctx.globalAlpha = s.alpha * (0.75 + 0.25 * Math.sin(this.elapsed * 3 + s.x));
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderHexStadium(ctx: CanvasRenderingContext2D): void {
    const isIce = this.activeMod.id === 'ice-rink';

    // Stadium floating depth rim under intact tiles
    for (const tile of this.tiles) {
      if (tile.state === 'shattered') continue;
      ctx.save();
      ctx.translate(tile.x, tile.y + 12);
      this.traceHex(ctx, HEX_SIZE - 3);
      ctx.fillStyle = 'rgba(4, 6, 18, 0.65)';
      ctx.fill();
      ctx.restore();
    }

    // Glowing Glass Hex Tiles
    for (const tile of this.tiles) {
      if (tile.state === 'shattered') continue;

      ctx.save();
      ctx.translate(tile.x, tile.y);
      this.traceHex(ctx, HEX_SIZE - 2.5);

      let fill = isIce ? '#183652' : '#13173A';
      let stroke = isIce ? 'rgba(125, 211, 252, 0.55)' : 'rgba(99, 102, 241, 0.34)';
      let lw = 2;

      if (tile.state === 'warning') {
        const flash = 0.5 + 0.5 * Math.sin(this.elapsed * 22 + tile.crackSeed);
        fill = flash > 0.5 ? '#59162B' : '#451A12';
        stroke = flash > 0.5 ? '#FF2E7E' : '#FACC15';
        lw = 3.2;
      } else if (tile.glowP1 > 0.04 || tile.glowP2 > 0.04) {
        if (tile.glowP1 >= tile.glowP2) {
          fill = `rgba(0, 175, 220, ${0.18 + tile.glowP1 * 0.36})`;
          stroke = `rgba(0, 229, 255, ${0.4 + tile.glowP1 * 0.6})`;
          lw = 2.6;
        } else {
          fill = `rgba(230, 38, 118, ${0.18 + tile.glowP2 * 0.36})`;
          stroke = `rgba(255, 46, 126, ${0.4 + tile.glowP2 * 0.6})`;
          lw = 2.6;
        }
      }

      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();

      // Crack fracture lines on warning tiles!
      if (tile.state === 'warning') {
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-20, -14);
        ctx.lineTo(-2, 4);
        ctx.lineTo(18, -8);
        ctx.moveTo(-2, 4);
        ctx.lineTo(8, 22);
        ctx.stroke();
      }

      // Ice sparkle shimmer
      if (isIce && Math.sin(this.elapsed * 4 + tile.crackSeed) > 0.82) {
        ctx.fillStyle = 'rgba(224, 242, 254, 0.7)';
        ctx.beginPath();
        ctx.arc(Math.sin(tile.crackSeed) * 18, Math.cos(tile.crackSeed) * 14, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // Ricochet Lasers temporary arena energy wall ring!
    if (this.activeMod.id === 'ricochet-lasers') {
      withGlow(ctx, PALETTE.p2, 22, () => {
        ctx.strokeStyle = PALETTE.p2;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(ARENA_CX, ARENA_CY, this.activeArenaRadius - 10, 0, Math.PI * 2);
        ctx.stroke();
      });
    }
  }

  private traceHex(ctx: CanvasRenderingContext2D, size: number): void {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30);
      const px = Math.cos(a) * size;
      const py = Math.sin(a) * size;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  private renderFallingShards(ctx: CanvasRenderingContext2D): void {
    for (const sh of this.shards) {
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);
      ctx.scale(sh.scale, sh.scale);
      ctx.globalAlpha = sh.alpha;
      ctx.fillStyle = sh.color;
      ctx.beginPath();
      ctx.moveTo(0, -sh.size);
      ctx.lineTo(sh.size * 0.8, sh.size * 0.6);
      ctx.lineTo(-sh.size * 0.7, sh.size * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private renderModifierArenaEffects(ctx: CanvasRenderingContext2D): void {
    // Black Hole Center
    if (this.activeMod.id === 'black-hole') {
      ctx.save();
      ctx.translate(ARENA_CX, ARENA_CY);
      drawAdditiveGlow(ctx, 0, 0, 140, '#A855F7', 0.42);
      for (let r = 0; r < 3; r++) {
        ctx.save();
        ctx.rotate(this.elapsed * (2.5 + r) * (r % 2 === 0 ? 1 : -1));
        ctx.strokeStyle = r === 0 ? '#E879F9' : '#8B5CF6';
        ctx.lineWidth = 4 - r;
        ctx.setLineDash([28, 22]);
        ctx.beginPath();
        ctx.arc(0, 0, 38 + r * 24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#05030D';
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Bumper Pinball posts
    for (const b of this.bumpers) {
      const col = b.flash > 0.15 ? '#FFFFFF' : PALETTE.gold;
      drawAdditiveGlow(ctx, b.x, b.y, b.radius * 2.5, PALETTE.gold, 0.24 + b.flash * 0.4);
      ctx.save();
      ctx.fillStyle = '#1E153B';
      ctx.strokeStyle = col;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius + b.flash * 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.p2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Meteor Shower Target Reticles
    for (const m of this.meteors) {
      const progress = 1 - m.timer / m.maxTimer;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.fillStyle = `rgba(239, 68, 68, ${0.14 + progress * 0.3})`;
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Shrinking lock-in inner ring
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(6, m.radius * (1 - progress)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Gravity Reversal Pulse warning charge at center
    if (this.activeMod.id === 'gravity-pulse' && this.gravityPulseTimer < 1.1) {
      const p = 1 - this.gravityPulseTimer / 1.1;
      ctx.save();
      ctx.strokeStyle = PALETTE.p1;
      ctx.lineWidth = 5;
      ctx.globalAlpha = 0.3 + p * 0.7;
      ctx.beginPath();
      ctx.arc(ARENA_CX, ARENA_CY, 160 * (1 - p) + 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderAfterimages(ctx: CanvasRenderingContext2D): void {
    for (const img of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = img.alpha * 0.5;
      ctx.fillStyle = img.color;
      ctx.beginPath();
      ctx.arc(img.x, img.y, img.radius * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderProjectiles(ctx: CanvasRenderingContext2D): void {
    for (const pr of this.projectiles) {
      ctx.save();
      if (pr.trail.length > 1) {
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = pr.isLaser ? 7 : 5;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(pr.trail[0].x, pr.trail[0].y);
        for (let k = 1; k < pr.trail.length; k++) {
          ctx.lineTo(pr.trail[k].x, pr.trail[k].y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      withGlow(ctx, pr.color, 18, () => {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();
    }
  }

  private renderHoverBot(ctx: CanvasRenderingContext2D, bot: HoverBot): void {
    if (bot.fallScale <= 0.02) return;

    ctx.save();
    ctx.translate(bot.x, bot.y);
    ctx.scale(bot.fallScale, bot.fallScale);

    // Thruster glow
    drawAdditiveGlow(ctx, 0, 0, bot.radius * 2.4, bot.color, 0.3);

    // Orbiting 3-shot Blaster Ammo Pips!
    for (let i = 0; i < 3; i++) {
      const a = this.elapsed * 2.8 + (i / 3) * Math.PI * 2;
      const ox = Math.cos(a) * (bot.radius + 16);
      const oy = Math.sin(a) * (bot.radius + 16);
      const filled = i < bot.ammo;
      ctx.fillStyle = filled ? bot.color : 'rgba(255,255,255,0.12)';
      ctx.strokeStyle = filled ? '#FFFFFF' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(ox, oy, filled ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Apply squash & stretch oriented along aim angle
    ctx.save();
    ctx.rotate(bot.aimAngle);
    ctx.scale(bot.scaleX, bot.scaleY);

    // Bot Outer Neon Shell
    withGlow(ctx, bot.color, bot.dashTimer > 0 ? 28 : 16, () => {
      const bodyGrad = createLinearGrad(ctx, -bot.radius, -bot.radius, bot.radius, bot.radius, [
        { offset: 0, color: '#1E254D' },
        { offset: 1, color: '#0B0E24' },
      ]);
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = bot.dashTimer > 0 ? '#FFFFFF' : bot.color;
      ctx.lineWidth = bot.dashTimer > 0 ? 6.5 : 5;
      ctx.beginPath();
      ctx.arc(0, 0, bot.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Aim bumper chevron nose
    ctx.fillStyle = bot.color;
    ctx.beginPath();
    ctx.moveTo(bot.radius + 7, 0);
    ctx.lineTo(bot.radius - 7, -10);
    ctx.lineTo(bot.radius - 7, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Expressive Animated Eyes! (upright in world space, looking along aimAngle)
    const lookX = Math.cos(bot.aimAngle) * 7;
    const lookY = Math.sin(bot.aimAngle) * 6;
    const fierce = bot.dashTimer > 0 || bot.windupTimer > 0;
    const panic = bot.panicLevel > 0.45 && !fierce;
    const eyeScale = bot.radius / bot.baseRadius;

    ctx.save();
    ctx.scale(eyeScale, eyeScale);
    for (const ex of [-11, 11]) {
      const jitterX = panic ? (Math.random() - 0.5) * 3 : 0;
      const jitterY = panic ? (Math.random() - 0.5) * 3 : 0;

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(
        ex + lookX * 0.4,
        -2 + lookY * 0.4,
        panic ? 9.5 : 7.5,
        fierce ? 5.5 : panic ? 10.5 : 8.5,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.fillStyle = '#070918';
      ctx.beginPath();
      ctx.arc(
        ex + lookX * 0.85 + jitterX,
        -2 + lookY * 0.85 + jitterY,
        panic ? 3.2 : 4.2,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Fierce angled eyebrows when dashing!
      if (fierce) {
        ctx.strokeStyle = bot.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(ex - 7, ex < 0 ? -12 : -6);
        ctx.lineTo(ex + 7, ex < 0 ? -6 : -12);
        ctx.stroke();
      }
    }

    // Panic sweat drop!
    if (panic) {
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(24, -18 + Math.sin(this.elapsed * 18) * 3, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Compact HP arc below bot when damaged
    if (bot.hp < bot.maxHp) {
      const hpRatio = Math.max(0, bot.hp / bot.maxHp);
      drawRoundedRect(ctx, -26, bot.radius + 12, 52, 7, 3.5, 'rgba(0,0,0,0.55)');
      drawRoundedRect(
        ctx,
        -26,
        bot.radius + 12,
        52 * hpRatio,
        7,
        3.5,
        hpRatio > 0.4 ? bot.color : '#EF4444'
      );
    }

    // Speech Bubble Taunt!
    if (bot.tauntTimer > 0) {
      const pop = Math.min(1, bot.tauntTimer * 5);
      ctx.save();
      ctx.translate(0, -bot.radius - 42);
      ctx.scale(pop, pop);
      drawRoundedRect(ctx, -56, -22, 112, 38, 14, '#FFFFFF', bot.color, 3);
      drawOutlinedText(ctx, bot.tauntText, 0, -2, {
        font: '900 18px "Outfit", sans-serif',
        fill: '#0B0D20',
      });
      ctx.restore();
    }

    ctx.restore();
  }

  private renderHotPotatoBomb(ctx: CanvasRenderingContext2D): void {
    if (this.activeMod.id !== 'hot-potato' || this.phase !== 'FIGHT') return;
    const holder = this.hotPotatoHolder === 1 ? this.p1 : this.p2;
    const urgency = 1 - Math.max(0, this.hotPotatoTimer / 6.0);
    const pulse = 1 + Math.sin(this.elapsed * (10 + urgency * 24)) * (0.1 + urgency * 0.14);

    ctx.save();
    ctx.translate(holder.x, holder.y - holder.radius - 26);
    ctx.scale(pulse, pulse);

    // Cartoon bomb sphere
    ctx.fillStyle = urgency > 0.65 ? '#DC2626' : '#1E293B';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Fuse spark
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.quadraticCurveTo(10, -32, 18, -28);
    ctx.stroke();
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.arc(18, -28, 5 + Math.random() * 4, 0, Math.PI * 2);
    ctx.fill();

    drawOutlinedText(ctx, this.hotPotatoTimer.toFixed(1), 0, 1, {
      font: '900 15px "JetBrains Mono", monospace',
      fill: '#FFFFFF',
    });
    ctx.restore();
  }

  private renderSwappedArrows(ctx: CanvasRenderingContext2D): void {
    if (this.activeMod.id !== 'controls-swapped' || this.swapBannerTimer <= 0) return;
    const alpha = Math.min(1, this.swapBannerTimer * 1.4);
    const bob = Math.sin(this.elapsed * 16) * 10;

    ctx.save();
    ctx.globalAlpha = alpha;
    // P1 controls Coral bot (p2)
    drawOutlinedText(ctx, 'P1 CONTROLS THIS! ▼', this.p2.x, this.p2.y - 78 + bob, {
      font: '900 24px "Outfit", sans-serif',
      fill: PALETTE.p1,
      stroke: '#070918',
      strokeWidth: 6,
    });
    // P2 controls Cyan bot (p1)
    drawOutlinedText(ctx, 'P2 CONTROLS THIS! ▼', this.p1.x, this.p1.y - 78 + bob, {
      font: '900 24px "Outfit", sans-serif',
      fill: PALETTE.p2,
      stroke: '#070918',
      strokeWidth: 6,
    });
    ctx.restore();
  }

  private renderTopHUD(ctx: CanvasRenderingContext2D): void {
    drawRoundedRect(
      ctx,
      54,
      20,
      LOGICAL_WIDTH - 108,
      78,
      20,
      'rgba(10, 12, 32, 0.86)',
      'rgba(255, 255, 255, 0.12)',
      1.8
    );

    // Left: P1 Label + 4 Golden Crowns
    drawOutlinedText(ctx, 'P1', 102, 59, {
      font: '900 32px "Outfit", sans-serif',
      fill: PALETTE.p1,
      align: 'left',
    });
    for (let i = 0; i < CROWNS_TO_WIN; i++) {
      this.drawCrown(ctx, 182 + i * 54, 59, 18, i < this.p1.crowns);
    }

    // Center: Round & Active Modifier Display
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`ROUND ${this.roundNumber}  ·  FIRST TO ${CROWNS_TO_WIN} CROWNS`, LOGICAL_WIDTH * 0.5, 42);

    drawOutlinedText(ctx, this.activeMod.name, LOGICAL_WIDTH * 0.5, 70, {
      font: '900 23px "Outfit", sans-serif',
      fill: this.activeMod.color,
    });

    // Right: 4 Golden Crowns + P2 Label + Pause Cue
    for (let i = 0; i < CROWNS_TO_WIN; i++) {
      this.drawCrown(ctx, 1480 + i * 54, 59, 18, i < this.p2.crowns);
    }
    drawOutlinedText(ctx, 'P2', 1716, 59, {
      font: '900 32px "Outfit", sans-serif',
      fill: PALETTE.p2,
      align: 'left',
    });

    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('ESC Pause', LOGICAL_WIDTH - 76, 59);
  }

  private drawCrown(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    earned: boolean
  ): void {
    ctx.save();
    ctx.translate(x, y);
    if (earned) {
      ctx.shadowColor = PALETTE.gold;
      ctx.shadowBlur = 14;
    }
    ctx.fillStyle = earned ? PALETTE.gold : 'rgba(255, 255, 255, 0.1)';
    ctx.strokeStyle = earned ? '#B45309' : 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-size, size * 0.65);
    ctx.lineTo(-size * 1.1, -size * 0.45);
    ctx.lineTo(-size * 0.4, 0);
    ctx.lineTo(0, -size * 0.8);
    ctx.lineTo(size * 0.4, 0);
    ctx.lineTo(size * 1.1, -size * 0.45);
    ctx.lineTo(size, size * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private renderRouletteBanner(ctx: CanvasRenderingContext2D): void {
    const shown = MODIFIERS[this.rouletteDisplayIdx];
    const locked = this.phaseTimer < 0.9;

    ctx.save();
    ctx.fillStyle = 'rgba(6, 8, 22, 0.68)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const bannerH = 240;
    const bannerY = LOGICAL_HEIGHT * 0.5 - bannerH * 0.5;
    const grad = createLinearGrad(ctx, 0, bannerY, LOGICAL_WIDTH, bannerY, [
      { offset: 0, color: 'rgba(12, 15, 38, 0.92)' },
      { offset: 0.5, color: 'rgba(24, 28, 68, 0.98)' },
      { offset: 1, color: 'rgba(12, 15, 38, 0.92)' },
    ]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, bannerY, LOGICAL_WIDTH, bannerH);

    // Neon top & bottom stripes
    ctx.fillStyle = shown.color;
    ctx.fillRect(0, bannerY, LOGICAL_WIDTH, 5);
    ctx.fillRect(0, bannerY + bannerH - 5, LOGICAL_WIDTH, 5);

    ctx.fillStyle = PALETTE.gold;
    ctx.font = '800 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      locked ? `ROUND ${this.roundNumber} MODIFIER LOCKED!` : `ROUND ${this.roundNumber}  ·  MODIFIER ROULETTE`,
      LOGICAL_WIDTH * 0.5,
      bannerY + 48
    );

    const popScale = locked ? 1.06 + Math.sin(this.elapsed * 18) * 0.03 : 1;
    ctx.save();
    ctx.translate(LOGICAL_WIDTH * 0.5, bannerY + 124);
    ctx.scale(popScale, popScale);
    drawOutlinedText(ctx, shown.name, 0, 0, {
      font: '900 66px "Outfit", sans-serif',
      fill: shown.color,
      stroke: '#070918',
      strokeWidth: 8,
    });
    ctx.restore();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(shown.desc, LOGICAL_WIDTH * 0.5, bannerY + 194);
    ctx.restore();
  }

  private renderVictoryCeremony(ctx: CanvasRenderingContext2D): void {
    const ease = 1 - Math.pow(1 - this.victoryAnim, 3);
    const winner = this.matchWinnerId === 1 ? this.p1 : this.p2;
    const loser = this.matchWinnerId === 1 ? this.p2 : this.p1;

    ctx.save();
    ctx.fillStyle = `rgba(6, 8, 22, ${0.84 * ease})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const cardW = 1040;
    const cardH = 740;
    ctx.translate(LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5);
    ctx.scale(0.9 + 0.1 * ease, 0.9 + 0.1 * ease);
    ctx.translate(-cardW * 0.5, -cardH * 0.5);

    drawRoundedRect(ctx, 0, 0, cardW, cardH, 30, 'rgba(15, 19, 46, 0.96)', winner.color, 4);

    // Champion Header
    ctx.fillStyle = PALETTE.gold;
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CHAOS ARENA CHAMPION', cardW * 0.5, 58);

    drawOutlinedText(ctx, `PLAYER ${winner.id} WINS!`, cardW * 0.5, 114, {
      font: '900 62px "Outfit", sans-serif',
      fill: winner.color,
    });

    // Neon Victory Podium
    const podX = cardW * 0.5;
    const podY = 330;
    drawAdditiveGlow(ctx, podX, podY - 50, 170, winner.color, 0.34);
    drawRoundedRect(ctx, podX - 110, podY, 220, 86, [18, 18, 6, 6], '#1C224F', winner.color, 3);
    drawOutlinedText(ctx, `${winner.crowns} - ${loser.crowns}`, podX, podY + 44, {
      font: '900 32px "JetBrains Mono", monospace',
      fill: PALETTE.gold,
    });

    // Celebrating Winner Bot on Podium
    const bounce = Math.abs(Math.sin(this.elapsed * 6.5)) * 22;
    ctx.save();
    ctx.translate(podX, podY - 46 - bounce);
    withGlow(ctx, winner.color, 24, () => {
      ctx.fillStyle = '#141A3E';
      ctx.strokeStyle = winner.color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
    // Happy eyes
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-13, -4, 8, 0, Math.PI * 2);
    ctx.arc(13, -4, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#070918';
    ctx.beginPath();
    ctx.arc(-13, -5, 4, 0, Math.PI * 2);
    ctx.arc(13, -5, 4, 0, Math.PI * 2);
    ctx.fill();
    // Floating Golden Crown
    this.drawCrown(ctx, 0, -64, 24, true);
    ctx.restore();

    // 4-Column Match Stats
    const mostDashWinner =
      this.p1.dashesUsed >= this.p2.dashesUsed
        ? `P1 (${this.p1.dashesUsed})`
        : `P2 (${this.p2.dashesUsed})`;
    const totalClutches = this.p1.clutches + this.p2.clutches;
    const totalSelfKOs = this.p1.selfKOs + this.p2.selfKOs;

    const stats = [
      { label: 'Most Dashes', val: mostDashWinner, col: PALETTE.p1 },
      { label: 'Closest Clutches', val: String(totalClutches), col: PALETTE.gold },
      { label: 'Self-KOs', val: String(totalSelfKOs), col: PALETTE.p2 },
      { label: 'Epic Clashes', val: String(this.totalClashes), col: PALETTE.emerald },
    ];
    const sw = (cardW - 140 - 48) / 4;
    stats.forEach((st, idx) => {
      const sx = 70 + idx * (sw + 16);
      drawRoundedRect(ctx, sx, 466, sw, 102, 16, 'rgba(255,255,255,0.05)', 'rgba(255,255,255,0.12)', 1.5);
      drawOutlinedText(ctx, st.val, sx + sw * 0.5, 504, {
        font: '900 30px "JetBrains Mono", monospace',
        fill: st.col,
      });
      ctx.fillStyle = PALETTE.textMuted;
      ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(st.label, sx + sw * 0.5, 544);
    });

    // Quick REMATCH! Button with Hold L2+R2 Fill
    const progress = Math.min(1, this.rematchHoldTimer / 0.65);
    const btnX = cardW * 0.5 - 230;
    const btnY = 612;
    const btnW = 460;
    const btnH = 72;
    const btnGrad = createLinearGrad(ctx, btnX, btnY, btnX + btnW, btnY, [
      { offset: 0, color: PALETTE.p1 },
      { offset: 1, color: PALETTE.p2 },
    ]);
    drawRoundedRect(ctx, btnX, btnY, btnW, btnH, 18, 'rgba(255,255,255,0.08)', btnGrad, 3);
    if (progress > 0.01) {
      drawRoundedRect(ctx, btnX + 4, btnY + 4, (btnW - 8) * progress, btnH - 8, 14, btnGrad);
    }
    drawOutlinedText(
      ctx,
      progress > 0.01 ? `REMATCH... ${Math.round(progress * 100)}%` : 'REMATCH!  HOLD L2 + R2  ·  SPACE',
      cardW * 0.5,
      btnY + btnH * 0.5 + 1,
      {
        font: '900 22px "Outfit", sans-serif',
        fill: '#FFFFFF',
      }
    );

    ctx.restore();
  }
}
