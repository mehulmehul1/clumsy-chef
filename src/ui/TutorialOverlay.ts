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
import type { EngineServices, GameMetadata } from '../games/IGame';

export type TutorialResult = 'start' | 'close';

interface StationGuideItem {
  title: string;
  accent: string;
  line1: string;
  line2: string;
}

export class TutorialOverlay {
  private readonly services: EngineServices;

  private elapsed = 0;
  private openAnim = 0;
  private p1StickDone = false;
  private p2StickDone = false;
  private p1ActionDone = false;
  private p2ActionDone = false;
  private holdStartTimer = 0;

  private startBtnHover = false;
  private skipBtnHover = false;
  private calibrateBtnHover = false;

  // 2-step Right Stick calibration state ('idle' | 'push-right' | 'push-down')
  private calStep: 'idle' | 'push-right' | 'push-down' = 'idle';
  private calWaitCenter = false;
  private calAxisX = 2;
  private calSignX: 1 | -1 = 1;
  private calFlashTimer = 0;

  // Responsive safe-area centered layout (logical 1920x1080)
  private readonly viewBadge = { x: 104, y: 74, w: 268, h: 46 };
  private readonly skipBtn = { x: 1584, y: 74, w: 232, h: 46 };
  private readonly p1Card = { x: 104, y: 204, w: 824, h: 444 };
  private readonly p2Card = { x: 992, y: 204, w: 824, h: 444 };
  private readonly calibrateBtn = { x: 1580, y: 232, w: 208, h: 40 };
  private readonly guideRow = { x: 104, y: 668, w: 1712, h: 154 };
  private readonly startBtn = { x: 540, y: 856, w: 840, h: 68 };

  constructor(services: EngineServices) {
    this.services = services;
  }

  public open(): void {
    this.elapsed = 0;
    this.openAnim = 0;
    this.p1StickDone = false;
    this.p2StickDone = false;
    this.p1ActionDone = false;
    this.p2ActionDone = false;
    this.holdStartTimer = 0;
    this.calStep = 'idle';
    this.calWaitCenter = false;
    this.calFlashTimer = 0;
    this.services.audio.play('uiMove', 1.05);
  }

  public update(dt: number): TutorialResult | null {
    const { input, audio, juice } = this.services;
    this.elapsed += dt;
    this.openAnim = Math.min(1, this.openAnim + dt * 6);

    this.calFlashTimer = Math.max(0, this.calFlashTimer - dt);

    // 2-step Right Stick calibration flow
    if (this.calStep !== 'idle') {
      if (this.calWaitCenter) {
        if (!input.detectStrongestRightAxis()) {
          this.calWaitCenter = false;
        }
      } else {
        const detected =
          this.calStep === 'push-right'
            ? input.detectStrongestRightAxis()
            : input.detectStrongestRightAxis(this.calAxisX);
        if (detected) {
          if (this.calStep === 'push-right') {
            this.calAxisX = detected.index;
            this.calSignX = detected.sign;
            this.calStep = 'push-down';
            this.calWaitCenter = true;
            audio.play('coin', 1.2);
            juice.spawnSparks(1404, 420, PALETTE.p2, 16);
            input.rumble(0.25, 65);
          } else {
            input.setRightStickMapping(this.calAxisX, this.calSignX, detected.index, detected.sign);
            this.calStep = 'idle';
            this.calFlashTimer = 2.4;
            this.p2StickDone = true;
            audio.play('ding', 1.25);
            juice.spawnConfetti(1404, 420, 26);
            juice.spawnText('RIGHT STICK SAVED!', 1404, 380, PALETTE.emerald, 36, 1.15);
            input.rumble(0.35, 90);
          }
        }
      }
    }

    // Track P1 & P2 interactive warm-up checks
    if (!this.p1StickDone && Math.hypot(input.p1.moveX, input.p1.moveY) > 0.35) {
      this.p1StickDone = true;
      audio.play('coin', 1.1);
      juice.spawnSparks(516, 480, PALETTE.p1, 14);
      juice.spawnText('P1 STICK READY!', 516, 430, PALETTE.p1, 34, 0.85);
      input.rumble(0.22, 60);
    }
    if (this.calStep === 'idle' && !this.p2StickDone && Math.hypot(input.p2.moveX, input.p2.moveY) > 0.35) {
      this.p2StickDone = true;
      audio.play('coin', 1.25);
      juice.spawnSparks(1404, 480, PALETTE.p2, 14);
      juice.spawnText('P2 STICK READY!', 1404, 430, PALETTE.p2, 34, 0.85);
      input.rumble(0.22, 60);
    }
    if (!this.p1ActionDone && (input.p1.primary.justPressed || input.p1.secondary.justPressed)) {
      this.p1ActionDone = true;
      audio.play('coin', 1.35);
      juice.spawnSparks(516, 560, PALETTE.p1, 14);
      juice.spawnText('P1 BUTTONS READY!', 516, 520, PALETTE.p1, 32, 0.85);
      input.rumble(0.25, 65);
    }
    if (!this.p2ActionDone && (input.p2.primary.justPressed || input.p2.secondary.justPressed)) {
      this.p2ActionDone = true;
      audio.play('coin', 1.45);
      juice.spawnSparks(1404, 560, PALETTE.p2, 14);
      juice.spawnText('P2 BUTTONS READY!', 1404, 520, PALETTE.p2, 32, 0.85);
      input.rumble(0.25, 65);
    }

    // Taunts work playfully in tutorial too
    if (input.p1.taunt.justPressed) {
      audio.play('airhorn', 1.15);
      juice.spawnText('HEY!', 516, 390, PALETTE.p1, 40, 0.75);
    }
    if (input.p2.taunt.justPressed) {
      audio.play('airhorn', 0.95);
      juice.spawnText('READY!', 1404, 390, PALETTE.p2, 40, 0.75);
    }

    // Escape cancels calibration first, or closes tutorial
    if (input.system.pause.justPressed) {
      if (this.calStep !== 'idle') {
        this.calStep = 'idle';
        audio.play('uiMove', 0.85);
        return null;
      }
      audio.stopChargeHum();
      audio.play('uiMove', 0.9);
      return 'close';
    }

    // Pointer hover & click
    this.startBtnHover =
      input.pointer.isInside &&
      pointInRect(
        input.pointer.x,
        input.pointer.y,
        this.startBtn.x,
        this.startBtn.y,
        this.startBtn.w,
        this.startBtn.h
      );
    this.skipBtnHover =
      input.pointer.isInside &&
      pointInRect(
        input.pointer.x,
        input.pointer.y,
        this.skipBtn.x,
        this.skipBtn.y,
        this.skipBtn.w,
        this.skipBtn.h
      );
    this.calibrateBtnHover =
      input.pointer.isInside &&
      pointInRect(
        input.pointer.x,
        input.pointer.y,
        this.calibrateBtn.x,
        this.calibrateBtn.y,
        this.calibrateBtn.w,
        this.calibrateBtn.h
      );

    if (this.calibrateBtnHover && input.pointer.justPressed) {
      if (this.calStep !== 'idle') {
        this.calStep = 'idle';
        audio.play('uiMove', 0.85);
      } else {
        this.calStep = 'push-right';
        this.calWaitCenter = false;
        audio.play('uiMove', 1.15);
      }
      return null;
    }

    if ((this.startBtnHover || this.skipBtnHover) && input.pointer.justPressed) {
      audio.stopChargeHum();
      audio.play('uiConfirm', 1);
      return 'start';
    }

    // Quick start with Space or Enter (after brief 0.28s open guard so launch key doesn't insta-skip)
    if (
      this.elapsed > 0.28 &&
      (input.system.space.justPressed || (input.system.enter.justPressed && !input.p1.primary.pressed))
    ) {
      audio.stopChargeHum();
      audio.play('uiConfirm', 1);
      return 'start';
    }

    // Hold L2 + R2 together for 0.65s to start right after warm-up
    if (this.elapsed > 0.3 && input.p1.primary.pressed && input.p2.primary.pressed) {
      this.holdStartTimer += dt;
      audio.updateChargeHum(Math.min(1, this.holdStartTimer / 0.65));
      if (this.holdStartTimer >= 0.65) {
        audio.stopChargeHum();
        audio.play('uiConfirm', 1.1);
        juice.spawnConfetti(LOGICAL_WIDTH * 0.5, 760, 32);
        return 'start';
      }
    } else if (this.holdStartTimer > 0) {
      this.holdStartTimer = Math.max(0, this.holdStartTimer - dt * 3);
      if (this.holdStartTimer <= 0.01) audio.stopChargeHum();
    }

    return null;
  }

  public render(ctx: CanvasRenderingContext2D, gameMeta: GameMetadata | null): void {
    const ease = 1 - Math.pow(1 - this.openAnim, 3);
    const { p1, p2 } = this.services.input;
    const lbl = this.services.input.getButtonLabels();
    const renderMode = this.services.renderMode ?? '2D';
    const allChecked =
      this.p1StickDone && this.p2StickDone && this.p1ActionDone && this.p2ActionDone;

    ctx.save();
    // High-opacity warm espresso scrim keeps HUD sharp over bright 3D props/flames
    ctx.fillStyle = `rgba(12, 7, 5, ${0.95 * ease})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle dual ambient glows
    drawAdditiveGlow(ctx, 500, 440, 420, PALETTE.p1, 0.1);
    drawAdditiveGlow(ctx, 1420, 440, 420, PALETTE.p2, 0.1);

    // Top-left Live 2D/3D Mode Badge (F2) inside safe area
    const is3D = renderMode === '3D';
    drawRoundedRect(
      ctx,
      this.viewBadge.x,
      this.viewBadge.y,
      this.viewBadge.w,
      this.viewBadge.h,
      14,
      is3D ? 'rgba(217, 119, 6, 0.24)' : 'rgba(16, 185, 129, 0.22)',
      is3D ? PALETTE.gold : PALETTE.emerald,
      2
    );
    drawOutlinedText(
      ctx,
      `[F2] VIEW MODE: ${renderMode}`,
      this.viewBadge.x + this.viewBadge.w * 0.5,
      this.viewBadge.y + this.viewBadge.h * 0.5 + 1,
      {
        font: '900 16px "JetBrains Mono", monospace',
        fill: is3D ? '#FDE68A' : '#A7F3D0',
        stroke: 'rgba(8, 10, 22, 0.92)',
        strokeWidth: 4,
      }
    );

    // Top-right Skip button
    drawRoundedRect(
      ctx,
      this.skipBtn.x,
      this.skipBtn.y,
      this.skipBtn.w,
      this.skipBtn.h,
      14,
      this.skipBtnHover ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.09)',
      'rgba(255,255,255,0.34)',
      1.8
    );
    drawOutlinedText(ctx, 'DONE  [SPACE]', this.skipBtn.x + this.skipBtn.w * 0.5, this.skipBtn.y + 24, {
      font: '800 16px "Outfit", sans-serif',
      fill: '#F8FAFC',
      stroke: 'rgba(8, 10, 22, 0.9)',
      strokeWidth: 3.5,
    });

    // Title Header (centered between top corner badges)
    const subtitle = gameMeta
      ? `SPLIT-CONTROLLER WARM-UP  ·  ${gameMeta.title}`
      : 'CO-OP WARM-UP  ·  TWO HANDS, ONE CLUMSY CHEF';
    this.drawFittedText(ctx, subtitle, LOGICAL_WIDTH * 0.5, 68, 920, {
      font: '800 17px "Outfit", sans-serif',
      fill: PALETTE.gold,
      align: 'center',
    });

    drawOutlinedText(ctx, 'SHARE THE CONTROLLER!', LOGICAL_WIDTH * 0.5, 118, {
      font: '900 50px "Outfit", sans-serif',
      fill: '#FFFFFF',
      stroke: 'rgba(8, 10, 22, 0.95)',
      strokeWidth: 7,
    });

    this.drawFittedText(
      ctx,
      'P1 controls the LEFT HAND (Cyan) and P2 controls the RIGHT HAND (Coral). Test sticks & triggers below!',
      LOGICAL_WIDTH * 0.5,
      168,
      1460,
      {
        font: '600 20px "Plus Jakarta Sans", sans-serif',
        fill: '#E2E8F0',
        align: 'center',
      }
    );

    const mapLabels = (text: string): string =>
      text
        .replace(/L2/g, lbl.p1Primary)
        .replace(/L1/g, lbl.p1Secondary)
        .replace(/R2/g, lbl.p2Primary)
        .replace(/R1/g, lbl.p2Secondary);

    // --- Split P1 & P2 Interactive Warm-Up Panels ---
    this.renderPlayerCard(ctx, {
      ...this.p1Card,
      title: 'PLAYER 1  ·  LEFT HALF',
      color: PALETTE.p1,
      role: gameMeta ? gameMeta.p1Role : 'Left Side of the Gamepad',
      controls: gameMeta
        ? mapLabels(gameMeta.p1Controls)
        : `L-Stick Move · ${lbl.p1Primary} Grab · ${lbl.p1Secondary} Chop/Spread/Toss`,
      keyboard: `KB: WASD · Shift/E (${lbl.p1Primary} Grab) · Q (${lbl.p1Secondary} Action) · 1 (Cheer)`,
      stickX: p1.moveX,
      stickY: p1.moveY,
      primaryPressed: p1.primary.pressed,
      secondaryPressed: p1.secondary.pressed,
      stickDone: this.p1StickDone,
      actionDone: this.p1ActionDone,
      stickLabel: 'Wiggle Left Stick (or WASD)',
      actionLabel: `Press ${lbl.p1Primary} or ${lbl.p1Secondary} (or Shift / E / Q)`,
      primaryName: lbl.p1Primary,
      secondaryName: lbl.p1Secondary,
      headerRightReserve: 0,
    });

    this.renderPlayerCard(ctx, {
      ...this.p2Card,
      title: 'PLAYER 2  ·  RIGHT HALF',
      color: PALETTE.p2,
      role: gameMeta ? gameMeta.p2Role : 'Right Side of the Gamepad',
      controls: gameMeta
        ? mapLabels(gameMeta.p2Controls)
        : `R-Stick Move · ${lbl.p2Primary} Grab · ${lbl.p2Secondary} Flip/Bell/Toss`,
      keyboard: `KB: Arrows · Enter / / (${lbl.p2Primary} Grab) · O / . (${lbl.p2Secondary} Action) · 0 (Cheer)`,
      stickX: p2.moveX,
      stickY: p2.moveY,
      primaryPressed: p2.primary.pressed,
      secondaryPressed: p2.secondary.pressed,
      stickDone: this.p2StickDone,
      actionDone: this.p2ActionDone,
      stickLabel: 'Wiggle Right Stick (or Arrows)',
      actionLabel: `Press ${lbl.p2Primary} or ${lbl.p2Secondary} (or Enter / / / O)`,
      primaryName: lbl.p2Primary,
      secondaryName: lbl.p2Secondary,
      headerRightReserve: this.services.input.status.connected ? 228 : 0,
    });

    // Optional Right-Stick Calibration Button on P2 card (for non-standard gamepads)
    if (this.services.input.status.connected) {
      const calActive = this.calStep !== 'idle';
      drawRoundedRect(
        ctx,
        this.calibrateBtn.x,
        this.calibrateBtn.y,
        this.calibrateBtn.w,
        this.calibrateBtn.h,
        10,
        calActive
          ? PALETTE.gold
          : this.calibrateBtnHover
            ? 'rgba(255, 46, 126, 0.28)'
            : 'rgba(255, 255, 255, 0.1)',
        calActive ? PALETTE.gold : PALETTE.p2,
        2
      );
      drawOutlinedText(
        ctx,
        calActive ? 'CANCEL FIX' : this.calFlashTimer > 0 ? 'SAVED!' : 'FIX R-STICK',
        this.calibrateBtn.x + this.calibrateBtn.w * 0.5,
        this.calibrateBtn.y + this.calibrateBtn.h * 0.5 + 1,
        {
          font: '800 14px "Outfit", sans-serif',
          fill: calActive ? '#08091A' : this.calFlashTimer > 0 ? PALETTE.emerald : '#FFFFFF',
          stroke: calActive ? undefined : 'rgba(8, 10, 22, 0.85)',
          strokeWidth: 3,
        }
      );

      if (calActive) {
        const boxX = this.p2Card.x + 36;
        const boxY = this.p2Card.y + 132;
        const boxW = this.p2Card.w - 72;
        const boxH = 136;
        drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 18, 'rgba(10, 14, 38, 0.98)', PALETTE.gold, 3);
        const promptTitle =
          this.calStep === 'push-right'
            ? 'STEP 1 OF 2:  PUSH RIGHT STICK  →  RIGHT'
            : this.calWaitCenter
              ? 'RELEASE STICK TO CENTER...'
              : 'STEP 2 OF 2:  PUSH RIGHT STICK  ↓  DOWN';
        this.drawFittedText(ctx, promptTitle, boxX + boxW * 0.5, boxY + 48, boxW - 40, {
          font: '900 25px "Outfit", sans-serif',
          fill: PALETTE.gold,
          align: 'center',
        });
        this.drawFittedText(
          ctx,
          'Hold the right stick all the way in that direction so we can map your controller!',
          boxX + boxW * 0.5,
          boxY + 94,
          boxW - 44,
          {
            font: '600 16px "Plus Jakarta Sans", sans-serif',
            fill: '#E2E8F0',
            align: 'center',
          }
        );
      }
    }

    // Center glowing divider bolt
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.setLineDash([10, 10]);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(LOGICAL_WIDTH * 0.5, this.p1Card.y + 18);
    ctx.lineTo(LOGICAL_WIDTH * 0.5, this.p1Card.y + this.p1Card.h - 18);
    ctx.stroke();
    ctx.setLineDash([]);

    // --- Kitchen Stations & Co-Op Controls Quick-Reference Strip ---
    this.renderStationGuideStrip(ctx, lbl);

    // --- Bottom Start / Launch CTA Button with LT+RT Fill ---
    const progress = Math.min(1, this.holdStartTimer / 0.65);
    const btnGrad = createLinearGrad(
      ctx,
      this.startBtn.x,
      this.startBtn.y,
      this.startBtn.x + this.startBtn.w,
      this.startBtn.y,
      [
        { offset: 0, color: PALETTE.p1 },
        { offset: 1, color: PALETTE.p2 },
      ]
    );

    withGlow(ctx, allChecked ? PALETTE.emerald : PALETTE.p1, allChecked ? 28 : 14, () => {
      drawRoundedRect(
        ctx,
        this.startBtn.x,
        this.startBtn.y,
        this.startBtn.w,
        this.startBtn.h,
        18,
        allChecked ? PALETTE.emerald : this.startBtnHover ? 'rgba(255,255,255,0.16)' : 'rgba(20, 25, 58, 0.96)',
        btnGrad,
        3
      );
    });

    if (progress > 0.01) {
      drawRoundedRect(
        ctx,
        this.startBtn.x + 4,
        this.startBtn.y + 4,
        (this.startBtn.w - 8) * progress,
        this.startBtn.h - 8,
        14,
        btnGrad
      );
    }

    const ctaText =
      progress > 0.01
        ? `STARTING... ${Math.round(progress * 100)}%`
        : allChecked
          ? `EVERYONE READY! HOLD ${lbl.bothPrimary} OR PRESS SPACE TO START`
          : gameMeta
            ? `HOLD ${lbl.bothPrimary}  ·  OR PRESS SPACE TO START ${gameMeta.title}`
            : `HOLD ${lbl.bothPrimary}  ·  OR PRESS SPACE TO CONTINUE`;

    this.drawFittedText(
      ctx,
      ctaText,
      LOGICAL_WIDTH * 0.5,
      this.startBtn.y + this.startBtn.h * 0.5 + 1,
      this.startBtn.w - 48,
      {
        font: '900 20px "Outfit", sans-serif',
        fill: allChecked ? '#071214' : '#FFFFFF',
        stroke: allChecked ? undefined : 'rgba(8, 10, 22, 0.92)',
        strokeWidth: 4,
        align: 'center',
      }
    );

    // Subtle tip & shortcuts at bottom inside safe area
    this.drawFittedText(
      ctx,
      '[F2] Toggle 2D / 3D   ·   [M] Mute   ·   [ESC] Back   ·   Tip: Sit elbow-to-elbow and share one gamepad or keyboard!',
      LOGICAL_WIDTH * 0.5,
      966,
      1712,
      {
        font: '600 16px "Plus Jakarta Sans", sans-serif',
        fill: '#CBD5E1',
        align: 'center',
      }
    );

    ctx.restore();
  }

  private renderStationGuideStrip(
    ctx: CanvasRenderingContext2D,
    lbl: ReturnType<EngineServices['input']['getButtonLabels']>
  ): void {
    const { x, y, w, h } = this.guideRow;
    drawRoundedRect(ctx, x, y, w, h, 20, 'rgba(14, 18, 42, 0.96)', 'rgba(255, 209, 102, 0.35)', 2);

    this.drawFittedText(
      ctx,
      'KITCHEN STATIONS & CO-OP MOVES',
      x + 28,
      y + 24,
      620,
      {
        font: '900 15px "Outfit", sans-serif',
        fill: PALETTE.gold,
        align: 'left',
      }
    );
    this.drawFittedText(
      ctx,
      `Press [F2] anytime to switch 2D ↔ 3D`,
      x + w - 28,
      y + 24,
      540,
      {
        font: '800 14px "JetBrains Mono", monospace',
        fill: '#A7F3D0',
        align: 'right',
      }
    );

    const stations: readonly StationGuideItem[] = [
      {
        title: 'CHOP BOARD',
        accent: '#38BDF8',
        line1: 'Set whole veggie on board',
        line2: `Tap ${lbl.p1Secondary} / Q or ${lbl.p2Secondary} / O to slice`,
      },
      {
        title: 'DEEP FRYER',
        accent: '#F59E0B',
        line1: 'Drop raw fries into hot oil',
        line2: 'Grab golden fries when done',
      },
      {
        title: 'SPREADS BAR',
        accent: '#EF4444',
        line1: 'Grab Ketchup / Mayo / Mustard',
        line2: `Tap ${lbl.p1Secondary} / ${lbl.p2Secondary} or drop on plate`,
      },
      {
        title: 'COLD DRINKS',
        accent: '#EC4899',
        line1: `Press ${lbl.p1Primary}/${lbl.p2Primary} or ${lbl.p1Secondary}/${lbl.p2Secondary} at tap`,
        line2: 'Grab poured cup to serve belt',
      },
      {
        title: 'ALLEY-OOP',
        accent: PALETTE.emerald,
        line1: `Tap ${lbl.p1Secondary} / ${lbl.p2Secondary} while holding to toss`,
        line2: `Partner holds ${lbl.p1Primary} / ${lbl.p2Primary} to catch!`,
      },
    ];

    const padX = 24;
    const gap = 14;
    const cardW = (w - padX * 2 - gap * (stations.length - 1)) / stations.length;
    const cardY = y + 44;
    const cardH = h - 58;

    stations.forEach((st, idx) => {
      const cx = x + padX + idx * (cardW + gap);
      drawRoundedRect(ctx, cx, cardY, cardW, cardH, 13, 'rgba(255, 255, 255, 0.06)', st.accent, 1.8);

      this.drawFittedText(ctx, st.title, cx + 14, cardY + 22, cardW - 28, {
        font: '900 15px "Outfit", sans-serif',
        fill: st.accent,
        align: 'left',
      });
      this.drawFittedText(ctx, st.line1, cx + 14, cardY + 50, cardW - 28, {
        font: '700 14px "Plus Jakarta Sans", sans-serif',
        fill: '#F8FAFC',
        align: 'left',
      });
      this.drawFittedText(ctx, st.line2, cx + 14, cardY + 74, cardW - 28, {
        font: '600 13.5px "Plus Jakarta Sans", sans-serif',
        fill: '#CBD5E1',
        align: 'left',
      });
    });
  }

  private renderPlayerCard(
    ctx: CanvasRenderingContext2D,
    opts: {
      x: number;
      y: number;
      w: number;
      h: number;
      title: string;
      color: string;
      role: string;
      controls: string;
      keyboard: string;
      stickX: number;
      stickY: number;
      primaryPressed: boolean;
      secondaryPressed: boolean;
      stickDone: boolean;
      actionDone: boolean;
      stickLabel: string;
      actionLabel: string;
      primaryName: string;
      secondaryName: string;
      headerRightReserve: number;
    }
  ): void {
    const { x, y, w, h, color } = opts;
    drawRoundedRect(ctx, x, y, w, h, 24, 'rgba(13, 18, 42, 0.96)', color, 2.5);

    const headerMaxW = w - 72 - opts.headerRightReserve;

    // Header
    this.drawFittedText(ctx, opts.title, x + 34, y + 40, headerMaxW, {
      font: '900 28px "Outfit", sans-serif',
      fill: color,
      stroke: 'rgba(8, 10, 22, 0.9)',
      strokeWidth: 4,
      align: 'left',
    });

    this.drawFittedText(ctx, opts.role, x + 34, y + 78, w - 68, {
      font: '700 19px "Plus Jakarta Sans", sans-serif',
      fill: '#F8FAFC',
      align: 'left',
    });

    this.drawFittedText(ctx, opts.controls, x + 34, y + 108, w - 68, {
      font: '600 16px "Plus Jakarta Sans", sans-serif',
      fill: '#CBD5E1',
      align: 'left',
    });

    // Interactive Live Visual Widget Row (Stick + Primary/Secondary buttons)
    const vizY = y + 188;
    const sx = x + 138;
    ctx.fillStyle = '#090C20';
    ctx.strokeStyle = opts.stickDone ? PALETTE.emerald : color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(sx, vizY, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const tipX = sx + opts.stickX * 30;
    const tipY = vizY + opts.stickY * 30;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 21, 0, Math.PI * 2);
    ctx.fill();

    // Live Primary + Secondary Buttons (wide enough to never clip)
    const bx = x + 252;
    const bw = w - 286;
    drawRoundedRect(
      ctx,
      bx,
      vizY - 46,
      bw,
      42,
      12,
      opts.primaryPressed ? color : 'rgba(255,255,255,0.08)',
      color,
      2
    );
    this.drawFittedText(ctx, `${opts.primaryName}  ·  GRAB / CATCH / POUR`, bx + bw * 0.5, vizY - 24, bw - 24, {
      font: '800 16px "JetBrains Mono", monospace',
      fill: opts.primaryPressed ? '#08091A' : '#F8FAFC',
      align: 'center',
    });

    drawRoundedRect(
      ctx,
      bx,
      vizY + 8,
      bw,
      42,
      12,
      opts.secondaryPressed ? color : 'rgba(255,255,255,0.08)',
      color,
      2
    );
    this.drawFittedText(ctx, `${opts.secondaryName}  ·  ACTION / CHOP / TOSS`, bx + bw * 0.5, vizY + 30, bw - 24, {
      font: '800 16px "JetBrains Mono", monospace',
      fill: opts.secondaryPressed ? '#08091A' : '#F8FAFC',
      align: 'center',
    });

    // Live Checkboxes (Interactive Warm-Up Tasks)
    this.renderCheckRow(ctx, x + 34, y + 266, w - 68, opts.stickLabel, opts.stickDone, color);
    this.renderCheckRow(ctx, x + 34, y + 332, w - 68, opts.actionLabel, opts.actionDone, color);

    // High-contrast keyboard reference (fitted safely inside card width)
    this.drawFittedText(ctx, opts.keyboard, x + 34, y + 412, w - 68, {
      font: '700 15px "JetBrains Mono", monospace',
      fill: '#CBD5E1',
      align: 'left',
    });
  }

  private renderCheckRow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    label: string,
    done: boolean,
    color: string
  ): void {
    drawRoundedRect(
      ctx,
      x,
      y,
      w,
      52,
      14,
      done ? 'rgba(34, 229, 138, 0.16)' : 'rgba(255, 255, 255, 0.06)',
      done ? PALETTE.emerald : 'rgba(255, 255, 255, 0.18)',
      2
    );

    const cx = x + 30;
    const cy = y + 26;
    ctx.fillStyle = done ? PALETTE.emerald : 'transparent';
    ctx.strokeStyle = done ? PALETTE.emerald : color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (done) {
      ctx.strokeStyle = '#071214';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy);
      ctx.lineTo(cx - 1, cy + 4);
      ctx.lineTo(cx + 6, cy - 5);
      ctx.stroke();
    }

    this.drawFittedText(ctx, label, x + 58, cy + 1, w - 164, {
      font: '700 18px "Plus Jakarta Sans", sans-serif',
      fill: done ? PALETTE.emerald : '#F8FAFC',
      align: 'left',
    });

    ctx.fillStyle = done ? PALETTE.emerald : '#CBD5E1';
    ctx.font = '800 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(done ? 'READY!' : 'TRY IT', x + w - 22, cy + 1);
  }

  private drawFittedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    opts: {
      font: string;
      fill: string | CanvasGradient;
      stroke?: string;
      strokeWidth?: number;
      align?: CanvasTextAlign;
    }
  ): void {
    ctx.save();
    ctx.font = opts.font;
    ctx.textAlign = opts.align ?? 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    let fitted = text;
    if (maxWidth > 0 && ctx.measureText(fitted).width > maxWidth) {
      // Try scaling font down slightly before truncating with ellipsis
      const match = /^(\d+\s+)(\d+(?:\.\d+)?)(px\s+.+)$/.exec(opts.font);
      if (match) {
        const baseSize = Number(match[2]);
        const minSize = Math.max(11, Math.round(baseSize * 0.78));
        for (let s = baseSize - 1; s >= minSize; s--) {
          ctx.font = `${match[1]}${s}${match[3]}`;
          if (ctx.measureText(fitted).width <= maxWidth) break;
        }
      }
      if (ctx.measureText(fitted).width > maxWidth) {
        while (fitted.length > 4 && ctx.measureText(`${fitted}…`).width > maxWidth) {
          fitted = fitted.slice(0, -1);
        }
        fitted = `${fitted.trimEnd()}…`;
      }
    }

    if (opts.stroke) {
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = opts.strokeWidth ?? 4;
      ctx.strokeText(fitted, x, y);
    }
    ctx.fillStyle = opts.fill;
    ctx.fillText(fitted, x, y);
    ctx.restore();
  }
}
