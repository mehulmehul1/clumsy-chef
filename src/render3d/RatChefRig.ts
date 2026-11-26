import * as THREE from 'three';
import type { ChefMood } from '../games/ClumsyChef';
import {
  TOON_PALETTE,
  toWorldX,
  toWorldY,
  toWorldZ,
  type KitchenVisualState,
  type RenderHandPayload,
  type RenderItemPayload,
} from './Render3DTypes';
import {
  createHighlightMaterial,
  createOutlineMaterial,
  createToonMaterial,
} from './ToonShaders';

/**
 * Damped harmonic spring for the chef's toque bounce and squish.
 */
class DampedSpring {
  public pos = 0;
  public vel = 0;
  public target = 0;

  constructor(public stiffness = 85, public damping = 9) {}

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    const force = -this.stiffness * (this.pos - this.target) - this.damping * this.vel;
    this.vel += force * clampedDt;
    this.pos += this.vel * clampedDt;
  }

  public impulse(strength: number): void {
    this.vel += strength;
  }
}

/**
 * Articulated 3-joint finger or 2-joint thumb on a cartoon rat paw.
 */
class PawDigit {
  public readonly group = new THREE.Group();
  public readonly joint1 = new THREE.Group();
  public readonly joint2 = new THREE.Group();
  public readonly joint3: THREE.Group | null = null;

  constructor(
    isThumb: boolean,
    segmentLength: number,
    radius: number,
    material: THREE.Material,
    padMaterial: THREE.Material
  ) {
    this.group.add(this.joint1);

    // Segment 1
    const seg1Mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.9, radius, segmentLength, 8),
      material
    );
    seg1Mesh.position.y = segmentLength * 0.5;
    seg1Mesh.castShadow = true;
    this.joint1.add(seg1Mesh);

    // Segment 1 knuckle
    const knuckle1 = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.05, 8, 8), material);
    this.joint1.add(knuckle1);

    // Joint 2
    this.joint2.position.y = segmentLength;
    this.joint1.add(this.joint2);

    const seg2Mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.8, radius * 0.9, segmentLength * 0.9, 8),
      material
    );
    seg2Mesh.position.y = segmentLength * 0.45;
    seg2Mesh.castShadow = true;
    this.joint2.add(seg2Mesh);

    if (!isThumb) {
      // Joint 3 for non-thumb fingers
      this.joint3 = new THREE.Group();
      this.joint3.position.y = segmentLength * 0.9;
      this.joint2.add(this.joint3);

      const tipLength = segmentLength * 0.75;
      const seg3Mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.6, radius * 0.8, tipLength, 8),
        material
      );
      seg3Mesh.position.y = tipLength * 0.5;
      seg3Mesh.castShadow = true;
      this.joint3.add(seg3Mesh);

      // Fingertip pad
      const tipPad = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.85, 8, 8), padMaterial);
      tipPad.position.y = tipLength;
      tipPad.scale.set(1.1, 0.9, 1.2);
      this.joint3.add(tipPad);
    } else {
      // Thumb fingertip pad directly on joint 2
      const thumbTipPad = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 0.95, 8, 8),
        padMaterial
      );
      thumbTipPad.position.y = segmentLength * 0.9;
      thumbTipPad.scale.set(1.15, 0.95, 1.25);
      this.joint2.add(thumbTipPad);
    }
  }

  /**
   * Set flex angles across joints in radians.
   * Negative rotation curls digits downwards into the palm (-Y).
   */
  public setFlex(angle1: number, angle2: number, angle3 = 0, spread = 0): void {
    this.joint1.rotation.x = -angle1;
    this.joint1.rotation.z = spread;
    this.joint2.rotation.x = -angle2;
    if (this.joint3) {
      this.joint3.rotation.x = -angle3;
    }
  }
}

/**
 * Fully articulated vibrant cartoon chef glove with white cuff, player badge, thumb, and 3 fingers.
 */
class RatPaw {
  public readonly group = new THREE.Group();
  public readonly palmMesh: THREE.Mesh;
  public readonly cuffMesh: THREE.Mesh;
  public readonly thumb: PawDigit;
  public readonly indexFinger: PawDigit;
  public readonly middleFinger: PawDigit;
  public readonly ringFinger: PawDigit;

  private currentSplay = 0;
  private currentCurl = 0;

  constructor(public readonly playerId: 1 | 2, colorHex: string) {
    const gloveMat = createToonMaterial(colorHex, { steps: 3 });
    const padMat = createToonMaterial(colorHex, { steps: 3 });
    const coatMat = createToonMaterial(TOON_PALETTE.toqueWhite, { steps: 3 });
    const cuffBandMat = createToonMaterial(colorHex, { steps: 3 });

    // Wrist cuff (soft puffy chef coat sleeve cuff)
    const cuffGroup = new THREE.Group();
    cuffGroup.position.set(0, 0.04, 0.26);
    cuffGroup.rotation.x = Math.PI * 0.5;

    this.cuffMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.18, 16),
      coatMat
    );
    this.cuffMesh.castShadow = true;
    cuffGroup.add(this.cuffMesh);

    const cuffBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.23, 0.06, 16),
      cuffBandMat
    );
    cuffBand.position.y = -0.04;
    cuffGroup.add(cuffBand);
    this.group.add(cuffGroup);

    // Chubby soft cartoon glove palm base
    const palmGeo = new THREE.SphereGeometry(0.25, 14, 12);
    this.palmMesh = new THREE.Mesh(palmGeo, gloveMat);
    this.palmMesh.scale.set(1.05, 0.52, 1.15);
    this.palmMesh.castShadow = true;
    this.group.add(this.palmMesh);

    // Cute Player Badge (P1 / P2) on the back of the glove
    const badgeMat = createToonMaterial('#FFFFFF');
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 16), badgeMat);
    badge.position.set(0, 0.12, 0.02);
    this.group.add(badge);

    // Digits: 1 thumb (2 joints) + 3 fingers (3 joints each) in vibrant glove color
    const isLeft = playerId === 1;
    const thumbX = isLeft ? 0.20 : -0.20;

    this.thumb = new PawDigit(true, 0.16, 0.075, gloveMat, padMat);
    this.thumb.group.position.set(thumbX, -0.02, 0.02);
    this.thumb.group.rotation.set(-Math.PI * 0.45, isLeft ? -0.8 : 0.8, isLeft ? -0.3 : 0.3);
    this.group.add(this.thumb.group);

    // Index finger
    this.indexFinger = new PawDigit(false, 0.18, 0.068, gloveMat, padMat);
    this.indexFinger.group.position.set(isLeft ? 0.14 : -0.14, 0.01, -0.22);
    this.indexFinger.group.rotation.set(-Math.PI * 0.5, 0, isLeft ? -0.12 : 0.12);
    this.group.add(this.indexFinger.group);

    // Middle finger
    this.middleFinger = new PawDigit(false, 0.20, 0.072, gloveMat, padMat);
    this.middleFinger.group.position.set(0, 0.02, -0.25);
    this.middleFinger.group.rotation.set(-Math.PI * 0.5, 0, 0);
    this.group.add(this.middleFinger.group);

    // Ring finger
    this.ringFinger = new PawDigit(false, 0.17, 0.065, gloveMat, padMat);
    this.ringFinger.group.position.set(isLeft ? -0.14 : 0.14, 0.01, -0.22);
    this.ringFinger.group.rotation.set(-Math.PI * 0.5, 0, isLeft ? 0.12 : -0.12);
    this.group.add(this.ringFinger.group);
  }

  /**
   * Update paw animation: anticipation splay, dynamic curling, slap flash, and wobble.
   */
  public update(
    dt: number,
    grabLerp: number,
    heldItemKind: string | null,
    slapFlash: number,
    wobblePhase: number
  ): void {
    // Anticipation: fingers splay outward 15% right before grabbing
    const isAnticipating = grabLerp > 0.01 && grabLerp < 0.28;
    const targetSplay = isAnticipating ? 0.32 : 0.08;
    this.currentSplay = THREE.MathUtils.lerp(this.currentSplay, targetSplay, dt * 18);

    this.currentCurl = THREE.MathUtils.lerp(this.currentCurl, grabLerp, dt * 16);

    // Determine grip profile
    if (heldItemKind) {
      if (heldItemKind.includes('bottle') || heldItemKind.includes('extinguisher') || heldItemKind.includes('cup')) {
        // Cylindrical wrap around bottle/canister
        const curl = 0.4 + this.currentCurl * 0.7;
        this.thumb.setFlex(0.65 * curl, 0.8 * curl, 0, 0.2);
        this.indexFinger.setFlex(0.85 * curl, 0.9 * curl, 0.8 * curl, this.currentSplay);
        this.middleFinger.setFlex(0.9 * curl, 0.95 * curl, 0.85 * curl, 0);
        this.ringFinger.setFlex(0.85 * curl, 0.9 * curl, 0.8 * curl, -this.currentSplay);
      } else if (
        heldItemKind.includes('plate') ||
        heldItemKind.includes('bun') ||
        heldItemKind.includes('patty') ||
        heldItemKind.includes('cheese')
      ) {
        // Flat clamp for plates / burger stacks
        const curl = 0.2 + this.currentCurl * 0.4;
        this.thumb.setFlex(0.4 * curl, 0.5 * curl, 0, 0.15);
        this.indexFinger.setFlex(0.35 * curl, 0.4 * curl, 0.3 * curl, this.currentSplay * 1.2);
        this.middleFinger.setFlex(0.38 * curl, 0.42 * curl, 0.32 * curl, 0);
        this.ringFinger.setFlex(0.35 * curl, 0.4 * curl, 0.3 * curl, -this.currentSplay * 1.2);
      } else {
        // Precision pinch for tomatoes / lettuce / cheese slices
        const curl = 0.5 + this.currentCurl * 0.65;
        this.thumb.setFlex(0.9 * curl, 1.1 * curl, 0, 0.35);
        this.indexFinger.setFlex(1.0 * curl, 1.15 * curl, 0.95 * curl, 0.05);
        this.middleFinger.setFlex(0.6 * curl, 0.65 * curl, 0.5 * curl, -0.15);
        this.ringFinger.setFlex(0.5 * curl, 0.55 * curl, 0.45 * curl, -0.3);
      }
    } else {
      // Natural idle or empty grab curling
      const curl = this.currentCurl * 1.2;
      this.thumb.setFlex(0.6 * curl, 0.75 * curl, 0, 0.15);
      this.indexFinger.setFlex(0.8 * curl, 0.85 * curl, 0.75 * curl, this.currentSplay);
      this.middleFinger.setFlex(0.85 * curl, 0.9 * curl, 0.8 * curl, 0);
      this.ringFinger.setFlex(0.8 * curl, 0.85 * curl, 0.75 * curl, -this.currentSplay);
    }

    // Slap squash & pop scale
    const slapScale = 1.0 + slapFlash * 0.42;
    this.group.scale.set(slapScale, slapScale * (1.0 - slapFlash * 0.25), slapScale);

    // Wobble trembling
    if (wobblePhase !== 0) {
      this.group.rotation.z += Math.sin(wobblePhase) * 0.09;
      this.group.rotation.x += Math.cos(wobblePhase * 1.3) * 0.07;
    }
  }
}

/**
 * Adorable 3D 2-Bone IK Chef Arm with crisp white jacket sleeves, puffy elbow joint, and articulated paw.
 */
class ChefTwoBoneArm {
  public readonly group = new THREE.Group();
  public readonly shoulderMesh: THREE.Mesh;
  public readonly upperArmGroup = new THREE.Group();
  public readonly upperArmMesh: THREE.Mesh;
  public readonly elbowJointMesh: THREE.Mesh;
  public readonly forearmGroup = new THREE.Group();
  public readonly forearmMesh: THREE.Mesh;
  public readonly paw: RatPaw;

  private readonly shoulderPos: THREE.Vector3;
  private readonly isLeft: boolean;

  constructor(
    public readonly playerId: 1 | 2,
    shoulderX: number,
    shoulderY: number,
    shoulderZ: number,
    colorHex: string
  ) {
    this.isLeft = playerId === 1;
    this.shoulderPos = new THREE.Vector3(shoulderX, shoulderY, shoulderZ);

    const coatMat = createToonMaterial(TOON_PALETTE.toqueWhite, { steps: 3 });
    const puffMat = createToonMaterial('#F4ECE1', { steps: 3 });
    const cuffMat = createToonMaterial(colorHex, { steps: 3 });

    // 1. Puffy chef coat shoulder sleeve root
    this.shoulderMesh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), coatMat);
    this.shoulderMesh.position.copy(this.shoulderPos);
    this.shoulderMesh.castShadow = true;
    this.group.add(this.shoulderMesh);

    // 2. Upper arm sleeve cylinder (unit cylinder along Z, scaled and oriented at runtime)
    const upperGeom = new THREE.CylinderGeometry(0.14, 0.18, 1.0, 14);
    upperGeom.translate(0, 0.5, 0); // Base at 0
    upperGeom.rotateX(Math.PI * 0.5); // Align length with +Z
    this.upperArmMesh = new THREE.Mesh(upperGeom, coatMat);
    this.upperArmMesh.castShadow = true;
    this.upperArmGroup.add(this.upperArmMesh);
    this.group.add(this.upperArmGroup);

    // 3. Shaded Elbow Puff Joint sphere
    this.elbowJointMesh = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), puffMat);
    this.elbowJointMesh.castShadow = true;
    this.group.add(this.elbowJointMesh);

    // 4. Forearm sleeve cylinder
    const foreGeom = new THREE.CylinderGeometry(0.12, 0.15, 1.0, 14);
    foreGeom.translate(0, 0.5, 0); // Base at 0
    foreGeom.rotateX(Math.PI * 0.5); // Align length with +Z
    this.forearmMesh = new THREE.Mesh(foreGeom, coatMat);
    this.forearmMesh.castShadow = true;
    this.forearmGroup.add(this.forearmMesh);
    this.group.add(this.forearmGroup);

    // 5. Articulated cartoon paw (Cyan / Coral) with built-in wrist cuff band
    this.paw = new RatPaw(playerId, colorHex);
    this.group.add(this.paw.group);
  }

  public update(
    dt: number,
    handPayload: RenderHandPayload,
    heldItem: RenderItemPayload | null,
    partnerHandPayload?: RenderHandPayload
  ): void {
    const handWorldX = toWorldX(handPayload.x);
    const handWorldZ = toWorldZ(handPayload.y);

    // Dynamic Kitchen Station Surface Height Clearance:
    // GRILL: x in [510, 990], y in [180, 480] -> surface elevation 0.36
    // FRYER: x in [240, 530], y in [180, 410] -> surface elevation 0.42
    // CHOP BOARD: x in [240, 530], y in [390, 635] -> surface elevation 0.20
    // COUNTERTOP: 0.08
    let stationSurface = 0.08;
    const px = handPayload.x;
    const py = handPayload.y;
    if (px >= 510 && px <= 990 && py >= 180 && py <= 480) {
      stationSurface = 0.36;
    } else if (px >= 240 && px <= 530 && py >= 180 && py <= 410) {
      stationSurface = 0.42;
    } else if (px >= 240 && px <= 530 && py >= 390 && py <= 635) {
      stationSurface = 0.20;
    }

    // Dynamic hand elevation: hovers comfortably above station deck, lowers when grabbing
    let handWorldY = stationSurface + (handPayload.grabLerp > 0.4 ? 0.04 : 0.14);
    if (heldItem) {
      handWorldY += 0.06; // extra lift clearance when holding food
    }
    handWorldY += handPayload.slapFlash * 0.45;

    // Hand-to-Hand 3D Height Layering (prevent clipping when hands cross)
    if (partnerHandPayload && this.playerId === 2) {
      const pDist = Math.hypot(handPayload.x - partnerHandPayload.x, handPayload.y - partnerHandPayload.y);
      if (pDist < 120) {
        const overlap = Math.max(0, 1 - pDist / 120);
        handWorldY += overlap * 0.14; // P2 gracefully arches over P1
      }
    }

    const handPos = new THREE.Vector3(handWorldX, handWorldY, handWorldZ);

    // Natural 3D 2-Bone IK with Organic Cartoon Outward Bend
    const shoulderToHand = new THREE.Vector3().subVectors(handPos, this.shoulderPos);
    const reachDist = shoulderToHand.length();
    const mid = new THREE.Vector3().addVectors(this.shoulderPos, handPos).multiplyScalar(0.5);

    // Outward elbow curvature: P1 bends outward left (-X), P2 bends outward right (+X)
    const sideDir = this.isLeft ? -1.0 : 1.0;
    const reachRatio = Math.min(1.0, reachDist / 5.2);
    const bendOut = (1.0 - reachRatio * 0.65) * 1.35;
    const bendUp = (1.0 - reachRatio * 0.5) * 0.42;

    const elX = mid.x + sideDir * bendOut;
    const elY = Math.max(handPos.y + 0.12, mid.y + bendUp + 0.22);
    const elZ = mid.z + (this.isLeft ? 0.2 : -0.2) * (1.0 - reachRatio);
    const elbowPos = new THREE.Vector3(elX, elY, elZ);

    // 1. Orient Upper Arm (Shoulder -> Elbow)
    const upperVec = new THREE.Vector3().subVectors(elbowPos, this.shoulderPos);
    const upperDist = upperVec.length();
    this.upperArmGroup.position.copy(this.shoulderPos);
    if (upperDist > 0.001) {
      this.upperArmGroup.lookAt(elbowPos);
      this.upperArmGroup.scale.set(1, 1, upperDist);
    }

    // 2. Position Elbow Puff Joint
    this.elbowJointMesh.position.copy(elbowPos);

    // 3. Orient Forearm (Elbow -> Hand)
    const foreVec = new THREE.Vector3().subVectors(handPos, elbowPos);
    const foreDist = foreVec.length();
    this.forearmGroup.position.copy(elbowPos);
    if (foreDist > 0.001) {
      this.forearmGroup.lookAt(handPos);
      this.forearmGroup.scale.set(1, 1, foreDist);
    }

    // 4. Position and Rotate Paw
    this.paw.group.position.copy(handPos);
    if (foreDist > 0.001) {
      // Look back at elbow so fingers along -Z point forward toward food
      this.paw.group.lookAt(elbowPos);
      this.paw.group.rotateX(-0.16); // Gentle downward tilt toward food
    }

    // Update paw articulated fingers
    this.paw.update(
      dt,
      handPayload.grabLerp,
      heldItem ? heldItem.kind : null,
      handPayload.slapFlash,
      handPayload.wobblePhase
    );
  }

  public destroy(): void {
    this.upperArmMesh.geometry.dispose();
    this.elbowJointMesh.geometry.dispose();
    this.forearmMesh.geometry.dispose();
    this.shoulderMesh.geometry.dispose();
  }
}

/**
 * Complete 3D Rat Chef Rig:
 * - Peeking Head at bottom counter with anime eyes, twitching nose, whiskers, and jiggling ears.
 * - Pleated Chef Toque with damped harmonic spring bounce and squash.
 * - Dynamic facial mood expressions: happy, sweat, star, dizzy.
 * - P1 & P2 Long Noodle Arms with 3D 2-Bone IK and Articulated Skeletal Paws.
 */
export class RatChefRig {
  public readonly group = new THREE.Group();

  // Head sub-hierarchy
  public readonly headGroup = new THREE.Group();
  public readonly torsoGroup = new THREE.Group();
  public readonly headMesh: THREE.Mesh;
  public readonly noseMesh: THREE.Mesh;
  public readonly leftEarGroup = new THREE.Group();
  public readonly rightEarGroup = new THREE.Group();
  public readonly leftEyePupil: THREE.Mesh;
  public readonly rightEyePupil: THREE.Mesh;
  public readonly toqueGroup = new THREE.Group();
  public readonly toqueMesh: THREE.Mesh;
  public readonly toqueCrown: THREE.Mesh;

  // Mood feature meshes
  private readonly happyMouth: THREE.Line;
  private readonly sweatDrops: THREE.Mesh[] = [];
  private readonly leftStarEye: THREE.Mesh;
  private readonly rightStarEye: THREE.Mesh;
  private readonly leftSpiralEye: THREE.Object3D;
  private readonly rightSpiralEye: THREE.Object3D;
  private readonly dizzyOrbitStars: THREE.Group;

  // Arms
  public readonly p1Arm: ChefTwoBoneArm;
  public readonly p2Arm: ChefTwoBoneArm;

  // Physics springs & timers
  private readonly toqueSpring = new DampedSpring(75, 8.5);
  private noseTwitchTimer = 0;
  private eyeLookTarget = new THREE.Vector3(0, 0.2, 1.0);
  private currentPupilOffset = new THREE.Vector2(0, 0);
  private animTime = 0;

  constructor(scene?: THREE.Scene) {
    // Counter ledge peek root positioned proudly at bottom counter rim
    this.headGroup.position.set(0, 0.42, 4.05);
    this.headGroup.rotation.x = 0.12;
    this.group.add(this.headGroup);

    // --- 1. HEAD BASE MESH ---
    const furMat = createToonMaterial(TOON_PALETTE.ratFur, { steps: 3 });
    const earPinkMat = createToonMaterial(TOON_PALETTE.ratEarPink, { steps: 3 });
    const noseMat = createToonMaterial(TOON_PALETTE.ratNose, { steps: 3 });
    const cheekBlushMat = createToonMaterial('#FFAEA5', { transparent: true, opacity: 0.85 });
    const whiteMat = createHighlightMaterial('#FFFFFF');
    const blackMat = createToonMaterial('#161210');
    const starGoldMat = createHighlightMaterial('#FFDF00');
    const sweatCyanMat = createHighlightMaterial('#00E5FF', 0.85);

    // Teardrop pear-shaped soft-brown fur mesh
    const headGeo = new THREE.SphereGeometry(0.85, 18, 14);
    this.headMesh = new THREE.Mesh(headGeo, furMat);
    this.headMesh.scale.set(0.95, 0.82, 0.92);
    this.headMesh.position.set(0, 0.2, 0);
    this.headMesh.castShadow = true;
    this.headGroup.add(this.headMesh);

    // Snout protrusion
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.55, 12), furMat);
    snout.rotation.x = -Math.PI * 0.45;
    snout.position.set(0, 0.12, -0.58);
    this.headGroup.add(snout);

    // Rosy airbrushed cheeks
    const leftCheek = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), cheekBlushMat);
    leftCheek.position.set(-0.52, 0.08, -0.42);
    leftCheek.scale.set(1.0, 0.6, 0.7);
    this.headGroup.add(leftCheek);

    const rightCheek = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), cheekBlushMat);
    rightCheek.position.set(0.52, 0.08, -0.42);
    rightCheek.scale.set(1.0, 0.6, 0.7);
    this.headGroup.add(rightCheek);

    // Twitching pink nose
    this.noseMesh = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), noseMat);
    this.noseMesh.scale.set(1.2, 0.95, 1.1);
    this.noseMesh.position.set(0, 0.16, -0.85);
    this.headGroup.add(this.noseMesh);

    // Whiskers (3 left, 3 right)
    const whiskerMat = new THREE.LineBasicMaterial({ color: 0x2a1a12, linewidth: 2 });
    for (let side = -1; side <= 1; side += 2) {
      for (let w = 0; w < 3; w++) {
        const angle = (w - 1) * 0.16;
        const pts = [
          new THREE.Vector3(side * 0.18, 0.14, -0.76),
          new THREE.Vector3(
            side * (0.85 + Math.cos(angle) * 0.15),
            0.18 + Math.sin(angle) * 0.14,
            -0.65
          ),
        ];
        const whiskerGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const whisker = new THREE.Line(whiskerGeo, whiskerMat);
        this.headGroup.add(whisker);
      }
    }

    // Large round ears with pink inner surfaces
    const earOuterGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.08, 18);
    const earInnerGeo = new THREE.CircleGeometry(0.42, 16);

    // Left ear
    this.leftEarGroup.position.set(-0.72, 0.78, 0.05);
    this.leftEarGroup.rotation.set(0.18, 0.35, -0.32);
    const leftEarOuter = new THREE.Mesh(earOuterGeo, furMat);
    leftEarOuter.rotation.x = Math.PI * 0.5;
    this.leftEarGroup.add(leftEarOuter);
    const leftEarInner = new THREE.Mesh(earInnerGeo, earPinkMat);
    leftEarInner.position.z = -0.045;
    leftEarInner.rotation.y = Math.PI;
    this.leftEarGroup.add(leftEarInner);
    this.headGroup.add(this.leftEarGroup);

    // Right ear
    this.rightEarGroup.position.set(0.72, 0.78, 0.05);
    this.rightEarGroup.rotation.set(0.18, -0.35, 0.32);
    const rightEarOuter = new THREE.Mesh(earOuterGeo, furMat);
    rightEarOuter.rotation.x = Math.PI * 0.5;
    this.rightEarGroup.add(rightEarOuter);
    const rightEarInner = new THREE.Mesh(earInnerGeo, earPinkMat);
    rightEarInner.position.z = -0.045;
    rightEarInner.rotation.y = Math.PI;
    this.rightEarGroup.add(rightEarInner);
    this.headGroup.add(this.rightEarGroup);

    // --- 2. ANIME EYES & PUPILS ---
    const eyeScleraGeo = new THREE.SphereGeometry(0.24, 14, 12);

    // Left eye sclera
    const leftEye = new THREE.Mesh(eyeScleraGeo, whiteMat);
    leftEye.position.set(-0.28, 0.34, -0.58);
    leftEye.scale.set(1.0, 1.25, 0.7);
    this.headGroup.add(leftEye);

    // Right eye sclera
    const rightEye = new THREE.Mesh(eyeScleraGeo, whiteMat);
    rightEye.position.set(0.28, 0.34, -0.58);
    rightEye.scale.set(1.0, 1.25, 0.7);
    this.headGroup.add(rightEye);

    // Pupils
    const pupilGeo = new THREE.SphereGeometry(0.12, 12, 10);
    this.leftEyePupil = new THREE.Mesh(pupilGeo, blackMat);
    this.leftEyePupil.position.set(-0.28, 0.34, -0.73);
    this.leftEyePupil.scale.set(0.9, 1.15, 0.4);

    const leftGlint = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), whiteMat);
    leftGlint.position.set(-0.04, 0.045, -0.09);
    this.leftEyePupil.add(leftGlint);
    this.headGroup.add(this.leftEyePupil);

    this.rightEyePupil = new THREE.Mesh(pupilGeo, blackMat);
    this.rightEyePupil.position.set(0.28, 0.34, -0.73);
    this.rightEyePupil.scale.set(0.9, 1.15, 0.4);

    const rightGlint = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), whiteMat);
    rightGlint.position.set(-0.04, 0.045, -0.09);
    this.rightEyePupil.add(rightGlint);
    this.headGroup.add(this.rightEyePupil);

    // --- 3. PLEATED CHEF TOQUE ---
    this.toqueGroup.position.set(0, 0.78, 0.02);
    this.headGroup.add(this.toqueGroup);

    // Pleated cylindrical base
    const toqueBaseGeo = new THREE.CylinderGeometry(0.48, 0.42, 0.55, 24);
    this.toqueMesh = new THREE.Mesh(
      toqueBaseGeo,
      createToonMaterial(TOON_PALETTE.toqueWhite, { steps: 3 })
    );
    this.toqueMesh.position.y = 0.28;
    this.toqueMesh.castShadow = true;
    this.toqueGroup.add(this.toqueMesh);

    // Bulging puffy crown
    const crownGeo = new THREE.SphereGeometry(0.68, 16, 12);
    this.toqueCrown = new THREE.Mesh(
      crownGeo,
      createToonMaterial(TOON_PALETTE.toqueWhite, { steps: 3 })
    );
    this.toqueCrown.position.y = 0.68;
    this.toqueCrown.scale.set(1.22, 0.88, 1.18);
    this.toqueCrown.castShadow = true;
    this.toqueGroup.add(this.toqueCrown);

    // Inverted hull outline on toque
    const outlineMat = createOutlineMaterial(TOON_PALETTE.inkOutline, 0.75);
    const toqueOutline = new THREE.Mesh(crownGeo, outlineMat);
    toqueOutline.scale.set(1.26, 0.92, 1.22);
    toqueOutline.position.y = 0.68;
    this.toqueGroup.add(toqueOutline);

    // --- 4. FACIAL MOOD STATES ---
    // A. Happy warm smile mouth
    const smileCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.2, 0.02, -0.74),
      new THREE.Vector3(0, -0.08, -0.78),
      new THREE.Vector3(0.2, 0.02, -0.74)
    );
    this.happyMouth = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(smileCurve.getPoints(12)),
      new THREE.LineBasicMaterial({ color: 0x4a1810, linewidth: 3 })
    );
    this.headGroup.add(this.happyMouth);

    // B. Sweat drops for 'sweat' mood
    for (let i = 0; i < 3; i++) {
      const drop = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), sweatCyanMat);
      drop.rotation.x = Math.PI;
      drop.position.set(-0.48 + i * 0.12, 0.58, -0.42);
      drop.visible = false;
      this.headGroup.add(drop);
      this.sweatDrops.push(drop);
    }

    // C. Golden 4-point star eyes for 'star' mood
    const makeStarMesh = () => {
      const shape = new THREE.Shape();
      const points = 4;
      for (let i = 0; i < points * 2; i++) {
        const r = i % 2 === 0 ? 0.18 : 0.06;
        const a = (i * Math.PI) / points;
        const x = Math.sin(a) * r;
        const y = Math.cos(a) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      shape.closePath();
      const starGeo = new THREE.ShapeGeometry(shape);
      const star = new THREE.Mesh(starGeo, starGoldMat);
      star.visible = false;
      return star;
    };

    this.leftStarEye = makeStarMesh();
    this.leftStarEye.position.set(-0.28, 0.34, -0.75);
    this.headGroup.add(this.leftStarEye);

    this.rightStarEye = makeStarMesh();
    this.rightStarEye.position.set(0.28, 0.34, -0.75);
    this.headGroup.add(this.rightStarEye);

    // D. Spiral eyes for 'dizzy' mood
    const makeSpiralMesh = () => {
      const pts: THREE.Vector3[] = [];
      const turns = 3.5;
      for (let t = 0; t < 60; t++) {
        const theta = (t / 60) * turns * Math.PI * 2;
        const r = (t / 60) * 0.14;
        pts.push(new THREE.Vector3(Math.cos(theta) * r, Math.sin(theta) * r, 0));
      }
      const spiralGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const spiral = new THREE.Line(
        spiralGeo,
        new THREE.LineBasicMaterial({ color: 0x161210, linewidth: 3 })
      );
      spiral.visible = false;
      return spiral;
    };

    this.leftSpiralEye = makeSpiralMesh();
    this.leftSpiralEye.position.set(-0.28, 0.34, -0.75);
    this.headGroup.add(this.leftSpiralEye);

    this.rightSpiralEye = makeSpiralMesh();
    this.rightSpiralEye.position.set(0.28, 0.34, -0.75);
    this.headGroup.add(this.rightSpiralEye);

    // Dizzy orbiting mini stars overhead
    this.dizzyOrbitStars = new THREE.Group();
    this.dizzyOrbitStars.position.set(0, 1.85, 0.1);
    this.dizzyOrbitStars.visible = false;
    for (let s = 0; s < 3; s++) {
      const orbStar = makeStarMesh();
      orbStar.visible = true;
      orbStar.scale.set(0.7, 0.7, 0.7);
      this.dizzyOrbitStars.add(orbStar);
    }
    this.headGroup.add(this.dizzyOrbitStars);

    // --- CHEF TORSO & DOUBLE-BREASTED COAT ---
    this.torsoGroup.position.set(0, -0.05, 4.22);
    this.group.add(this.torsoGroup);

    const coatMat = createToonMaterial(TOON_PALETTE.toqueWhite, { steps: 3 });
    const buttonMat = createToonMaterial('#1E293B');
    const cravatMat = createToonMaterial('#E11D48'); // Classic French red chef cravat

    // 1. Chubby tapered chef coat body
    const bodyGeom = new THREE.CylinderGeometry(0.85, 1.15, 1.15, 18);
    const bodyMesh = new THREE.Mesh(bodyGeom, coatMat);
    bodyMesh.position.y = 0.12;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    this.torsoGroup.add(bodyMesh);

    // 2. Folded red neckerchief / cravat
    const cravatGeom = new THREE.CylinderGeometry(0.55, 0.65, 0.18, 16);
    const cravatMesh = new THREE.Mesh(cravatGeom, cravatMat);
    cravatMesh.position.y = 0.72;
    this.torsoGroup.add(cravatMesh);

    // Knot on cravat
    const knotGeom = new THREE.SphereGeometry(0.12, 10, 10);
    const knotMesh = new THREE.Mesh(knotGeom, cravatMat);
    knotMesh.position.set(0, 0.70, -0.58);
    this.torsoGroup.add(knotMesh);

    // 3. Double-breasted chef coat buttons (4 rows of 2 buttons)
    for (let r = 0; r < 4; r++) {
      const by = 0.52 - r * 0.15;
      [-0.18, 0.18].forEach((bx) => {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), buttonMat);
        btn.position.set(bx, by, -0.88);
        this.torsoGroup.add(btn);
      });
    }

    // 4. Shoulder puffs (sleeve crowns) with P1/P2 color bands
    const leftPuff = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), coatMat);
    leftPuff.position.set(-0.95, 0.22, 4.20);
    this.group.add(leftPuff);

    const leftStripeMat = createToonMaterial(TOON_PALETTE.p1Cyan);
    const leftStripe = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 6, 24), leftStripeMat);
    leftStripe.rotation.x = Math.PI / 2;
    leftStripe.position.set(-0.95, 0.22, 4.20);
    this.group.add(leftStripe);

    const rightPuff = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), coatMat);
    rightPuff.position.set(0.95, 0.22, 4.20);
    this.group.add(rightPuff);

    const rightStripeMat = createToonMaterial(TOON_PALETTE.p2Coral);
    const rightStripe = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 6, 24), rightStripeMat);
    rightStripe.rotation.x = Math.PI / 2;
    rightStripe.position.set(0.95, 0.22, 4.20);
    this.group.add(rightStripe);

    // --- 5. 2-BONE IK ARMS FOR P1 & P2 ---
    // Shoulder roots anchored directly to the chef coat shoulders!
    this.p1Arm = new ChefTwoBoneArm(1, -0.95, 0.22, 4.20, TOON_PALETTE.p1Cyan);
    this.group.add(this.p1Arm.group);

    this.p2Arm = new ChefTwoBoneArm(2, 0.95, 0.22, 4.20, TOON_PALETTE.p2Coral);
    this.group.add(this.p2Arm.group);

    if (scene) {
      scene.add(this.group);
    }
  }

  /**
   * Main animation loop: head tracking, spring physics, mood expressions, and arms.
   */
  public update(
    dt: number,
    state: KitchenVisualState,
    hands: [RenderHandPayload, RenderHandPayload],
    items: RenderItemPayload[]
  ): void {
    this.animTime += dt;

    // --- 1. HEAD BOBBING & NOSE TWITCH ---
    const bobY = Math.sin(this.animTime * 2.8) * 0.025;
    this.headGroup.position.y = 0.38 + bobY;
    this.torsoGroup.position.y = -0.05 + bobY * 0.5;

    this.noseTwitchTimer += dt;
    if (this.noseTwitchTimer > 2.2) {
      const twitch = Math.sin(this.animTime * 32) * 0.02;
      this.noseMesh.position.y = 0.16 + twitch;
      if (this.noseTwitchTimer > 2.8) {
        this.noseTwitchTimer = 0;
      }
    }

    // Ear curious jiggle
    const earJiggle = Math.sin(this.animTime * 3.5) * 0.04;
    this.leftEarGroup.rotation.z = -0.32 + earJiggle;
    this.rightEarGroup.rotation.z = 0.32 - earJiggle;

    // --- 2. PUPIL TRACKING ---
    // Look at fastest moving item on counter, or active hands
    let fastestSpeedSq = 1200;
    let targetX = 0;
    let targetY = 0.2;
    let targetZ = 1.0;

    for (const item of items) {
      const spdSq = item.vx * item.vx + item.vy * item.vy + item.vz * item.vz;
      if (spdSq > fastestSpeedSq) {
        fastestSpeedSq = spdSq;
        targetX = toWorldX(item.x);
        targetY = toWorldY(item.z);
        targetZ = toWorldZ(item.y);
      }
    }

    if (fastestSpeedSq <= 1200) {
      // Default track midpoint of hands or center table
      targetX = (toWorldX(hands[0].x) + toWorldX(hands[1].x)) * 0.5;
      targetZ = (toWorldZ(hands[0].y) + toWorldZ(hands[1].y)) * 0.5;
    }

    this.eyeLookTarget.set(targetX, targetY, targetZ);

    // Compute pupil gaze vector
    const headWorldPos = new THREE.Vector3();
    this.headMesh.getWorldPosition(headWorldPos);
    const toTarget = new THREE.Vector3().subVectors(this.eyeLookTarget, headWorldPos).normalize();

    const gazeX = THREE.MathUtils.clamp(toTarget.x * 0.08, -0.07, 0.07);
    const gazeY = THREE.MathUtils.clamp(toTarget.y * 0.07, -0.06, 0.06);

    this.currentPupilOffset.x = THREE.MathUtils.lerp(this.currentPupilOffset.x, gazeX, dt * 10);
    this.currentPupilOffset.y = THREE.MathUtils.lerp(this.currentPupilOffset.y, gazeY, dt * 10);

    this.leftEyePupil.position.set(-0.28 + this.currentPupilOffset.x, 0.34 + this.currentPupilOffset.y, -0.73);
    this.rightEyePupil.position.set(0.28 + this.currentPupilOffset.x, 0.34 + this.currentPupilOffset.y, -0.73);

    // Head yaw tracks gaze subtly
    this.headGroup.rotation.y = THREE.MathUtils.lerp(
      this.headGroup.rotation.y,
      -toTarget.x * 0.22,
      dt * 6
    );

    // --- 3. TOQUE SPRING PHYSICS ---
    // Slaps & dizzy inject squash; serves & stars inject high bounce
    if (hands[0].slapFlash > 0.8 || hands[1].slapFlash > 0.8) {
      this.toqueSpring.impulse(-4.2);
    } else if (state.chefMood === 'star' || state.highFiveActive) {
      this.toqueSpring.impulse(2.8);
    } else if (state.chefMood === 'dizzy') {
      this.toqueSpring.impulse(-1.8);
    }

    this.toqueSpring.update(dt);

    const toqueSquash = this.toqueSpring.pos;
    const scaleY = THREE.MathUtils.clamp(1.0 + toqueSquash * 0.45, 0.4, 2.2);
    const scaleXZ = THREE.MathUtils.clamp(1.0 - toqueSquash * 0.22, 0.6, 1.8);

    this.toqueGroup.scale.set(scaleXZ, scaleY, scaleXZ);

    // --- 4. FACIAL MOOD STATES ---
    const mood: ChefMood = state.chefMood;

    // Reset visibility
    this.leftEyePupil.visible = true;
    this.rightEyePupil.visible = true;
    this.happyMouth.visible = false;
    this.leftStarEye.visible = false;
    this.rightStarEye.visible = false;
    this.leftSpiralEye.visible = false;
    this.rightSpiralEye.visible = false;
    this.dizzyOrbitStars.visible = false;
    for (const drop of this.sweatDrops) drop.visible = false;

    if (mood === 'happy') {
      this.happyMouth.visible = true;
    } else if (mood === 'sweat') {
      for (let i = 0; i < this.sweatDrops.length; i++) {
        const drop = this.sweatDrops[i];
        drop.visible = true;
        const dropSlide = ((this.animTime * 2.5 + i * 0.35) % 1.0) * 0.22;
        drop.position.y = 0.58 - dropSlide;
      }
    } else if (mood === 'star') {
      this.leftEyePupil.visible = false;
      this.rightEyePupil.visible = false;
      this.leftStarEye.visible = true;
      this.rightStarEye.visible = true;

      const starPulse = 1.0 + Math.sin(this.animTime * 14) * 0.28;
      this.leftStarEye.rotation.z = this.animTime * 4.5;
      this.leftStarEye.scale.set(starPulse, starPulse, 1);
      this.rightStarEye.rotation.z = -this.animTime * 4.5;
      this.rightStarEye.scale.set(starPulse, starPulse, 1);
    } else if (mood === 'dizzy') {
      this.leftEyePupil.visible = false;
      this.rightEyePupil.visible = false;
      this.leftSpiralEye.visible = true;
      this.rightSpiralEye.visible = true;
      this.dizzyOrbitStars.visible = true;

      this.leftSpiralEye.rotation.z = this.animTime * 7;
      this.rightSpiralEye.rotation.z = -this.animTime * 7;

      // Orbiting stars overhead
      const starRadius = 0.65;
      for (let s = 0; s < 3; s++) {
        const star = this.dizzyOrbitStars.children[s];
        const theta = this.animTime * 4.2 + (s * Math.PI * 2) / 3;
        star.position.set(Math.cos(theta) * starRadius, Math.sin(theta * 2) * 0.12, Math.sin(theta) * starRadius);
        star.rotation.z = this.animTime * 6;
      }
    }

    // --- 5. NOODLE ARMS & PAWS UPDATE ---
    const p1Held = items.find((it) => it.heldBy === 1) || null;
    const p2Held = items.find((it) => it.heldBy === 2) || null;

    this.p1Arm.update(dt, hands[0], p1Held, hands[1]);
    this.p2Arm.update(dt, hands[1], p2Held, hands[0]);
  }

  public destroy(): void {
    this.p1Arm.destroy();
    this.p2Arm.destroy();
    this.headMesh.geometry.dispose();
    this.noseMesh.geometry.dispose();
    this.toqueMesh.geometry.dispose();
    this.toqueCrown.geometry.dispose();
  }
}
