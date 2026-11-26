import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PALETTE,
  drawOutlinedText,
  drawRoundedRect,
  pointInRect,
} from '../core/RenderUtils';
import type { EngineServices, GameMetadata } from '../games/IGame';

export type PauseAction = 'resume' | 'tutorial' | 'restart' | 'career_map';

interface PauseOption {
  action: PauseAction;
  label: string;
  accent: string;
}

const OPTIONS: readonly PauseOption[] = [
  { action: 'resume', label: 'RESUME KITCHEN', accent: PALETTE.emerald },
  { action: 'tutorial', label: 'CONTROLS & R-STICK CALIBRATION', accent: PALETTE.p1 },
  { action: 'restart', label: 'RESTART CURRENT LEVEL', accent: PALETTE.gold },
  { action: 'career_map', label: 'BISTRO CAREER MAP', accent: PALETTE.p2 },
];

export class PauseOverlay {
  private readonly services: EngineServices;
  private selectedIndex = 0;
  private openAnim = 0;
  private draggingVolume = false;

  // Layout geometry (logical 1920x1080)
  private readonly modal = { x: 240, y: 112, w: 1440, h: 856 };
  private readonly volSlider = { x: 320, y: 318, w: 500, h: 28 };
  private readonly musicBtn = { x: 320, y: 376, w: 500, h: 52 };

  constructor(services: EngineServices) {
    this.services = services;
  }

  public open(): void {
    this.selectedIndex = 0;
    this.openAnim = 0;
    this.draggingVolume = false;
    this.services.audio.stopAllLoops();
    this.services.audio.play('uiMove', 0.85);
  }

  public update(dt: number): PauseAction | null {
    const { input, audio } = this.services;
    this.openAnim = Math.min(1, this.openAnim + dt * 8);

    // Quick resume with Start / Escape
    if (input.system.pause.justPressed) {
      audio.play('uiMove', 1.15);
      return 'resume';
    }

    // Keyboard / Stick navigation for action buttons
    if (input.system.navUp) {
      this.selectedIndex = (this.selectedIndex + OPTIONS.length - 1) % OPTIONS.length;
      audio.play('uiMove', 1.05);
    } else if (input.system.navDown) {
      this.selectedIndex = (this.selectedIndex + 1) % OPTIONS.length;
      audio.play('uiMove', 0.95);
    }

    // Left/Right stick adjusts volume smoothly when paused!
    if (input.system.navLeft) {
      audio.setVolume(audio.masterVolume - 0.1);
      audio.play('uiMove', 0.92);
    } else if (input.system.navRight) {
      audio.setVolume(audio.masterVolume + 0.1);
      audio.play('uiMove', 1.12);
    }

    // LB / RB toggles background music quickly
    if (input.p1.secondary.justPressed || input.p2.secondary.justPressed) {
      audio.toggleMusic();
    }

    // Interactive Volume Slider drag & click
    if (input.pointer.isInside) {
      const px = input.pointer.x;
      const py = input.pointer.y;
      const onSlider = pointInRect(
        px,
        py,
        this.volSlider.x - 16,
        this.volSlider.y - 16,
        this.volSlider.w + 32,
        this.volSlider.h + 32
      );
      if (input.pointer.justPressed && onSlider) {
        this.draggingVolume = true;
      }
      if (this.draggingVolume) {
        if (input.pointer.isDown) {
          const pct = Math.max(0, Math.min(1, (px - this.volSlider.x) / this.volSlider.w));
          audio.setVolume(pct);
        } else {
          this.draggingVolume = false;
          audio.play('uiMove', 1.08);
        }
      }

      // Music Toggle button
      if (
        input.pointer.justPressed &&
        pointInRect(px, py, this.musicBtn.x, this.musicBtn.y, this.musicBtn.w, this.musicBtn.h)
      ) {
        audio.toggleMusic();
        return null;
      }

      // Action buttons (left column below audio controls)
      const btnX = 320;
      const btnW = 500;
      const btnH = 62;
      const btnStartY = 472;
      for (let i = 0; i < OPTIONS.length; i++) {
        const by = btnStartY + i * (btnH + 18);
        if (pointInRect(px, py, btnX, by, btnW, btnH)) {
          if (this.selectedIndex !== i) {
            this.selectedIndex = i;
            audio.play('uiMove', 1.02);
          }
          if (input.pointer.justPressed) {
            audio.play('uiConfirm', 1);
            return OPTIONS[i].action;
          }
        }
      }
    } else if (!input.pointer.isDown) {
      this.draggingVolume = false;
    }

    // Confirm with LT/RT, A/Cross, Space, or Enter
    if (
      input.p1.primary.justPressed ||
      input.p2.primary.justPressed ||
      input.p2.taunt.justPressed ||
      input.system.space.justPressed ||
      input.system.enter.justPressed
    ) {
      audio.play('uiConfirm', 1);
      return OPTIONS[this.selectedIndex].action;
    }

    return null;
  }

  public render(ctx: CanvasRenderingContext2D, gameMeta: GameMetadata): void {
    const ease = 1 - Math.pow(1 - this.openAnim, 3);
    const { audio, input } = this.services;
    const lbl = input.getButtonLabels();

    ctx.save();
    // Cozy warm espresso backdrop scrim
    ctx.fillStyle = `rgba(18, 10, 7, ${0.82 * ease})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const cx = LOGICAL_WIDTH * 0.5;
    const cy = LOGICAL_HEIGHT * 0.5;
    const scale = 0.94 + 0.06 * ease;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);

    const { x, y, w, h } = this.modal;

    // Outer Bistro Menu Card
    drawRoundedRect(ctx, x + 8, y + 12, w, h, 30, 'rgba(0, 0, 0, 0.45)');
    drawRoundedRect(ctx, x, y, w, h, 30, '#231510', '#D97706', 4);
    drawRoundedRect(ctx, x + 16, y + 16, w - 32, h - 32, 22, undefined, 'rgba(255, 209, 102, 0.2)', 2);

    // Header
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 16px "Outfit", sans-serif';
    ctx.fillText(`${gameMeta.title}  ·  KITCHEN BREAK`, cx, y + 54);

    drawOutlinedText(ctx, 'PAUSED', cx, y + 104, {
      font: '900 54px "Outfit", sans-serif',
      fill: '#FFFDF7',
    });

    // Subtle divider line
    ctx.fillStyle = 'rgba(255, 209, 102, 0.16)';
    ctx.fillRect(x + 64, y + 146, w - 128, 2);

    // =========================================================================
    // LEFT COLUMN: AUDIO MIXER + ACTIONS
    // =========================================================================
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FDE68A';
    ctx.font = '900 16px "Outfit", sans-serif';
    ctx.fillText('KITCHEN AUDIO MIXER', 320, 290);

    // Volume % readout
    const volPct = audio.isMuted ? 0 : Math.round(audio.masterVolume * 100);
    ctx.textAlign = 'right';
    ctx.fillStyle = volPct > 0 ? '#FFFFFF' : '#94A3B8';
    ctx.font = '800 16px "JetBrains Mono", monospace';
    ctx.fillText(audio.isMuted ? 'MUTED [M]' : `${volPct}%`, 820, 290);

    // Volume Slider Track
    const vs = this.volSlider;
    drawRoundedRect(ctx, vs.x, vs.y + 8, vs.w, 12, 6, 'rgba(255, 255, 255, 0.12)', 'rgba(255, 255, 255, 0.2)', 1.5);
    const fillRatio = audio.isMuted ? 0 : audio.masterVolume;
    if (fillRatio > 0.005) {
      drawRoundedRect(ctx, vs.x, vs.y + 8, vs.w * fillRatio, 12, 6, PALETTE.gold);
    }
    // Slider Thumb
    const thumbX = vs.x + vs.w * fillRatio;
    ctx.fillStyle = '#FFFDF7';
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(thumbX, vs.y + 14, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Music Toggle Button
    const mb = this.musicBtn;
    const musicOn = audio.isMusicEnabled && !audio.isMuted;
    drawRoundedRect(
      ctx,
      mb.x,
      mb.y,
      mb.w,
      mb.h,
      14,
      musicOn ? 'rgba(16, 185, 129, 0.18)' : 'rgba(255, 255, 255, 0.06)',
      musicOn ? PALETTE.emerald : 'rgba(255, 255, 255, 0.2)',
      2
    );
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 18px "Outfit", sans-serif';
    ctx.fillText(`BISTRO JAZZ GROOVE  [${lbl.p1Secondary}/${lbl.p2Secondary}]`, mb.x + 20, mb.y + mb.h * 0.5 + 1);
    ctx.textAlign = 'right';
    ctx.fillStyle = musicOn ? PALETTE.emerald : '#94A3B8';
    ctx.font = '900 18px "JetBrains Mono", monospace';
    ctx.fillText(musicOn ? 'ON' : 'OFF', mb.x + mb.w - 20, mb.y + mb.h * 0.5 + 1);

    // 4 Action Buttons
    const btnX = 320;
    const btnW = 500;
    const btnH = 62;
    const btnStartY = 472;

    OPTIONS.forEach((opt, idx) => {
      const by = btnStartY + idx * (btnH + 18);
      const selected = idx === this.selectedIndex;
      drawRoundedRect(
        ctx,
        btnX,
        by,
        btnW,
        btnH,
        15,
        selected ? opt.accent : 'rgba(255, 255, 255, 0.06)',
        selected ? '#FFFFFF' : 'rgba(255, 255, 255, 0.16)',
        selected ? 3 : 1.5
      );
      drawOutlinedText(ctx, opt.label, btnX + btnW * 0.5, by + btnH * 0.5 + 1, {
        font: '900 21px "Outfit", sans-serif',
        fill: selected ? '#160D09' : '#FFFDF7',
      });
    });

    // =========================================================================
    // RIGHT COLUMN: VISUAL SPLIT-CONTROLLER DIAGRAM & QUICK LEGEND
    // =========================================================================
    const diagX = 874;
    const diagY = 278;
    const diagW = 730;
    const diagH = 540;
    drawRoundedRect(ctx, diagX, diagY, diagW, diagH, 22, 'rgba(15, 9, 7, 0.72)', 'rgba(255, 209, 102, 0.22)', 2);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FDE68A';
    ctx.font = '900 17px "Outfit", sans-serif';
    const padTitle = input.status.connected
      ? `SPLIT-CONTROLLER LEGEND  ·  ${input.status.name.toUpperCase()}`
      : 'SPLIT-CONTROLLER & KEYBOARD LEGEND';
    ctx.fillText(padTitle, diagX + diagW * 0.5, diagY + 34);

    // Draw stylized Split Gamepad silhouette in center of right panel!
    this.renderSplitControllerDiagram(ctx, diagX + diagW * 0.5, diagY + 215, lbl);

    // Two clean side-by-side P1 / P2 Binding Cards underneath diagram
    const cardY = diagY + 350;
    const cardW = 332;
    const cardH = 166;

    // P1 Cyan Card
    drawRoundedRect(ctx, diagX + 24, cardY, cardW, cardH, 16, 'rgba(0, 229, 255, 0.08)', PALETTE.p1, 2);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.p1;
    ctx.font = '900 16px "Outfit", sans-serif';
    ctx.fillText('P1 · LEFT HAND (CYAN)', diagX + 42, cardY + 28);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`• L-Stick / WASD: Move Hand`, diagX + 42, cardY + 60);
    ctx.fillText(`• Hold ${lbl.p1Primary} / Shift / E: Grab & Catch`, diagX + 42, cardY + 88);
    ctx.fillText(`• Tap ${lbl.p1Secondary} / Q: Chop · Throw · Slap`, diagX + 42, cardY + 116);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 13.5px "JetBrains Mono", monospace';
    ctx.fillText(`• ${lbl.p1Taunt} / 1: Cheer!`, diagX + 42, cardY + 144);

    // P2 Coral Card
    drawRoundedRect(ctx, diagX + diagW - 24 - cardW, cardY, cardW, cardH, 16, 'rgba(255, 46, 126, 0.08)', PALETTE.p2, 2);
    ctx.fillStyle = PALETTE.p2;
    ctx.font = '900 16px "Outfit", sans-serif';
    ctx.fillText('P2 · RIGHT HAND (CORAL)', diagX + diagW - 24 - cardW + 18, cardY + 28);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`• R-Stick / Arrows: Move Hand`, diagX + diagW - 24 - cardW + 18, cardY + 60);
    ctx.fillText(`• Hold ${lbl.p2Primary} / Enter: Grab & Catch`, diagX + diagW - 24 - cardW + 18, cardY + 88);
    ctx.fillText(`• Tap ${lbl.p2Secondary} / O: Flip · Bell · Throw`, diagX + diagW - 24 - cardW + 18, cardY + 116);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 13.5px "JetBrains Mono", monospace';
    ctx.fillText(`• ${lbl.p2Taunt} / 0: Cheer!`, diagX + diagW - 24 - cardW + 18, cardY + 144);

    // Footer tip
    ctx.textAlign = 'center';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Tip: Flick ${lbl.p1Secondary}/${lbl.p2Secondary} to toss ingredients — hold ${lbl.p1Primary}/${lbl.p2Primary} to snatch an ALLEY-OOP mid-air!   ·   [ESC / START] Resume`,
      cx,
      y + h - 42
    );

    ctx.restore();
  }

  private renderSplitControllerDiagram(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    lbl: ReturnType<EngineServices['input']['getButtonLabels']>
  ): void {
    ctx.save();
    ctx.translate(cx, cy);

    // Shoulder Triggers (LT / RT) behind body
    drawRoundedRect(ctx, -162, -96, 86, 26, 10, 'rgba(0, 229, 255, 0.25)', PALETTE.p1, 2.5);
    drawRoundedRect(ctx, 76, -96, 86, 26, 10, 'rgba(255, 46, 126, 0.25)', PALETTE.p2, 2.5);

    // Bumpers (LB / RB)
    drawRoundedRect(ctx, -154, -66, 82, 20, 8, 'rgba(0, 229, 255, 0.45)', '#FFFFFF', 2);
    drawRoundedRect(ctx, 72, -66, 82, 20, 8, 'rgba(255, 46, 126, 0.45)', '#FFFFFF', 2);

    // Left Half Controller Body (Cyan tinted)
    ctx.fillStyle = '#182436';
    ctx.strokeStyle = PALETTE.p1;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -52);
    ctx.lineTo(-142, -52);
    ctx.quadraticCurveTo(-208, -48, -214, 34);
    ctx.quadraticCurveTo(-216, 98, -168, 100);
    ctx.quadraticCurveTo(-124, 100, -104, 46);
    ctx.lineTo(0, 46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right Half Controller Body (Coral tinted)
    ctx.fillStyle = '#2A1826';
    ctx.strokeStyle = PALETTE.p2;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -52);
    ctx.lineTo(142, -52);
    ctx.quadraticCurveTo(208, -48, 214, 34);
    ctx.quadraticCurveTo(216, 98, 168, 100);
    ctx.quadraticCurveTo(124, 100, 104, 46);
    ctx.lineTo(0, 46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dashed split seam down the middle!
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(0, -82);
    ctx.lineTo(0, 72);
    ctx.stroke();
    ctx.setLineDash([]);

    // Left Analog Stick (P1)
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = PALETTE.p1;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(-122, -4, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.p1;
    ctx.beginPath();
    ctx.arc(-122, -4, 14, 0, Math.PI * 2);
    ctx.fill();

    // D-Pad silhouette
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(-74, 6, 30, 10);
    ctx.fillRect(-64, -4, 10, 30);

    // Right Analog Stick (P2)
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = PALETTE.p2;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(64, 14, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.p2;
    ctx.beginPath();
    ctx.arc(64, 14, 14, 0, Math.PI * 2);
    ctx.fill();

    // Face Buttons (A/B/X/Y)
    const faceOffsets: Array<[number, number, string]> = [
      [136, -24, '#FACC15'],
      [158, -6, '#EF4444'],
      [114, -6, '#38BDF8'],
      [136, 12, '#22C55E'],
    ];
    for (const [fx, fy, col] of faceOffsets) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(fx, fy, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp Callout Labels around the gamepad
    ctx.font = '900 13px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';

    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.p1;
    ctx.fillText(`${lbl.p1Primary} GRAB`, -174, -84);
    ctx.fillText(`${lbl.p1Secondary} ACTION`, -168, -56);
    ctx.fillText('L-STICK', -222, -4);

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.p2;
    ctx.fillText(`GRAB ${lbl.p2Primary}`, 174, -84);
    ctx.fillText(`ACTION ${lbl.p2Secondary}`, 168, -56);
    ctx.fillText('R-STICK', 222, 14);

    ctx.restore();
  }
}
