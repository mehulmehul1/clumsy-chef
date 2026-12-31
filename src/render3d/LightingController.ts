import * as THREE from 'three/webgpu';
import { TOON_PALETTE, type KitchenVisualState } from './Render3DTypes';
import {
  uFeverAmount,
  uFirePulse,
  uGrillGlow,
  uKeyLightDir,
  uShadowTint,
  uSunTint,
  uZenAmount,
} from './ToonShaders';

/**
 * 1-Shadow-Light Ghibli Lighting & Dynamic Mood Controller (60 FPS Guardrail).
 * Drives directional window slash shadows + global TSL shader uniforms across 6 moods.
 */
export class LightingController {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public animationSpeedScale = 1.0;

  private readonly cDefaultSun = new THREE.Color(TOON_PALETTE.sunColor);
  private readonly cFeverSun = new THREE.Color('#FFE89E');
  private readonly cLastCallSun = new THREE.Color('#FFD29D');
  private readonly cFireSun = new THREE.Color('#FFD6B8');

  private readonly cDefaultSky = new THREE.Color('#FFF8EC');
  private readonly cZenSky = new THREE.Color('#E0FCEB');
  // Deep twilight slate-plum bounce vs. bright golden key sun (Rule 3.3 dramatic stage contrast!)
  private readonly cDefaultGround = new THREE.Color('#5A5286');
  private readonly cFireGround = new THREE.Color('#A85C68');
  private readonly cLastCallGround = new THREE.Color('#5E4E92');

  private readonly cDefaultShadowTint = new THREE.Color('#64548C');
  private readonly cFireShadowTint = new THREE.Color('#9A5462');
  private readonly cDefaultSunTint = new THREE.Color(TOON_PALETTE.sunSlash);
  private readonly cFeverSunTint = new THREE.Color('#FFEAA8');

  constructor(scene: THREE.Scene) {
    // Diagonal front-left golden window slash (lights top & front faces warmly, casts crisp back-right shadows)
    this.sunLight = new THREE.DirectionalLight(this.cDefaultSun, 1.72);
    this.sunLight.position.set(-7.5, 11.5, 6.5);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 30;
    this.sunLight.shadow.camera.left = -10.5;
    this.sunLight.shadow.camera.right = 10.5;
    this.sunLight.shadow.camera.top = 6.0;
    this.sunLight.shadow.camera.bottom = -5.5;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    scene.add(this.sunLight);

    // Sync TSL analytical key-light direction with actual sun light vector
    uKeyLightDir.value.copy(this.sunLight.position).normalize();

    this.hemiLight = new THREE.HemisphereLight(this.cDefaultSky, this.cDefaultGround, 0.52);
    scene.add(this.hemiLight);
  }

  public update(dt: number, state: KitchenVisualState, nowSec: number): void {
    const smooth = Math.min(1, dt * 5);

    // Grill sizzle warmth pulse
    const baseGrill = state.grillHeatGlow ?? 0.35;
    const grillWave = 0.75 + 0.25 * Math.sin(nowSec * 17 + Math.sin(nowSec * 7));
    const targetGrill = Math.min(1, baseGrill * grillWave);
    uGrillGlow.value = THREE.MathUtils.lerp(uGrillGlow.value, targetGrill, Math.min(1, dt * 10));

    // Grease fire emergency red-orange pulse
    const fireWave = state.fireLevel > 0 ? state.fireLevel * (0.85 + 0.35 * Math.sin(nowSec * 21)) : 0;
    uFirePulse.value = THREE.MathUtils.lerp(uFirePulse.value, fireWave, Math.min(1, dt * 12));

    // Fever & High-Five Zen tint blends
    uFeverAmount.value = THREE.MathUtils.lerp(uFeverAmount.value, state.feverActive ? 1.0 : 0.0, smooth);
    uZenAmount.value = THREE.MathUtils.lerp(uZenAmount.value, state.zenTimer > 0 ? 1.0 : 0.0, smooth);

    // Key sun color & intensity shifts across moods (always reset all 4 channels cleanly!)
    if (state.fireLevel > 0.1) {
      this.sunLight.color.lerp(this.cFireSun, smooth);
      this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, 1.65, smooth);
      this.hemiLight.color.lerp(this.cDefaultSky, smooth);
      this.hemiLight.groundColor.lerp(this.cFireGround, smooth);
      uSunTint.value.lerp(this.cDefaultSunTint, smooth);
      uShadowTint.value.lerp(this.cFireShadowTint, smooth);
    } else if (state.zenTimer > 0) {
      this.sunLight.color.lerp(this.cDefaultSun, smooth);
      this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, 1.38, smooth);
      this.hemiLight.color.lerp(this.cZenSky, smooth);
      this.hemiLight.groundColor.lerp(this.cDefaultGround, smooth);
      uSunTint.value.lerp(this.cDefaultSunTint, smooth);
      uShadowTint.value.lerp(this.cDefaultShadowTint, smooth);
    } else if (state.feverActive) {
      this.sunLight.color.lerp(this.cFeverSun, smooth);
      this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, 1.68, smooth);
      this.hemiLight.color.lerp(this.cDefaultSky, smooth);
      this.hemiLight.groundColor.lerp(this.cDefaultGround, smooth);
      uSunTint.value.lerp(this.cFeverSunTint, smooth);
      uShadowTint.value.lerp(this.cDefaultShadowTint, smooth);
    } else if (state.lastCallActive) {
      this.sunLight.color.lerp(this.cLastCallSun, smooth);
      this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, 1.55, smooth);
      this.hemiLight.color.lerp(this.cDefaultSky, smooth);
      this.hemiLight.groundColor.lerp(this.cLastCallGround, smooth);
      uSunTint.value.lerp(this.cDefaultSunTint, smooth);
      uShadowTint.value.lerp(this.cDefaultShadowTint, smooth);
    } else {
      this.sunLight.color.lerp(this.cDefaultSun, smooth);
      this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, 1.45, smooth);
      this.hemiLight.color.lerp(this.cDefaultSky, smooth);
      this.hemiLight.groundColor.lerp(this.cDefaultGround, smooth);
      uSunTint.value.lerp(this.cDefaultSunTint, smooth);
      uShadowTint.value.lerp(this.cDefaultShadowTint, smooth);
    }

    // Last Call! (+18% brisk animation tempo)
    this.animationSpeedScale = state.lastCallActive ? 1.18 : 1.0;
  }

  public dispose(): void {
    this.sunLight.shadow.map?.dispose();
    this.sunLight.dispose();
    this.hemiLight.dispose();
  }
}
