export const LOGICAL_WIDTH = 1920;
export const LOGICAL_HEIGHT = 1080;

export const PALETTE = {
  bgDeep: '#08091A',
  bgMid: '#111433',
  bgSurface: '#181C44',
  p1: '#00E5FF',
  p1Dark: '#008BA3',
  p1Glow: 'rgba(0, 229, 255, 0.45)',
  p2: '#FF2E7E',
  p2Alt: '#FF6B4A',
  p2Glow: 'rgba(255, 46, 126, 0.45)',
  gold: '#FFD166',
  emerald: '#22E58A',
  amber: '#FFB703',
  violet: '#8B5CF6',
  textPrimary: '#F8FAFC',
  textMuted: '#94A3C4',
} as const;

export type CornerRadius = number | [number, number, number, number];

export function pathRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: CornerRadius
): void {
  const [tl, tr, br, bl] = Array.isArray(radius)
    ? radius
    : [radius, radius, radius, radius];

  const maxR = Math.min(w * 0.5, h * 0.5);
  const rTL = Math.min(tl, maxR);
  const rTR = Math.min(tr, maxR);
  const rBR = Math.min(br, maxR);
  const rBL = Math.min(bl, maxR);

  ctx.beginPath();
  ctx.moveTo(x + rTL, y);
  ctx.lineTo(x + w - rTR, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rTR);
  ctx.lineTo(x + w, y + h - rBR);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rBR, y + h);
  ctx.lineTo(x + rBL, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rBL);
  ctx.lineTo(x, y + rTL);
  ctx.quadraticCurveTo(x, y, x + rTL, y);
  ctx.closePath();
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: CornerRadius,
  fill?: string | CanvasGradient,
  stroke?: string | CanvasGradient,
  lineWidth = 2
): void {
  pathRoundedRect(ctx, x, y, w, h, radius);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function withGlow(
  ctx: CanvasRenderingContext2D,
  color: string,
  blur: number,
  drawFn: () => void
): void {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  drawFn();
  ctx.restore();
}

export function drawAdditiveGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha = 0.5
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(0.45, color);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface GradientStop {
  offset: number;
  color: string;
}

export function createLinearGrad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: GradientStop[]
): CanvasGradient {
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(stops[i].offset, stops[i].color);
  }
  return grad;
}

export function createRadialGrad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  r0: number,
  x1: number,
  y1: number,
  r1: number,
  stops: GradientStop[]
): CanvasGradient {
  const grad = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(stops[i].offset, stops[i].color);
  }
  return grad;
}

export interface OutlinedTextOptions {
  font: string;
  fill: string | CanvasGradient;
  stroke?: string;
  strokeWidth?: number;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetY?: number;
}

export function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: OutlinedTextOptions
): void {
  ctx.save();
  ctx.font = opts.font;
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = opts.baseline ?? 'middle';
  ctx.lineJoin = 'round';

  if (opts.shadowColor) {
    ctx.shadowColor = opts.shadowColor;
    ctx.shadowBlur = opts.shadowBlur ?? 14;
    ctx.shadowOffsetY = opts.shadowOffsetY ?? 4;
  }

  if (opts.stroke) {
    ctx.strokeStyle = opts.stroke;
    ctx.lineWidth = opts.strokeWidth ?? 6;
    ctx.strokeText(text, x, y);
  }

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = opts.fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function drawSynthGrid(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  time: number,
  horizonRatio = 0.42,
  lineColor = 'rgba(99, 102, 241, 0.26)',
  glowColor = 'rgba(0, 229, 255, 0.32)'
): void {
  ctx.save();
  const horizonY = y + height * horizonRatio;
  const floorHeight = y + height - horizonY;
  const vanishX = x + width * 0.5;

  // Horizon ambient glow
  const hGlow = ctx.createLinearGradient(0, horizonY - 40, 0, horizonY + 80);
  hGlow.addColorStop(0, 'rgba(0, 229, 255, 0)');
  hGlow.addColorStop(0.5, glowColor);
  hGlow.addColorStop(1, 'rgba(255, 46, 126, 0)');
  ctx.fillStyle = hGlow;
  ctx.fillRect(x, horizonY - 40, width, 120);

  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 1.6;

  // Vertical perspective spokes
  const cols = 18;
  for (let i = -cols; i <= cols; i++) {
    const spread = (i / cols) * width * 1.45;
    ctx.beginPath();
    ctx.moveTo(vanishX + spread * 0.16, horizonY);
    ctx.lineTo(vanishX + spread, y + height);
    ctx.stroke();
  }

  // Scrolling horizontal perspective rows (exponential depth)
  const rows = 12;
  const speed = 0.45;
  const offset = (time * speed) % 1;
  for (let r = 0; r < rows; r++) {
    const progress = (r + offset) / rows;
    const depth = Math.pow(progress, 2.25);
    const ry = horizonY + depth * floorHeight;
    ctx.globalAlpha = Math.min(1, 0.15 + depth * 0.85);
    ctx.beginPath();
    ctx.moveTo(x, ry);
    ctx.lineTo(x + width, ry);
    ctx.stroke();
  }

  // Crisp horizon line
  ctx.globalAlpha = 0.7;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, horizonY);
  ctx.lineTo(x + width, horizonY);
  ctx.stroke();

  ctx.restore();
}

export interface TwoBoneIKResult {
  elbowX: number;
  elbowY: number;
  handX: number;
  handY: number;
  shoulderAngle: number;
  elbowAngle: number;
}

/**
 * Analytic 2-bone Inverse Kinematics solver using Law of Cosines.
 * Clamps unreachable or over-folded targets so results are always finite and smooth.
 */
export function solveTwoBoneIK(
  rootX: number,
  rootY: number,
  targetX: number,
  targetY: number,
  len1: number,
  len2: number,
  bendDirection: 1 | -1 = 1
): TwoBoneIKResult {
  const dx = targetX - rootX;
  const dy = targetY - rootY;
  const rawDist = Math.hypot(dx, dy);

  const minDist = Math.abs(len1 - len2) + 0.001;
  const maxDist = len1 + len2 - 0.001;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist));

  const baseAngle = rawDist > 0.0001 ? Math.atan2(dy, dx) : 0;

  // Law of cosines for shoulder interior angle
  const cosAngle1 = Math.max(
    -1,
    Math.min(1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist))
  );
  const angleOffset = Math.acos(cosAngle1);
  const shoulderAngle = baseAngle + bendDirection * angleOffset;

  const elbowX = rootX + Math.cos(shoulderAngle) * len1;
  const elbowY = rootY + Math.sin(shoulderAngle) * len1;

  // Clamped hand position along baseAngle
  const handX = rootX + Math.cos(baseAngle) * dist;
  const handY = rootY + Math.sin(baseAngle) * dist;
  const elbowAngle = Math.atan2(handY - elbowY, handX - elbowX);

  return {
    elbowX,
    elbowY,
    handX,
    handY,
    shoulderAngle,
    elbowAngle,
  };
}

export interface IKArmStyle {
  sleeveColor: string;
  cuffColor: string;
  skinColor: string;
  gloveColor: string;
  outlineColor?: string;
  thickness?: number;
  grabbing?: boolean;
}

export function drawIKArm(
  ctx: CanvasRenderingContext2D,
  rootX: number,
  rootY: number,
  ik: TwoBoneIKResult,
  style: IKArmStyle
): void {
  const thickness = style.thickness ?? 24;
  const outline = style.outlineColor ?? '#0B0D20';

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Upper arm outline + sleeve
  ctx.strokeStyle = outline;
  ctx.lineWidth = thickness + 8;
  ctx.beginPath();
  ctx.moveTo(rootX, rootY);
  ctx.lineTo(ik.elbowX, ik.elbowY);
  ctx.stroke();

  ctx.strokeStyle = style.sleeveColor;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(rootX, rootY);
  ctx.lineTo(ik.elbowX, ik.elbowY);
  ctx.stroke();

  // Forearm outline + fill
  ctx.strokeStyle = outline;
  ctx.lineWidth = thickness * 0.85 + 8;
  ctx.beginPath();
  ctx.moveTo(ik.elbowX, ik.elbowY);
  ctx.lineTo(ik.handX, ik.handY);
  ctx.stroke();

  ctx.strokeStyle = style.skinColor;
  ctx.lineWidth = thickness * 0.85;
  ctx.beginPath();
  ctx.moveTo(ik.elbowX, ik.elbowY);
  ctx.lineTo(ik.handX, ik.handY);
  ctx.stroke();

  // Elbow cuff ring
  ctx.fillStyle = style.cuffColor;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(ik.elbowX, ik.elbowY, thickness * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Oven mitt / expressive hand
  ctx.save();
  ctx.translate(ik.handX, ik.handY);
  ctx.rotate(ik.elbowAngle);
  const mittScale = style.grabbing ? 0.88 : 1.05;
  ctx.scale(mittScale, mittScale);

  ctx.fillStyle = style.gloveColor;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4.5;
  pathRoundedRect(ctx, -14, -18, 36, 36, 15);
  ctx.fill();
  ctx.stroke();

  // Thumb bump
  ctx.beginPath();
  ctx.arc(6, -18, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Wrist band
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(-15, -15, 7, 30);

  ctx.restore();
  ctx.restore();
}

export function pointInRect(
  px: number,
  py: number,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  return px >= x && px <= x + w && py >= y && py <= y + h;
}
