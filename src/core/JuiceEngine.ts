export type ParticleKind = 'circle' | 'spark' | 'ring' | 'smoke' | 'confetti' | 'ember';
export type FeedbackTier = 'small' | 'medium' | 'heavy';

export interface FeedbackTierOptions {
  /** Optional primary actor id to freeze via per-actor micro-hitstop instead of global hitstop */
  actorId?: string | number;
  /** Optional secondary actor id (e.g. victim/target) for reciprocal micro-hitstop */
  secondaryActorId?: string | number;
  /** Optional directional angle (radians) for medium/heavy spark bursts */
  angle?: number;
  /** Optional directional spread (radians) when angle is specified */
  spread?: number;
  /** Set false to suppress hit-stop for this tier trigger */
  hitStop?: boolean;
  /** Force global hit-stop even when actorId is supplied */
  useGlobalHitStop?: boolean;
}

interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  drag: number;
  gravity: number;
  rotation: number;
  vRot: number;
  wobblePhase: number;
  strokeWidth: number;
}

interface FloatingText {
  text: string;
  x: number;
  y: number;
  vy: number;
  color: string;
  outline: string;
  size: number;
  life: number;
  maxLife: number;
  tilt: number;
}

export interface SpawnParticleOptions {
  kind: ParticleKind;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  size?: number;
  endSize?: number;
  color?: string;
  alpha?: number;
  life?: number;
  drag?: number;
  gravity?: number;
  rotation?: number;
  vRot?: number;
  strokeWidth?: number;
}

const POOL_SIZE = 720;

export class JuiceEngine {
  // Camera state
  public trauma = 0;
  public traumaDecay = 1.85;
  public zoom = 1;
  public targetZoom = 1;
  public zoomSpeed = 6;
  public focusX = 960;
  public focusY = 540;
  public targetFocusX = 960;
  public targetFocusY = 540;

  // Time manipulation
  public timeScale = 1;
  private targetTimeScale = 1;
  private slowMoTimer = 0;
  public freezeTimer = 0;
  private readonly actorFreezeTimers = new Map<string, number>();

  // Screen flash
  private flashAlpha = 0;
  private flashColor = '#FFFFFF';
  private flashDecay = 3.5;

  // Shake phase clock
  private clock = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;
  private shakeRotation = 0;

  // Pooled particles + floating text
  private readonly pool: Particle[] = [];
  private poolCursor = 0;
  private readonly floatingTexts: FloatingText[] = [];

  constructor() {
    for (let i = 0; i < POOL_SIZE; i++) {
      this.pool.push({
        active: false,
        kind: 'circle',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 6,
        endSize: 0,
        color: '#FFFFFF',
        alpha: 1,
        life: 0,
        maxLife: 1,
        drag: 0.96,
        gravity: 0,
        rotation: 0,
        vRot: 0,
        wobblePhase: 0,
        strokeWidth: 3,
      });
    }
  }

  public reset(): void {
    this.trauma = 0;
    this.zoom = 1;
    this.targetZoom = 1;
    this.focusX = 960;
    this.focusY = 540;
    this.targetFocusX = 960;
    this.targetFocusY = 540;
    this.timeScale = 1;
    this.targetTimeScale = 1;
    this.slowMoTimer = 0;
    this.freezeTimer = 0;
    this.actorFreezeTimers.clear();
    this.flashAlpha = 0;
    this.floatingTexts.length = 0;
    for (let i = 0; i < POOL_SIZE; i++) {
      this.pool[i].active = false;
    }
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public setZoom(target: number, focusX = 960, focusY = 540, speed = 6): void {
    this.targetZoom = Math.max(0.75, Math.min(1.6, target));
    this.targetFocusX = focusX;
    this.targetFocusY = focusY;
    this.zoomSpeed = speed;
  }

  public hitStop(durationSeconds: number): void {
    this.freezeTimer = Math.max(this.freezeTimer, durationSeconds);
  }

  /**
   * Triggers a micro-hitstop freeze for a single actor (in milliseconds)
   * while leaving the rest of the world running smoothly.
   */
  public triggerActorFreeze(id: string | number, ms: number): void {
    const seconds = Math.max(0, ms) * 0.001;
    if (seconds <= 0) return;
    const key = String(id);
    const prev = this.actorFreezeTimers.get(key) ?? 0;
    if (seconds > prev) {
      this.actorFreezeTimers.set(key, seconds);
    }
  }

  /** Returns true while the given actor has an active micro-hitstop freeze. */
  public isActorFrozen(id: string | number): boolean {
    return (this.actorFreezeTimers.get(String(id)) ?? 0) > 0;
  }

  /**
   * Proportional feedback helper calibrated to small / medium / heavy impact tiers:
   * - small: 0.12 trauma, 3 particles, no hit-stop
   * - medium: 0.32 trauma, 50ms hit-stop (per-actor if actorId given), 9 directional sparks, subtle flash
   * - heavy: 0.68 trauma, 90ms hit-stop (per-actor if actorId given), 20 particles + radial ring, flash + brief recoil slow-mo
   */
  public triggerFeedbackTier(
    tier: FeedbackTier,
    x: number,
    y: number,
    color = '#FFD166',
    options?: FeedbackTierOptions
  ): void {
    const allowHitStop = options?.hitStop !== false;
    const applyHitStop = (ms: number): void => {
      if (!allowHitStop || ms <= 0) return;
      if (options?.actorId !== undefined && !options.useGlobalHitStop) {
        this.triggerActorFreeze(options.actorId, ms);
        if (options.secondaryActorId !== undefined) {
          this.triggerActorFreeze(options.secondaryActorId, ms);
        }
      } else {
        this.hitStop(ms * 0.001);
      }
    };

    switch (tier) {
      case 'small': {
        this.addTrauma(0.12);
        this.spawnBurst(x, y, color, 3, 70, 190);
        break;
      }
      case 'medium': {
        this.addTrauma(0.32);
        applyHitStop(50);
        const spread = options?.angle !== undefined ? (options.spread ?? Math.PI * 0.75) : Math.PI * 2;
        this.spawnSparks(x, y, color, 9, options?.angle, spread);
        this.flash(color, 0.14, 5.5);
        break;
      }
      case 'heavy': {
        this.addTrauma(0.68);
        applyHitStop(90);
        const spread = options?.angle !== undefined ? (options.spread ?? Math.PI * 0.9) : Math.PI * 2;
        this.spawnSparks(x, y, color, 12, options?.angle, spread);
        this.spawnBurst(x, y, color, 8, 160, 480);
        this.spawnRing(x, y, color, 180, 0.4, 8);
        this.flash(color, 0.24, 4.2);
        this.setSlowMo(0.45, 0.16);
        break;
      }
    }
  }

  public setSlowMo(scale: number, durationSeconds: number): void {
    this.timeScale = Math.max(0.05, Math.min(1, scale));
    this.targetTimeScale = this.timeScale;
    this.slowMoTimer = Math.max(this.slowMoTimer, durationSeconds);
  }

  public flash(color = '#FFFFFF', alpha = 0.35, decay = 3.6): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
    this.flashDecay = decay;
  }

  /**
   * Steps camera, hit-stop, slow-mo, particles, and floating text.
   * Returns the effective scaled `simDt` to pass to game simulation.
   */
  public step(rawDt: number): number {
    this.clock += rawDt;

    // Decay trauma smoothly
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - this.traumaDecay * rawDt);
    }

    // Smooth deterministic multi-harmonic trauma shake
    const shake = this.trauma * this.trauma;
    const t = this.clock * 48;
    const nX = Math.sin(t * 1.13) * 0.6 + Math.sin(t * 2.71 + 1.4) * 0.4;
    const nY = Math.cos(t * 1.37 + 0.5) * 0.6 + Math.sin(t * 2.29 + 2.7) * 0.4;
    const nR = Math.sin(t * 1.67 + 2.1) * 0.7 + Math.cos(t * 3.11) * 0.3;

    this.shakeOffsetX = nX * 38 * shake;
    this.shakeOffsetY = nY * 32 * shake;
    this.shakeRotation = nR * 0.038 * shake;

    // Smooth camera zoom + focus interpolation
    const lerpFactor = 1 - Math.exp(-this.zoomSpeed * rawDt);
    this.zoom += (this.targetZoom - this.zoom) * lerpFactor;
    this.focusX += (this.targetFocusX - this.focusX) * lerpFactor;
    this.focusY += (this.targetFocusY - this.focusY) * lerpFactor;

    // Screen flash decay
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - this.flashDecay * rawDt);
    }

    // Slow-mo countdown
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      if (this.slowMoTimer <= 0) {
        this.targetTimeScale = 1;
      }
    }
    this.timeScale += (this.targetTimeScale - this.timeScale) * Math.min(1, rawDt * 8);

    // Hit-stop freeze
    let simDt = rawDt * this.timeScale;
    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - rawDt);
      simDt = 0;
    }

    // Per-actor micro-hitstop timers always tick in real time so freezes release predictably
    if (this.actorFreezeTimers.size > 0) {
      for (const [id, remaining] of this.actorFreezeTimers) {
        const next = remaining - rawDt;
        if (next <= 0) {
          this.actorFreezeTimers.delete(id);
        } else {
          this.actorFreezeTimers.set(id, next);
        }
      }
    }

    // Particles still tick slightly during hit-stop (at 20%) so impacts feel electric
    const fxDt = simDt > 0 ? simDt : rawDt * 0.2;
    this.updateParticles(fxDt);
    this.updateFloatingTexts(rawDt);

    return simDt;
  }

  private updateParticles(dt: number): void {
    const dragStep = dt * 60;
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }

      const d = Math.pow(p.drag, dragStep);
      p.vx *= d;
      p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
      p.wobblePhase += dt * 11;
    }
  }

  private updateFloatingTexts(dt: number): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.92, dt * 60);
    }
  }

  public spawnParticle(opts: SpawnParticleOptions): void {
    // Find next slot in circular pool
    let p = this.pool[this.poolCursor];
    this.poolCursor = (this.poolCursor + 1) % POOL_SIZE;

    p.active = true;
    p.kind = opts.kind;
    p.x = opts.x;
    p.y = opts.y;
    p.vx = opts.vx ?? 0;
    p.vy = opts.vy ?? 0;
    p.size = opts.size ?? 8;
    p.endSize = opts.endSize ?? (opts.kind === 'ring' ? 120 : opts.kind === 'smoke' ? 42 : 0);
    p.color = opts.color ?? '#00E5FF';
    p.alpha = opts.alpha ?? 1;
    p.maxLife = opts.life ?? 0.55;
    p.life = p.maxLife;
    p.drag = opts.drag ?? 0.95;
    p.gravity = opts.gravity ?? 0;
    p.rotation = opts.rotation ?? Math.random() * Math.PI * 2;
    p.vRot = opts.vRot ?? 0;
    p.wobblePhase = Math.random() * Math.PI * 2;
    p.strokeWidth = opts.strokeWidth ?? 5;
  }

  public spawnBurst(
    x: number,
    y: number,
    color: string,
    count = 16,
    speedMin = 120,
    speedMax = 460
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      this.spawnParticle({
        kind: i % 3 === 0 ? 'spark' : 'circle',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 4 + Math.random() * 6,
        endSize: 0,
        color,
        life: 0.32 + Math.random() * 0.3,
        drag: 0.93,
      });
    }
  }

  public spawnSparks(
    x: number,
    y: number,
    color: string,
    count = 14,
    baseAngle?: number,
    spread = Math.PI * 2
  ): void {
    for (let i = 0; i < count; i++) {
      const angle =
        baseAngle !== undefined
          ? baseAngle + (Math.random() - 0.5) * spread
          : Math.random() * Math.PI * 2;
      const speed = 260 + Math.random() * 540;
      this.spawnParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 16 + Math.random() * 18,
        endSize: 3,
        color,
        life: 0.22 + Math.random() * 0.24,
        drag: 0.91,
      });
    }
  }

  public spawnRing(
    x: number,
    y: number,
    color: string,
    endRadius = 150,
    life = 0.42,
    strokeWidth = 7
  ): void {
    this.spawnParticle({
      kind: 'ring',
      x,
      y,
      size: 12,
      endSize: endRadius,
      color,
      life,
      strokeWidth,
      drag: 1,
    });
  }

  public spawnSmoke(x: number, y: number, color = 'rgba(220,232,255,0.55)', count = 5): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 25 + Math.random() * 75;
      this.spawnParticle({
        kind: 'smoke',
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 18,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        size: 12 + Math.random() * 10,
        endSize: 38 + Math.random() * 24,
        color,
        alpha: 0.52,
        life: 0.55 + Math.random() * 0.4,
        drag: 0.95,
        gravity: -25,
      });
    }
  }

  public spawnConfetti(x: number, y: number, count = 28): void {
    const palette = ['#00E5FF', '#FF2E7E', '#FFD166', '#22E58A', '#A855F7', '#FFFFFF'];
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      const speed = 220 + Math.random() * 520;
      this.spawnParticle({
        kind: 'confetti',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        size: 9 + Math.random() * 7,
        endSize: 8,
        color: palette[i % palette.length],
        life: 1.0 + Math.random() * 0.75,
        drag: 0.96,
        gravity: 540,
        vRot: (Math.random() - 0.5) * 14,
      });
    }
  }

  public spawnEmbers(x: number, y: number, color = '#FF9F43', count = 10): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 160;
      this.spawnParticle({
        kind: 'ember',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        size: 4 + Math.random() * 5,
        endSize: 1,
        color,
        life: 0.55 + Math.random() * 0.55,
        drag: 0.97,
        gravity: -75,
      });
    }
  }

  public spawnText(
    text: string,
    x: number,
    y: number,
    color = '#FFD166',
    size = 44,
    life = 0.95
  ): void {
    this.floatingTexts.push({
      text,
      x,
      y,
      vy: -115,
      color,
      outline: '#090A1A',
      size,
      life,
      maxLife: life,
      tilt: (Math.random() - 0.5) * 0.14,
    });
  }

  public applyCamera(ctx: CanvasRenderingContext2D, width = 1920, height = 1080): void {
    ctx.save();
    const cx = width * 0.5;
    const cy = height * 0.5;
    ctx.translate(cx + this.shakeOffsetX, cy + this.shakeOffsetY);
    if (Math.abs(this.shakeRotation) > 0.0001) {
      ctx.rotate(this.shakeRotation);
    }
    if (Math.abs(this.zoom - 1) > 0.0005) {
      ctx.scale(this.zoom, this.zoom);
    }
    ctx.translate(-this.focusX, -this.focusY);
  }

  public restoreCamera(ctx: CanvasRenderingContext2D): void {
    ctx.restore();
  }

  public renderParticles(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    let additiveActive = false;

    // Pass 1: standard particles
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.pool[i];
      if (!p.active || p.kind === 'ember') continue;

      const t = 1 - p.life / p.maxLife;
      const curSize = p.size + (p.endSize - p.size) * t;
      const alpha = Math.max(0, p.alpha * (1 - t * t));

      ctx.globalAlpha = alpha;

      switch (p.kind) {
        case 'circle': {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, curSize), 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'spark': {
          const speed = Math.hypot(p.vx, p.vy);
          const angle = speed > 1 ? Math.atan2(p.vy, p.vx) : p.rotation;
          const len = Math.max(4, curSize * (0.7 + Math.min(1.5, speed / 350)));
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1.5, 3.6 * (1 - t));
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - Math.cos(angle) * len, p.y - Math.sin(angle) * len);
          ctx.stroke();
          break;
        }
        case 'ring': {
          const easeOut = 1 - Math.pow(1 - t, 3);
          const radius = p.size + (p.endSize - p.size) * easeOut;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, p.strokeWidth * (1 - t));
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1, radius), 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'smoke': {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1, curSize), 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'confetti': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          const flip = Math.cos(p.wobblePhase);
          ctx.scale(1, Math.max(0.2, Math.abs(flip)));
          ctx.fillStyle = p.color;
          ctx.fillRect(-curSize * 0.65, -curSize * 0.4, curSize * 1.3, curSize * 0.8);
          ctx.restore();
          break;
        }
      }
    }

    // Pass 2: additive embers
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.pool[i];
      if (!p.active || p.kind !== 'ember') continue;

      if (!additiveActive) {
        ctx.globalCompositeOperation = 'lighter';
        additiveActive = true;
      }

      const t = 1 - p.life / p.maxLife;
      const curSize = Math.max(1, p.size + (p.endSize - p.size) * t);
      const alpha = Math.max(0, p.alpha * (1 - t));

      ctx.globalAlpha = alpha * 0.45;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, curSize * 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(p.x, p.y, curSize * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  public renderFloatingTexts(ctx: CanvasRenderingContext2D): void {
    if (this.floatingTexts.length === 0) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < this.floatingTexts.length; i++) {
      const ft = this.floatingTexts[i];
      const progress = 1 - ft.life / ft.maxLife;

      // Elastic overshoot pop-in
      let scale = 1;
      if (progress < 0.18) {
        const p = progress / 0.18;
        scale = 0.25 + 1.05 * Math.sin(p * Math.PI * 0.68);
      } else if (progress < 0.3) {
        const p = (progress - 0.18) / 0.12;
        scale = 1.22 - 0.22 * p;
      }

      const alpha = progress > 0.72 ? Math.max(0, 1 - (progress - 0.72) / 0.28) : 1;

      ctx.save();
      ctx.translate(ft.x, ft.y);
      ctx.rotate(ft.tilt);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;

      ctx.font = `900 ${ft.size}px "Outfit", system-ui, sans-serif`;
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(6, ft.size * 0.18);

      // Drop shadow
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 6;
      ctx.strokeStyle = ft.outline;
      ctx.strokeText(ft.text, 0, 0);

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  public renderScreenFlash(ctx: CanvasRenderingContext2D, width = 1920, height = 1080): void {
    if (this.flashAlpha <= 0.005) return;
    ctx.save();
    ctx.globalAlpha = this.flashAlpha;
    ctx.fillStyle = this.flashColor;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}
