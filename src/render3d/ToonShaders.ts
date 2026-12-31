import * as THREE from 'three/webgpu';
import {
  Fn,
  abs,
  cameraPosition,
  clamp,
  color,
  dot,
  float,
  floor,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalLocal,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  step,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { TOON_PALETTE } from './Render3DTypes';

// ============================================================================
// SHARED GLOBAL GHIBLI MOOD UNIFORMS (Updated once/frame by LightingController)
// ============================================================================
export const uKeyLightDir = uniform(new THREE.Vector3(-0.55, 0.78, -0.28).normalize());
export const uShadowTint = uniform(new THREE.Color(TOON_PALETTE.shadowPlum));
export const uSunTint = uniform(new THREE.Color(TOON_PALETTE.sunSlash));
export const uGrillLightPos = uniform(new THREE.Vector3(-2.03, 0.35, -2.08));
export const uPassLightPos = uniform(new THREE.Vector3(1.66, 1.15, -2.15));
export const uFryerLightPos = uniform(new THREE.Vector3(-5.68, 0.38, -2.40));
export const uGrillGlow = uniform(0.0);
export const uFirePulse = uniform(0.0);
export const uFeverAmount = uniform(0.0);
export const uZenAmount = uniform(0.0);

export type MaterialPreset = 'default' | 'wood' | 'cast-iron' | 'metal' | 'porcelain' | 'fur';

export interface GhibliToonOptions {
  baseColor: THREE.ColorRepresentation;
  shadowColor?: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  glossy?: number;
  rimStrength?: number;
  inkSpeckle?: number;
  materialPreset?: MaterialPreset;
  transparent?: boolean;
  opacity?: number;
  wireframe?: boolean;
  side?: THREE.Side;
  depthWrite?: boolean;
}

export interface ToonMaterialOptions {
  shadowColor?: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  wireframe?: boolean;
  side?: THREE.Side;
  depthWrite?: boolean;
  steps?: 3 | 4;
  glossy?: number;
  rimStrength?: number;
  inkSpeckle?: number;
  materialPreset?: MaterialPreset;
}

/**
 * 1. Core Ghibli / Grease-Pencil Stepped Cel Material (`MeshToonNodeMaterial`).
 * Compiles cleanly to both WebGPU (WGSL) and WebGL2 (GLSL).
 */
export function createGhibliToonMaterial(opts: GhibliToonOptions) {
  const mat = new THREE.MeshToonNodeMaterial({
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1.0,
    wireframe: opts.wireframe ?? false,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: opts.depthWrite ?? true,
  });

  const uBase = uniform(new THREE.Color(opts.baseColor));
  const uShadow = uniform(new THREE.Color(opts.shadowColor ?? TOON_PALETTE.shadowPlum));
  const uHaloColor = uniform(new THREE.Color(TOON_PALETTE.p1Cyan));
  const uHaloAlpha = uniform(0.0);
  const uEmissive = uniform(new THREE.Color(opts.emissive ?? '#000000'));
  const uEmissiveIntensity = uniform(opts.emissive ? (opts.emissiveIntensity ?? 1.0) : 0.0);

  const inkSpeckle = opts.inkSpeckle ?? 0.0;
  const glossyVal = opts.glossy ?? 0.32;
  const rimStr = opts.rimStrength ?? 0.32;
  const preset: MaterialPreset = opts.materialPreset ?? 'default';

  mat.colorNode = Fn(() => {
    const N = normalize(normalWorld);
    const viewVec = cameraPosition.sub(positionWorld);
    const V = viewVec.div(max(viewVec.length(), float(0.001)));
    const L = normalize(uKeyLightDir);
    const halfVec = L.add(V);
    const H = halfVec.div(max(halfVec.length(), float(0.001)));

    // 1. Clean diagonal golden sunlight shaft aligned with key sunLight (-7.5, 11.5, 6.5 -> +X, -Z)
    const beamPerp = positionWorld.x.mul(0.65).add(positionWorld.z.mul(0.75));
    const sunSlash = smoothstep(float(-2.05), float(-1.60), beamPerp).mul(smoothstep(float(2.45), float(2.00), beamPerp));

    // 2. Clean cel terminator (velvet fur uses softer wrapped diffuse)
    const ndotl = dot(N, L);
    const shadowBand =
      preset === 'fur'
        ? smoothstep(float(-0.24), float(0.08), ndotl)
        : smoothstep(float(-0.08), float(-0.02), ndotl);
    const litSlash = smoothstep(float(0.36), float(0.48), ndotl);
    const effectiveLit = litSlash.mul(sunSlash);

    // 3. Base color with distinct physical material variation (Rule 1: bold wood planks, pitted iron, plush fur)
    const baseCol = uBase.rgb.toVar();
    if (preset === 'wood') {
      const grain = mx_noise_float(vec3(positionWorld.x.mul(1.8), positionWorld.y.mul(8.0), positionWorld.z.mul(18.0)));
      baseCol.assign(baseCol.mul(float(0.86).add(grain.mul(0.26))));
    } else if (preset === 'cast-iron') {
      const pit = mx_noise_float(positionWorld.mul(18.0));
      baseCol.assign(baseCol.mul(float(0.82).add(pit.mul(0.28))));
    } else if (preset === 'fur') {
      const tuft = mx_noise_float(positionWorld.mul(12.0));
      baseCol.assign(baseCol.mul(float(0.92).add(tuft.mul(0.14))));
    }

    const shadowBlend = mix(vec3(0.36, 0.34, 0.62), uShadowTint.rgb, float(0.32));
    const shadedShadow = baseCol.mul(shadowBlend);
    const ambientLit = mix(baseCol.mul(vec3(0.50, 0.46, 0.72)), baseCol.mul(vec3(1.22, 1.14, 0.96)), sunSlash);
    const sunlit = mix(baseCol, baseCol.mul(uSunTint.rgb).mul(1.36), float(0.92));

    const col = mix(shadedShadow, ambientLit, shadowBand).toVar();
    col.assign(mix(col, sunlit, effectiveLit));

    // Warm/Cool Stage Depth Contrast (Rule 3.3: cool evening vignette outside hero workstation)
    const stageDistX = abs(positionWorld.x).div(float(8.6));
    const stageDistZ = abs(positionWorld.z).div(float(3.6));
    const perimDist = max(stageDistX, stageDistZ);
    const perimeterCool = smoothstep(float(0.82), float(1.22), perimDist);
    col.assign(mix(col, col.mul(vec3(0.56, 0.62, 0.88)), perimeterCool.mul(0.68)));

    // Crisp per-material specular & anisotropic glint response
    if (preset === 'wood') {
      // Matte butcher-block: broad soft oil-rubbed sheen, NO hard plastic pill
      const softSheen = pow(max(dot(N, H), float(0.001)), float(10.0)).mul(float(0.10));
      col.assign(col.add(vec3(0.98, 0.88, 0.72).mul(softSheen)));
    } else if (preset === 'cast-iron') {
      // Dark seasoned iron: crisp bevel glint only, zero chalky dot
      const ironSheen = smoothstep(float(0.76), float(0.92), pow(max(dot(N, H), float(0.001)), float(18.0))).mul(float(0.22));
      col.assign(col.add(vec3(0.75, 0.82, 0.95).mul(ironSheen)));
    } else if (preset === 'metal') {
      // Brushed stainless / brass: stretched anisotropic highlight band + sky tint
      const anisoDot = clamp(dot(N, H).sub(abs(N.x).mul(0.18)), float(0.0), float(1.0));
      const band = smoothstep(float(0.78), float(0.94), pow(max(anisoDot, float(0.001)), float(26.0))).mul(max(float(glossyVal), float(0.65)));
      col.assign(mix(col, vec3(1.0, 0.99, 0.95), band.mul(0.88)));
    } else if (preset === 'fur') {
      // Soft velvet Chef Rat fur: zero plastic dot, gentle plush scatter
      const furSheen = pow(max(dot(N, H), float(0.001)), float(7.0)).mul(float(0.07));
      col.assign(col.add(vec3(0.95, 0.94, 1.0).mul(furSheen)));
    } else {
      // Porcelain / Glazed Food / Default toon specular pill
      const exp = preset === 'porcelain' ? float(58.0) : float(42.0);
      const specBoost = preset === 'porcelain' ? max(float(glossyVal), float(0.62)) : float(glossyVal);
      const specPill = step(float(0.95), pow(max(dot(N, H), float(0.001)), exp)).mul(specBoost);
      col.assign(mix(col, vec3(1.0, 0.99, 0.94), specPill.mul(0.96)));
    }

    // Subtle warm/golden rim Fresnel (boosted softly on velvet fur and Fever)
    const fresnelPow = preset === 'fur' ? float(2.2) : float(3.0);
    const fresnel = pow(max(float(0.001), float(1.0).sub(max(dot(N, V), float(0.0)))), fresnelPow);
    const rimMul = preset === 'fur' ? max(float(rimStr), float(0.45)) : float(rimStr);
    const rimMask = smoothstep(float(0.38), float(0.54), fresnel).mul(rimMul);
    const rimCol = mix(uSunTint.rgb, color('#FFD54F').rgb, uFeverAmount);
    col.assign(col.add(rimCol.mul(rimMask).mul(float(0.52).add(uFeverAmount.mul(0.8)))));

    // Analytic Multi-Focal Warm Pools: Grill + Fryer + Pass Heat-Lamp (zero extra ShadowLights!)
    const toGrill = uGrillLightPos.sub(positionWorld);
    const grillDist = max(toGrill.length(), float(0.001));
    const grillAtten = float(1.0).div(grillDist.mul(grillDist).mul(0.20).add(1.0));
    const grillFacing = max(dot(N, toGrill.div(grillDist)), float(0.0));
    const fireHeat = uGrillGlow.mul(0.52).add(uFirePulse.mul(1.15));
    const bounceCol = mix(color('#FF8A2B').rgb, color('#FF2A14').rgb, clamp(uFirePulse, float(0.0), float(1.0)));
    col.assign(col.add(bounceCol.mul(grillAtten).mul(grillFacing).mul(fireHeat).mul(0.72)));

    const toFryer = uFryerLightPos.sub(positionWorld);
    const fryerDist = max(toFryer.length(), float(0.001));
    const fryerAtten = float(1.0).div(fryerDist.mul(fryerDist).mul(0.38).add(1.0));
    col.assign(col.add(color('#FBBF24').rgb.mul(fryerAtten).mul(0.34)));

    const toPass = uPassLightPos.sub(positionWorld);
    const passDist = max(toPass.length(), float(0.001));
    const passAtten = float(1.0).div(passDist.mul(passDist).mul(0.26).add(1.0));
    col.assign(col.add(color('#FFD27A').rgb.mul(passAtten).mul(0.38)));

    void inkSpeckle;

    // Zen tranquil glaze
    col.assign(mix(col, col.mul(color('#DDFCE8').rgb), uZenAmount.mul(0.26)));

    return col;
  })();

  mat.emissiveNode = Fn(() => {
    const N = normalize(normalWorld);
    const viewVec = cameraPosition.sub(positionWorld);
    const V = viewVec.div(max(viewVec.length(), float(0.001)));
    const rim = smoothstep(float(0.25), float(0.65), float(1.0).sub(max(dot(N, V), float(0.0))));
    const pulse = sin(time.mul(9.0)).mul(0.2).add(0.8);
    // Warm-violet bounce fill + crisp diagonal golden sunbeam glow
    const beamPerp = positionWorld.x.mul(0.65).add(positionWorld.z.mul(0.75));
    const sunEmMask = smoothstep(float(-2.05), float(-1.60), beamPerp).mul(smoothstep(float(2.45), float(2.00), beamPerp));
    const sunEm = uBase.rgb.mul(vec3(0.15, 0.12, 0.05)).mul(sunEmMask);
    const shadowFill = uBase.rgb.mul(vec3(0.07, 0.05, 0.10));
    return shadowFill
      .add(sunEm)
      .add(uHaloColor.rgb.mul(rim).mul(uHaloAlpha).mul(pulse).mul(1.35))
      .add(uEmissive.rgb.mul(uEmissiveIntensity));
  })();

  mat.userData.ghibliUniforms = { uBase, uHaloColor, uHaloAlpha };
  mat.userData.uEmissive = uEmissive;
  mat.userData.uEmissiveIntensity = uEmissiveIntensity;
  return { material: mat, uniforms: { uBase, uHaloColor, uHaloAlpha, uEmissive, uEmissiveIntensity } };
}

/**
 * Convenience drop-in factory returning MeshToonNodeMaterial with full Ghibli cel shading.
 */
export function createToonMaterial(
  baseColor: THREE.ColorRepresentation,
  options: ToonMaterialOptions = {}
): THREE.MeshToonNodeMaterial {
  const { material, uniforms } = createGhibliToonMaterial({
    baseColor,
    shadowColor: options.shadowColor,
    emissive: options.emissive,
    emissiveIntensity: options.emissiveIntensity,
    glossy: options.glossy ?? 0.3,
    rimStrength: options.rimStrength,
    inkSpeckle: options.inkSpeckle ?? 0,
    materialPreset: options.materialPreset,
    transparent: options.transparent,
    opacity: options.opacity,
    wireframe: options.wireframe,
    side: options.side,
    depthWrite: options.depthWrite,
  });

  material.userData.uBase = uniforms.uBase;
  material.userData.uEmissive = uniforms.uEmissive;
  material.userData.uEmissiveIntensity = uniforms.uEmissiveIntensity;
  if (options.emissive) {
    material.userData.emissiveIntensity = options.emissiveIntensity ?? 1.0;
  }

  return material;
}

/**
 * Glossy anime eye glint, badge, star & specular spark material (`MeshBasicNodeMaterial`).
 */
export function createHighlightMaterial(
  col: THREE.ColorRepresentation = '#FFFFFF',
  opacity = 0.95
): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    color: new THREE.Color(col),
    transparent: opacity < 1.0,
    opacity,
    depthWrite: true,
  });
  return mat;
}

/**
 * Variable-width hand-inked Blender Grease-Pencil style BackSide outline material.
 * Foreground entities pass `boil = true` for 8 FPS living Spider-Verse / Ghibli line boil.
 */
export function createInkOutlineMaterial(
  thickness = 0.022,
  col: THREE.ColorRepresentation = TOON_PALETTE.inkOutline,
  opacity = 1.0,
  boil = false
): THREE.MeshBasicNodeMaterial {
  const uThick = uniform(thickness);
  const uCol = uniform(new THREE.Color(col));

  const mat = new THREE.MeshBasicNodeMaterial({
    side: THREE.BackSide,
    transparent: opacity < 1.0,
    opacity,
    depthWrite: opacity >= 1.0,
  });

  mat.positionNode = Fn(() => {
    if (boil) {
      const steppedTime = floor(time.mul(8.0));
      const boilNoise = mx_noise_float(positionWorld.mul(6.5).add(steppedTime.mul(1.73)))
        .mul(0.32)
        .add(0.84);
      return positionLocal.add(normalLocal.mul(uThick).mul(boilNoise));
    }
    const jitter = mx_noise_float(positionLocal.mul(8.0)).mul(0.28).add(0.86);
    return positionLocal.add(normalLocal.mul(uThick).mul(jitter));
  })();

  mat.colorNode = uCol;
  return mat;
}

/** Backward-compatible alias */
export function createOutlineMaterial(
  col: THREE.ColorRepresentation = TOON_PALETTE.inkOutline,
  opacity = 1.0
): THREE.MeshBasicNodeMaterial {
  return createInkOutlineMaterial(0.018, col, opacity, false);
}

/**
 * 2. Inverted-Hull Grease-Pencil Outline Mesh clone attached to hero foreground geometry.
 */
export function createOutlineMesh(
  mesh: THREE.Mesh,
  thickness = 0.022,
  col: THREE.ColorRepresentation = TOON_PALETTE.inkOutline,
  boil = false
): THREE.Mesh {
  const outlineMaterial = createInkOutlineMaterial(thickness, col, 1.0, boil);
  const outlineMesh = new THREE.Mesh(mesh.geometry, outlineMaterial);
  outlineMesh.name = `${mesh.name || 'mesh'}_outline`;
  outlineMesh.renderOrder = mesh.renderOrder - 1;
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  return outlineMesh;
}

export function attachOutline(
  mesh: THREE.Mesh,
  thickness = 0.022,
  col: THREE.ColorRepresentation = TOON_PALETTE.inkOutline,
  boil = true
): THREE.Mesh {
  const outline = createOutlineMesh(mesh, thickness, col, boil);
  mesh.add(outline);
  return outline;
}

// ============================================================================
// 6 BESPOKE TSL SHADERS (Blueprint §2)
// ============================================================================

/**
 * Bespoke TSL Shader #1: Beef Patty Cook / Char / Ember Cracks
 */
export function createPattyShader(
  cookProgress = 0.0,
  burnProgress = 0.0
): THREE.MeshToonNodeMaterial {
  const uCook = uniform(THREE.MathUtils.clamp(cookProgress, 0, 1));
  const uBurn = uniform(THREE.MathUtils.clamp(burnProgress, 0, 1));

  const mat = new THREE.MeshToonNodeMaterial();
  mat.userData.uCook = uCook;
  mat.userData.uBurn = uBurn;

  mat.colorNode = Fn(() => {
    const N = normalize(normalWorld);
    const L = normalize(uKeyLightDir);

    // Raw pink meat marbling via 3D noise
    const marbleNoise = mx_noise_float(positionLocal.mul(14.0));
    const marble = smoothstep(float(0.15), float(0.55), marbleNoise);
    const rawBase = mix(color(TOON_PALETTE.pattyRaw), color('#FFB5B5'), marble.mul(0.35));

    // Cooked mahogany (keep unmistakably raw pink until nearly done so half-cooked patties never look ready!)
    const cookedBase = mix(rawBase, color(TOON_PALETTE.pattyCooked), smoothstep(float(0.35), float(0.99), uCook));

    // Diagonal grill char lines on top & bottom surfaces
    const topMask = smoothstep(float(0.35), float(0.75), abs(normalLocal.y));
    const diag1 = sin(positionLocal.x.add(positionLocal.z).mul(32.0));
    const diag2 = sin(positionLocal.x.sub(positionLocal.z).mul(32.0));
    const grillLines = max(smoothstep(float(0.55), float(0.82), diag1), smoothstep(float(0.70), float(0.90), diag2));
    const charIntensity = grillLines.mul(smoothstep(float(0.65), float(0.99), uCook)).mul(topMask);
    let meat = mix(cookedBase, color(TOON_PALETTE.pattyChar), charIntensity.mul(0.88));

    // Burnt charcoal transition
    meat = mix(meat, color(TOON_PALETTE.pattyBurnt), smoothstep(float(0.0), float(0.85), uBurn));

    // Color-theory cel shading with warm burgundy-plum shadow tint (never muddy black!)
    const ndotl = dot(N, L);
    const cel = smoothstep(float(-0.08), float(0.02), ndotl);
    const litSlash = smoothstep(float(0.52), float(0.56), ndotl);
    let lit = mix(meat.mul(color('#9C5868')), meat, cel);
    lit = mix(lit, meat.mul(uSunTint).mul(1.15), litSlash);

    return lit;
  })();

  // Pulsing Voronoi-like noise ember cracks when burning + warm juicy bounce fill
  mat.emissiveNode = Fn(() => {
    const crackNoise = abs(mx_noise_float(positionLocal.mul(22.0).add(vec3(0.5, 0.0, 1.2))));
    const cracks = float(1.0).sub(smoothstep(float(0.02), float(0.18), crackNoise)).mul(uBurn);
    const pulse = sin(time.mul(10.0).add(positionLocal.x.mul(12.0))).mul(0.35).add(0.65);
    const emberCol = mix(color(TOON_PALETTE.grillGlow), color('#FFAA15'), pulse);
    const warmBounce = mix(color(TOON_PALETTE.pattyRaw), color(TOON_PALETTE.pattyCooked), uCook).rgb.mul(vec3(0.20, 0.14, 0.16));
    return warmBounce.add(emberCol.mul(cracks).mul(pulse).mul(2.1));
  })();

  return mat;
}

export function updatePattyShader(
  material: THREE.Material,
  cookProgress: number,
  burnProgress: number,
  _timeVal = 0.0
): void {
  const uCook = material.userData?.uCook as { value: number } | undefined;
  const uBurn = material.userData?.uBurn as { value: number } | undefined;
  if (uCook) uCook.value = THREE.MathUtils.clamp(cookProgress, 0, 1);
  if (uBurn) uBurn.value = THREE.MathUtils.clamp(burnProgress, 0, 1);
}

/**
 * Bespoke TSL Shader #2: Melting Cheddar Cheese Vertex Droop + Specular Pill Boost
 */
export function createCheeseShader(meltProgress = 0.0): THREE.MeshToonNodeMaterial {
  const uMelt = uniform(THREE.MathUtils.clamp(meltProgress, 0, 1));
  const mat = new THREE.MeshToonNodeMaterial();
  mat.userData.uMelt = uMelt;

  // Vertex displacement: droop corners down along -Y and spread outward slightly
  mat.positionNode = Fn(() => {
    const r = positionLocal.xz.length();
    const droop = smoothstep(float(0.20), float(0.46), r).mul(uMelt);
    const pos = positionLocal.toVar();
    pos.y.subAssign(droop.mul(0.13));
    pos.x.addAssign(positionLocal.x.mul(droop).mul(0.16));
    pos.z.addAssign(positionLocal.z.mul(droop).mul(0.16));
    return pos;
  })();

  mat.colorNode = Fn(() => {
    const N = normalize(normalWorld);
    const viewVec = cameraPosition.sub(positionWorld);
    const V = viewVec.div(max(viewVec.length(), float(0.001)));
    const L = normalize(uKeyLightDir);
    const halfVec = L.add(V);
    const H = halfVec.div(max(halfVec.length(), float(0.001)));

    const r = positionLocal.xz.length();
    const meltZone = smoothstep(float(0.2), float(0.5), r).mul(uMelt);
    const albedo = mix(color(TOON_PALETTE.cheeseSlice), color(TOON_PALETTE.cheeseMelt), meltZone);

    const ndotl = dot(N, L);
    const step1 = smoothstep(float(-0.1), float(-0.04), ndotl);
    const step2 = smoothstep(float(0.50), float(0.55), ndotl);
    let col = mix(albedo.mul(color('#DE8626')), albedo, step1);
    col = mix(col, albedo.mul(uSunTint).mul(1.14), step2);

    // Boost crisp specular pill when melted!
    const glossy = float(0.3).add(uMelt.mul(0.68));
    const pill = step(float(0.955), pow(max(dot(N, H), float(0.001)), float(32.0))).mul(glossy);
    return mix(col, vec3(1.0, 0.99, 0.90), pill);
  })();

  mat.emissiveNode = color(TOON_PALETTE.cheeseSlice).rgb.mul(vec3(0.18, 0.13, 0.08));

  return mat;
}

export function updateCheeseShader(
  material: THREE.Material,
  meltProgress: number,
  _timeVal = 0.0
): void {
  const uMelt = material.userData?.uMelt as { value: number } | undefined;
  if (uMelt) uMelt.value = THREE.MathUtils.clamp(meltProgress, 0, 1);
}

/**
 * Bespoke TSL Shader #3A: Depth-Encoded Bubbling Deep Fryer Oil Plane (Rule 3.2)
 * Encodes shallow-to-deep absorption (`depthFactor`), wall rim meniscus foam, and basket occlusion.
 */
export function createBubblingOilShader(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
  });

  mat.positionNode = Fn(() => {
    const pos = positionLocal.toVar();
    const wave = sin(time.mul(6.0).add(uv().x.mul(12.0))).mul(sin(time.mul(4.5).add(uv().y.mul(10.0))));
    pos.y.addAssign(wave.mul(0.016));
    return pos;
  })();

  mat.colorNode = Fn(() => {
    const uvCoord = uv();
    // 1. True Vat Depth Profile: shallow bright gold at stainless edges -> deep caramelized amber at core
    const edgeDistX = clamp(uvCoord.x, float(0.0), float(1.0)).sub(0.5).abs().mul(2.0);
    const edgeDistY = clamp(uvCoord.y, float(0.0), float(1.0)).sub(0.5).abs().mul(2.0);
    const wallProx = smoothstep(float(0.62), float(0.98), max(edgeDistX, edgeDistY));
    const depthFactor = float(1.0).sub(wallProx);

    const shallowGold = color('#FBBF24').rgb;
    const deepAmber = color('#92400E').rgb;
    const midHoney = color('#D97706').rgb;
    let col = mix(shallowGold, midHoney, smoothstep(float(0.0), float(0.45), depthFactor));
    col = mix(col, deepAmber, smoothstep(float(0.45), float(1.0), depthFactor));

    // 2. Submerged Heater Coil Warmth Glow streaks through semi-translucent shallow/mid oil
    const coilBand = smoothstep(float(0.75), float(0.96), sin(uvCoord.y.mul(18.0)).abs());
    col = mix(col, color('#FF8A1F').rgb, coilBand.mul(float(0.28)).mul(float(1.0).sub(wallProx.mul(0.6))));

    // 3. Basket & Wall Contact Occlusion (Rule 3.2 `aBridgeShade` analog under immersed wire basket)
    const inBasketX = step(edgeDistX, float(0.68));
    const inBasketY = step(edgeDistY, float(0.64));
    const basketOcc = inBasketX.mul(inBasketY);
    col = mix(col, col.mul(vec3(0.68, 0.58, 0.44)), basketOcc.mul(0.55));

    // 4. Rolling Boil Foam Cells & Crisp Meniscus Ring along vat walls / basket rim
    const n1 = mx_noise_float(vec3(uvCoord.mul(9.5), time.mul(2.4)));
    const n2 = mx_noise_float(vec3(uvCoord.mul(16.0).add(vec2(3.1, 1.7)), time.mul(-3.2)));
    const boilPatch = smoothstep(float(0.14), float(0.28), n1);
    const crispFoamRing = step(float(0.22), n2).mul(step(n2, float(0.36)));
    const shimmer = step(float(0.30), n1.add(n2.mul(0.5)));
    const meniscus = smoothstep(float(0.86), float(0.96), max(edgeDistX, edgeDistY));
    col = mix(col, color('#FBBF24'), boilPatch.mul(0.72));
    col = mix(col, color('#FEF08A'), crispFoamRing.mul(0.82));
    col = mix(col, color('#FFFDF2'), max(shimmer.mul(0.65), meniscus.mul(0.45)));
    return col;
  })();

  return mat;
}

/**
 * Shared soft radial/rounded contact-AO texture cache so every kitchen station sits grounded (Rule 3.1).
 */
let cachedContactAoTexture: THREE.CanvasTexture | null = null;
export function getContactAoTexture(): THREE.CanvasTexture {
  if (cachedContactAoTexture) return cachedContactAoTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    // Feathered rounded contact shadow rectangle (plum-espresso #26121A, never muddy black)
    const g = ctx.createRadialGradient(64, 64, 24, 64, 64, 64);
    g.addColorStop(0, 'rgba(38, 18, 26, 0.72)');
    g.addColorStop(0.68, 'rgba(38, 18, 26, 0.36)');
    g.addColorStop(1, 'rgba(38, 18, 26, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  cachedContactAoTexture = tex;
  return tex;
}

export function createContactAoMaterial(opacity = 0.58): THREE.MeshBasicNodeMaterial {
  return new THREE.MeshBasicNodeMaterial({
    map: getContactAoTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
  });
}

export function updateBubblingOilShader(_material: THREE.Material, _timeVal = 0.0): void {
  // TSL uses built-in GPU `time` node automatically! Kept for caller compatibility.
}

/**
 * Bespoke TSL Shader #3B: Soft Translucent Golden Oil Simmer Bubbles (lets oil depth read clearly!)
 */
export function createSizzleRingMaterial(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  mat.colorNode = color('#FEF3C7');
  mat.opacityNode = Fn(() => {
    const centered = uv().sub(vec2(0.5, 0.5)).mul(2.0);
    const r = centered.length();
    const ring = smoothstep(float(0.52), float(0.72), r).mul(smoothstep(float(0.98), float(0.78), r));
    return ring.mul(0.52);
  })();
  return mat;
}

/**
 * TSL Moody Evening Bistro Floor Material (Rule 3.3: Warm stage bounce -> Cool slate-plum room perimeter)
 */
export function createFloorTileMaterial(tileTex: THREE.CanvasTexture): THREE.MeshToonNodeMaterial {
  const mat = new THREE.MeshToonNodeMaterial();
  mat.colorNode = Fn(() => {
    const texCol = texture(tileTex, uv().mul(vec2(8.0, 5.5))).rgb;
    const beamPerp = positionWorld.x.mul(0.65).add(positionWorld.z.mul(0.75));
    const sunSlash = smoothstep(float(-2.05), float(-1.60), beamPerp).mul(smoothstep(float(2.45), float(2.00), beamPerp));
    const radialX = abs(positionWorld.x).div(float(10.5));
    const radialZ = abs(positionWorld.z).div(float(4.8));
    const vignette = smoothstep(float(0.75), float(1.42), max(radialX, radialZ));
    const warmFloor = texCol.mul(mix(vec3(0.86, 0.78, 0.84), vec3(1.18, 1.06, 0.88), sunSlash));
    const coolPerimeter = texCol.mul(vec3(0.32, 0.34, 0.54));
    return mix(warmFloor, coolPerimeter, vignette);
  })();
  return mat;
}

/**
 * Bespoke TSL Shader #4: Shimmering Lv 23+ Olive Oil Slick Puddle
 */
export function createOliveOilSlickMaterial(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
  });

  mat.colorNode = Fn(() => {
    const c = uv().sub(vec2(0.5, 0.5)).mul(2.0);
    const r = c.length();
    const noiseW = mx_noise_float(vec3(c.mul(4.5), time.mul(1.1)));
    const shimmer = step(float(0.75), sin(uv().x.mul(18.0).add(time.mul(3.0)).add(noiseW.mul(4.0))));
    const base = mix(color('#F3C83B'), color('#FFFCE0'), shimmer.mul(0.85));
    const rimInk = smoothstep(float(0.86), float(0.95), r);
    return mix(base, color('#A87612'), rimInk.mul(0.7));
  })();

  mat.opacityNode = Fn(() => {
    const c = uv().sub(vec2(0.5, 0.5)).mul(2.0);
    const r = c.length();
    return step(r, float(0.96)).mul(0.64);
  })();

  return mat;
}

/**
 * Bespoke TSL Shader #5A: Painterly 3-Tier Anime Flame Ribbons (Sharp edge, alphaTest)
 */
export function createFlameShader(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: false,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });

  mat.positionNode = Fn(() => {
    const pos = positionLocal.toVar();
    const sway = sin(time.mul(11.0).add(pos.y.mul(5.5))).mul(0.08).mul(smoothstep(float(0.0), float(1.0), uv().y));
    pos.x.addAssign(sway);
    return pos;
  })();

  mat.colorNode = Fn(() => {
    const uvCoord = uv();
    const scrollPos = vec3(uvCoord.x.mul(2.8), uvCoord.y.mul(3.6).sub(time.mul(3.8)), time.mul(0.6));
    const fNoise = mx_fractal_noise_float(scrollPos);
    const xEdge = abs(uvCoord.x.sub(0.5)).mul(2.0);
    const flameVal = float(1.0).sub(uvCoord.y.mul(1.02)).sub(xEdge.mul(xEdge)).add(fNoise.mul(0.62));

    // 3 razor-sharp flame tiers: Cream core -> Vivid tangerine -> Vermilion red
    const col = color('#EA2E1E').rgb.toVar();
    col.assign(mix(col, color('#FF7B1C').rgb, step(float(0.36), flameVal)));
    col.assign(mix(col, color('#FFF1A8').rgb, step(float(0.66), flameVal)));
    return col;
  })();

  mat.opacityNode = Fn(() => {
    const uvCoord = uv();
    const scrollPos = vec3(uvCoord.x.mul(2.8), uvCoord.y.mul(3.6).sub(time.mul(3.8)), time.mul(0.6));
    const fNoise = mx_fractal_noise_float(scrollPos);
    const xEdge = abs(uvCoord.x.sub(0.5)).mul(2.0);
    const flameVal = float(1.0).sub(uvCoord.y.mul(1.02)).sub(xEdge.mul(xEdge)).add(fNoise.mul(0.62));
    return step(float(0.14), flameVal);
  })();

  return mat;
}

export function updateFlameShader(_material: THREE.Material, _timeVal: number): void {
  // Handled automatically by GPU `time` node in TSL!
}

/**
 * Bespoke TSL Shader #5B: Stylized Curled Anime Steam / Smoke Ribbon
 */
export function createSteamRibbonMaterial(tint: THREE.ColorRepresentation = '#FFFFFF'): THREE.MeshBasicNodeMaterial {
  const uTint = uniform(new THREE.Color(tint));
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  mat.colorNode = uTint;
  mat.opacityNode = Fn(() => {
    const uvCoord = uv();
    const sCurve = sin(uvCoord.y.mul(9.5).sub(time.mul(4.5))).mul(0.22);
    const dist = abs(uvCoord.x.sub(0.5).sub(sCurve));
    const taper = float(0.28).mul(float(1.0).sub(uvCoord.y.mul(0.65)));
    return step(dist, taper).mul(0.85);
  })();

  return mat;
}

/**
 * Bespoke TSL Shader #6: Delivery Conveyor Belt UV-Scrolling Slats + Emerald Chevrons
 */
export function createConveyorBeltShader(): THREE.MeshToonNodeMaterial {
  const mat = new THREE.MeshToonNodeMaterial();

  mat.colorNode = Fn(() => {
    const scrollUv = uv().add(vec2(time.mul(-0.65), float(0.0)));
    const slatX = scrollUv.x.mul(12.0).fract();
    const alt = step(float(0.5), scrollUv.x.mul(6.0).fract());
    const darkSlat = mix(color('#2A2C33'), color('#383A42'), alt);

    // Inked slat divider groove
    const groove = step(float(0.90), slatX);
    let col = mix(darkSlat, color('#1A171C'), groove);

    // Stepped glowing emerald chevron arrow pointing +X
    const dy = abs(uv().y.sub(0.5));
    const arrowTip = slatX.sub(dy.mul(0.95));
    const inArrow = step(float(0.28), arrowTip).mul(step(arrowTip, float(0.46))).mul(step(dy, float(0.26)));
    col = mix(col, color('#34D399'), inArrow);

    return col;
  })();

  return mat;
}
