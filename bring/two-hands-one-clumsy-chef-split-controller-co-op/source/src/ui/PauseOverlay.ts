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

interface StationTile {
  title: string;
  desc: string;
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

  // Shared responsive centered layout geometry (logical 1920x1080)
  private readonly modal = { x: 200, y: 84, w: 1520, h: 912 };
  private readonly volSlider = { x: 264, y: 284, w: 500, h: 28 };
  private readonly musicBtn = { x: 264, y: 334, w: 500, h: 50 };
  private readonly actionBtns = { x: 264, startY: 410, w: 500, h: 56, gap: 14 };
  private readonly shortcutBox = { x: 264, y: 690, w: 500, h: 102 };
  private readonly diagPanel = { x: 796, y: 234, w: 860, h: 558 };
  private readonly guideStrip = { x: 264, y: 810, w: 1392, h: 92 };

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

    // Left/Right stick adjusts volume smoothly when paused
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
      const { x: btnX, startY: btnStartY, w: btnW, h: btnH, gap: btnGap } = this.actionBtns;
      for (let i = 0; i < OPTIONS.length; i++) {
        const by = btnStartY + i * (btnH + btnGap);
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
    const renderMode = this.services.renderMode ?? '2D';
    const is3D = renderMode === '3D';

    ctx.save();
    // High-contrast espresso backdrop scrim blocks bright 3D props/flames behind modal
    ctx.fillStyle = `rgba(12, 7, 5, ${0.9 * ease})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const cx = LOGICAL_WIDTH * 0.5;
    const cy = LOGICAL_HEIGHT * 0.5;
    const scale = 0.94 + 0.06 * ease;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);

    const { x, y, w, h } = this.modal;

    // Outer Bistro Menu Card
    drawRoundedRect(ctx, x + 8, y + 12, w, h, 30, 'rgba(0, 0, 0, 0.55)');
    drawRoundedRect(ctx, x, y, w, h, 30, '#1E120D', '#F59E0B', 4);
    drawRoundedRect(ctx, x + 16, y + 16, w - 32, h - 32, 22, undefined, 'rgba(255, 209, 102, 0.24)', 2);

    // Header
    this.drawFittedText(ctx, `${gameMeta.title}  ·  KITCHEN BREAK`, cx, y + 48, w - 160, {
      font: '800 16px "Outfit", sans-serif',
      fill: '#FDE68A',
      align: 'center',
    });

    drawOutlinedText(ctx, 'PAUSED', cx, y + 94, {
      font: '900 50px "Outfit", sans-serif',
      fill: '#FFFDF7',
      stroke: 'rgba(12, 7, 5, 0.95)',
      strokeWidth: 6,
    });

    // Subtle divider line
    ctx.fillStyle = 'rgba(255, 209, 102, 0.2)';
    ctx.fillRect(x + 64, y + 132, w - 128, 2);

    // =========================================================================
    // LEFT COLUMN: AUDIO MIXER + ACTIONS + 2D/3D VIEW SHORTCUTS
    // =========================================================================
    const vs = this.volSlider;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FDE68A';
    ctx.font = '900 16px "Outfit", sans-serif';
    ctx.fillText('KITCHEN AUDIO MIXER', vs.x, vs.y - 24);

    // Volume % readout
    const volPct = audio.isMuted ? 0 : Math.round(audio.masterVolume * 100);
    ctx.textAlign = 'right';
    ctx.fillStyle = volPct > 0 ? '#FFFFFF' : '#CBD5E1';
    ctx.font = '800 16px "JetBrains Mono", monospace';
    ctx.fillText(audio.isMuted ? 'MUTED [M]' : `${volPct}%`, vs.x + vs.w, vs.y - 24);

    // Volume Slider Track
    drawRoundedRect(ctx, vs.x, vs.y + 8, vs.w, 12, 6, 'rgba(255, 255, 255, 0.14)', 'rgba(255, 255, 255, 0.26)', 1.5);
    const fillRatio = audio.isMuted ? 0 : audio.masterVolume;
    if (fillRatio > 0.005) {
      drawRoundedRect(ctx, vs.x, vs.y + 8, vs.w * fillRatio, 12, 6, PALETTE.gold);
    }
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
      musicOn ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.08)',
      musicOn ? PALETTE.emerald : 'rgba(255, 255, 255, 0.26)',
      2
    );
    this.drawFittedText(
      ctx,
      `BISTRO JAZZ GROOVE  [${lbl.p1Secondary}/${lbl.p2Secondary}]`,
      mb.x + 20,
      mb.y + mb.h * 0.5 + 1,
      mb.w - 96,
      {
        font: '800 18px "Outfit", sans-serif',
        fill: '#F8FAFC',
        align: 'left',
      }
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = musicOn ? PALETTE.emerald : '#CBD5E1';
    ctx.font = '900 18px "JetBrains Mono", monospace';
    ctx.fillText(musicOn ? 'ON' : 'OFF', mb.x + mb.w - 20, mb.y + mb.h * 0.5 + 1);

    // 4 Action Buttons
    const { x: btnX, startY: btnStartY, w: btnW, h: btnH, gap: btnGap } = this.actionBtns;
    OPTIONS.forEach((opt, idx) => {
      const by = btnStartY + idx * (btnH + btnGap);
      const selected = idx === this.selectedIndex;
      drawRoundedRect(
        ctx,
        btnX,
        by,
        btnW,
        btnH,
        15,
        selected ? opt.accent : 'rgba(255, 255, 255, 0.08)',
        selected ? '#FFFFFF' : 'rgba(255, 255, 255, 0.22)',
        selected ? 3 : 1.5
      );
      this.drawFittedText(ctx, opt.label, btnX + btnW * 0.5, by + btnH * 0.5 + 1, btnW - 36, {
        font: '900 20px "Outfit", sans-serif',
        fill: selected ? '#160D09' : '#FFFDF7',
        stroke: selected ? undefined : 'rgba(12, 7, 5, 0.85)',
        strokeWidth: 3,
        align: 'center',
      });
    });

    // View Mode (F2) & System Shortcuts Box
    const sb = this.shortcutBox;
    drawRoundedRect(ctx, sb.x, sb.y, sb.w, sb.h, 16, 'rgba(12, 7, 5, 0.72)', 'rgba(255, 209, 102, 0.3)', 1.8);

    // Live 2D/3D status row
    drawRoundedRect(
      ctx,
      sb.x + 14,
      sb.y + 12,
      sb.w - 28,
      38,
      10,
      is3D ? 'rgba(217, 119, 6, 0.24)' : 'rgba(16, 185, 129, 0.22)',
      is3D ? PALETTE.gold : PALETTE.emerald,
      1.8
    );
    this.drawFittedText(ctx, `[F2] TOGGLE 2D / 3D VIEW`, sb.x + 28, sb.y + 32, sb.w - 160, {
      font: '900 15px "Outfit", sans-serif',
      fill: '#FFFDF7',
      align: 'left',
    });
    ctx.textAlign = 'right';
    ctx.fillStyle = is3D ? '#FDE68A' : '#A7F3D0';
    ctx.font = '900 15px "JetBrains Mono", monospace';
    ctx.fillText(`MODE: ${renderMode}`, sb.x + sb.w - 28, sb.y + 32);

    this.drawFittedText(
      ctx,
      `[M] Mute Audio   ·   [T] Warm-Up Overlay   ·   [ESC] Resume`,
      sb.x + sb.w * 0.5,
      sb.y + 74,
      sb.w - 28,
      {
        font: '700 14px "Plus Jakarta Sans", sans-serif',
        fill: '#E2E8F0',
        align: 'center',
      }
    );

    // =========================================================================
    // RIGHT COLUMN: VISUAL SPLIT-CONTROLLER DIAGRAM & QUICK LEGEND
    // =========================================================================
    const { x: diagX, y: diagY, w: diagW, h: diagH } = this.diagPanel;
    drawRoundedRect(ctx, diagX, diagY, diagW, diagH, 22, 'rgba(12, 7, 5, 0.82)', 'rgba(255, 209, 102, 0.28)', 2);

    const padTitle = input.status.connected
      ? `SPLIT-CONTROLLER LEGEND  ·  ${input.status.name.toUpperCase()}`
      : 'SPLIT-CONTROLLER & KEYBOARD LEGEND';
    this.drawFittedText(ctx, padTitle, diagX + diagW * 0.5, diagY + 30, diagW - 48, {
      font: '900 17px "Outfit", sans-serif',
      fill: '#FDE68A',
      align: 'center',
    });

    // Stylized Split Gamepad silhouette
    this.renderSplitControllerDiagram(ctx, diagX + diagW * 0.5, diagY + 188, lbl);

    // Two clean side-by-side P1 / P2 Binding Cards underneath diagram
    const cardY = diagY + 324;
    const cardGap = 20;
    const cardW = (diagW - 48 - cardGap) / 2;
    const cardH = 212;

    this.renderBindingCard(ctx, {
      x: diagX + 24,
      y: cardY,
      w: cardW,
      h: cardH,
      title: 'P1 · LEFT HAND (CYAN)',
      accent: PALETTE.p1,
      bg: 'rgba(0, 229, 255, 0.1)',
      lines: [
        `Move: L-Stick / WASD`,
        `Grab & Pour: Hold ${lbl.p1Primary} / Shift / E`,
        `Chop · Spread · Toss: Tap ${lbl.p1Secondary} / Q`,
        `Cheer: ${lbl.p1Taunt} / 1`,
      ],
    });

    this.renderBindingCard(ctx, {
      x: diagX + 24 + cardW + cardGap,
      y: cardY,
      w: cardW,
      h: cardH,
      title: 'P2 · RIGHT HAND (CORAL)',
      accent: PALETTE.p2,
      bg: 'rgba(255, 46, 126, 0.1)',
      lines: [
        `Move: R-Stick / Arrows`,
        `Grab & Pour: Hold ${lbl.p2Primary} / Enter`,
        `Flip · Bell · Toss: Tap ${lbl.p2Secondary} / O`,
        `Cheer: ${lbl.p2Taunt} / 0`,
      ],
    });

    // =========================================================================
    // BOTTOM KITCHEN STATIONS & ALLEY-OOP FIELD GUIDE
    // =========================================================================
    this.renderKitchenGuideStrip(ctx, lbl);

    // Footer tip
    this.drawFittedText(
      ctx,
      `[ESC / START] Resume   ·   [F2] Toggle 2D/3D (${renderMode})   ·   [${lbl.p1Secondary}/${lbl.p2Secondary}] Toggle Music   ·   [Arrows / Stick] Navigate`,
      cx,
      y + h - 38,
      w - 96,
      {
        font: '700 15px "Plus Jakarta Sans", sans-serif',
        fill: '#E2E8F0',
        align: 'center',
      }
    );

    ctx.restore();
  }

  private renderBindingCard(
    ctx: CanvasRenderingContext2D,
    opts: {
      x: number;
      y: number;
      w: number;
      h: number;
      title: string;
      accent: string;
      bg: string;
      lines: readonly string[];
    }
  ): void {
    const { x, y, w, h, title, accent, bg, lines } = opts;
    drawRoundedRect(ctx, x, y, w, h, 16, bg, accent, 2);

    this.drawFittedText(ctx, title, x + 20, y + 30, w - 40, {
      font: '900 16px "Outfit", sans-serif',
      fill: accent,
      align: 'left',
    });

    lines.forEach((line, idx) => {
      const isLast = idx === lines.length - 1;
      this.drawFittedText(ctx, `• ${line}`, x + 20, y + 70 + idx * 34, w - 40, {
        font: isLast ? '700 14.5px "JetBrains Mono", monospace' : '700 15.5px "Plus Jakarta Sans", sans-serif',
        fill: isLast ? '#CBD5E1' : '#F8FAFC',
        align: 'left',
      });
    });
  }

  private renderKitchenGuideStrip(
    ctx: CanvasRenderingContext2D,
    lbl: ReturnType<EngineServices['input']['getButtonLabels']>
  ): void {
    const { x, y, w, h } = this.guideStrip;
    drawRoundedRect(ctx, x, y, w, h, 16, 'rgba(12, 7, 5, 0.78)', 'rgba(255, 209, 102, 0.25)', 1.8);

    const tiles: readonly StationTile[] = [
      {
        title: 'CHOP',
        accent: '#38BDF8',
        desc: `Set veggie on board + ${lbl.p1Secondary}/Q`,
      },
      {
        title: 'FRYER',
        accent: '#F59E0B',
        desc: 'Drop raw fries; grab when crispy',
      },
      {
        title: 'SPREADS',
        accent: '#EF4444',
        desc: `Grab bottle; ${lbl.p1Secondary}/drop on plate`,
      },
      {
        title: 'DRINKS',
        accent: '#EC4899',
        desc: `Tap ${lbl.p1Primary}/${lbl.p2Primary} at soda fountain`,
      },
      {
        title: 'ALLEY-OOP',
        accent: PALETTE.emerald,
        desc: `${lbl.p1Secondary}/${lbl.p2Secondary} toss; partner ${lbl.p1Primary}/${lbl.p2Primary} catch`,
      },
    ];

    const padX = 14;
    const gap = 12;
    const tileW = (w - padX * 2 - gap * (tiles.length - 1)) / tiles.length;
    const tileY = y + 12;
    const tileH = h - 24;

    tiles.forEach((tile, idx) => {
      const tx = x + padX + idx * (tileW + gap);
      drawRoundedRect(ctx, tx, tileY, tileW, tileH, 11, 'rgba(255, 255, 255, 0.06)', tile.accent, 1.5);
      this.drawFittedText(ctx, tile.title, tx + 12, tileY + 21, tileW - 24, {
        font: '900 14px "Outfit", sans-serif',
        fill: tile.accent,
        align: 'left',
      });
      this.drawFittedText(ctx, tile.desc, tx + 12, tileY + 46, tileW - 24, {
        font: '700 13.5px "Plus Jakarta Sans", sans-serif',
        fill: '#F8FAFC',
        align: 'left',
      });
    });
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

    // Dashed split seam down the middle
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
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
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
    ctx.font = '900 13.5px "JetBrains Mono", monospace';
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
