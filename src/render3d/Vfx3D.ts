import * as THREE from 'three';
import { TOON_PALETTE, type KitchenVisualState } from './Render3DTypes';

/**
 * Procedural 12-pointed cartoon star geometry for comic impact slaps.
 */
function create12PointStarGeometry(outerR = 0.58, innerR = 0.22): THREE.BufferGeometry {
  const points: number[] = [];
  const uvs: number[] = [];
  const n = 12;
  const total = n * 2;

  for (let i = 0; i < total; i++) {
    const a1 = (i / total) * Math.PI * 2;
    const a2 = ((i + 1) / total) * Math.PI * 2;
    const r1 = i % 2 === 0 ? outerR : innerR;
    const r2 = (i + 1) % 2 === 0 ? outerR : innerR;

    // Center
    points.push(0, 0, 0);
    uvs.push(0.5, 0.5);

    // Tip / valley 1
    points.push(Math.cos(a1) * r1, 0, Math.sin(a1) * r1);
    uvs.push(0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5);

    // Tip / valley 2
    points.push(Math.cos(a2) * r2, 0, Math.sin(a2) * r2);
    uvs.push(0.5 + Math.cos(a2) * 0.5, 0.5 + Math.sin(a2) * 0.5);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Procedural 4-pointed diamond star geometry for Alley-Oop trails.
 */
function create4PointStarGeometry(outerR = 0.16, innerR = 0.04): THREE.BufferGeometry {
  const points: number[] = [];
  const n = 4;
  const total = n * 2;

  for (let i = 0; i < total; i++) {
    const a1 = (i / total) * Math.PI * 2;
    const a2 = ((i + 1) / total) * Math.PI * 2;
    const r1 = i % 2 === 0 ? outerR : innerR;
    const r2 = (i + 1) % 2 === 0 ? outerR : innerR;

    points.push(0, 0, 0);
    points.push(Math.cos(a1) * r1, 0, Math.sin(a1) * r1);
    points.push(Math.cos(a2) * r2, 0, Math.sin(a2) * r2);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geom.computeVertexNormals();
  return geom;
}

// ----------------------------------------------------------------------------
// 1. Fire Extinguisher Foam Pool
// ----------------------------------------------------------------------------
interface FoamParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  maxScale: number;
  life: number;
  maxLife: number;
}

class FoamPool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly particles: FoamParticle[] = [];
  private readonly capacity = 100;
  private readonly dummy = new THREE.Object3D();
  private readonly colorWhite = new THREE.Color('#FFFFFF');
  private readonly colorCyan = new THREE.Color('#CCF4F8');

  constructor() {
    const geom = new THREE.IcosahedronGeometry(0.11, 1);
    const mat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false
    });

    this.mesh = new THREE.InstancedMesh(geom, mat, this.capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;

    for (let i = 0; i < this.capacity; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        scale: 0.001,
        maxScale: 1.0,
        life: 0,
        maxLife: 1.0
      });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.colorWhite);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public spawn(origin: THREE.Vector3, direction: THREE.Vector3, count = 4): void {
    let spawned = 0;
    for (let i = 0; i < this.capacity && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(origin);
        // Cone spread
        const spreadX = (Math.random() - 0.5) * 0.45;
        const spreadY = (Math.random() - 0.5) * 0.35;
        const spreadZ = (Math.random() - 0.5) * 0.45;
        const speed = 4.2 + Math.random() * 3.5;

        p.vel.set(
          direction.x * speed + spreadX,
          direction.y * speed + spreadY + 0.5,
          direction.z * speed + spreadZ
        );

        p.maxScale = 0.8 + Math.random() * 0.7;
        p.scale = 0.15;
        p.life = 0;
        p.maxLife = 0.7 + Math.random() * 0.5;

        const isCyan = Math.random() > 0.45;
        this.mesh.setColorAt(i, isCyan ? this.colorCyan : this.colorWhite);
        spawned++;
      }
    }
  }

  public update(dt: number): void {
    let needsUpdate = false;
    for (let i = 0; i < this.capacity; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.pos.set(0, -999, 0);
        this.dummy.position.copy(p.pos);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        needsUpdate = true;
        continue;
      }

      // Air resistance and slight upward buoyancy
      p.vel.multiplyScalar(Math.max(0, 1 - 2.8 * dt));
      p.vel.y += 0.9 * dt;
      p.pos.addScaledVector(p.vel, dt);

      // Puffs up quickly in first 20%, then slowly shrinks and pops
      const progress = p.life / p.maxLife;
      let currentScale = 0;
      if (progress < 0.2) {
        currentScale = THREE.MathUtils.lerp(0.2, p.maxScale, progress / 0.2);
      } else {
        currentScale = THREE.MathUtils.lerp(p.maxScale, 0.05, Math.pow((progress - 0.2) / 0.8, 1.8));
      }

      this.dummy.position.copy(p.pos);
      this.dummy.scale.setScalar(Math.max(0.001, currentScale));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      needsUpdate = true;
    }

    if (needsUpdate) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    if (Array.isArray(this.mesh.material)) {
      this.mesh.material.forEach((m) => m.dispose());
    } else {
      this.mesh.material.dispose();
    }
  }
}

// ----------------------------------------------------------------------------
// 2. Sizzling Grease Droplets & Rising Cartoon Steam Ribbons
// ----------------------------------------------------------------------------
interface GreaseDroplet {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  baseY: number;
  life: number;
  maxLife: number;
}

class GreasePool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly droplets: GreaseDroplet[] = [];
  private readonly capacity = 80;
  private readonly dummy = new THREE.Object3D();
  private readonly yellowColor = new THREE.Color('#FFD54F');
  private readonly orangeColor = new THREE.Color('#FF9800');

  constructor() {
    const geom = new THREE.BoxGeometry(0.024, 0.024, 0.024);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd54f });

    this.mesh = new THREE.InstancedMesh(geom, mat, this.capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < this.capacity; i++) {
      this.droplets.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        baseY: 0,
        life: 0,
        maxLife: 0.5
      });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, i % 2 === 0 ? this.yellowColor : this.orangeColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public spawn(pos: THREE.Vector3, count = 3): void {
    let spawned = 0;
    for (let i = 0; i < this.capacity && spawned < count; i++) {
      const d = this.droplets[i];
      if (!d.active) {
        d.active = true;
        d.pos.copy(pos);
        d.baseY = pos.y;
        d.vel.set(
          (Math.random() - 0.5) * 1.6,
          1.5 + Math.random() * 2.2,
          (Math.random() - 0.5) * 1.6
        );
        d.life = 0;
        d.maxLife = 0.35 + Math.random() * 0.35;
        spawned++;
      }
    }
  }

  public update(dt: number): void {
    let needsUpdate = false;
    for (let i = 0; i < this.capacity; i++) {
      const d = this.droplets[i];
      if (!d.active) continue;

      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.pos.set(0, -999, 0);
        this.dummy.position.copy(d.pos);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        needsUpdate = true;
        continue;
      }

      // Gravity arc
      d.vel.y -= 9.8 * dt;
      d.pos.addScaledVector(d.vel, dt);

      // Bounce on grill surface
      if (d.pos.y <= d.baseY && d.vel.y < 0) {
        d.pos.y = d.baseY;
        d.vel.y = -d.vel.y * 0.42;
      }

      const progress = d.life / d.maxLife;
      const s = Math.max(0.001, (1.0 - progress) * 1.2);

      this.dummy.position.copy(d.pos);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      needsUpdate = true;
    }

    if (needsUpdate) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    if (Array.isArray(this.mesh.material)) {
      this.mesh.material.forEach((m) => m.dispose());
    } else {
      this.mesh.material.dispose();
    }
  }
}

interface SteamPuff {
  active: boolean;
  pos: THREE.Vector3;
  driftAngle: number;
  scale: number;
  maxScale: number;
  life: number;
  maxLife: number;
}

class SteamPool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly puffs: SteamPuff[] = [];
  private readonly capacity = 60;
  private readonly dummy = new THREE.Object3D();

  constructor() {
    const geom = new THREE.SphereGeometry(0.075, 6, 5);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });

    this.mesh = new THREE.InstancedMesh(geom, mat, this.capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < this.capacity; i++) {
      this.puffs.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        driftAngle: Math.random() * Math.PI * 2,
        scale: 0.001,
        maxScale: 1.0,
        life: 0,
        maxLife: 1.2
      });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public spawn(pos: THREE.Vector3, count = 2): void {
    let spawned = 0;
    for (let i = 0; i < this.capacity && spawned < count; i++) {
      const p = this.puffs[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(pos);
        p.pos.x += (Math.random() - 0.5) * 0.12;
        p.pos.z += (Math.random() - 0.5) * 0.12;
        p.driftAngle = Math.random() * Math.PI * 2;
        p.scale = 0.3;
        p.maxScale = 1.4 + Math.random() * 0.8;
        p.life = 0;
        p.maxLife = 1.0 + Math.random() * 0.6;
        spawned++;
      }
    }
  }

  public update(dt: number): void {
    let needsUpdate = false;
    for (let i = 0; i < this.capacity; i++) {
      const p = this.puffs[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.pos.set(0, -999, 0);
        this.dummy.position.copy(p.pos);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        needsUpdate = true;
        continue;
      }

      // Rising steam ribbons drifting upward and swaying
      p.pos.y += (0.65 + (p.life / p.maxLife) * 0.3) * dt;
      p.pos.x += Math.sin(p.life * 4.2 + p.driftAngle) * 0.14 * dt;
      p.pos.z += Math.cos(p.life * 3.8 + p.driftAngle) * 0.14 * dt;

      const progress = p.life / p.maxLife;
      // Grows while rising, fades at peak
      const s = THREE.MathUtils.lerp(0.3, p.maxScale, Math.sin(progress * Math.PI * 0.85));

      this.dummy.position.copy(p.pos);
      this.dummy.scale.setScalar(Math.max(0.001, s));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      needsUpdate = true;
    }

    if (needsUpdate) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    if (Array.isArray(this.mesh.material)) {
      this.mesh.material.forEach((m) => m.dispose());
    } else {
      this.mesh.material.dispose();
    }
  }
}

// ----------------------------------------------------------------------------
// 3. Comic Hand-Slap Starburst & Shockwave Ring
// ----------------------------------------------------------------------------
interface SlapBurstInstance {
  active: boolean;
  pos: THREE.Vector3;
  baseScale: number;
  rotation: number;
  life: number;
  maxLife: number;
}

class HandSlapPool {
  public readonly group = new THREE.Group();
  private readonly starMesh: THREE.InstancedMesh;
  private readonly outlineMesh: THREE.InstancedMesh;
  private readonly ringMesh: THREE.InstancedMesh;
  private readonly bursts: SlapBurstInstance[] = [];
  private readonly capacity = 8;
  private readonly dummy = new THREE.Object3D();

  constructor() {
    // 12-spike starburst
    const starGeom = create12PointStarGeometry(0.65, 0.24);
    const starMat = new THREE.MeshBasicMaterial({
      color: 0xffeb3b,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    // Dark sepia ink outline backing
    const outlineMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(TOON_PALETTE.inkOutline),
      side: THREE.DoubleSide,
      depthWrite: false
    });

    // Shockwave ring
    const ringGeom = new THREE.RingGeometry(0.15, 0.26, 28);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    this.starMesh = new THREE.InstancedMesh(starGeom, starMat, this.capacity);
    this.outlineMesh = new THREE.InstancedMesh(starGeom, outlineMat, this.capacity);
    this.ringMesh = new THREE.InstancedMesh(ringGeom, ringMat, this.capacity);

    this.starMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.outlineMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.group.add(this.outlineMesh);
    this.group.add(this.starMesh);
    this.group.add(this.ringMesh);

    for (let i = 0; i < this.capacity; i++) {
      this.bursts.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        baseScale: 1.0,
        rotation: 0,
        life: 0,
        maxLife: 0.28
      });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.starMesh.setMatrixAt(i, this.dummy.matrix);
      this.outlineMesh.setMatrixAt(i, this.dummy.matrix);
      this.ringMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.starMesh.instanceMatrix.needsUpdate = true;
    this.outlineMesh.instanceMatrix.needsUpdate = true;
    this.ringMesh.instanceMatrix.needsUpdate = true;
  }

  public spawn(pos: THREE.Vector3, scale = 1.0): void {
    for (let i = 0; i < this.capacity; i++) {
      const b = this.bursts[i];
      if (!b.active) {
        b.active = true;
        b.pos.copy(pos);
        b.baseScale = scale;
        b.rotation = Math.random() * Math.PI * 2;
        b.life = 0;
        b.maxLife = 0.28;
        break;
      }
    }
  }

  public update(dt: number): void {
    let needsUpdate = false;
    for (let i = 0; i < this.capacity; i++) {
      const b = this.bursts[i];
      if (!b.active) continue;

      b.life += dt;
      if (b.life >= b.maxLife) {
        b.active = false;
        b.pos.set(0, -999, 0);
        this.dummy.position.copy(b.pos);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.starMesh.setMatrixAt(i, this.dummy.matrix);
        this.outlineMesh.setMatrixAt(i, this.dummy.matrix);
        this.ringMesh.setMatrixAt(i, this.dummy.matrix);
        needsUpdate = true;
        continue;
      }

      // Hit-stop comic easing:
      // Snappy pop up in 0.06s (overshoot to 1.35x), brief hit-stop hold, then shrink
      const t = b.life / b.maxLife;
      let starScale = 0;
      if (t < 0.25) {
        starScale = THREE.MathUtils.lerp(0.05, 1.35, t / 0.25) * b.baseScale;
      } else if (t < 0.45) {
        starScale = 1.35 * b.baseScale; // Hit-stop punch hold!
      } else {
        starScale = THREE.MathUtils.lerp(1.35, 0.0, (t - 0.45) / 0.55) * b.baseScale;
      }

      // 1. Core yellow star
      this.dummy.position.copy(b.pos);
      this.dummy.position.y += 0.02;
      this.dummy.rotation.set(0, b.rotation, 0);
      this.dummy.scale.setScalar(Math.max(0.001, starScale));
      this.dummy.updateMatrix();
      this.starMesh.setMatrixAt(i, this.dummy.matrix);

      // 2. Ink border backing (slightly larger and beneath)
      this.dummy.position.y -= 0.004;
      this.dummy.scale.setScalar(Math.max(0.001, starScale * 1.14));
      this.dummy.updateMatrix();
      this.outlineMesh.setMatrixAt(i, this.dummy.matrix);

      // 3. Shockwave ring expanding rapidly
      const ringScale = THREE.MathUtils.lerp(0.3, 3.2, Math.pow(t, 0.7)) * b.baseScale;
      this.dummy.position.copy(b.pos);
      this.dummy.position.y += 0.01;
      this.dummy.scale.setScalar(Math.max(0.001, ringScale));
      this.dummy.updateMatrix();
      this.ringMesh.setMatrixAt(i, this.dummy.matrix);

      needsUpdate = true;
    }

    if (needsUpdate) {
      this.starMesh.instanceMatrix.needsUpdate = true;
      this.outlineMesh.instanceMatrix.needsUpdate = true;
      this.ringMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.starMesh.geometry.dispose();
    this.ringMesh.geometry.dispose();
    (this.starMesh.material as THREE.Material).dispose();
    (this.outlineMesh.material as THREE.Material).dispose();
    (this.ringMesh.material as THREE.Material).dispose();
  }
}

// ----------------------------------------------------------------------------
// 4. Alley-Oop Golden Star Trail & Catch Starburst Ring
// ----------------------------------------------------------------------------
interface AlleyOopStar {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotAxis: THREE.Vector3;
  rotSpeed: number;
  rot: number;
  scale: number;
  life: number;
  maxLife: number;
}

class AlleyOopPool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly stars: AlleyOopStar[] = [];
  private readonly capacity = 40;
  private readonly dummy = new THREE.Object3D();
  private readonly goldColor = new THREE.Color('#FFD700');
  private readonly lightGold = new THREE.Color('#FFF59D');

  constructor() {
    const geom = create4PointStarGeometry(0.18, 0.045);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd700,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    this.mesh = new THREE.InstancedMesh(geom, mat, this.capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < this.capacity; i++) {
      this.stars.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        rotAxis: new THREE.Vector3(0, 1, 0),
        rotSpeed: 5.0,
        rot: 0,
        scale: 0.001,
        maxLife: 0.45,
        life: 0
      });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, i % 2 === 0 ? this.goldColor : this.lightGold);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public spawn(pos: THREE.Vector3, vel?: THREE.Vector3): void {
    for (let i = 0; i < this.capacity; i++) {
      const s = this.stars[i];
      if (!s.active) {
        s.active = true;
        s.pos.copy(pos);
        s.vel.set(
          (vel ? vel.x * 0.2 : 0) + (Math.random() - 0.5) * 0.4,
          (vel ? vel.y * 0.2 : 0) + (Math.random() - 0.5) * 0.3,
          (vel ? vel.z * 0.2 : 0) + (Math.random() - 0.5) * 0.4
        );
        s.rotAxis.set(Math.random() - 0.5, 1.0, Math.random() - 0.5).normalize();
        s.rotSpeed = 8.0 + Math.random() * 12.0;
        s.rot = Math.random() * Math.PI * 2;
        s.scale = 0.8 + Math.random() * 0.5;
        s.life = 0;
        s.maxLife = 0.35 + Math.random() * 0.2;
        break;
      }
    }
  }

  public spawnCatchRing(pos: THREE.Vector3, scale = 1.0): void {
    const starCount = 8;
    for (let n = 0; n < starCount; n++) {
      const angle = (n / starCount) * Math.PI * 2;
      const speed = (2.2 + Math.random() * 0.8) * scale;
      for (let i = 0; i < this.capacity; i++) {
        const s = this.stars[i];
        if (!s.active) {
          s.active = true;
          s.pos.copy(pos);
          s.vel.set(Math.cos(angle) * speed, 0.4 + Math.random() * 0.6, Math.sin(angle) * speed);
          s.rotAxis.set(0, 1, 0);
          s.rotSpeed = 14.0;
          s.rot = angle;
          s.scale = 1.2 * scale;
          s.life = 0;
          s.maxLife = 0.45;
          break;
        }
      }
    }
  }

  public update(dt: number): void {
    let needsUpdate = false;
    for (let i = 0; i < this.capacity; i++) {
      const s = this.stars[i];
      if (!s.active) continue;

      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.pos.set(0, -999, 0);
        this.dummy.position.copy(s.pos);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        needsUpdate = true;
        continue;
      }

      s.pos.addScaledVector(s.vel, dt);
      s.vel.multiplyScalar(Math.max(0, 1 - 2.5 * dt));
      s.rot += s.rotSpeed * dt;

      const progress = s.life / s.maxLife;
      // Shrink and twinkle
      const twinkle = 1.0 + Math.sin(progress * 18.0) * 0.25;
      const currentScale = (1.0 - progress) * s.scale * twinkle;

      this.dummy.position.copy(s.pos);
      this.dummy.rotation.set(0, s.rot, 0);
      this.dummy.scale.setScalar(Math.max(0.001, currentScale));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      needsUpdate = true;
    }

    if (needsUpdate) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    if (Array.isArray(this.mesh.material)) {
      this.mesh.material.forEach((m) => m.dispose());
    } else {
      this.mesh.material.dispose();
    }
  }
}

// ----------------------------------------------------------------------------
// 5. Order Served Celebration Confetti Burst
// ----------------------------------------------------------------------------
interface ConfettiParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  scale: number;
  life: number;
  maxLife: number;
}

class ConfettiPool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly particles: ConfettiParticle[] = [];
  private readonly capacity = 140;
  private readonly dummy = new THREE.Object3D();

  private readonly palette = [
    new THREE.Color('#00E5FF'), // Cyan
    new THREE.Color('#FF2E7E'), // Coral pink
    new THREE.Color('#FFD700'), // Gold
    new THREE.Color('#4EBA47'), // Lime
    new THREE.Color('#B388FF'), // Purple
    new THREE.Color('#FF6B4A'), // Orange
    new THREE.Color('#FFFFFF')  // White
  ];

  constructor() {
    const geom = new THREE.PlaneGeometry(0.065, 0.038);
    const mat = new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide,
      depthWrite: false
    });

    this.mesh = new THREE.InstancedMesh(geom, mat, this.capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < this.capacity; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        scale: 0.001,
        life: 0,
        maxLife: 2.0
      });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.palette[i % this.palette.length]);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public spawn(pos: THREE.Vector3, count = 60): void {
    let spawned = 0;
    for (let i = 0; i < this.capacity && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(pos);
        // Explosive upward cone fountain
        const theta = Math.random() * Math.PI * 2;
        const radialSpeed = 1.0 + Math.random() * 2.4;
        p.vel.set(
          Math.cos(theta) * radialSpeed,
          4.0 + Math.random() * 3.2,
          Math.sin(theta) * radialSpeed
        );

        p.rot.set(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2);
        p.rotVel.set(
          (Math.random() - 0.5) * 16.0,
          (Math.random() - 0.5) * 16.0,
          (Math.random() - 0.5) * 16.0
        );

        p.scale = 0.8 + Math.random() * 0.6;
        p.life = 0;
        p.maxLife = 1.6 + Math.random() * 1.0;
        spawned++;
      }
    }
  }

  public update(dt: number): void {
    let needsUpdate = false;
    for (let i = 0; i < this.capacity; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.pos.set(0, -999, 0);
        this.dummy.position.copy(p.pos);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        needsUpdate = true;
        continue;
      }

      // Air drag & flutter gravity
      p.vel.y -= 4.2 * dt;
      p.vel.x *= Math.max(0, 1 - 1.2 * dt);
      p.vel.z *= Math.max(0, 1 - 1.2 * dt);
      // Gentle lateral flutter
      p.pos.x += Math.sin(p.life * 7.5 + i) * 0.4 * dt;
      p.pos.addScaledVector(p.vel, dt);

      // 3D tumbling rotation
      p.rot.x += p.rotVel.x * dt;
      p.rot.y += p.rotVel.y * dt;
      p.rot.z += p.rotVel.z * dt;

      const progress = p.life / p.maxLife;
      const s = progress > 0.85 ? (1.0 - (progress - 0.85) / 0.15) * p.scale : p.scale;

      this.dummy.position.copy(p.pos);
      this.dummy.rotation.copy(p.rot);
      this.dummy.scale.setScalar(Math.max(0.001, s));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      needsUpdate = true;
    }

    if (needsUpdate) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    if (Array.isArray(this.mesh.material)) {
      this.mesh.material.forEach((m) => m.dispose());
    } else {
      this.mesh.material.dispose();
    }
  }
}

// ----------------------------------------------------------------------------
// Master 3D VFX Manager
// ----------------------------------------------------------------------------
export class Vfx3DManager {
  public readonly group = new THREE.Group();

  private readonly foamPool: FoamPool;
  private readonly greasePool: GreasePool;
  private readonly steamPool: SteamPool;
  private readonly slapPool: HandSlapPool;
  private readonly alleyOopPool: AlleyOopPool;
  private readonly confettiPool: ConfettiPool;

  private ambientSteamTimer = 0;
  private isDisposed = false;

  constructor() {
    this.group.name = 'VFX3D_ROOT';

    this.foamPool = new FoamPool();
    this.greasePool = new GreasePool();
    this.steamPool = new SteamPool();
    this.slapPool = new HandSlapPool();
    this.alleyOopPool = new AlleyOopPool();
    this.confettiPool = new ConfettiPool();

    this.group.add(this.foamPool.mesh);
    this.group.add(this.greasePool.mesh);
    this.group.add(this.steamPool.mesh);
    this.group.add(this.slapPool.group);
    this.group.add(this.alleyOopPool.mesh);
    this.group.add(this.confettiPool.mesh);
  }

  /**
   * Spawns billowing white-blue fire extinguisher foam puffs.
   */
  public spawnExtinguisherFoam(origin: THREE.Vector3, direction: THREE.Vector3, count = 4): void {
    if (this.isDisposed) return;
    this.foamPool.spawn(origin, direction, count);
  }

  /**
   * Spawns sizzling grease droplets that arc and bounce on hot metal.
   */
  public spawnGreaseSizzle(pos: THREE.Vector3, count = 3): void {
    if (this.isDisposed) return;
    this.greasePool.spawn(pos, count);
  }

  /**
   * Spawns rising cartoon steam ribbons for hot grill & fryer items.
   */
  public spawnSteamRibbon(pos: THREE.Vector3, count = 2): void {
    if (this.isDisposed) return;
    this.steamPool.spawn(pos, count);
  }

  /**
   * Spawns a 12-spike jagged cartoon starburst with comic hit-stop & shockwave.
   */
  public spawnHandSlapStarburst(pos: THREE.Vector3, scale = 1.0): void {
    if (this.isDisposed) return;
    this.slapPool.spawn(pos, scale);
  }

  /**
   * Spawns spinning golden diamond stars along an Alley-Oop food toss trajectory.
   */
  public spawnAlleyOopStar(pos: THREE.Vector3, vel?: THREE.Vector3): void {
    if (this.isDisposed) return;
    this.alleyOopPool.spawn(pos, vel);
  }

  /**
   * Spawns an expanding golden starburst ring upon catching an airborne item.
   */
  public spawnCatchStarburst(pos: THREE.Vector3, scale = 1.0): void {
    if (this.isDisposed) return;
    this.alleyOopPool.spawnCatchRing(pos, scale);
  }

  /**
   * Spawns multi-color tumbling confetti fountain on order delivery celebration.
   */
  public spawnOrderConfetti(pos: THREE.Vector3, count = 60): void {
    if (this.isDisposed) return;
    this.confettiPool.spawn(pos, count);
  }

  /**
   * Per-frame update step, called by SceneManager3D.
   */
  public update(dt: number, state?: KitchenVisualState): void {
    if (this.isDisposed) return;

    this.foamPool.update(dt);
    this.greasePool.update(dt);
    this.steamPool.update(dt);
    this.slapPool.update(dt);
    this.alleyOopPool.update(dt);
    this.confettiPool.update(dt);

    // Optional ambient reactive effects based on kitchen state
    if (state) {
      if (state.fireLevel > 0.05) {
        // Grease sizzle pops near grill during fire
        this.ambientSteamTimer += dt;
        if (this.ambientSteamTimer > 0.15) {
          this.ambientSteamTimer = 0;
          const grillX = -2.03; // toWorldX(757) approx
          const grillZ = -2.08; // toWorldZ(332) approx
          this.greasePool.spawn(new THREE.Vector3(grillX + (Math.random() - 0.5) * 0.8, 0.25, grillZ + (Math.random() - 0.5) * 0.6), 2);
        }
      }
    }
  }

  public addToScene(scene: THREE.Scene): void {
    scene.add(this.group);
  }

  public removeFromScene(scene: THREE.Scene): void {
    scene.remove(this.group);
  }

  public dispose(): void {
    this.isDisposed = true;
    this.foamPool.dispose();
    this.greasePool.dispose();
    this.steamPool.dispose();
    this.slapPool.dispose();
    this.alleyOopPool.dispose();
    this.confettiPool.dispose();
    this.group.clear();
  }

  public destroy(): void {
    this.dispose();
  }
}
