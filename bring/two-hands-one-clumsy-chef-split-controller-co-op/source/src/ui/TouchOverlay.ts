import { drawOutlinedText, drawRoundedRect, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../core/RenderUtils';
import type { TouchOverlayState } from '../core/input/InputTypes';

/**
 * Renders translucent floating virtual joysticks & safe-zone action buttons on either
 * the 2D gameplay canvas or 3D HUD canvas overlay during touch/mobile play.
 */
export class TouchOverlayRenderer {
  public render(ctx: CanvasRenderingContext2D, state: TouchOverlayState): void {
    if (!state.visible) return;

    ctx.save();

    // Subtle tabletop center divider tick in 1-phone split mode
    if (state.mode === 'split-tabletop') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 10]);
      ctx.beginPath();
      ctx.moveTo(LOGICAL_WIDTH * 0.5, 760);
      ctx.lineTo(LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT - 24);
      ctx.stroke();
      ctx.restore();
    }

    // Floating Re-Centering Joysticks
    for (const stick of state.sticks) {
      const alpha = stick.active ? 0.85 : 0.42;
      ctx.save();
      ctx.globalAlpha = alpha;

      // Outer joystick ring
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.strokeStyle = stick.color;
      ctx.lineWidth = stick.active ? 4 : 3;
      ctx.beginPath();
      ctx.arc(stick.baseX, stick.baseY, stick.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner guide ticks
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(stick.baseX, stick.baseY, stick.radius * 0.48, 0, Math.PI * 2);
      ctx.stroke();

      // Thumb knob
      ctx.fillStyle = stick.color;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(stick.knobX, stick.knobY, stick.active ? 36 : 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      drawOutlinedText(ctx, stick.label, stick.baseX, stick.baseY - stick.radius + 18, {
        font: '800 12px "Outfit", sans-serif',
        fill: stick.color,
        stroke: '#0F172A',
        strokeWidth: 3,
      });

      ctx.restore();
    }

    // Ergonomic Action / Grab / Cheer Buttons
    for (const btn of state.buttons) {
      const isLit = btn.pressed || Boolean(btn.toggled);
      const alpha = isLit ? 0.86 : 0.44;
      ctx.save();
      ctx.globalAlpha = alpha;

      ctx.fillStyle = isLit ? btn.color : 'rgba(15, 23, 42, 0.55)';
      ctx.strokeStyle = isLit ? '#FFFFFF' : btn.color;
      ctx.lineWidth = isLit ? 4 : 3;
      ctx.beginPath();
      ctx.arc(btn.x, btn.y, btn.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      drawOutlinedText(ctx, btn.label, btn.x, btn.subLabel ? btn.y - 7 : btn.y + 1, {
        font: `900 ${btn.r >= 58 ? 20 : 16}px "Outfit", sans-serif`,
        fill: isLit ? '#0F172A' : '#FFFFFF',
        stroke: isLit ? 'rgba(255,255,255,0.6)' : '#0F172A',
        strokeWidth: isLit ? 1.5 : 3.5,
      });

      if (btn.subLabel) {
        drawOutlinedText(ctx, btn.subLabel, btn.x, btn.y + 14, {
          font: '800 11px "Outfit", sans-serif',
          fill: isLit ? '#1E293B' : '#CBD5E1',
          stroke: '#0F172A',
          strokeWidth: 2.5,
        });
      }

      ctx.restore();
    }

    // Gentle non-blocking Landscape prompt on narrow vertical phones
    if (state.isPortrait) {
      drawRoundedRect(
        ctx,
        LOGICAL_WIDTH * 0.5 - 240,
        180,
        480,
        48,
        14,
        'rgba(15, 23, 42, 0.88)',
        '#FBBF24',
        2.5
      );
      drawOutlinedText(ctx, 'ROTATE TO LANDSCAPE FOR FULL KITCHEN', LOGICAL_WIDTH * 0.5, 204, {
        font: '900 17px "Outfit", sans-serif',
        fill: '#FEF08A',
        stroke: '#0F172A',
        strokeWidth: 3.5,
      });
    }

    ctx.restore();
  }
}
