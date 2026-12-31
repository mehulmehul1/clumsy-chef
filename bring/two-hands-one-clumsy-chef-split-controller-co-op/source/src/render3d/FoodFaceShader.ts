import * as THREE from 'three/webgpu';
import { TOON_PALETTE, type FoodFaceEmotion } from './Render3DTypes';

export interface FoodFaceTextureOptions {
  size?: number;
  inkColor?: string;
  blushColor?: string;
  mouthColor?: string;
  tongueColor?: string;
}

const textureCache = new Map<string, THREE.CanvasTexture>();

/**
 * Procedurally draws a cute hand-drawn kawaii anime face onto a 2D canvas,
 * directly matching the fried eggs and food faces in the reference art.
 */
export function generateFoodFaceCanvas(
  emotion: FoodFaceEmotion,
  options: FoodFaceTextureOptions = {}
): HTMLCanvasElement {
  const size = options.size ?? 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const eyeDistance = size * 0.22;
  const eyeY = cy - size * 0.04;
  const leftEyeX = cx - eyeDistance;
  const rightEyeX = cx + eyeDistance;

  const inkColor = options.inkColor ?? TOON_PALETTE.inkOutline;
  const blushColor = options.blushColor ?? '#FF738C';
  const mouthColor = options.mouthColor ?? '#6D1A25';
  const tongueColor = options.tongueColor ?? '#FF8CA1';

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Helper: Draw rosy blushing cheeks
  const drawBlush = (opacity: number = 0.55, widthScale = 1.0) => {
    ctx.save();
    ctx.fillStyle = blushColor;
    ctx.globalAlpha = opacity;
    const blushY = eyeY + size * 0.12;
    const rx = size * 0.08 * widthScale;
    const ry = size * 0.045;

    for (const bx of [leftEyeX - size * 0.05, rightEyeX + size * 0.05]) {
      ctx.beginPath();
      ctx.ellipse(bx, blushY, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Two cute white diagonal shine ticks
      ctx.save();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = size * 0.009;
      ctx.globalAlpha = 0.85;
      for (let i = -1; i <= 1; i += 2) {
        ctx.beginPath();
        ctx.moveTo(bx + i * size * 0.025 - size * 0.015, blushY - size * 0.02);
        ctx.lineTo(bx + i * size * 0.025 + size * 0.015, blushY + size * 0.02);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  };

  // Helper: Draw glossy anime eye with sparkling highlights
  const drawAnimeEye = (ex: number, ey: number, radius: number) => {
    ctx.save();
    // Dark ink pupil
    ctx.fillStyle = inkColor;
    ctx.beginPath();
    ctx.ellipse(ex, ey, radius * 0.88, radius, 0, 0, Math.PI * 2);
    ctx.fill();

    // Curved upper eyelid lash
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = radius * 0.32;
    ctx.beginPath();
    ctx.arc(ex, ey - radius * 0.3, radius * 0.95, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();

    // Big shiny catchlight (top-left)
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex - radius * 0.28, ey - radius * 0.3, radius * 0.38, 0, Math.PI * 2);
    ctx.fill();

    // Small sparkle catchlight (bottom-right)
    ctx.beginPath();
    ctx.arc(ex + radius * 0.32, ey + radius * 0.35, radius * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Helper: Draw happy closed arc squint eye
  const drawSquintEye = (ex: number, ey: number, radius: number) => {
    ctx.save();
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = radius * 0.38;
    ctx.beginPath();
    // Upward smiling curve
    ctx.arc(ex, ey + radius * 0.2, radius * 0.85, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    // Cute outer winged lash
    const isLeft = ex < cx;
    ctx.lineWidth = radius * 0.24;
    ctx.beginPath();
    const lashStart = isLeft ? ex - radius * 0.8 : ex + radius * 0.8;
    ctx.moveTo(lashStart, ey + radius * 0.15);
    ctx.lineTo(isLeft ? lashStart - radius * 0.35 : lashStart + radius * 0.35, ey - radius * 0.1);
    ctx.stroke();
    ctx.restore();
  };

  // Helper: Draw hypnotic spiral eye
  const drawSpiralEye = (ex: number, ey: number, maxRadius: number) => {
    ctx.save();
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = maxRadius * 0.18;
    ctx.beginPath();
    const turns = 3.2;
    const steps = 70;
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * turns * Math.PI * 2;
      const r = (i / steps) * maxRadius;
      const px = ex + Math.cos(angle) * r;
      const py = ey + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  };

  switch (emotion) {
    case 'happy': {
      // 1. Happy: Sparkling open anime eyes, blushing cheeks, joyful open bean smile
      const eyeR = size * 0.088;
      drawAnimeEye(leftEyeX, eyeY, eyeR);
      drawAnimeEye(rightEyeX, eyeY, eyeR);
      drawBlush(0.65);

      // Open smiling mouth with pink tongue
      const my = cy + size * 0.14;
      const mw = size * 0.14;
      const mh = size * 0.11;

      ctx.save();
      // Mouth interior outline & fill
      ctx.fillStyle = mouthColor;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = size * 0.024;
      ctx.beginPath();
      ctx.moveTo(cx - mw, my);
      ctx.bezierCurveTo(cx - mw * 0.8, my + mh * 1.3, cx + mw * 0.8, my + mh * 1.3, cx + mw, my);
      ctx.bezierCurveTo(cx + mw * 0.4, my - mh * 0.15, cx - mw * 0.4, my - mh * 0.15, cx - mw, my);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tongue inside
      ctx.save();
      ctx.clip();
      ctx.fillStyle = tongueColor;
      ctx.beginPath();
      ctx.arc(cx, my + mh * 0.9, mw * 0.65, Math.PI, 0);
      ctx.fill();
      ctx.restore();
      ctx.restore();
      break;
    }

    case 'squint': {
      // 2. Squint: Cheerful closed curves ^_^, cute cat mouth :3
      const eyeR = size * 0.092;
      drawSquintEye(leftEyeX, eyeY, eyeR);
      drawSquintEye(rightEyeX, eyeY, eyeR);
      drawBlush(0.75, 1.15);

      // Cute :3 cat mouth
      const my = cy + size * 0.13;
      const arcR = size * 0.055;
      ctx.save();
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = size * 0.026;

      ctx.beginPath();
      // Left arc
      ctx.arc(cx - arcR, my, arcR, 0, Math.PI * 0.95);
      // Right arc
      ctx.arc(cx + arcR, my, arcR, Math.PI * 0.05, Math.PI);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'curious': {
      // 3. Curious: One wide open sparkle eye, one inquisitive arched brow, cute tilted 'o'
      const eyeR = size * 0.088;
      drawAnimeEye(leftEyeX, eyeY, eyeR * 1.05);

      // Right eye slightly smaller / raised
      drawAnimeEye(rightEyeX, eyeY - size * 0.02, eyeR * 0.85);

      // Raised questioning brow on right
      ctx.save();
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = size * 0.022;
      ctx.beginPath();
      ctx.arc(rightEyeX, eyeY - size * 0.12, eyeR * 0.9, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.restore();

      drawBlush(0.48);

      // Off-center tilted small cute 'o' mouth
      const my = cy + size * 0.14;
      ctx.save();
      ctx.fillStyle = mouthColor;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = size * 0.02;
      ctx.beginPath();
      ctx.ellipse(cx + size * 0.02, my, size * 0.045, size * 0.06, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'panic': {
      // 4. Panic (airborne/falling): Wide shock eyes, screaming oval mouth, sweat drop
      const eyeR = size * 0.075;
      // Wide white sclera with small shaky pupils
      for (const ex of [leftEyeX, rightEyeX]) {
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = inkColor;
        ctx.lineWidth = size * 0.022;
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, eyeR, eyeR * 1.15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Shaky dark pupil dot
        ctx.fillStyle = inkColor;
        ctx.beginPath();
        ctx.arc(ex + (ex < cx ? -size * 0.012 : size * 0.012), eyeY + size * 0.01, eyeR * 0.38, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Large anime panic sweat drop
      const sx = rightEyeX + size * 0.12;
      const sy = eyeY - size * 0.12;
      ctx.save();
      ctx.fillStyle = '#4FC3F7';
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = size * 0.018;
      ctx.beginPath();
      ctx.moveTo(sx, sy - size * 0.05);
      ctx.bezierCurveTo(sx + size * 0.05, sy, sx + size * 0.04, sy + size * 0.06, sx, sy + size * 0.06);
      ctx.bezierCurveTo(sx - size * 0.04, sy + size * 0.06, sx - size * 0.05, sy, sx, sy - size * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // White shine on sweat drop
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(sx - size * 0.015, sy + size * 0.025, size * 0.012, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Screaming tall O-mouth
      const my = cy + size * 0.16;
      ctx.save();
      ctx.fillStyle = mouthColor;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = size * 0.024;
      ctx.beginPath();
      ctx.ellipse(cx, my, size * 0.08, size * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Quivering tongue inside screaming mouth
      ctx.save();
      ctx.clip();
      ctx.fillStyle = tongueColor;
      ctx.beginPath();
      ctx.arc(cx, my + size * 0.09, size * 0.065, Math.PI, 0);
      ctx.fill();
      ctx.restore();
      ctx.restore();
      break;
    }

    case 'dizzy': {
      // 5. Dizzy (burnt / dropped / hit): Hypnotic spiral eyes @ @, wavy zigzag mouth
      const spiralR = size * 0.085;
      drawSpiralEye(leftEyeX, eyeY, spiralR);
      drawSpiralEye(rightEyeX, eyeY, spiralR);
      drawBlush(0.35);

      // Wavy squiggly mouth 〰
      const my = cy + size * 0.15;
      const mw = size * 0.14;
      ctx.save();
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = size * 0.026;
      ctx.beginPath();
      ctx.moveTo(cx - mw, my);
      ctx.bezierCurveTo(cx - mw * 0.5, my - size * 0.03, cx - mw * 0.2, my + size * 0.03, cx, my);
      ctx.bezierCurveTo(cx + mw * 0.2, my - size * 0.03, cx + mw * 0.5, my + size * 0.03, cx + mw, my);
      ctx.stroke();

      // Dizzy orbit star
      const starX = cx + size * 0.19;
      const starY = eyeY - size * 0.15;
      ctx.fillStyle = '#FFD54F';
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = size * 0.012;
      ctx.beginPath();
      for (let s = 0; s < 8; s++) {
        const rad = (s / 8) * Math.PI * 2;
        const r = s % 2 === 0 ? size * 0.035 : size * 0.016;
        const px = starX + Math.cos(rad) * r;
        const py = starY + Math.sin(rad) * r;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'sleepy': {
      // 6. Sleepy: Peaceful closed line eyes with delicate downward lashes, gentle curve mouth
      const eyeR = size * 0.08;
      ctx.save();
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = size * 0.028;

      for (const ex of [leftEyeX, rightEyeX]) {
        ctx.beginPath();
        // Slightly downward relaxing arc
        ctx.arc(ex, eyeY - size * 0.02, eyeR * 0.75, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();

        // 2 tiny drooping lashes
        for (const dx of [-size * 0.03, size * 0.03]) {
          ctx.lineWidth = size * 0.018;
          ctx.beginPath();
          ctx.moveTo(ex + dx, eyeY + size * 0.01);
          ctx.lineTo(ex + dx * 1.3, eyeY + size * 0.04);
          ctx.stroke();
        }
      }
      ctx.restore();

      drawBlush(0.42);

      // Peaceful small smile
      const my = cy + size * 0.13;
      ctx.save();
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = size * 0.022;
      ctx.beginPath();
      ctx.arc(cx, my, size * 0.04, Math.PI * 0.1, Math.PI * 0.9);
      ctx.stroke();

      // Translucent pale blue snot/sleep bubble
      const bx = rightEyeX + size * 0.08;
      const by = my - size * 0.01;
      const bubbleR = size * 0.055;
      ctx.fillStyle = '#B2EBF2';
      ctx.globalAlpha = 0.65;
      ctx.strokeStyle = '#80DEEA';
      ctx.lineWidth = size * 0.012;
      ctx.beginPath();
      ctx.arc(bx, by, bubbleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bubble glint
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(bx - bubbleR * 0.35, by - bubbleR * 0.35, bubbleR * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
  }

  return canvas;
}

/**
 * Returns a cached THREE.CanvasTexture for a specific food emotion.
 */
export function getFoodFaceTexture(
  emotion: FoodFaceEmotion,
  options?: FoodFaceTextureOptions
): THREE.CanvasTexture {
  const key = `${emotion}_${options?.size ?? 512}`;
  const existing = textureCache.get(key);
  if (existing) {
    return existing;
  }

  const canvas = generateFoodFaceCanvas(emotion, options);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.userData.isSharedCache = true;
  texture.needsUpdate = true;

  textureCache.set(key, texture);
  return texture;
}

/**
 * Clear cached face textures.
 */
export function clearFoodFaceCache(): void {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
}

/**
 * Creates a transparent decal material displaying the requested kawaii food face.
 */
export function createFoodFaceMaterial(
  emotion: FoodFaceEmotion = 'happy',
  options?: { opacity?: number; depthWrite?: boolean }
): THREE.MeshBasicNodeMaterial {
  const tex = getFoodFaceTexture(emotion);
  return new THREE.MeshBasicNodeMaterial({
    map: tex,
    transparent: true,
    opacity: options?.opacity ?? 1.0,
    depthWrite: options?.depthWrite ?? false,
    alphaTest: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide
  });
}

/**
 * Creates a planar decal mesh oriented either horizontally ('top', facing +Y upward)
 * or upright forward ('front', facing +Z toward camera).
 */
export function createFoodFaceDecal(
  emotion: FoodFaceEmotion = 'happy',
  size: number = 0.45,
  orientation: 'top' | 'front' = 'top'
): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(size, size);
  if (orientation === 'top') {
    // Rotate plane so normal points +Y (upward on horizontal surfaces like patties)
    geometry.rotateX(-Math.PI / 2);
  }
  const material = createFoodFaceMaterial(emotion);
  const decal = new THREE.Mesh(geometry, material);
  decal.name = 'food_face';
  decal.castShadow = false;
  decal.receiveShadow = false;
  return decal;
}

export interface ApplyFaceOptions {
  yOffset?: number;
  size?: number;
  rotationY?: number;
}

/**
 * Attaches a cute kawaii face decal to the top cap of any food item mesh
 * (buns, patties, fried eggs, cups).
 */
export function applyFoodFaceToMesh(
  mesh: THREE.Mesh,
  emotion: FoodFaceEmotion = 'happy',
  options: ApplyFaceOptions = {}
): THREE.Mesh {
  // Remove existing face if present
  const existing = mesh.getObjectByName('food_face');
  if (existing) {
    mesh.remove(existing);
    if ((existing as THREE.Mesh).isMesh) {
      const m = existing as THREE.Mesh;
      m.geometry?.dispose();
      if (!Array.isArray(m.material)) m.material?.dispose();
    }
  }

  // Compute top elevation of target mesh
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox;
  const topY = box ? box.max.y : 0.1;
  const defaultSize = box ? Math.min(box.max.x - box.min.x, box.max.z - box.min.z) * 0.75 : 0.4;
  const size = options.size ?? Math.max(0.18, defaultSize);

  const decal = createFoodFaceDecal(emotion, size);
  decal.position.set(0, topY + (options.yOffset ?? 0.006), 0);
  if (options.rotationY) {
    decal.rotation.y = options.rotationY;
  }

  mesh.add(decal);
  return decal;
}

/**
 * Dynamically switches the emotion of a food face attached to a mesh.
 */
export function updateFoodFace(mesh: THREE.Mesh, emotion: FoodFaceEmotion): boolean {
  const decal = mesh.getObjectByName('food_face') as THREE.Mesh | undefined;
  if (!decal) return false;

  const tex = getFoodFaceTexture(emotion);
  const mat = decal.material as THREE.MeshBasicNodeMaterial;
  if (mat.map !== tex) {
    mat.map = tex;
    mat.needsUpdate = true;
  }
  return true;
}
