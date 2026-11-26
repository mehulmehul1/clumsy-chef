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

  private readonly startBtn = { x: 690, y: 860, w: 540, h: 68 };
  private readonly skipBtn = { x: 1580, y: 54, w: 240, h: 48 };
  private readonly calibrateBtn = { x: 1560, y: 286, w: 214, h: 40 };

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
            juice.spawnSparks(1440, 480, PALETTE.p2, 16);
            input.rumble(0.25, 65);
          } else {
            input.setRightStickMapping(this.calAxisX, this.calSignX, detected.index, detected.sign);
            this.calStep = 'idle';
            this.calFlashTimer = 2.4;
            this.p2StickDone = true;
            audio.play('ding', 1.25);
            juice.spawnConfetti(1440, 480, 26);
            juice.spawnText('RIGHT STICK SAVED!', 1440, 440, PALETTE.emerald, 36, 1.15);
            input.rumble(0.35, 90);
          }
        }
      }
    }

    // Track P1 & P2 interactive warm-up checks!
    if (!this.p1StickDone && Math.hypot(input.p1.moveX, input.p1.moveY) > 0.35) {
      this.p1StickDone = true;
      audio.play('coin', 1.1);
      juice.spawnSparks(480, 560, PALETTE.p1, 14);
      juice.spawnText('P1 STICK READY!', 480, 500, PALETTE.p1, 34, 0.85);
      input.rumble(0.22, 60);
    }
    if (this.calStep === 'idle' && !this.p2StickDone && Math.hypot(input.p2.moveX, input.p2.moveY) > 0.35) {
      this.p2StickDone = true;
      audio.play('coin', 1.25);
      juice.spawnSparks(1440, 560, PALETTE.p2, 14);
      juice.spawnText('P2 STICK READY!', 1440, 500, PALETTE.p2, 34, 0.85);
      input.rumble(0.22, 60);
    }
    if (!this.p1ActionDone && (input.p1.primary.justPressed || input.p1.secondary.justPressed)) {
      this.p1ActionDone = true;
      audio.play('coin', 1.35);
      juice.spawnSparks(480, 680, PALETTE.p1, 14);
      juice.spawnText('P1 BUTTONS READY!', 480, 635, PALETTE.p1, 32, 0.85);
      input.rumble(0.25, 65);
    }
    if (!this.p2ActionDone && (input.p2.primary.justPressed || input.p2.secondary.justPressed)) {
      this.p2ActionDone = true;
      audio.play('coin', 1.45);
      juice.spawnSparks(1440, 680, PALETTE.p2, 14);
      juice.spawnText('P2 BUTTONS READY!', 1440, 635, PALETTE.p2, 32, 0.85);
      input.rumble(0.25, 65);
    }

    // Taunts work playfully in tutorial too!
    if (input.p1.taunt.justPressed) {
      audio.play('airhorn', 1.15);
      juice.spawnText('HEY!', 480, 440, PALETTE.p1, 40, 0.75);
    }
    if (input.p2.taunt.justPressed) {
      audio.play('airhorn', 0.95);
      juice.spawnText('READY!', 1440, 440, PALETTE.p2, 40, 0.75);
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

    // Quick start with Space or Enter (after brief 0.25s open guard so launch key doesn't insta-skip)
    if (this.elapsed > 0.28 && (input.system.space.justPressed || (input.system.enter.justPressed && !input.p1.primary.pressed))) {
      audio.stopChargeHum();
      audio.play('uiConfirm', 1);
      return 'start';
    }

    // Hold L2 + R2 together for 0.65s to start right after warm-up!
    if (this.elapsed > 0.3 && input.p1.primary.pressed && input.p2.primary.pressed) {
      this.holdStartTimer += dt;
      audio.updateChargeHum(Math.min(1, this.holdStartTimer / 0.65));
      if (this.holdStartTimer >= 0.65) {
        audio.stopChargeHum();
        audio.play('uiConfirm', 1.1);
        juice.spawnConfetti(LOGICAL_WIDTH * 0.5, 760, 32);
        return 'start';
      }
    } else {
      if (this.holdStartTimer > 0) {
        this.holdStartTimer = Math.max(0, this.holdStartTimer - dt * 3);
        if (this.holdStartTimer <= 0.01) audio.stopChargeHum();
      }
    }

    return null;
  }

  public render(ctx: CanvasRenderingContext2D, gameMeta: GameMetadata | null): void {
    const ease = 1 - Math.pow(1 - this.openAnim, 3);
    const { p1, p2 } = this.services.input;
    const lbl = this.services.input.getButtonLabels();
    const allChecked =
      this.p1StickDone && this.p2StickDone && this.p1ActionDone && this.p2ActionDone;

    ctx.save();
    ctx.fillStyle = `rgba(20, 11, 8, ${0.92 * ease})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle dual ambient glows
    drawAdditiveGlow(ctx, 460, 560, 420, PALETTE.p1, 0.12);
    drawAdditiveGlow(ctx, 1460, 560, 420, PALETTE.p2, 0.12);

    // Top Skip button
    drawRoundedRect(
      ctx,
      this.skipBtn.x,
      this.skipBtn.y,
      this.skipBtn.w,
      this.skipBtn.h,
      14,
      this.skipBtnHover ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)',
      'rgba(255,255,255,0.2)',
      1.5
    );
    drawOutlinedText(ctx, 'DONE  [SPACE]', this.skipBtn.x + this.skipBtn.w * 0.5, this.skipBtn.y + 25, {
      font: '700 16px "Outfit", sans-serif',
      fill: '#E2E8F0',
    });

    // Title Header
    const subtitle = gameMeta
      ? `SPLIT-CONTROLLER WARM-UP  ·  ${gameMeta.title}`
      : 'CO-OP WARM-UP  ·  TWO HANDS, ONE CLUMSY CHEF';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = '800 17px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subtitle, LOGICAL_WIDTH * 0.5, 92);

    drawOutlinedText(ctx, 'SHARE THE CONTROLLER!', LOGICAL_WIDTH * 0.5, 148, {
      font: '900 54px "Outfit", sans-serif',
      fill: '#FFFFFF',
    });

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 21px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      'Player 1 controls the LEFT HAND (Cyan) and Player 2 controls the RIGHT HAND (Coral). Test your controls below!',
      LOGICAL_WIDTH * 0.5,
      204
    );

    const mapLabels = (text: string): string =>
      text
        .replace(/L2/g, lbl.p1Primary)
        .replace(/L1/g, lbl.p1Secondary)
        .replace(/R2/g, lbl.p2Primary)
        .replace(/R1/g, lbl.p2Secondary);

    // --- Split P1 & P2 Interactive Warm-Up Panels ---
    this.renderPlayerCard(ctx, {
      x: 112,
      y: 254,
      w: 790,
      h: 550,
      title: 'PLAYER 1  ·  LEFT HALF',
      color: PALETTE.p1,
      role: gameMeta ? gameMeta.p1Role : 'Left Side of the Gamepad',
      controls: gameMeta
        ? mapLabels(gameMeta.p1Controls)
        : `L-Stick Move · ${lbl.p1Primary} Primary · ${lbl.p1Secondary} Action · ${lbl.p1Taunt} Cheer`,
      keyboard: `Keyboard: WASD · Shift/E (${lbl.p1Primary}) · Q (${lbl.p1Secondary}) · 1 (Cheer)`,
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
    });

    this.renderPlayerCard(ctx, {
      x: 1018,
      y: 254,
      w: 790,
      h: 550,
      title: 'PLAYER 2  ·  RIGHT HALF',
      color: PALETTE.p2,
      role: gameMeta ? gameMeta.p2Role : 'Right Side of the Gamepad',
      controls: gameMeta
        ? mapLabels(gameMeta.p2Controls)
        : `R-Stick Move · ${lbl.p2Primary} Primary · ${lbl.p2Secondary} Action · ${lbl.p2Taunt} Cheer`,
      keyboard: `Keyboard: Arrows · Enter / / (${lbl.p2Primary}) · O / . (${lbl.p2Secondary}) · 0 (Cheer)`,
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
    });

    // Optional Right-Stick Calibration Button on P2 card (helpful for non-standard gamepads)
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
            ? 'rgba(255, 46, 126, 0.24)'
            : 'rgba(255, 255, 255, 0.08)',
        calActive ? PALETTE.gold : PALETTE.p2,
        1.8
      );
      drawOutlinedText(
        ctx,
        calActive ? 'CANCEL FIX' : this.calFlashTimer > 0 ? 'SAVED!' : 'FIX R-STICK',
        this.calibrateBtn.x + this.calibrateBtn.w * 0.5,
        this.calibrateBtn.y + this.calibrateBtn.h * 0.5 + 1,
        {
          font: '800 14px "Outfit", sans-serif',
          fill: calActive ? '#08091A' : this.calFlashTimer > 0 ? PALETTE.emerald : '#FFFFFF',
        }
      );

      if (calActive) {
        drawRoundedRect(ctx, 1054, 412, 718, 136, 18, 'rgba(10, 14, 38, 0.96)', PALETTE.gold, 3);
        const promptTitle =
          this.calStep === 'push-right'
            ? 'STEP 1 OF 2:  PUSH RIGHT STICK  →  RIGHT'
            : this.calWaitCenter
              ? 'RELEASE STICK TO CENTER...'
              : 'STEP 2 OF 2:  PUSH RIGHT STICK  ↓  DOWN';
        drawOutlinedText(ctx, promptTitle, 1413, 462, {
          font: '900 26px "Outfit", sans-serif',
          fill: PALETTE.gold,
        });
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          'Hold the right stick all the way in that direction so we can map your controller!',
          1413,
          508
        );
      }
    }

    // Center glowing divider bolt
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.setLineDash([10, 10]);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(LOGICAL_WIDTH * 0.5, 270);
    ctx.lineTo(LOGICAL_WIDTH * 0.5, 790);
    ctx.stroke();
    ctx.setLineDash([]);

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
        allChecked ? PALETTE.emerald : this.startBtnHover ? 'rgba(255,255,255,0.14)' : 'rgba(20, 25, 58, 0.92)',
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
          ? gameMeta
            ? `EVERYONE READY! HOLD ${lbl.bothPrimary} OR PRESS SPACE TO START`
            : `EVERYONE READY! PRESS SPACE OR HOLD ${lbl.bothPrimary}`
          : gameMeta
            ? `HOLD ${lbl.bothPrimary}  ·  OR PRESS SPACE TO START ${gameMeta.title}`
            : `HOLD ${lbl.bothPrimary}  ·  OR PRESS SPACE TO CONTINUE`;

    drawOutlinedText(ctx, ctaText, LOGICAL_WIDTH * 0.5, this.startBtn.y + this.startBtn.h * 0.5 + 1, {
      font: '900 20px "Outfit", sans-serif',
      fill: allChecked ? '#071214' : '#FFFFFF',
    });

    // Subtle tip at very bottom
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Tip: Sit elbow-to-elbow! One person holds the left grip, the other holds the right grip.',
      LOGICAL_WIDTH * 0.5,
      968
    );

    ctx.restore();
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
    }
  ): void {
    const { x, y, w, h, color } = opts;
    drawRoundedRect(ctx, x, y, w, h, 24, 'rgba(15, 19, 46, 0.92)', color, 2.5);

    // Header
    drawOutlinedText(ctx, opts.title, x + 36, y + 48, {
      font: '900 30px "Outfit", sans-serif',
      fill: color,
      align: 'left',
    });

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.role, x + 36, y + 92);

    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(opts.controls, x + 36, y + 124);

    // Interactive Live Visual Widget Row (Stick + L2/L1 buttons)
    const vizY = y + 225;
    // Live Stick circle
    const sx = x + 150;
    ctx.fillStyle = '#090C20';
    ctx.strokeStyle = opts.stickDone ? PALETTE.emerald : color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(sx, vizY, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const tipX = sx + opts.stickX * 34;
    const tipY = vizY + opts.stickY * 34;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 24, 0, Math.PI * 2);
    ctx.fill();

    // Live Primary + Secondary Buttons
    const bx = x + 310;
    drawRoundedRect(
      ctx,
      bx,
      vizY - 46,
      195,
      44,
      12,
      opts.primaryPressed ? color : 'rgba(255,255,255,0.06)',
      color,
      2
    );
    drawOutlinedText(ctx, `${opts.primaryName}  PRIMARY`, bx + 97, vizY - 24, {
      font: '800 17px "JetBrains Mono", monospace',
      fill: opts.primaryPressed ? '#08091A' : '#F8FAFC',
    });

    drawRoundedRect(
      ctx,
      bx,
      vizY + 12,
      195,
      44,
      12,
      opts.secondaryPressed ? color : 'rgba(255,255,255,0.06)',
      color,
      2
    );
    drawOutlinedText(ctx, `${opts.secondaryName}  ACTION`, bx + 97, vizY + 34, {
      font: '800 17px "JetBrains Mono", monospace',
      fill: opts.secondaryPressed ? '#08091A' : '#F8FAFC',
    });

    // Live Checkboxes (Interactive Warm-Up Tasks!)
    this.renderCheckRow(ctx, x + 36, y + 332, w - 72, opts.stickLabel, opts.stickDone, color);
    this.renderCheckRow(ctx, x + 36, y + 404, w - 72, opts.actionLabel, opts.actionDone, color);

    // Quiet keyboard reference
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(opts.keyboard, x + 36, y + 502);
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
      54,
      14,
      done ? 'rgba(34, 229, 138, 0.14)' : 'rgba(255, 255, 255, 0.04)',
      done ? PALETTE.emerald : 'rgba(255, 255, 255, 0.12)',
      2
    );

    // Check circle
    const cx = x + 30;
    const cy = y + 27;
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

    ctx.fillStyle = done ? PALETTE.emerald : '#F8FAFC';
    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 58, cy + 1);

    ctx.fillStyle = done ? PALETTE.emerald : PALETTE.textMuted;
    ctx.font = '800 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(done ? 'READY!' : 'TRY IT', x + w - 22, cy + 1);
  }
}
