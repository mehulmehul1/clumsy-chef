import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PALETTE,
  drawOutlinedText,
  drawRoundedRect,
  pointInRect,
} from '../core/RenderUtils';
import type { EngineServices, GameMetadata } from '../games/IGame';

export type PauseAction = 'resume' | 'tutorial' | 'restart' | 'hub';

interface PauseOption {
  action: PauseAction;
  label: string;
}

const OPTIONS: readonly PauseOption[] = [
  { action: 'resume', label: 'Resume' },
  { action: 'tutorial', label: 'Tutorial / Controls' },
  { action: 'restart', label: 'Restart' },
  { action: 'hub', label: 'Back to Arcade Hub' },
];

export class PauseOverlay {
  private readonly services: EngineServices;
  private selectedIndex = 0;
  private openAnim = 0;

  constructor(services: EngineServices) {
    this.services = services;
  }

  public open(): void {
    this.selectedIndex = 0;
    this.openAnim = 0;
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

    if (input.system.navUp) {
      this.selectedIndex = (this.selectedIndex + OPTIONS.length - 1) % OPTIONS.length;
      audio.play('uiMove', 1.05);
    } else if (input.system.navDown) {
      this.selectedIndex = (this.selectedIndex + 1) % OPTIONS.length;
      audio.play('uiMove', 0.95);
    }

    // Pointer hover & click
    const cardW = 640;
    const cardH = 556;
    const cardX = (LOGICAL_WIDTH - cardW) * 0.5;
    const cardY = (LOGICAL_HEIGHT - cardH) * 0.5;
    const btnW = cardW - 96;
    const btnH = 58;
    const btnX = cardX + 48;
    const btnStartY = cardY + 236;

    for (let i = 0; i < OPTIONS.length; i++) {
      const by = btnStartY + i * (btnH + 16);
      if (
        input.pointer.isInside &&
        pointInRect(input.pointer.x, input.pointer.y, btnX, by, btnW, btnH)
      ) {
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

    // Confirm with L2, R2, A/Cross, Space, or Enter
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

    // Frosted dark backdrop scrim
    ctx.save();
    ctx.fillStyle = `rgba(5, 7, 19, ${0.78 * ease})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const cardW = 640;
    const cardH = 556;
    const cx = LOGICAL_WIDTH * 0.5;
    const cy = LOGICAL_HEIGHT * 0.5;
    const scale = 0.92 + 0.08 * ease;

    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cardW * 0.5, -cardH * 0.5);

    // Modal surface
    drawRoundedRect(
      ctx,
      0,
      0,
      cardW,
      cardH,
      26,
      'rgba(16, 20, 48, 0.96)',
      'rgba(255, 255, 255, 0.16)',
      2
    );

    // Header
    ctx.fillStyle = gameMeta.accentColor;
    ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${gameMeta.title}  ·  ${gameMeta.subtitle}`, cardW * 0.5, 48);

    drawOutlinedText(ctx, 'PAUSED', cardW * 0.5, 92, {
      font: '900 48px "Outfit", sans-serif',
      fill: '#FFFFFF',
    });

    // Split controls summary bar
    drawRoundedRect(ctx, 48, 134, cardW - 96, 76, 14, 'rgba(255, 255, 255, 0.04)', 'rgba(255, 255, 255, 0.08)', 1.2);
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.p1;
    ctx.fillText('P1', 68, 158);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(gameMeta.p1Controls, 102, 158);

    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillStyle = PALETTE.p2;
    ctx.fillText('P2', 68, 188);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(gameMeta.p2Controls, 102, 188);

    // Action buttons
    const btnW = cardW - 96;
    const btnH = 58;
    const btnX = 48;
    const btnStartY = 236;

    OPTIONS.forEach((opt, idx) => {
      const by = btnStartY + idx * (btnH + 16);
      const selected = idx === this.selectedIndex;
      const accent =
        opt.action === 'resume'
          ? PALETTE.p1
          : opt.action === 'tutorial'
            ? PALETTE.emerald
            : opt.action === 'restart'
              ? PALETTE.gold
              : PALETTE.p2;

      drawRoundedRect(
        ctx,
        btnX,
        by,
        btnW,
        btnH,
        14,
        selected ? accent : 'rgba(255, 255, 255, 0.05)',
        selected ? '#FFFFFF' : 'rgba(255, 255, 255, 0.12)',
        selected ? 2.5 : 1.5
      );

      drawOutlinedText(ctx, opt.label, btnX + btnW * 0.5, by + btnH * 0.5 + 1, {
        font: '800 22px "Outfit", sans-serif',
        fill: selected ? '#090B1C' : '#F8FAFC',
      });
    });

    ctx.restore();
  }
}
