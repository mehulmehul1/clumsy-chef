// Adapted from Clumsy Chef, src/core/RenderUtils.ts @ b74d307
const LOGICAL_WIDTH = 1920;
const LOGICAL_HEIGHT = 1080;
const PALETTE = {
  bgDeep: "#08091A",
  bgMid: "#111433",
  bgSurface: "#181C44",
  p1: "#00E5FF",
  p1Dark: "#008BA3",
  p1Glow: "rgba(0, 229, 255, 0.45)",
  p2: "#FF2E7E",
  p2Alt: "#FF6B4A",
  p2Glow: "rgba(255, 46, 126, 0.45)",
  gold: "#FFD166",
  emerald: "#22E58A",
  amber: "#FFB703",
  violet: "#8B5CF6",
  textPrimary: "#F8FAFC",
  textMuted: "#94A3C4"
};
function pathRoundedRect(ctx, x, y, w, h, radius) {
  const [tl, tr, br, bl] = Array.isArray(radius) ? radius : [radius, radius, radius, radius];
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
function drawRoundedRect(ctx, x, y, w, h, radius, fill, stroke, lineWidth = 2) {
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
function withGlow(ctx, color, blur, drawFn) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  drawFn();
  ctx.restore();
}
function drawAdditiveGlow(ctx, x, y, radius, color, alpha = 0.5) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha;
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(0.45, color);
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
function createLinearGrad(ctx, x0, y0, x1, y1, stops) {
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(stops[i].offset, stops[i].color);
  }
  return grad;
}
function createRadialGrad(ctx, x0, y0, r0, x1, y1, r1, stops) {
  const grad = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(stops[i].offset, stops[i].color);
  }
  return grad;
}
function drawOutlinedText(ctx, text, x, y, opts) {
  ctx.save();
  ctx.font = opts.font;
  ctx.textAlign = opts.align ?? "center";
  ctx.textBaseline = opts.baseline ?? "middle";
  ctx.lineJoin = "round";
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
function drawSynthGrid(ctx, x, y, width, height, time, horizonRatio = 0.42, lineColor = "rgba(99, 102, 241, 0.26)", glowColor = "rgba(0, 229, 255, 0.32)") {
  ctx.save();
  const horizonY = y + height * horizonRatio;
  const floorHeight = y + height - horizonY;
  const vanishX = x + width * 0.5;
  const hGlow = ctx.createLinearGradient(0, horizonY - 40, 0, horizonY + 80);
  hGlow.addColorStop(0, "rgba(0, 229, 255, 0)");
  hGlow.addColorStop(0.5, glowColor);
  hGlow.addColorStop(1, "rgba(255, 46, 126, 0)");
  ctx.fillStyle = hGlow;
  ctx.fillRect(x, horizonY - 40, width, 120);
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 1.6;
  const cols = 18;
  for (let i = -cols; i <= cols; i++) {
    const spread = i / cols * width * 1.45;
    ctx.beginPath();
    ctx.moveTo(vanishX + spread * 0.16, horizonY);
    ctx.lineTo(vanishX + spread, y + height);
    ctx.stroke();
  }
  const rows = 12;
  const speed = 0.45;
  const offset = time * speed % 1;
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
  ctx.globalAlpha = 0.7;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, horizonY);
  ctx.lineTo(x + width, horizonY);
  ctx.stroke();
  ctx.restore();
}
function solveTwoBoneIK(rootX, rootY, targetX, targetY, len1, len2, bendDirection = 1) {
  const dx = targetX - rootX;
  const dy = targetY - rootY;
  const rawDist = Math.hypot(dx, dy);
  const minDist = Math.abs(len1 - len2) + 1e-3;
  const maxDist = len1 + len2 - 1e-3;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist));
  const baseAngle = rawDist > 1e-4 ? Math.atan2(dy, dx) : 0;
  const cosAngle1 = Math.max(
    -1,
    Math.min(1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist))
  );
  const angleOffset = Math.acos(cosAngle1);
  const shoulderAngle = baseAngle + bendDirection * angleOffset;
  const elbowX = rootX + Math.cos(shoulderAngle) * len1;
  const elbowY = rootY + Math.sin(shoulderAngle) * len1;
  const handX = rootX + Math.cos(baseAngle) * dist;
  const handY = rootY + Math.sin(baseAngle) * dist;
  const elbowAngle = Math.atan2(handY - elbowY, handX - elbowX);
  return {
    elbowX,
    elbowY,
    handX,
    handY,
    shoulderAngle,
    elbowAngle
  };
}
function drawIKArm(ctx, rootX, rootY, ik, style) {
  const thickness = style.thickness ?? 24;
  const outline = style.outlineColor ?? "#0B0D20";
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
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
  ctx.fillStyle = style.cuffColor;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(ik.elbowX, ik.elbowY, thickness * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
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
  ctx.beginPath();
  ctx.arc(6, -18, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(-15, -15, 7, 30);
  ctx.restore();
  ctx.restore();
}
function pointInRect(px, py, x, y, w, h) {
  return px >= x && px <= x + w && py >= y && py <= y + h;
}
export {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PALETTE,
  createLinearGrad,
  createRadialGrad,
  drawAdditiveGlow,
  drawIKArm,
  drawOutlinedText,
  drawRoundedRect,
  drawSynthGrid,
  pathRoundedRect,
  pointInRect,
  solveTwoBoneIK,
  withGlow
};
