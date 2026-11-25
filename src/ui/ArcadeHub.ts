import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PALETTE,
  createLinearGrad,
  drawAdditiveGlow,
  drawIKArm,
  drawOutlinedText,
  drawRoundedRect,
  drawSynthGrid,
  pathRoundedRect,
  pointInRect,
  solveTwoBoneIK,
  withGlow,
} from '../core/RenderUtils';
import { GAME_CATALOG, type EngineServices, type GameId, type GameMetadata } from '../games/IGame';

interface BokehOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  sides: number;
  rotation: number;
  vRot: number;
}

const CARD_W = 536;
const CARD_H = 516;
const CARD_GAP = 44;
const CARD_START_X = (LOGICAL_WIDTH - (CARD_W * 3 + CARD_GAP * 2)) / 2;
const CARD_Y = 148;
const HOLD_DURATION = 0.8;

const MUTE_BTN = { x: 1684, y: 36, w: 172, h: 48 };
const TUTORIAL_BTN = { x: 1474, y: 36, w: 196, h: 48 };

export class ArcadeHub {
  private readonly services: EngineServices;
  private readonly onLaunchGame: (id: GameId) => void;
  private readonly onOpenTutorial: (id: GameId) => void;

  private elapsed = 0;
  private selectedIndex = 0;
  private readonly cardAnim = [1, 0, 0];
  private holdTimer = 0;
  private launchTriggered = false;
  private muteHover = false;
  private tutorialHover = false;
  private hoveredCardIndex = -1;

  private readonly bokehOrbs: BokehOrb[] = [];

  constructor(
    services: EngineServices,
    onLaunchGame: (id: GameId) => void,
    onOpenTutorial: (id: GameId) => void
  ) {
    this.services = services;
    this.onLaunchGame = onLaunchGame;
    this.onOpenTutorial = onOpenTutorial;
    this.initBokeh();
  }

  public getSelectedGameId(): GameId {
    return GAME_CATALOG[this.selectedIndex].id;
  }

  private initBokeh(): void {
    const colors = [PALETTE.p1, PALETTE.p2, PALETTE.violet, PALETTE.gold];
    for (let i = 0; i < 20; i++) {
      this.bokehOrbs.push({
        x: Math.random() * LOGICAL_WIDTH,
        y: Math.random() * LOGICAL_HEIGHT,
        vx: (Math.random() - 0.5) * 24,
        vy: -10 - Math.random() * 22,
        radius: 24 + Math.random() * 68,
        color: colors[i % colors.length],
        alpha: 0.05 + Math.random() * 0.09,
        sides: i % 3 === 0 ? 6 : 0,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.35,
      });
    }
  }

  public onEnter(): void {
    this.holdTimer = 0;
    this.launchTriggered = false;
    this.services.audio.stopChargeHum();
  }

  public update(dt: number): void {
    const { input, audio, juice } = this.services;
    this.elapsed += dt;

    // Floating bokeh drift
    for (const orb of this.bokehOrbs) {
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;
      orb.rotation += orb.vRot * dt;
      if (orb.y < -orb.radius * 2) {
        orb.y = LOGICAL_HEIGHT + orb.radius * 2;
        orb.x = Math.random() * LOGICAL_WIDTH;
      }
      if (orb.x < -orb.radius * 2) orb.x = LOGICAL_WIDTH + orb.radius * 2;
      if (orb.x > LOGICAL_WIDTH + orb.radius * 2) orb.x = -orb.radius * 2;
    }

    // Card navigation via either stick or keyboard
    if (input.system.navLeft) {
      this.selectedIndex = (this.selectedIndex + GAME_CATALOG.length - 1) % GAME_CATALOG.length;
      audio.play('uiMove', 0.96);
      input.rumble(0.14, 35);
    } else if (input.system.navRight) {
      this.selectedIndex = (this.selectedIndex + 1) % GAME_CATALOG.length;
      audio.play('uiMove', 1.06);
      input.rumble(0.14, 35);
    }

    // Pointer hover & click on Tutorial button, Mute button, and Game Cards
    this.muteHover =
      input.pointer.isInside &&
      pointInRect(input.pointer.x, input.pointer.y, MUTE_BTN.x, MUTE_BTN.y, MUTE_BTN.w, MUTE_BTN.h);

    this.tutorialHover =
      input.pointer.isInside &&
      pointInRect(
        input.pointer.x,
        input.pointer.y,
        TUTORIAL_BTN.x,
        TUTORIAL_BTN.y,
        TUTORIAL_BTN.w,
        TUTORIAL_BTN.h
      );

    if (this.muteHover && input.pointer.justPressed) {
      audio.toggleMute();
    }

    if ((this.tutorialHover && input.pointer.justPressed) || input.system.tutorial.justPressed) {
      this.onOpenTutorial(GAME_CATALOG[this.selectedIndex].id);
      return;
    }

    this.hoveredCardIndex = -1;
    for (let i = 0; i < GAME_CATALOG.length; i++) {
      const cx = CARD_START_X + i * (CARD_W + CARD_GAP);
      if (
        input.pointer.isInside &&
        pointInRect(input.pointer.x, input.pointer.y, cx, CARD_Y - 16, CARD_W, CARD_H + 16)
      ) {
        this.hoveredCardIndex = i;
        if (input.pointer.justPressed) {
          if (this.selectedIndex !== i) {
            this.selectedIndex = i;
            audio.play('uiMove', 1.05);
          } else {
            this.triggerLaunch();
          }
        }
      }
    }

    // Smooth card focus spring
    for (let i = 0; i < this.cardAnim.length; i++) {
      const target = i === this.selectedIndex ? 1 : 0;
      this.cardAnim[i] += (target - this.cardAnim[i]) * Math.min(1, dt * 12);
    }

    // Calibration widget interactive taunt bursts right on the Hub
    if (input.p1.taunt.justPressed) {
      audio.play('coin', 1.05);
      juice.spawnSparks(886, 868, PALETTE.p1, 12);
      juice.spawnText('P1 READY!', 840, 815, PALETTE.p1, 30, 0.75);
      input.rumble(0.2, 55);
    }
    if (input.p2.taunt.justPressed) {
      audio.play('coin', 1.25);
      juice.spawnSparks(1062, 858, PALETTE.p2, 12);
      juice.spawnText('P2 READY!', 1080, 815, PALETTE.p2, 30, 0.75);
      input.rumble(0.2, 55);
    }
    if (input.p1.secondary.justPressed) {
      audio.play('uiMove', 1.25);
    }
    if (input.p2.secondary.justPressed) {
      audio.play('uiMove', 0.85);
    }

    // --- Dual Ready-Up Launch (Hold L2 + R2 together for 0.8s, or press Space / Enter) ---
    if (!this.launchTriggered) {
      const bothTriggersHeld = input.p1.primary.pressed && input.p2.primary.pressed;

      if (input.system.space.justPressed || (input.system.enter.justPressed && !input.p1.primary.pressed)) {
        this.triggerLaunch();
        return;
      }

      if (bothTriggersHeld) {
        this.holdTimer = Math.min(HOLD_DURATION, this.holdTimer + dt);
        const progress = this.holdTimer / HOLD_DURATION;
        audio.updateChargeHum(progress);

        if (Math.random() < 0.45 + progress * 0.45) {
          const angle = Math.random() * Math.PI * 2;
          const dist = 54 + (1 - progress) * 30;
          juice.spawnParticle({
            kind: 'spark',
            x: 960 + Math.cos(angle) * dist,
            y: 868 + Math.sin(angle) * dist,
            vx: -Math.cos(angle) * 140,
            vy: -Math.sin(angle) * 140,
            size: 12,
            color: Math.cos(angle) < 0 ? PALETTE.p1 : PALETTE.p2,
            life: 0.22,
          });
        }

        if (progress > 0.25) {
          juice.addTrauma(dt * (0.35 + progress * 0.55));
        }

        if (this.holdTimer >= HOLD_DURATION) {
          this.triggerLaunch();
        }
      } else {
        if (this.holdTimer > 0) {
          this.holdTimer = Math.max(0, this.holdTimer - dt * 2.8);
          if (this.holdTimer <= 0.01) {
            audio.stopChargeHum();
          } else {
            audio.updateChargeHum(this.holdTimer / HOLD_DURATION);
          }
        } else {
          audio.stopChargeHum();
        }
      }
    }
  }

  private triggerLaunch(): void {
    if (this.launchTriggered) return;
    this.launchTriggered = true;
    const { audio, juice, input } = this.services;
    const selected = GAME_CATALOG[this.selectedIndex];

    audio.stopChargeHum();
    audio.play('uiConfirm', 1);
    audio.play('airhorn', 1.12);
    juice.spawnConfetti(960, 820, 36);
    juice.spawnRing(960, 868, selected.accentColor, 260, 0.45, 10);
    juice.flash('#FFFFFF', 0.25, 3.8);
    input.rumble(0.7, 170);

    this.onLaunchGame(selected.id);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    this.renderBackground(ctx);
    this.renderTopBar(ctx);
    this.renderGameCards(ctx);
    this.renderCalibrationDock(ctx);
  }

  private renderBackground(ctx: CanvasRenderingContext2D): void {
    // Deep indigo radial atmosphere
    const bg = ctx.createRadialGradient(960, 360, 60, 960, 540, 1250);
    bg.addColorStop(0, '#171A46');
    bg.addColorStop(0.55, '#0D102C');
    bg.addColorStop(1, '#060714');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Animated synth-grid floor receding to horizon
    drawSynthGrid(
      ctx,
      0,
      0,
      LOGICAL_WIDTH,
      LOGICAL_HEIGHT,
      this.elapsed,
      0.56,
      'rgba(99, 102, 241, 0.18)',
      'rgba(0, 229, 255, 0.22)'
    );

    // Floating glowing bokeh shapes
    ctx.save();
    for (const orb of this.bokehOrbs) {
      ctx.save();
      ctx.translate(orb.x, orb.y);
      ctx.rotate(orb.rotation);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = orb.alpha;

      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, orb.radius);
      grad.addColorStop(0, orb.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;

      ctx.beginPath();
      if (orb.sides === 6) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const rx = Math.cos(a) * orb.radius;
          const ry = Math.sin(a) * orb.radius;
          if (i === 0) ctx.moveTo(rx, ry);
          else ctx.lineTo(rx, ry);
        }
        ctx.closePath();
      } else {
        ctx.arc(0, 0, orb.radius, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Subtle edge vignette
    const vig = ctx.createRadialGradient(960, 540, 520, 960, 540, 1180);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(3, 4, 14, 0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  private renderTopBar(ctx: CanvasRenderingContext2D): void {
    // Subtle translucent header band
    ctx.fillStyle = 'rgba(8, 10, 26, 0.62)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, 112);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.fillRect(0, 111, LOGICAL_WIDTH, 1.5);

    // --- Brand Mark (Left) ---
    this.drawMiniLogoIcon(ctx, 86, 56);
    drawOutlinedText(ctx, 'ONE-PAD', 124, 57, {
      font: '900 34px "Outfit", sans-serif',
      fill: '#FFFFFF',
      align: 'left',
      shadowColor: 'rgba(0, 229, 255, 0.3)',
      shadowBlur: 16,
    });
    const partyGrad = createLinearGrad(ctx, 286, 38, 430, 74, [
      { offset: 0, color: PALETTE.p1 },
      { offset: 0.52, color: PALETTE.p2 },
      { offset: 1, color: PALETTE.gold },
    ]);
    drawOutlinedText(ctx, 'PARTY', 284, 57, {
      font: '900 34px "Outfit", sans-serif',
      fill: partyGrad,
      align: 'left',
    });

    // --- Controller Connection Status Badge (Center) ---
    const { status } = this.services.input;
    const pulse = 0.55 + 0.45 * Math.sin(this.elapsed * 5.2);
    const badgeW = status.connected ? 470 : 510;
    const badgeH = 48;
    const badgeX = LOGICAL_WIDTH * 0.5 - badgeW * 0.5;
    const badgeY = 32;

    const statusColor = status.connected ? PALETTE.emerald : PALETTE.amber;
    const bgTint = status.connected ? 'rgba(34, 229, 138, 0.11)' : 'rgba(255, 183, 3, 0.11)';
    const borderTint = status.connected ? 'rgba(34, 229, 138, 0.48)' : 'rgba(255, 183, 3, 0.48)';

    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 24, bgTint, borderTint, 1.8);

    // Real-time pulsing hardware connection dot
    const dotX = badgeX + 26;
    const dotY = badgeY + badgeH * 0.5;
    ctx.save();
    ctx.fillStyle = statusColor;
    ctx.globalAlpha = 0.25 + pulse * 0.35;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 11 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const statusText = status.connected
      ? `${status.name}  ·  Split-Pad Ready`
      : 'Connect Controller or Press Any Key';

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(statusText, badgeX + 48, dotY + 1);

    // --- Tutorial Button (Right-Center) ---
    drawRoundedRect(
      ctx,
      TUTORIAL_BTN.x,
      TUTORIAL_BTN.y,
      TUTORIAL_BTN.w,
      TUTORIAL_BTN.h,
      14,
      this.tutorialHover ? 'rgba(0, 229, 255, 0.2)' : 'rgba(0, 229, 255, 0.09)',
      this.tutorialHover ? PALETTE.p1 : 'rgba(0, 229, 255, 0.36)',
      1.6
    );
    ctx.fillStyle = PALETTE.p1;
    ctx.font = '800 16px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Tutorial  [T]', TUTORIAL_BTN.x + TUTORIAL_BTN.w * 0.5, TUTORIAL_BTN.y + 25);

    // --- Mute Button (Right) ---
    const muted = this.services.audio.isMuted;
    drawRoundedRect(
      ctx,
      MUTE_BTN.x,
      MUTE_BTN.y,
      MUTE_BTN.w,
      MUTE_BTN.h,
      14,
      this.muteHover ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.06)',
      this.muteHover ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.14)',
      1.5
    );

    // Speaker icon
    const sx = MUTE_BTN.x + 26;
    const sy = MUTE_BTN.y + MUTE_BTN.h * 0.5;
    ctx.save();
    ctx.fillStyle = muted ? PALETTE.p2 : PALETTE.p1;
    ctx.beginPath();
    ctx.moveTo(sx - 8, sy - 5);
    ctx.lineTo(sx - 2, sy - 5);
    ctx.lineTo(sx + 5, sy - 11);
    ctx.lineTo(sx + 5, sy + 11);
    ctx.lineTo(sx - 2, sy + 5);
    ctx.lineTo(sx - 8, sy + 5);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = muted ? PALETTE.p2 : PALETTE.p1;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    if (muted) {
      ctx.beginPath();
      ctx.moveTo(sx + 10, sy - 5);
      ctx.lineTo(sx + 18, sy + 5);
      ctx.moveTo(sx + 18, sy - 5);
      ctx.lineTo(sx + 10, sy + 5);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(sx + 7, sy, 6, -0.75, 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx + 7, sy, 11, -0.75, 0.75);
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(muted ? 'Muted  [M]' : 'Sound  [M]', MUTE_BTN.x + 56, sy + 1);
  }

  private drawMiniLogoIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    ctx.save();
    ctx.translate(cx, cy);
    // Left Cyan Half
    withGlow(ctx, PALETTE.p1, 10, () => {
      drawRoundedRect(ctx, -26, -15, 24, 30, [11, 3, 3, 11], PALETTE.p1);
    });
    // Right Coral Half
    withGlow(ctx, PALETTE.p2, 10, () => {
      drawRoundedRect(ctx, 2, -15, 24, 30, [3, 11, 11, 3], PALETTE.p2);
    });
    ctx.fillStyle = '#0B0D20';
    ctx.beginPath();
    ctx.arc(-14, -2, 4.5, 0, Math.PI * 2);
    ctx.arc(14, 3, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private renderGameCards(ctx: CanvasRenderingContext2D): void {
    // Draw unselected cards first, selected card last so its glow sits cleanly on top
    const drawOrder = [0, 1, 2].sort((a, b) => this.cardAnim[a] - this.cardAnim[b]);

    for (const i of drawOrder) {
      const game = GAME_CATALOG[i];
      const focus = this.cardAnim[i];
      const baseX = CARD_START_X + i * (CARD_W + CARD_GAP);
      const liftY = -14 * focus;
      const scale = 0.965 + 0.055 * focus;

      ctx.save();
      const centerX = baseX + CARD_W * 0.5;
      const centerY = CARD_Y + CARD_H * 0.5 + liftY;
      ctx.translate(centerX, centerY);
      ctx.scale(scale, scale);
      ctx.translate(-CARD_W * 0.5, -CARD_H * 0.5);

      // Selected ambient aura
      if (focus > 0.04) {
        ctx.save();
        ctx.shadowColor = game.accentColor;
        ctx.shadowBlur = 42 * focus;
        drawRoundedRect(ctx, 0, 0, CARD_W, CARD_H, 26, 'rgba(18, 22, 54, 0.95)');
        ctx.restore();
      }

      // Card body surface
      const cardGrad = createLinearGrad(ctx, 0, 0, 0, CARD_H, [
        { offset: 0, color: focus > 0.5 ? '#1B2050' : '#131639' },
        { offset: 1, color: '#0C0E26' },
      ]);
      const borderGrad =
        focus > 0.25
          ? createLinearGrad(ctx, 0, 0, CARD_W, CARD_H, [
              { offset: 0, color: game.accentColor },
              { offset: 1, color: game.secondaryColor },
            ])
          : this.hoveredCardIndex === i
            ? 'rgba(255, 255, 255, 0.28)'
            : 'rgba(255, 255, 255, 0.1)';

      drawRoundedRect(ctx, 0, 0, CARD_W, CARD_H, 26, cardGrad, borderGrad, focus > 0.25 ? 3 : 1.5);

      // --- Procedural Animated Thumbnail Frame ---
      const thumbX = 18;
      const thumbY = 18;
      const thumbW = CARD_W - 36;
      const thumbH = 282;

      ctx.save();
      pathRoundedRect(ctx, thumbX, thumbY, thumbW, thumbH, 16);
      ctx.clip();
      this.renderThumbnail(ctx, game, thumbX, thumbY, thumbW, thumbH, focus);
      ctx.restore();

      // Inner thumbnail crisp bezel
      drawRoundedRect(ctx, thumbX, thumbY, thumbW, thumbH, 16, undefined, 'rgba(255,255,255,0.12)', 1.5);

      // --- Typography & Metadata (Zero-Pill Clean Hierarchy) ---
      const textLeft = 26;

      // Quiet genre + mode kicker with typographic dot separator
      ctx.fillStyle = focus > 0.4 ? game.accentColor : PALETTE.textMuted;
      ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${game.genre}  ·  ${game.mode}`, textLeft, 328);

      // Title
      drawOutlinedText(ctx, game.title, textLeft, 368, {
        font: '900 35px "Outfit", sans-serif',
        fill: '#FFFFFF',
        align: 'left',
      });

      // Subtitle
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(game.subtitle, textLeft, 404);

      // Hairline divider
      ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.fillRect(textLeft, 426, CARD_W - textLeft * 2, 1.5);

      // Split-Pad Player Roles
      this.renderRoleLine(ctx, textLeft, 456, 'P1', PALETTE.p1, game.p1Role);
      this.renderRoleLine(ctx, textLeft, 488, 'P2', PALETTE.p2, game.p2Role);

      // Active Selection Indicator Arrow at bottom right
      if (focus > 0.35) {
        ctx.save();
        ctx.globalAlpha = focus;
        drawOutlinedText(ctx, 'SELECTED', CARD_W - 26, 328, {
          font: '800 13px "JetBrains Mono", monospace',
          fill: PALETTE.gold,
          align: 'right',
        });
        ctx.restore();
      }

      ctx.restore();
    }
  }

  private renderRoleLine(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    tag: string,
    color: string,
    role: string
  ): void {
    ctx.fillStyle = color;
    ctx.font = '800 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, x, y);

    ctx.fillStyle = '#D8E2F5';
    ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(role, x + 36, y);
  }

  private renderThumbnail(
    ctx: CanvasRenderingContext2D,
    game: GameMetadata,
    x: number,
    y: number,
    w: number,
    h: number,
    focus: number
  ): void {
    const t = this.elapsed * (0.8 + focus * 0.45);
    ctx.save();
    ctx.translate(x, y);

    if (game.id === 'panic-drift') {
      this.drawPanicDriftThumb(ctx, w, h, t);
    } else if (game.id === 'chaos-arena') {
      this.drawChaosArenaThumb(ctx, w, h, t);
    } else {
      this.drawClumsyChefThumb(ctx, w, h, t);
    }

    ctx.restore();
  }

  private drawPanicDriftThumb(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void {
    // Synthwave sky gradient
    const sky = createLinearGrad(ctx, 0, 0, 0, h, [
      { offset: 0, color: '#0D0B2B' },
      { offset: 0.48, color: '#3B155F' },
      { offset: 0.54, color: '#FF2E7E' },
      { offset: 1, color: '#0A0D24' },
    ]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Striped synthwave sun
    const sunX = w * 0.5;
    const sunY = h * 0.44;
    const sunGrad = createLinearGrad(ctx, sunX, sunY - 56, sunX, sunY + 46, [
      { offset: 0, color: '#FFD166' },
      { offset: 1, color: '#FF2E7E' },
    ]);
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 54, 0, Math.PI * 2);
    ctx.fill();

    // Sun cutout stripes
    ctx.fillStyle = '#2B1149';
    for (let sy = sunY + 6; sy < sunY + 52; sy += 11) {
      ctx.fillRect(sunX - 58, sy, 116, 3.5);
    }

    // Horizon grid road
    ctx.fillStyle = '#0D1030';
    ctx.fillRect(0, h * 0.5, w, h * 0.5);
    drawSynthGrid(ctx, 0, 0, w, h, t * 2.2, 0.5, 'rgba(0, 229, 255, 0.28)', 'rgba(255, 46, 126, 0.55)');

    // Drifting cyan interceptor car
    const carX = w * 0.38 + Math.sin(t * 2.1) * 72;
    const carY = h * 0.72 + Math.cos(t * 1.4) * 14;
    const driftTilt = Math.cos(t * 2.1) * 0.28;

    // Tire smoke ribbons
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.5)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(carX - 24, carY + 14);
    ctx.quadraticCurveTo(carX - 80, carY + 38, carX - 135, carY + 26 + Math.sin(t * 5) * 10);
    ctx.stroke();

    // Laser beam firing toward drone
    const droneX = w * 0.76 + Math.sin(t * 2.7) * 28;
    const droneY = h * 0.34 + Math.cos(t * 3.1) * 18;
    const turretAng = Math.atan2(droneY - carY, droneX - carX);

    const pulseLaser = (t * 2.8) % 1;
    const bx = carX + (droneX - carX) * pulseLaser;
    const by = carY + (droneY - carY) * pulseLaser;
    withGlow(ctx, PALETTE.p2, 12, () => {
      ctx.strokeStyle = PALETTE.p2;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx - Math.cos(turretAng) * 22, by - Math.sin(turretAng) * 22);
      ctx.lineTo(bx + Math.cos(turretAng) * 12, by + Math.sin(turretAng) * 12);
      ctx.stroke();
    });

    // Target hex drone
    ctx.save();
    ctx.translate(droneX, droneY);
    ctx.rotate(t * 2.5);
    ctx.fillStyle = '#1B143A';
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const r = k % 2 === 0 ? 22 : 14;
      if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Car hull
    ctx.save();
    ctx.translate(carX, carY);
    ctx.rotate(driftTilt);
    withGlow(ctx, PALETTE.p1, 14, () => {
      drawRoundedRect(ctx, -38, -20, 76, 40, 11, '#102145', PALETTE.p1, 3);
    });
    drawRoundedRect(ctx, 8, -13, 18, 26, 5, 'rgba(0, 229, 255, 0.45)');
    ctx.restore();

    // Turret on top
    ctx.save();
    ctx.translate(carX, carY);
    ctx.rotate(turretAng);
    drawRoundedRect(ctx, 4, -4, 30, 8, 4, PALETTE.p2);
    ctx.fillStyle = '#24143D';
    ctx.strokeStyle = PALETTE.p2;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawChaosArenaThumb(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 20, w * 0.5, h * 0.5, 260);
    bg.addColorStop(0, '#221349');
    bg.addColorStop(1, '#09091D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.52;
    const octR = 116;

    // Octagon platform
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      if (i === 0) ctx.moveTo(Math.cos(a) * octR, Math.sin(a) * octR);
      else ctx.lineTo(Math.cos(a) * octR, Math.sin(a) * octR);
    }
    ctx.closePath();
    ctx.fillStyle = '#161B3F';
    ctx.fill();
    withGlow(ctx, PALETTE.p2, 16, () => {
      ctx.strokeStyle = '#FF4D94';
      ctx.lineWidth = 4;
      ctx.stroke();
    });
    ctx.restore();

    // Periodic clash animation
    const cycle = (t * 0.95) % 1;
    const approach = cycle < 0.45 ? cycle / 0.45 : 1 - (cycle - 0.45) / 0.55;
    const ease = Math.sin(approach * Math.PI * 0.5);
    const sep = 68 - ease * 43;

    const p1x = cx - sep;
    const p1y = cy + Math.sin(t * 2) * 10;
    const p2x = cx + sep;
    const p2y = cy - Math.sin(t * 2) * 10;

    // Impact shockwave ring right after collision
    if (cycle >= 0.42 && cycle < 0.85) {
      const rp = (cycle - 0.42) / 0.43;
      ctx.save();
      ctx.globalAlpha = 1 - rp;
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 5 * (1 - rp);
      ctx.beginPath();
      ctx.arc(cx, cy, 18 + rp * 82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Golden pinball posts
    const posts = [
      [cx, cy - 66],
      [cx, cy + 66],
    ];
    for (const [px, py] of posts) {
      ctx.fillStyle = '#1D193B';
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // P1 & P2 Strikers
    for (const [sx, sy, col, label] of [
      [p1x, p1y, PALETTE.p1, 'P1'],
      [p2x, p2y, PALETTE.p2, 'P2'],
    ] as const) {
      withGlow(ctx, col, 14, () => {
        ctx.fillStyle = '#0F1533';
        ctx.strokeStyle = col;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 23, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      drawOutlinedText(ctx, label, sx, sy + 1, {
        font: '900 16px "Outfit", sans-serif',
        fill: '#FFFFFF',
      });
    }
  }

  private drawClumsyChefThumb(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void {
    const bg = createLinearGrad(ctx, 0, 0, 0, h, [
      { offset: 0, color: '#21193B' },
      { offset: 1, color: '#140F28' },
    ]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const counterY = h * 0.78;
    const bob = Math.sin(t * 3.8) * 3;

    // Chef torso & head
    drawRoundedRect(ctx, cx - 48, 136 + bob, 96, 100, 32, '#F8FAFC', '#0F172A', 4);
    ctx.fillStyle = '#F6C6A5';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, 114 + bob, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Toque hat
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx - 16, 68 + bob, 18, 0, Math.PI * 2);
    ctx.arc(cx + 16, 68 + bob, 18, 0, Math.PI * 2);
    ctx.arc(cx, 60 + bob, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, cx - 26, 75 + bob, 52, 15, 5, '#FFFFFF', '#0F172A', 3);

    // Mustache & eyes
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(cx - 10, 110 + bob, 3.5, 0, Math.PI * 2);
    ctx.arc(cx + 10, 110 + bob, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3E2723';
    ctx.beginPath();
    ctx.ellipse(cx - 9, 124 + bob, 11, 5, -0.2, 0, Math.PI * 2);
    ctx.ellipse(cx + 9, 124 + bob, 11, 5, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Counter & grill glow
    drawRoundedRect(ctx, 24, counterY, w - 48, 64, 12, '#5E3D35', '#8C5C4B', 3);
    drawRoundedRect(ctx, 56, counterY - 6, 132, 14, 5, '#20263B', '#475569', 2);
    drawAdditiveGlow(ctx, 122, counterY - 4, 70, '#FF6B4A', 0.28);

    // Brass bell
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.arc(w - 86, counterY - 2, 18, Math.PI, 0);
    ctx.fill();

    // Live 2-Bone IK Chef Arms juggling a sizzling patty!
    const lTargetX = cx - 120 + Math.cos(t * 2.8) * 38;
    const lTargetY = counterY - 40 + Math.sin(t * 2.8) * 26;
    const rTargetX = cx + 120 + Math.sin(t * 2.4) * 38;
    const rTargetY = counterY - 42 + Math.cos(t * 2.4) * 26;

    const leftIK = solveTwoBoneIK(cx - 42, 156, lTargetX, lTargetY, 92, 90, -1);
    const rightIK = solveTwoBoneIK(cx + 42, 156, rTargetX, rTargetY, 92, 90, 1);

    // Tossed patty arc
    const arcT = (t * 0.85) % 1;
    const px = 122 + (w - 150 - 122) * arcT;
    const py = counterY - 28 - Math.sin(arcT * Math.PI) * 115;
    ctx.fillStyle = '#A85525';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(px, py, 20, 11, arcT * Math.PI * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    drawIKArm(ctx, cx - 42, 156, leftIK, {
      sleeveColor: '#F8FAFC',
      cuffColor: PALETTE.p1,
      skinColor: '#F6C6A5',
      gloveColor: PALETTE.p1,
      thickness: 14,
    });
    drawIKArm(ctx, cx + 42, 156, rightIK, {
      sleeveColor: '#F8FAFC',
      cuffColor: PALETTE.p2,
      skinColor: '#F6C6A5',
      gloveColor: PALETTE.p2,
      thickness: 14,
    });
  }

  private renderCalibrationDock(ctx: CanvasRenderingContext2D): void {
    const dockX = CARD_START_X;
    const dockY = 702;
    const dockW = CARD_W * 3 + CARD_GAP * 2;
    const dockH = 342;

    const dockBorder = createLinearGrad(ctx, dockX, dockY, dockX + dockW, dockY, [
      { offset: 0, color: 'rgba(0, 229, 255, 0.45)' },
      { offset: 0.48, color: 'rgba(255, 255, 255, 0.14)' },
      { offset: 0.52, color: 'rgba(255, 255, 255, 0.14)' },
      { offset: 1, color: 'rgba(255, 46, 126, 0.45)' },
    ]);

    drawRoundedRect(ctx, dockX, dockY, dockW, dockH, 26, 'rgba(12, 15, 38, 0.86)', dockBorder, 2);

    const { p1, p2 } = this.services.input;
    const lbl = this.services.input.getButtonLabels();

    // --- Left Side: Player 1 Status & Controls ---
    this.renderPlayerReadyColumn(ctx, {
      x: dockX + 36,
      y: dockY + 28,
      width: 440,
      title: 'PLAYER 1 · LEFT HALF',
      color: PALETTE.p1,
      triggerLabel: `${lbl.p1Primary} READY`,
      triggerValue: p1.primaryValue,
      triggerActive: p1.primary.pressed,
      secondaryLabel: lbl.p1Secondary,
      secondaryActive: p1.secondary.pressed,
      tauntLabel: lbl.p1Taunt.toUpperCase(),
      tauntActive: p1.taunt.pressed,
      stickMag: Math.hypot(p1.moveX, p1.moveY),
      keyboardHint: `Keyboard: WASD · Shift/E (${lbl.p1Primary}) · Q (${lbl.p1Secondary}) · 1 (Cheer)`,
      alignRight: false,
    });

    // --- Right Side: Player 2 Status & Controls ---
    this.renderPlayerReadyColumn(ctx, {
      x: dockX + dockW - 36 - 440,
      y: dockY + 28,
      width: 440,
      title: 'PLAYER 2 · RIGHT HALF',
      color: PALETTE.p2,
      triggerLabel: `${lbl.p2Primary} READY`,
      triggerValue: p2.primaryValue,
      triggerActive: p2.primary.pressed,
      secondaryLabel: lbl.p2Secondary,
      secondaryActive: p2.secondary.pressed,
      tauntLabel: lbl.p2Taunt.toUpperCase(),
      tauntActive: p2.taunt.pressed,
      stickMag: Math.hypot(p2.moveX, p2.moveY),
      keyboardHint: `Keyboard: Arrows · Enter / / (${lbl.p2Primary}) · O / . (${lbl.p2Secondary}) · 0`,
      alignRight: true,
    });

    // --- Center: Stylized Split-Controller Vector Calibration Diagram ---
    this.renderSplitControllerWidget(ctx, 960, 862);
  }

  private renderPlayerReadyColumn(
    ctx: CanvasRenderingContext2D,
    opts: {
      x: number;
      y: number;
      width: number;
      title: string;
      color: string;
      triggerLabel: string;
      triggerValue: number;
      triggerActive: boolean;
      secondaryLabel: string;
      secondaryActive: boolean;
      tauntLabel: string;
      tauntActive: boolean;
      stickMag: number;
      keyboardHint: string;
      alignRight: boolean;
    }
  ): void {
    const { x, y, width, color } = opts;

    // Header
    ctx.fillStyle = color;
    ctx.font = '900 22px "Outfit", sans-serif';
    ctx.textAlign = opts.alignRight ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.title, opts.alignRight ? x + width : x, y + 18);

    // Analog L2/R2 Ready Bar
    const barY = y + 58;
    const barH = 44;
    drawRoundedRect(
      ctx,
      x,
      barY,
      width,
      barH,
      12,
      'rgba(255, 255, 255, 0.05)',
      opts.triggerActive ? color : 'rgba(255, 255, 255, 0.14)',
      opts.triggerActive ? 2.5 : 1.5
    );

    const fillW = Math.max(0, Math.min(1, opts.triggerValue)) * (width - 8);
    if (fillW > 2) {
      const fx = opts.alignRight ? x + width - 4 - fillW : x + 4;
      drawRoundedRect(ctx, fx, barY + 4, fillW, barH - 8, 9, color);
    }

    drawOutlinedText(
      ctx,
      opts.triggerActive ? `${opts.triggerLabel}  ·  LOCKED IN!` : `HOLD ${opts.triggerLabel}`,
      x + width * 0.5,
      barY + barH * 0.5 + 1,
      {
        font: '800 17px "Outfit", sans-serif',
        fill: opts.triggerActive ? '#090B1A' : '#E2E8F0',
      }
    );

    // Compact live input indicators row
    const indY = y + 130;
    const boxW = 136;
    const boxGap = 16;
    const items = [
      { label: 'STICK', active: opts.stickMag > 0.1 },
      { label: opts.secondaryLabel, active: opts.secondaryActive },
      { label: opts.tauntLabel, active: opts.tauntActive },
    ];

    items.forEach((item, idx) => {
      const bx = x + idx * (boxW + boxGap);
      drawRoundedRect(
        ctx,
        bx,
        indY,
        boxW,
        42,
        10,
        item.active ? color : 'rgba(255, 255, 255, 0.04)',
        item.active ? '#FFFFFF' : 'rgba(255, 255, 255, 0.12)',
        1.5
      );
      ctx.fillStyle = item.active ? '#080A1A' : '#94A3C4';
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.label, bx + boxW * 0.5, indY + 22);
    });

    // Analog value & keyboard fallback reference
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = opts.alignRight ? 'right' : 'left';
    ctx.fillText(opts.keyboardHint, opts.alignRight ? x + width : x, y + 210);

    // Subtle analog percentage telemetry
    ctx.fillStyle = 'rgba(148, 163, 196, 0.72)';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(
      `TRIGGER ${Math.round(opts.triggerValue * 100)}%   ·   STICK ${Math.round(opts.stickMag * 100)}%`,
      opts.alignRight ? x + width : x,
      y + 240
    );
  }

  private renderSplitControllerWidget(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number
  ): void {
    const { p1, p2 } = this.services.input;
    const lbl = this.services.input.getButtonLabels();
    const chargeProgress = Math.min(1, this.holdTimer / HOLD_DURATION);

    ctx.save();
    ctx.translate(cx, cy);

    // Soft dual ambient glow beneath controller
    drawAdditiveGlow(ctx, -110, 0, 155, PALETTE.p1, 0.14 + p1.primaryValue * 0.14);
    drawAdditiveGlow(ctx, 110, 0, 155, PALETTE.p2, 0.14 + p2.primaryValue * 0.14);

    // --- L2 & R2 Analog Triggers (Top Corners) ---
    const l2Drop = p1.primaryValue * 7;
    const r2Drop = p2.primaryValue * 7;

    // L2 Trigger tab
    ctx.save();
    drawRoundedRect(
      ctx,
      -172,
      -116 + l2Drop,
      78,
      26,
      [12, 12, 4, 4],
      'rgba(0, 229, 255, 0.14)',
      PALETTE.p1,
      p1.primary.pressed ? 3 : 1.8
    );
    if (p1.primaryValue > 0.02) {
      drawRoundedRect(
        ctx,
        -170,
        -114 + l2Drop + (1 - p1.primaryValue) * 22,
        74,
        p1.primaryValue * 22,
        [8, 8, 2, 2],
        PALETTE.p1
      );
    }
    ctx.fillStyle = p1.primary.pressed ? '#08091A' : PALETTE.p1;
    ctx.font = '800 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl.p1Primary, -133, -103 + l2Drop);
    ctx.restore();

    // R2/RT Trigger tab
    ctx.save();
    drawRoundedRect(
      ctx,
      94,
      -116 + r2Drop,
      78,
      26,
      [12, 12, 4, 4],
      'rgba(255, 46, 126, 0.14)',
      PALETTE.p2,
      p2.primary.pressed ? 3 : 1.8
    );
    if (p2.primaryValue > 0.02) {
      drawRoundedRect(
        ctx,
        96,
        -114 + r2Drop + (1 - p2.primaryValue) * 22,
        74,
        p2.primaryValue * 22,
        [8, 8, 2, 2],
        PALETTE.p2
      );
    }
    ctx.fillStyle = p2.primary.pressed ? '#08091A' : PALETTE.p2;
    ctx.font = '800 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl.p2Primary, 133, -103 + r2Drop);
    ctx.restore();

    // --- LB/L1 & RB/R1 Bumpers ---
    const l1Drop = p1.secondary.pressed ? 4 : 0;
    const r1Drop = p2.secondary.pressed ? 4 : 0;

    drawRoundedRect(
      ctx,
      -182,
      -86 + l1Drop,
      98,
      20,
      10,
      p1.secondary.pressed ? PALETTE.p1 : '#1A2246',
      PALETTE.p1,
      2
    );
    drawRoundedRect(
      ctx,
      84,
      -86 + r1Drop,
      98,
      20,
      10,
      p2.secondary.pressed ? PALETTE.p2 : '#2A183B',
      PALETTE.p2,
      2
    );

    ctx.font = '800 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = p1.secondary.pressed ? '#08091A' : '#CBEBFF';
    ctx.fillText(lbl.p1Secondary, -133, -76 + l1Drop);
    ctx.fillStyle = p2.secondary.pressed ? '#08091A' : '#FFD0E3';
    ctx.fillText(lbl.p2Secondary, 133, -76 + r1Drop);

    // --- Main Controller Silhouette (Split Left Cyan / Right Coral) ---
    // Left Half Shell
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-2, -72);
    ctx.lineTo(-140, -72);
    ctx.bezierCurveTo(-208, -72, -234, -22, -228, 36);
    ctx.bezierCurveTo(-222, 92, -196, 118, -162, 112);
    ctx.bezierCurveTo(-132, 106, -110, 62, -72, 54);
    ctx.lineTo(-2, 54);
    ctx.closePath();

    const leftShellGrad = createLinearGrad(ctx, -230, -72, 0, 110, [
      { offset: 0, color: '#17234B' },
      { offset: 1, color: '#0E1430' },
    ]);
    ctx.fillStyle = leftShellGrad;
    ctx.fill();
    withGlow(ctx, PALETTE.p1, p1.primary.pressed ? 20 : 10, () => {
      ctx.strokeStyle = PALETTE.p1;
      ctx.lineWidth = p1.primary.pressed ? 3.5 : 2.5;
      ctx.stroke();
    });
    ctx.restore();

    // Right Half Shell
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(2, -72);
    ctx.lineTo(140, -72);
    ctx.bezierCurveTo(208, -72, 234, -22, 228, 36);
    ctx.bezierCurveTo(222, 92, 196, 118, 162, 112);
    ctx.bezierCurveTo(132, 106, 110, 62, 72, 54);
    ctx.lineTo(2, 54);
    ctx.closePath();

    const rightShellGrad = createLinearGrad(ctx, 230, -72, 0, 110, [
      { offset: 0, color: '#2F153E' },
      { offset: 1, color: '#170E2A' },
    ]);
    ctx.fillStyle = rightShellGrad;
    ctx.fill();
    withGlow(ctx, PALETTE.p2, p2.primary.pressed ? 20 : 10, () => {
      ctx.strokeStyle = PALETTE.p2;
      ctx.lineWidth = p2.primary.pressed ? 3.5 : 2.5;
      ctx.stroke();
    });
    ctx.restore();

    // Vertical Glowing Split Seam down the middle
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -80);
    ctx.lineTo(0, 62);
    ctx.stroke();
    ctx.restore();

    // --- Left Stick (P1) ---
    this.drawThumbstick(ctx, -142, -14, p1.moveX, p1.moveY, PALETTE.p1, 'L');

    // --- D-Pad (P1 Taunt = Up) ---
    const dpX = -82;
    const dpY = 22;
    drawRoundedRect(ctx, dpX - 8, dpY - 24, 16, 48, 4, '#0B1026', 'rgba(0,229,255,0.45)', 1.5);
    drawRoundedRect(ctx, dpX - 24, dpY - 8, 48, 16, 4, '#0B1026', 'rgba(0,229,255,0.45)', 1.5);
    // D-Pad Up active highlight
    drawRoundedRect(
      ctx,
      dpX - 7,
      dpY - 23,
      14,
      18,
      3,
      p1.taunt.pressed ? PALETTE.p1 : 'rgba(0, 229, 255, 0.28)'
    );

    // --- Right Stick (P2) ---
    this.drawThumbstick(ctx, 82, 22, p2.moveX, p2.moveY, PALETTE.p2, 'R');

    // --- Face Buttons (P2 Taunt = Bottom A/Cross) ---
    const fbX = 142;
    const fbY = -14;
    const faceOffsets = [
      { dx: 0, dy: -21, active: false, label: '' },
      { dx: 21, dy: 0, active: false, label: '' },
      { dx: -21, dy: 0, active: false, label: '' },
      { dx: 0, dy: 21, active: p2.taunt.pressed, label: 'A' },
    ];
    for (const fb of faceOffsets) {
      ctx.save();
      ctx.fillStyle = fb.active
        ? PALETTE.p2
        : fb.label
          ? 'rgba(255, 46, 126, 0.28)'
          : 'rgba(255, 255, 255, 0.08)';
      ctx.strokeStyle = fb.label ? PALETTE.p2 : 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = fb.active ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(fbX + fb.dx, fbY + fb.dy, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (fb.label) {
        ctx.fillStyle = fb.active ? '#08091A' : '#FFFFFF';
        ctx.font = '800 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fb.label, fbX + fb.dx, fbY + fb.dy + 0.5);
      }
      ctx.restore();
    }

    // --- Center Dual Ready-Up Launch Progress Ring ---
    const ringY = -12;
    const ringR = 38;

    ctx.fillStyle = '#090B1E';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, ringY, ringR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (chargeProgress > 0.005) {
      // Left Cyan Charging Half (bottom -> top via left)
      withGlow(ctx, PALETTE.p1, 18, () => {
        ctx.strokeStyle = PALETTE.p1;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, ringY, ringR, Math.PI * 0.5, Math.PI * 0.5 + Math.PI * chargeProgress);
        ctx.stroke();
      });

      // Right Coral Charging Half (bottom -> top via right)
      withGlow(ctx, PALETTE.p2, 18, () => {
        ctx.strokeStyle = PALETTE.p2;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, ringY, ringR, Math.PI * 0.5, Math.PI * 0.5 - Math.PI * chargeProgress, true);
        ctx.stroke();
      });

      drawOutlinedText(ctx, `${Math.round(chargeProgress * 100)}%`, 0, ringY + 1, {
        font: '900 18px "JetBrains Mono", monospace',
        fill: '#FFFFFF',
      });
    } else {
      // Subtle ready indicators on left/right of center hub
      ctx.strokeStyle = p1.primary.pressed ? PALETTE.p1 : 'rgba(0, 229, 255, 0.25)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, ringY, ringR, Math.PI * 0.65, Math.PI * 1.35);
      ctx.stroke();

      ctx.strokeStyle = p2.primary.pressed ? PALETTE.p2 : 'rgba(255, 46, 126, 0.25)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, ringY, ringR, -Math.PI * 0.35, Math.PI * 0.35);
      ctx.stroke();

      drawOutlinedText(ctx, 'GO', 0, ringY + 1, {
        font: '900 18px "Outfit", sans-serif',
        fill: p1.primary.pressed || p2.primary.pressed ? '#FFFFFF' : PALETTE.textMuted,
      });
    }

    // Bottom Launch Instruction Banner beneath controller
    const promptY = 148;
    const isCharging = chargeProgress > 0.01;
    const promptText = isCharging
      ? `KEEP HOLDING ${lbl.bothPrimary} TO LAUNCH...`
      : `HOLD ${lbl.bothPrimary} TOGETHER TO PLAY  ·  OR PRESS SPACE / ENTER`;
    drawOutlinedText(ctx, promptText, 0, promptY, {
      font: '800 15px "Outfit", sans-serif',
      fill: isCharging ? PALETTE.gold : '#CBD5E1',
    });

    ctx.restore();
  }

  private drawThumbstick(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    mx: number,
    my: number,
    color: string,
    label: string
  ): void {
    const gateR = 30;
    const mag = Math.hypot(mx, my);
    const active = mag > 0.05;

    // Outer circular gate
    ctx.fillStyle = '#080B1C';
    ctx.strokeStyle = active ? color : 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = active ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.arc(x, y, gateR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Directional vector line
    const tipX = x + mx * 19;
    const tipY = y + my * 19;
    if (active) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }

    // Movable thumbstick cap
    ctx.save();
    if (active) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
    }
    ctx.fillStyle = active ? color : '#22284E';
    ctx.strokeStyle = active ? '#FFFFFF' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = active ? '#08091A' : '#94A3C4';
    ctx.font = '800 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, tipX, tipY + 0.5);
  }
}
