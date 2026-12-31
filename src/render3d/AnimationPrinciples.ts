import * as THREE from 'three/webgpu';

/**
 * Zero-GC 1D harmonic spring implementing Disney Follow-Through & Overlapping Action.
 */
export class Spring1D {
  public pos: number;
  public vel = 0;
  public target: number;

  constructor(
    initial = 0,
    public stiffness = 180,
    public damping = 14
  ) {
    this.pos = initial;
    this.target = initial;
  }

  public update(dt: number, speedScale = 1): number {
    const h = Math.min(0.05, dt * speedScale);
    const force = -this.stiffness * (this.pos - this.target) - this.damping * this.vel;
    this.vel += force * h;
    this.pos += this.vel * h;
    return this.pos;
  }

  public impulse(velocityImpulse: number): void {
    this.vel += velocityImpulse;
  }

  public snap(value: number): void {
    this.pos = value;
    this.target = value;
    this.vel = 0;
  }
}

/**
 * Zero-GC 3D harmonic spring for secondary follow-through on ear lobes, toque crowns, and stack sway.
 */
export class Spring3D {
  public readonly pos = new THREE.Vector3();
  public readonly vel = new THREE.Vector3();
  public readonly target = new THREE.Vector3();

  constructor(
    public stiffness = 140,
    public damping = 12
  ) {}

  public update(dt: number, speedScale = 1): THREE.Vector3 {
    const h = Math.min(0.05, dt * speedScale);
    const fx = -this.stiffness * (this.pos.x - this.target.x) - this.damping * this.vel.x;
    const fy = -this.stiffness * (this.pos.y - this.target.y) - this.damping * this.vel.y;
    const fz = -this.stiffness * (this.pos.z - this.target.z) - this.damping * this.vel.z;
    this.vel.x += fx * h;
    this.vel.y += fy * h;
    this.vel.z += fz * h;
    this.pos.x += this.vel.x * h;
    this.pos.y += this.vel.y * h;
    this.pos.z += this.vel.z * h;
    return this.pos;
  }

  public impulse(x: number, y: number, z: number): void {
    this.vel.x += x;
    this.vel.y += y;
    this.vel.z += z;
  }
}

/**
 * Volume-preserving Squash & Stretch helper (Disney Law #1).
 * `sy = 1 + spring.pos`, `sx = sz = 1 / sqrt(max(0.25, sy))`.
 */
export class SquashVolume {
  public readonly spring = new Spring1D(0, 280, 14);

  public impulse(amount: number): void {
    this.spring.impulse(amount);
  }

  public setSquish(squishAmount: number): void {
    this.spring.target = -squishAmount * 0.35;
  }

  public updateAndApply(target: THREE.Object3D, dt: number, baseScale = 1): void {
    const s = this.spring.update(dt);
    const sy = Math.max(0.45, Math.min(1.65, 1 + s));
    const sxz = 1 / Math.sqrt(Math.max(0.25, sy));
    target.scale.set(baseScale * sxz, baseScale * sy, baseScale * sxz);
  }
}

/**
 * Lightweight staggered release & anticipation curve timer (Disney Laws #2 & #5).
 */
export class PoseTimer {
  public value = 0;

  public trigger(duration = 1): void {
    this.value = Math.max(this.value, duration);
  }

  public step(dt: number): number {
    this.value = Math.max(0, this.value - dt);
    return this.value;
  }
}
