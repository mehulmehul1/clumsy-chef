import * as THREE from 'three';
import {
  TOON_PALETTE,
  toWorldX,
  toWorldY,
  toWorldZ,
  type RenderRatPayload,
} from './Render3DTypes';
import {
  createHighlightMaterial,
  createOutlineMaterial,
  createToonMaterial,
} from './ToonShaders';

/**
 * 3D Comic Impact Starburst & Particle Burst when the thief is bonked.
 */
class ImpactStarburst {
  public readonly group = new THREE.Group();
  private readonly starMesh: THREE.Mesh;
  private readonly shockwaveRing: THREE.Mesh;
  private readonly sparkMeshes: THREE.Mesh[] = [];
  private readonly sparkVelocities: THREE.Vector3[] = [];

  private isPlaying = false;
  private timer = 0;
  private readonly duration = 0.75;

  constructor() {
    const starGoldMat = createHighlightMaterial('#FFE600');
    const starRedMat = createToonMaterial('#FF2E5B', { steps: 3 });
    const whiteMat = createHighlightMaterial('#FFFFFF', 0.9);

    // 1. 10-point 3D cartoon starburst mesh
    const shape = new THREE.Shape();
    const points = 10;
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? 0.65 : 0.22;
      const a = (i * Math.PI) / points;
      const x = Math.sin(a) * r;
      const y = Math.cos(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();

    const starGeo = new THREE.ShapeGeometry(shape);
    this.starMesh = new THREE.Mesh(starGeo, starGoldMat);
    this.starMesh.scale.set(0.01, 0.01, 0.01);
    this.group.add(this.starMesh);

    // Back star layer for comic depth
    const backStar = new THREE.Mesh(starGeo, starRedMat);
    backStar.scale.set(1.15, 1.15, 1.15);
    backStar.position.z = -0.02;
    this.starMesh.add(backStar);

    // 2. Shockwave expanding torus
    const ringGeo = new THREE.TorusGeometry(0.5, 0.035, 8, 20);
    this.shockwaveRing = new THREE.Mesh(ringGeo, whiteMat);
    this.shockwaveRing.rotation.x = Math.PI * 0.5;
    this.shockwaveRing.scale.set(0.01, 0.01, 0.01);
    this.group.add(this.shockwaveRing);

    // 3. Radial golden spark diamonds
    const sparkGeo = new THREE.OctahedronGeometry(0.07, 0);
    for (let i = 0; i < 10; i++) {
      const spark = new THREE.Mesh(sparkGeo, starGoldMat);
      spark.visible = false;
      this.group.add(spark);
      this.sparkMeshes.push(spark);
      this.sparkVelocities.push(new THREE.Vector3());
    }

    this.group.visible = false;
  }

  public trigger(pos: THREE.Vector3): void {
    this.group.position.copy(pos);
    this.group.visible = true;
    this.isPlaying = true;
    this.timer = 0;

    this.starMesh.scale.set(0.1, 0.1, 0.1);
    this.starMesh.rotation.z = Math.random() * Math.PI;

    this.shockwaveRing.scale.set(0.1, 0.1, 0.1);

    // Initialize sparks exploding outward
    for (let i = 0; i < this.sparkMeshes.length; i++) {
      const spark = this.sparkMeshes[i];
      spark.position.set(0, 0, 0);
      spark.visible = true;
      spark.scale.set(1, 1, 1);

      const angle = (i / this.sparkMeshes.length) * Math.PI * 2 + Math.random() * 0.3;
      const speed = 2.2 + Math.random() * 1.8;
      this.sparkVelocities[i].set(
        Math.cos(angle) * speed,
        1.5 + Math.random() * 2.0,
        Math.sin(angle) * speed
      );
    }
  }

  public update(dt: number): void {
    if (!this.isPlaying) return;

    this.timer += dt;
    const progress = Math.min(1.0, this.timer / this.duration);

    // Star pop and rotate
    if (progress < 0.25) {
      const scale = THREE.MathUtils.lerp(0.1, 1.45, progress / 0.25);
      this.starMesh.scale.set(scale, scale, scale);
    } else {
      const scale = THREE.MathUtils.lerp(1.45, 0.0, (progress - 0.25) / 0.75);
      this.starMesh.scale.set(scale, scale, scale);
    }
    this.starMesh.rotation.z += dt * 8;

    // Shockwave expansion
    const ringScale = THREE.MathUtils.lerp(0.1, 1.8, progress);
    this.shockwaveRing.scale.set(ringScale, ringScale, ringScale);

    // Radial sparks
    for (let i = 0; i < this.sparkMeshes.length; i++) {
      const spark = this.sparkMeshes[i];
      const vel = this.sparkVelocities[i];
      vel.y -= 7.8 * dt; // Gravity pull

      spark.position.x += vel.x * dt;
      spark.position.y += vel.y * dt;
      spark.position.z += vel.z * dt;

      const sparkScale = Math.max(0.01, 1.0 - progress * 1.2);
      spark.scale.set(sparkScale, sparkScale, sparkScale);
      spark.rotation.x += dt * 10;
      spark.rotation.y += dt * 12;
    }

    if (progress >= 1.0) {
      this.isPlaying = false;
      this.group.visible = false;
    }
  }

  public destroy(): void {
    this.starMesh.geometry.dispose();
    this.shockwaveRing.geometry.dispose();
  }
}

/**
 * LilliputThief: The Level 19+ Counter Hazard!
 * A 4-inch tall cartoon explorer / mischievous mini-fairy:
 * - Tiny aviator leather cap with brass-framed glass goggles.
 * - Green leaf tunic with stitched scalloped hem and buckled belt.
 * - Rapidly fluttering iridescent dragonfly wings (45 Hz).
 * - Sneaks onto counter, heists oversized fries or tomatoes, hoists overhead in strained V-pose.
 * - When bonked/slapped by a paw: pinwheels comically in 3D arc with dizzy spiral eyes and drops food with a starburst!
 */
export class LilliputThief {
  public readonly group = new THREE.Group();

  // Root actor group
  private readonly actorGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();

  // Wings
  private readonly leftForewing: THREE.Mesh;
  private readonly leftHindwing: THREE.Mesh;
  private readonly rightForewing: THREE.Mesh;
  private readonly rightHindwing: THREE.Mesh;

  // Face features
  private readonly normalEyesGroup = new THREE.Group();
  private readonly dizzyEyesGroup = new THREE.Group();

  // Hoisted oversized food item
  private readonly foodCargoGroup = new THREE.Group();
  private readonly giantFryMesh: THREE.Mesh;
  private readonly giantTomatoMesh: THREE.Mesh;

  // VFX
  private readonly starburst: ImpactStarburst;

  // Animation & physics state
  private wasSlapped = false;
  private slapAirTime = 0;
  private pinwheelVelocity = new THREE.Vector3();
  private pinwheelPos = new THREE.Vector3();
  private animTime = 0;
  private carryingItemKind: 'fry' | 'tomato' = 'fry';

  constructor(scene?: THREE.Scene) {
    // Overall Lilliputian character is ~0.42 units tall (~4 inches tall relative to kitchen props)
    this.group.add(this.actorGroup);

    // --- MATERIALS ---
    const skinMat = createToonMaterial('#FFDFC4', { steps: 3 });
    const capLeatherMat = createToonMaterial('#5D3A1A', { steps: 3 });
    const brassMat = createHighlightMaterial('#D4AF37');
    const goggleLensMat = createToonMaterial('#A5F3FC', { transparent: true, opacity: 0.85 });
    const leafTunicMat = createToonMaterial('#4EBA47', { steps: 3 });
    const leafDarkMat = createToonMaterial('#2E8028', { steps: 3 });
    const beltMat = createToonMaterial('#3D2314', { steps: 3 });
    const buckleMat = createHighlightMaterial('#F59E0B');
    const bootMat = createToonMaterial('#4A2E18', { steps: 3 });
    const wingMat = createToonMaterial('#E0F7FA', {
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    const eyeWhiteMat = createHighlightMaterial('#FFFFFF');
    const eyeBlackMat = createToonMaterial('#1A1412');
    const fryMat = createToonMaterial('#F6BE3C', { steps: 3 });
    const tomatoMat = createToonMaterial('#DE2F28', { steps: 3 });

    // --- 1. HEAD & AVIATOR CAP ---
    this.headGroup.position.set(0, 0.32, 0);
    this.actorGroup.add(this.headGroup);

    // Head sphere
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), skinMat);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    // Button nose
    const noseMesh = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), skinMat);
    noseMesh.position.set(0, 0, -0.095);
    this.headGroup.add(noseMesh);

    // Aviator leather cap dome
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      capLeatherMat
    );
    capDome.position.y = 0.01;
    this.headGroup.add(capDome);

    // Ear flaps
    const leftFlap = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.08, 0.04), capLeatherMat);
    leftFlap.position.set(-0.098, -0.02, 0);
    leftFlap.rotation.z = -0.15;
    this.headGroup.add(leftFlap);

    const rightFlap = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.08, 0.04), capLeatherMat);
    rightFlap.position.set(0.098, -0.02, 0);
    rightFlap.rotation.z = 0.15;
    this.headGroup.add(rightFlap);

    // Aviator goggles perched on forehead
    const goggleBridge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.015, 0.01), brassMat);
    goggleBridge.position.set(0, 0.05, -0.098);
    this.headGroup.add(goggleBridge);

    for (let side = -1; side <= 1; side += 2) {
      // Brass rim
      const goggleRim = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 6, 14), brassMat);
      goggleRim.position.set(side * 0.045, 0.05, -0.095);
      this.headGroup.add(goggleRim);

      // Glass lens
      const goggleLens = new THREE.Mesh(new THREE.CircleGeometry(0.025, 12), goggleLensMat);
      goggleLens.position.set(side * 0.045, 0.05, -0.096);
      this.headGroup.add(goggleLens);
    }

    // Normal expressive anime eyes
    this.headGroup.add(this.normalEyesGroup);
    for (let side = -1; side <= 1; side += 2) {
      const eyeWhite = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), eyeWhiteMat);
      eyeWhite.scale.set(0.9, 1.2, 0.4);
      eyeWhite.position.set(side * 0.038, 0.01, -0.088);
      this.normalEyesGroup.add(eyeWhite);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), eyeBlackMat);
      pupil.position.set(side * 0.038, 0.01, -0.098);
      this.normalEyesGroup.add(pupil);
    }

    // Dizzy spiral eyes (active on slap)
    this.headGroup.add(this.dizzyEyesGroup);
    this.dizzyEyesGroup.visible = false;
    for (let side = -1; side <= 1; side += 2) {
      const spiralPts: THREE.Vector3[] = [];
      for (let t = 0; t < 30; t++) {
        const theta = (t / 30) * 3 * Math.PI * 2;
        const r = (t / 30) * 0.022;
        spiralPts.push(new THREE.Vector3(Math.cos(theta) * r, Math.sin(theta) * r, 0));
      }
      const spiral = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(spiralPts),
        new THREE.LineBasicMaterial({ color: 0x1a1412, linewidth: 2 })
      );
      spiral.position.set(side * 0.038, 0.01, -0.098);
      this.dizzyEyesGroup.add(spiral);
    }

    // Mischievous smirk mouth
    const smirkCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.025, -0.035, -0.09),
      new THREE.Vector3(0.005, -0.045, -0.092),
      new THREE.Vector3(0.028, -0.028, -0.088)
    );
    const smirk = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(smirkCurve.getPoints(8)),
      new THREE.LineBasicMaterial({ color: 0x4a1810, linewidth: 2 })
    );
    this.headGroup.add(smirk);

    // --- 2. TORSO & LEAF TUNIC ---
    this.torsoGroup.position.set(0, 0.18, 0);
    this.actorGroup.add(this.torsoGroup);

    // Tapered chest tunic
    const tunicMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.085, 0.15, 12),
      leafTunicMat
    );
    tunicMesh.castShadow = true;
    this.torsoGroup.add(tunicMesh);

    // Serrated scalloped leaf hem at waist
    const leafHem = new THREE.Mesh(
      new THREE.ConeGeometry(0.105, 0.06, 8),
      leafDarkMat
    );
    leafHem.position.y = -0.075;
    leafHem.rotation.x = Math.PI;
    this.torsoGroup.add(leafHem);

    // Leather belt with brass buckle
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.022, 12), beltMat);
    belt.position.y = -0.04;
    this.torsoGroup.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.024, 0.01), buckleMat);
    buckle.position.set(0, -0.04, -0.088);
    this.torsoGroup.add(buckle);

    // --- 3. DRAGONFLY WINGS ---
    // Translucent fluttering wings anchored to upper back
    const wingAnchor = new THREE.Group();
    wingAnchor.position.set(0, 0.04, 0.07);
    this.torsoGroup.add(wingAnchor);

    // Wing geometry: slender elongated blade
    const makeWingMesh = (length: number, width: number) => {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.quadraticCurveTo(width * 0.5, length * 0.4, width * 0.4, length);
      shape.quadraticCurveTo(0, length * 1.05, -width * 0.4, length);
      shape.quadraticCurveTo(-width * 0.5, length * 0.4, 0, 0);
      return new THREE.Mesh(new THREE.ShapeGeometry(shape), wingMat);
    };

    this.leftForewing = makeWingMesh(0.24, 0.065);
    this.leftForewing.rotation.set(-0.25, 0, 1.1);
    wingAnchor.add(this.leftForewing);

    this.leftHindwing = makeWingMesh(0.18, 0.055);
    this.leftHindwing.rotation.set(-0.15, 0, 1.45);
    wingAnchor.add(this.leftHindwing);

    this.rightForewing = makeWingMesh(0.24, 0.065);
    this.rightForewing.rotation.set(-0.25, 0, -1.1);
    wingAnchor.add(this.rightForewing);

    this.rightHindwing = makeWingMesh(0.18, 0.055);
    this.rightHindwing.rotation.set(-0.15, 0, -1.45);
    wingAnchor.add(this.rightHindwing);

    // --- 4. ARMS & HANDS (STRAINED HOIST POSE) ---
    const armGeo = new THREE.CylinderGeometry(0.02, 0.018, 0.14, 8);

    // Left arm
    this.leftArm.position.set(-0.085, 0.05, 0);
    const leftArmMesh = new THREE.Mesh(armGeo, leafTunicMat);
    leftArmMesh.position.y = 0.07;
    this.leftArm.add(leftArmMesh);
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), skinMat);
    leftHand.position.y = 0.14;
    this.leftArm.add(leftHand);
    this.torsoGroup.add(this.leftArm);

    // Right arm
    this.rightArm.position.set(0.085, 0.05, 0);
    const rightArmMesh = new THREE.Mesh(armGeo, leafTunicMat);
    rightArmMesh.position.y = 0.07;
    this.rightArm.add(rightArmMesh);
    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), skinMat);
    rightHand.position.y = 0.14;
    this.rightArm.add(rightHand);
    this.torsoGroup.add(this.rightArm);

    // Default arms hoisted high overhead in a V-pose
    this.leftArm.rotation.set(-0.35, 0, 0.45);
    this.rightArm.rotation.set(-0.35, 0, -0.45);

    // --- 5. LEGS & EXPLORER BOOTS ---
    const legGeo = new THREE.CylinderGeometry(0.022, 0.02, 0.11, 8);

    // Left leg
    this.leftLeg.position.set(-0.045, 0.11, 0);
    const leftLegMesh = new THREE.Mesh(legGeo, leafDarkMat);
    leftLegMesh.position.y = -0.055;
    this.leftLeg.add(leftLegMesh);
    const leftBoot = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.065), bootMat);
    leftBoot.position.set(0, -0.11, -0.015);
    this.leftLeg.add(leftBoot);
    this.actorGroup.add(this.leftLeg);

    // Right leg
    this.rightLeg.position.set(0.045, 0.11, 0);
    const rightLegMesh = new THREE.Mesh(legGeo, leafDarkMat);
    rightLegMesh.position.y = -0.055;
    this.rightLeg.add(rightLegMesh);
    const rightBoot = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.065), bootMat);
    rightBoot.position.set(0, -0.11, -0.015);
    this.rightLeg.add(rightBoot);
    this.actorGroup.add(this.rightLeg);

    // --- 6. OVERSIZED HOISTED FOOD CARGO ---
    // Hoisted above hands (~0.44 above actor center)
    this.foodCargoGroup.position.set(0, 0.46, 0);
    this.actorGroup.add(this.foodCargoGroup);

    // Option A: Oversized cartoon golden French fry
    const fryGeo = new THREE.BoxGeometry(0.12, 0.48, 0.12);
    this.giantFryMesh = new THREE.Mesh(fryGeo, fryMat);
    this.giantFryMesh.rotation.set(0.18, 0.35, Math.PI * 0.48);
    this.giantFryMesh.castShadow = true;
    this.foodCargoGroup.add(this.giantFryMesh);

    // Option B: Plump shiny tomato
    const tomatoGeo = new THREE.SphereGeometry(0.16, 12, 10);
    this.giantTomatoMesh = new THREE.Mesh(tomatoGeo, tomatoMat);
    this.giantTomatoMesh.scale.set(1.15, 0.95, 1.15);
    this.giantTomatoMesh.position.set(0, 0.06, 0);
    this.giantTomatoMesh.castShadow = true;

    // Green tomato stem calyx
    const calyx = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.04, 5), leafDarkMat);
    calyx.position.y = 0.15;
    this.giantTomatoMesh.add(calyx);

    this.giantTomatoMesh.visible = false;
    this.foodCargoGroup.add(this.giantTomatoMesh);

    // --- 7. IMPACT STARBURST VFX ---
    this.starburst = new ImpactStarburst();
    this.group.add(this.starburst.group);

    // Initial state
    this.group.visible = false;

    if (scene) {
      scene.add(this.group);
    }
  }

  /**
   * Toggle which oversized stolen food item the thief carries.
   */
  public setCarriedItemKind(kind: 'fry' | 'tomato'): void {
    this.carryingItemKind = kind;
    this.giantFryMesh.visible = kind === 'fry';
    this.giantTomatoMesh.visible = kind === 'tomato';
  }

  /**
   * Main update routine wired directly to game logic RenderRatPayload.
   */
  public update(dt: number, rat: RenderRatPayload): void {
    this.animTime += dt;
    this.starburst.update(dt);

    if (!rat.active) {
      this.group.visible = false;
      this.wasSlapped = false;
      return;
    }

    this.group.visible = true;

    // --- CHECK SLAPPED TRANSITION ---
    if (rat.slapped && !this.wasSlapped) {
      this.wasSlapped = true;
      this.slapAirTime = 0;

      // Spawn comic bonk starburst at impact position
      const impactPos = new THREE.Vector3(toWorldX(rat.x), 0.35, toWorldZ(rat.y));
      this.starburst.trigger(impactPos);

      // Pinwheel tumbling trajectory launch
      this.pinwheelPos.copy(impactPos);
      const flingDirX = rat.x < 960 ? -3.8 : 3.8;
      this.pinwheelVelocity.set(flingDirX, 5.2, -3.2);

      // Switch to dizzy spiral eyes
      this.normalEyesGroup.visible = false;
      this.dizzyEyesGroup.visible = true;
    }

    if (rat.slapped) {
      // --- BONKED / SLAPPED PINWHEEL TUMBLE ---
      this.slapAirTime += dt;
      this.pinwheelVelocity.y -= 13.5 * dt; // Strong gravity

      this.pinwheelPos.x += this.pinwheelVelocity.x * dt;
      this.pinwheelPos.y += this.pinwheelVelocity.y * dt;
      this.pinwheelPos.z += this.pinwheelVelocity.z * dt;

      this.actorGroup.position.copy(this.pinwheelPos);

      // Wild cartoon pinwheel rotation on all axes
      this.actorGroup.rotation.x += dt * 24;
      this.actorGroup.rotation.y += dt * 18;
      this.actorGroup.rotation.z += dt * 32;

      // Rotate dizzy spiral eyes
      for (const spiral of this.dizzyEyesGroup.children) {
        spiral.rotation.z += dt * 16;
      }

      // Dropped food detaches and hurtles away
      this.foodCargoGroup.position.y += dt * 1.8;
      this.foodCargoGroup.rotation.x += dt * 12;

      // Flap wings erratically
      this.leftForewing.rotation.y = Math.sin(this.animTime * 60) * 0.8;
      this.rightForewing.rotation.y = -Math.sin(this.animTime * 60) * 0.8;

      if (this.pinwheelPos.y < -2.0) {
        this.group.visible = false;
      }
      return;
    }

    // --- ACTIVE SNEAKING & HEIST ON COUNTER ---
    this.wasSlapped = false;
    this.normalEyesGroup.visible = true;
    this.dizzyEyesGroup.visible = false;

    const worldX = toWorldX(rat.x);
    const worldZ = toWorldZ(rat.y);

    // Strained running step bounce
    const stepBob = Math.abs(Math.sin(rat.scurryPhase * 2.2)) * 0.035;
    const worldY = toWorldY(12, 0.02) + stepBob;

    this.actorGroup.position.set(worldX, worldY, worldZ);
    this.actorGroup.rotation.set(0, -rat.angle + Math.PI * 0.5, 0);

    // Strained backward lean under oversized heavy food
    this.torsoGroup.rotation.x = -0.16;
    this.headGroup.rotation.x = 0.12;

    // Food wobble as thief runs
    const foodWobble = Math.sin(rat.scurryPhase * 2.5) * 0.06;
    this.foodCargoGroup.position.set(foodWobble * 0.5, 0.46 + Math.abs(foodWobble) * 0.3, 0);
    this.foodCargoGroup.rotation.z = foodWobble;

    // Running leg stride
    const stride = Math.sin(rat.scurryPhase * 2.4) * 0.75;
    this.leftLeg.rotation.x = stride;
    this.rightLeg.rotation.x = -stride;

    // Strained overhead arm grip
    this.leftArm.rotation.set(-0.35 + foodWobble * 0.4, 0, 0.45);
    this.rightArm.rotation.set(-0.35 - foodWobble * 0.4, 0, -0.45);

    // 45 Hz frantic dragonfly wing fluttering
    const wingFlap = Math.sin(this.animTime * 48) * 0.65;
    this.leftForewing.rotation.y = wingFlap;
    this.leftHindwing.rotation.y = wingFlap * 0.85;
    this.rightForewing.rotation.y = -wingFlap;
    this.rightHindwing.rotation.y = -wingFlap * 0.85;
  }

  public destroy(): void {
    this.starburst.destroy();
    this.giantFryMesh.geometry.dispose();
    this.giantTomatoMesh.geometry.dispose();
  }
}
