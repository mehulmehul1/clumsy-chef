import * as THREE from 'three';
import { TOON_PALETTE } from './Render3DTypes';

/**
 * 3-step quantized tone ramp for cel shading (Shadow, Midtone, Highlight).
 * Using NearestFilter ensures razor-sharp toon banding on MeshToonMaterial.
 */
let cachedGradientMap3: THREE.DataTexture | null = null;
let cachedGradientMap4: THREE.DataTexture | null = null;

export function getToonGradientMap(steps: 3 | 4 = 3): THREE.DataTexture {
  if (steps === 3 && cachedGradientMap3) return cachedGradientMap3;
  if (steps === 4 && cachedGradientMap4) return cachedGradientMap4;

  const data = steps === 3
    ? new Uint8Array([70, 160, 255])
    : new Uint8Array([50, 110, 190, 255]);

  const texture = new THREE.DataTexture(data, steps, 1, THREE.RedFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  if (steps === 3) cachedGradientMap3 = texture;
  else cachedGradientMap4 = texture;

  return texture;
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
}

/**
 * Common GLSL noise simplex function for procedural procedural toon textures.
 */
const GLSL_SIMPLEX_NOISE = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                     -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v -   i + dot(i, C.xx);
  vec2 i1  = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0))
        + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
`;

/**
 * 1. createToonMaterial:
 * Creates a stepped cel-shading material with warm shadow hue-shifting.
 * Shadows are not dead black or drab gray; they transition to rich warm
 * terracotta / crimson-violet hues matching the anime reference art.
 */
export function createToonMaterial(
  color: THREE.ColorRepresentation,
  options: ToonMaterialOptions = {}
): THREE.MeshToonMaterial {
  const gradientMap = getToonGradientMap(options.steps ?? 3);
  
  // Default warm terracotta / crimson-violet shadow
  const warmShadow = new THREE.Color(
    options.shadowColor ?? TOON_PALETTE.groundAmbient
  ).lerp(new THREE.Color('#5C1D2B'), 0.55);

  const mat = new THREE.MeshToonMaterial({
    color: new THREE.Color(color),
    gradientMap,
    emissive: options.emissive ? new THREE.Color(options.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: options.emissiveIntensity ?? 1.0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1.0,
    wireframe: options.wireframe ?? false,
    side: options.side ?? THREE.FrontSide,
    depthWrite: options.depthWrite ?? true,
  });

  // Inject warm shadow hue-shifting into Three.js MeshToonMaterial shader
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWarmShadowColor = { value: warmShadow };
    
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      uniform vec3 uWarmShadowColor;
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      /* glsl */ `
      #include <dithering_fragment>
      // Warm shadow hue shift: blend unlit shadow zones towards rich terracotta/crimson
      float shadowLuma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
      float shadowMask = smoothstep(0.45, 0.08, shadowLuma);
      vec3 warmTint = mix(gl_FragColor.rgb, uWarmShadowColor * (gl_FragColor.rgb * 0.7 + 0.3), shadowMask * 0.72);
      gl_FragColor.rgb = warmTint;
      `
    );
  };

  return mat;
}

/**
 * Material for ink outlines via backface hull extrusion.
 */
export function createOutlineMaterial(
  color: THREE.ColorRepresentation = TOON_PALETTE.inkOutline,
  opacity: number = 1.0
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    side: THREE.BackSide,
    transparent: opacity < 1.0,
    opacity,
  });
}

/**
 * Material for glossy anime eye glints, stars, and spark highlights.
 */
export function createHighlightMaterial(
  color: THREE.ColorRepresentation = '#FFFFFF',
  opacity: number = 0.95
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    transparent: opacity < 1.0,
    opacity,
    depthWrite: true,
  });
}

/**
 * 2. Inverted-Hull Dark Ink Outlines:
 * Creates a duplicate mesh with inverted normals / BackSide that expands vertices
 * along normal directions, applying rich sepia-charcoal ink color (#2A1810).
 */
export function createOutlineMesh(
  mesh: THREE.Mesh,
  thickness: number = 0.022,
  color: THREE.ColorRepresentation = TOON_PALETTE.inkOutline
): THREE.Mesh {
  const outlineColor = new THREE.Color(color);

  const uniforms = {
    uThickness: { value: thickness },
    uColor: { value: outlineColor },
    uOpacity: { value: 1.0 }
  };

  const vertexShader = /* glsl */ `
    uniform float uThickness;

    void main() {
      // Inverted hull normal extrusion in object space
      vec3 transformed = position + normal * uThickness;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;

    void main() {
      gl_FragColor = vec4(uColor, uOpacity);
    }
  `;

  const outlineMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true
  });

  const outlineMesh = new THREE.Mesh(mesh.geometry.clone(), outlineMaterial);
  outlineMesh.name = `${mesh.name || 'mesh'}_outline`;
  outlineMesh.renderOrder = mesh.renderOrder - 1;

  return outlineMesh;
}

/**
 * Attach an inverted-hull outline as a direct child of a target mesh.
 */
export function attachOutline(
  mesh: THREE.Mesh,
  thickness: number = 0.022,
  color: THREE.ColorRepresentation = TOON_PALETTE.inkOutline
): THREE.Mesh {
  const outline = createOutlineMesh(mesh, thickness, color);
  mesh.add(outline);
  return outline;
}

/**
 * 3. createPattyShader:
 * Raw pink marbled patty transitioning to seared mahogany with charred
 * diagonal grill marks fading in, and glowing pulsing orange ember cracks
 * when burning.
 */
export function createPattyShader(
  cookProgress: number = 0.0,
  burnProgress: number = 0.0
): THREE.ShaderMaterial {
  const uniforms = {
    uCookProgress: { value: Math.max(0, Math.min(1, cookProgress)) },
    uBurnProgress: { value: Math.max(0, Math.min(1, burnProgress)) },
    uTime: { value: 0.0 },
    uRawColor: { value: new THREE.Color(TOON_PALETTE.pattyRaw) },
    uRawMarble: { value: new THREE.Color('#FFB5B5') },
    uCookedColor: { value: new THREE.Color(TOON_PALETTE.pattyCooked) },
    uCharColor: { value: new THREE.Color(TOON_PALETTE.pattyChar) },
    uBurntColor: { value: new THREE.Color(TOON_PALETTE.pattyBurnt) },
    uEmberColor1: { value: new THREE.Color(TOON_PALETTE.grillGlow) },
    uEmberColor2: { value: new THREE.Color('#FFAA15') },
    uLightDir: { value: new THREE.Vector3(0.5, 0.8, 0.4).normalize() }
  };

  const vertexShader = /* glsl */ `
    varying vec3 vNormal;
    varying vec3 vPosition;
    varying vec2 vUv;
    varying vec3 vViewPosition;

    void main() {
      vUv = uv;
      vPosition = position;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      vViewPosition = -mvPosition.xyz;
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * mvPosition;
    }
  `;

  const fragmentShader = /* glsl */ `
    ${GLSL_SIMPLEX_NOISE}

    uniform float uCookProgress;
    uniform float uBurnProgress;
    uniform float uTime;
    uniform vec3 uRawColor;
    uniform vec3 uRawMarble;
    uniform vec3 uCookedColor;
    uniform vec3 uCharColor;
    uniform vec3 uBurntColor;
    uniform vec3 uEmberColor1;
    uniform vec3 uEmberColor2;
    uniform vec3 uLightDir;

    varying vec3 vNormal;
    varying vec3 vPosition;
    varying vec2 vUv;
    varying vec3 vViewPosition;

    void main() {
      vec3 normal = normalize(vNormal);
      vec3 lightDir = normalize(uLightDir);

      // Raw marbling pattern via simplex noise
      float marbleNoise = snoise(vPosition.xz * 14.0 + vPosition.yy * 10.0);
      float marble = smoothstep(0.15, 0.55, marbleNoise);
      vec3 rawBase = mix(uRawColor, uRawMarble, marble * 0.35);

      // Cook transition: raw pink -> seared mahogany
      vec3 cookedBase = mix(rawBase, uCookedColor, smoothstep(0.05, 0.95, uCookProgress));

      // Diagonal charred grill marks on top & bottom surfaces
      float isTopOrBottom = smoothstep(0.35, 0.75, abs(normal.y));
      float diag1 = sin((vPosition.x + vPosition.z) * 36.0);
      float diag2 = sin((vPosition.x - vPosition.z) * 36.0);
      float grillLines = max(smoothstep(0.5, 0.78, diag1), smoothstep(0.68, 0.88, diag2));
      
      float grillIntensity = grillLines * smoothstep(0.35, 0.9, uCookProgress) * isTopOrBottom;
      vec3 meatColor = mix(cookedBase, uCharColor, grillIntensity * 0.88);

      // Burning progression: transitions to blackened charcoal
      meatColor = mix(meatColor, uBurntColor, smoothstep(0.0, 0.85, uBurnProgress));

      // Stepped cel shading with warm terracotta shadow hue shift
      float NdotL = dot(normal, lightDir);
      float cel = smoothstep(0.32, 0.38, NdotL * 0.5 + 0.5);
      vec3 shadowShift = vec3(0.38, 0.14, 0.18);
      vec3 litMeat = mix(meatColor * shadowShift, meatColor, cel);

      // Glowing pulsing ember cracks when burning
      if (uBurnProgress > 0.01) {
        float crackNoise = abs(snoise(vPosition.xz * 22.0 + vec2(0.5, 1.2)));
        float cracks = smoothstep(0.18, 0.02, crackNoise) * uBurnProgress;
        
        float pulse = 0.65 + 0.35 * sin(uTime * 7.5 + vPosition.x * 12.0 + vPosition.z * 10.0);
        vec3 emberColor = mix(uEmberColor1, uEmberColor2, pulse);
        litMeat += emberColor * cracks * pulse * 2.2;
      }

      gl_FragColor = vec4(litMeat, 1.0);
    }
  `;

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader
  });
}

export function updatePattyShader(
  material: THREE.ShaderMaterial,
  cookProgress: number,
  burnProgress: number,
  time: number = 0.0
): void {
  if (material.uniforms.uCookProgress) {
    material.uniforms.uCookProgress.value = Math.max(0, Math.min(1, cookProgress));
  }
  if (material.uniforms.uBurnProgress) {
    material.uniforms.uBurnProgress.value = Math.max(0, Math.min(1, burnProgress));
  }
  if (material.uniforms.uTime) {
    material.uniforms.uTime.value = time;
  }
}

/**
 * 4. createCheeseShader:
 * Golden cheddar with outer vertices sagging/drooping over patty edges.
 */
export function createCheeseShader(meltProgress: number = 0.0): THREE.ShaderMaterial {
  const uniforms = {
    uMeltProgress: { value: Math.max(0, Math.min(1, meltProgress)) },
    uTime: { value: 0.0 },
    uSliceColor: { value: new THREE.Color(TOON_PALETTE.cheeseSlice) },
    uMeltColor: { value: new THREE.Color(TOON_PALETTE.cheeseMelt) },
    uShadowColor: { value: new THREE.Color('#9E4C00') },
    uLightDir: { value: new THREE.Vector3(0.5, 0.8, 0.4).normalize() }
  };

  const vertexShader = /* glsl */ `
    uniform float uMeltProgress;
    uniform float uTime;

    varying vec3 vNormal;
    varying vec2 vUv;
    varying vec3 vViewPosition;
    varying vec3 vLocalPos;

    void main() {
      vUv = uv;
      vLocalPos = position;
      vec3 transformed = position;

      // Distance from center on XZ plane
      float dist = length(position.xz);
      
      // Droop corners and edges downward over patty edges
      float droopFactor = smoothstep(0.18, 0.52, dist) * uMeltProgress;
      
      // Sag down in Y with slight corner ripple
      float cornerWobble = sin(atan(position.z, position.x) * 4.0) * 0.03 * droopFactor;
      transformed.y -= (droopFactor * 0.14 + cornerWobble);

      // Flange/stretch outward slightly as it melts
      transformed.xz *= (1.0 + droopFactor * 0.22);

      // Subtle gooey breathing
      transformed.y += sin(dist * 18.0 - uTime * 2.5) * droopFactor * 0.008;

      vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
      vViewPosition = -mvPosition.xyz;
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * mvPosition;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uMeltProgress;
    uniform vec3 uSliceColor;
    uniform vec3 uMeltColor;
    uniform vec3 uShadowColor;
    uniform vec3 uLightDir;

    varying vec3 vNormal;
    varying vec2 vUv;
    varying vec3 vViewPosition;
    varying vec3 vLocalPos;

    void main() {
      vec3 normal = normalize(vNormal);
      vec3 viewDir = normalize(vViewPosition);
      vec3 lightDir = normalize(uLightDir);

      // Edge melt blend
      float edgeDist = length(vLocalPos.xz);
      float meltZone = smoothstep(0.2, 0.5, edgeDist) * uMeltProgress;
      vec3 cheeseColor = mix(uSliceColor, uMeltColor, meltZone);

      // Stepped cel shading
      float NdotL = dot(normal, lightDir);
      float lightFactor = NdotL * 0.5 + 0.5;

      float step1 = smoothstep(0.32, 0.36, lightFactor) * 0.5;
      float step2 = smoothstep(0.68, 0.72, lightFactor) * 0.5;
      float stepFactor = step1 + step2;

      vec3 finalColor = mix(uShadowColor, cheeseColor, stepFactor);

      // Glossy gooey specular highlight when melted
      vec3 halfVec = normalize(lightDir + viewDir);
      float NdotH = max(0.0, dot(normal, halfVec));
      float spec = smoothstep(0.88, 0.94, pow(NdotH, 24.0)) * (0.3 + 0.7 * uMeltProgress);
      finalColor += vec3(1.0, 0.98, 0.85) * spec;

      gl_FragColor = vec4(finalColor, 1.0);
    }
  `;

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader
  });
}

export function updateCheeseShader(
  material: THREE.ShaderMaterial,
  meltProgress: number,
  time: number = 0.0
): void {
  if (material.uniforms.uMeltProgress) {
    material.uniforms.uMeltProgress.value = Math.max(0, Math.min(1, meltProgress));
  }
  if (material.uniforms.uTime) {
    material.uniforms.uTime.value = time;
  }
}

/**
 * 5. createFlameShader:
 * Stepped 3-tone cartoon fire ribbons scrolling with noise.
 */
export function createFlameShader(): THREE.ShaderMaterial {
  const uniforms = {
    uTime: { value: 0.0 },
    uCoreColor: { value: new THREE.Color('#FFF885') }, // Lemon core
    uMidColor: { value: new THREE.Color('#FF6200') },  // Vibrant orange
    uOuterColor: { value: new THREE.Color('#D6152B') }, // Cherry red
    uSpeed: { value: 3.2 }
  };

  const vertexShader = /* glsl */ `
    uniform float uTime;
    uniform float uSpeed;

    varying vec2 vUv;
    varying vec3 vPosition;

    void main() {
      vUv = uv;
      vec3 transformed = position;

      // Cartoony undulating ribbon sway
      float sway = sin(uTime * 6.5 + position.y * 7.0) * 0.08 * smoothstep(0.0, 1.0, uv.y);
      transformed.x += sway;

      vPosition = transformed;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
    }
  `;

  const fragmentShader = /* glsl */ `
    ${GLSL_SIMPLEX_NOISE}

    uniform float uTime;
    uniform float uSpeed;
    uniform vec3 uCoreColor;
    uniform vec3 uMidColor;
    uniform vec3 uOuterColor;

    varying vec2 vUv;
    varying vec3 vPosition;

    void main() {
      vec2 scrollUv = vec2(vUv.x * 2.8, vUv.y * 3.4 - uTime * uSpeed);
      float noiseVal = snoise(scrollUv) * 0.45;
      float noiseVal2 = snoise(scrollUv * 2.1 + vec2(1.7, -uTime * 1.5)) * 0.25;

      float shape = (1.0 - vUv.y * 1.05) - pow(abs(vUv.x - 0.5) * 2.0, 2.2);
      float flameMask = shape + noiseVal + noiseVal2;

      if (flameMask < 0.12) {
        discard;
      }

      vec3 color;
      if (flameMask > 0.65) {
        color = uCoreColor;
      } else if (flameMask > 0.36) {
        color = uMidColor;
      } else {
        color = uOuterColor;
      }

      gl_FragColor = vec4(color, 1.0);
    }
  `;

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false
  });
}

export function updateFlameShader(material: THREE.ShaderMaterial, time: number): void {
  if (material.uniforms.uTime) {
    material.uniforms.uTime.value = time;
  }
}

/**
 * 6. createBubblingOilShader:
 * Golden translucent deep fryer oil with animated rising bubbles.
 */
export function createBubblingOilShader(): THREE.ShaderMaterial {
  const uniforms = {
    uTime: { value: 0.0 },
    uOilColor: { value: new THREE.Color('#FFB300') },
    uDeepOilColor: { value: new THREE.Color('#D97706') },
    uFoamColor: { value: new THREE.Color('#FFF5D0') },
    uLightDir: { value: new THREE.Vector3(0.4, 0.9, 0.3).normalize() },
    uOpacity: { value: 0.88 }
  };

  const vertexShader = /* glsl */ `
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vViewPosition;
    varying vec3 vWorldPos;

    void main() {
      vUv = uv;
      vec3 transformed = position;

      float slosh = sin(position.x * 8.0 + uTime * 3.0) * cos(position.z * 8.0 + uTime * 2.6) * 0.012;
      transformed.y += slosh;

      vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
      vWorldPos = worldPos.xyz;
      vec4 mvPosition = viewMatrix * worldPos;
      vViewPosition = -mvPosition.xyz;
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * mvPosition;
    }
  `;

  const fragmentShader = /* glsl */ `
    ${GLSL_SIMPLEX_NOISE}

    uniform float uTime;
    uniform vec3 uOilColor;
    uniform vec3 uDeepOilColor;
    uniform vec3 uFoamColor;
    uniform vec3 uLightDir;
    uniform float uOpacity;

    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vViewPosition;
    varying vec3 vWorldPos;

    float bubbleLayer(vec2 uvCoord, float scale, float speed, float phase) {
      vec2 st = uvCoord * scale + vec2(sin(uTime * 1.5 + phase) * 0.1, uTime * speed);
      vec2 f = fract(st) - 0.5;
      float dist = length(f);
      float ring = smoothstep(0.24, 0.20, dist) * smoothstep(0.12, 0.18, dist);
      float glint = smoothstep(0.08, 0.02, length(f - vec2(0.08, 0.08)));
      return ring * 0.7 + glint * 1.2;
    }

    void main() {
      vec3 normal = normalize(vNormal);
      vec3 viewDir = normalize(vViewPosition);
      vec3 lightDir = normalize(uLightDir);

      float depthGradient = smoothstep(0.0, 1.0, vUv.y);
      vec3 oilColor = mix(uDeepOilColor, uOilColor, depthGradient);

      float b1 = bubbleLayer(vUv, 14.0, 1.8, 0.0);
      float b2 = bubbleLayer(vUv + vec2(0.35, 0.1), 22.0, 2.5, 2.4);
      float b3 = bubbleLayer(vUv + vec2(0.7, 0.5), 32.0, 3.2, 4.8);
      float bubbles = b1 * 0.65 + b2 * 0.45 + b3 * 0.35;

      float foamNoise = snoise(vUv * 18.0 + vec2(0.0, uTime * 2.0));
      float foam = smoothstep(0.35, 0.65, foamNoise) * 0.4;

      vec3 finalColor = oilColor;
      finalColor = mix(finalColor, uFoamColor, foam);
      finalColor += vec3(1.0, 0.98, 0.7) * bubbles;

      float rim = 1.0 - max(0.0, dot(viewDir, normal));
      rim = smoothstep(0.6, 0.85, rim);
      finalColor += vec3(1.0, 0.9, 0.6) * rim * 0.4;

      gl_FragColor = vec4(finalColor, uOpacity);
    }
  `;

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false
  });
}

export function updateBubblingOilShader(material: THREE.ShaderMaterial, time: number): void {
  if (material.uniforms.uTime) {
    material.uniforms.uTime.value = time;
  }
}
