import * as THREE from 'three/webgpu';
import type { ChefMood } from '../games/ClumsyChef';
import { Spring1D, Spring3D, SquashVolume } from './AnimationPrinciples';
import {
  HEIGHT_SCALE,
  TOON_PALETTE,
  getItemHeight,
  getPlateStackHeight,
  getPropHoldProfile,
  getStationSurfaceY,
  toWorldX,
  toWorldZ,
  type KitchenVisualState,
  type RenderExtinguisherPayload,
  type RenderHandPayload,
  type RenderItemPayload,
  type RenderPlatePayload,
  type RenderSauceBottlePayload,
} from './Render3DTypes';
import {
  attachOutline,
  createHighlightMaterial,
  createInkOutlineMaterial,
  createToonMaterial,
} from './ToonShaders';

export type AnatomicalGripPose =
  | 'GRIP_OPEN'
  | 'GRIP_PINCH'
  | 'GRIP_CUPPED'
  | 'GRIP_PLATE_RIM'
  | 'GRIP_BOTTLE_SQUEEZE'
  | 'GRIP_HANDLE'
  | 'THUMBS_UP';

/**
 * Chunky articulated 3-joint finger or 2-joint opposable thumb with Spring1D follow-through.
 */
class PawDigit {
  public readonly group = new THREE.Group();
  public readonly joint1 = new THREE.Group();
  public readonly joint2 = new THREE.Group();
  public readonly joint3: THREE.Group | null = null;

  private readonly flexSpring: Spring1D;
  private readonly spreadSpring: Spring1D;

  constructor(
    isThumb: boolean,
    segmentLength: number,
    radius: number,
    material: THREE.Material,
    padMaterial: THREE.Material,
    stiffness = 220
  ) {
    this.flexSpring = new Spring1D(0.14, stiffness, 16);
    this.spreadSpring = new Spring1D(0, stiffness * 0.8, 14);
    this.group.add(this.joint1);

    const seg1Mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.92, radius, segmentLength, 10),
      material
    );
    seg1Mesh.position.y = segmentLength * 0.5;
    seg1Mesh.castShadow = true;
    this.joint1.add(seg1Mesh);

    const knuckle1 = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.05, 8, 8), material);
    this.joint1.add(knuckle1);

    this.joint2.position.y = segmentLength;
    this.joint1.add(this.joint2);

    const seg2Mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.82, radius * 0.92, segmentLength * 0.88, 10),
      material
    );
    seg2Mesh.position.y = segmentLength * 0.44;
    seg2Mesh.castShadow = true;
    this.joint2.add(seg2Mesh);

    if (!isThumb) {
      this.joint3 = new THREE.Group();
      this.joint3.position.y = segmentLength * 0.88;
      this.joint2.add(this.joint3);

      const tipLength = segmentLength * 0.72;
      const seg3Mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.65, radius * 0.82, tipLength, 10),
        material
      );
      seg3Mesh.position.y = tipLength * 0.5;
      seg3Mesh.castShadow = true;
      this.joint3.add(seg3Mesh);

      const tipPad = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.88, 8, 8), padMaterial);
      tipPad.position.y = tipLength;
      tipPad.scale.set(1.1, 0.9, 1.15);
      this.joint3.add(tipPad);
    } else {
      const thumbTipPad = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 0.95, 8, 8),
        padMaterial
      );
      thumbTipPad.position.y = segmentLength * 0.88;
      thumbTipPad.scale.set(1.12, 0.95, 1.2);
      this.joint2.add(thumbTipPad);
    }
  }

  public updateFlex(
    dt: number,
    targetAngle1: number,
    targetAngle2: number,
    targetAngle3 = 0,
    targetSpread = 0
  ): void {
    this.flexSpring.target = targetAngle1;
    this.spreadSpring.target = targetSpread;
    const f1 = this.flexSpring.update(dt);
    const ratio2 = targetAngle1 !== 0 ? targetAngle2 / targetAngle1 : 1.05;
    const ratio3 = targetAngle1 !== 0 ? targetAngle3 / targetAngle1 : 0.85;

    // Negative rotation around X curls digits cleanly downward into palm (-Y)
    this.joint1.rotation.x = -f1;
    this.joint1.rotation.z = this.spreadSpring.update(dt);
    this.joint2.rotation.x = -f1 * ratio2;
    if (this.joint3) {
      this.joint3.rotation.x = -f1 * ratio3;
    }
  }
}

/**
 * Fully articulated 5-digit cartoon chef mitt / paw with velvety dorsal pad, pink palm pad,
 * rolled cuff band, P1/P2 badge, gripSocket, and staggered Disney follow-through springs.
 */
export class RatPaw {
  public readonly group = new THREE.Group();
  public readonly palmMesh: THREE.Mesh;
  public readonly cuffMesh: THREE.Mesh;
  public readonly gripSocket = new THREE.Group();
  public readonly wristSocket = new THREE.Group();

  public readonly thumb: PawDigit;
  public readonly indexFinger: PawDigit;
  public readonly middleFinger: PawDigit;
  public readonly ringFinger: PawDigit;
  public readonly pinkyFinger: PawDigit;

  private readonly squash = new SquashVolume();
  private currentCurl = 0;

  constructor(public readonly playerId: 1 | 2, colorHex: string) {
    const gloveMat = createToonMaterial(colorHex, { glossy: 0.25 });
    const padMat = createToonMaterial(TOON_PALETTE.ratEarPink, { glossy: 0.35 });
    const coatMat = createToonMaterial(TOON_PALETTE.toqueWhite, { glossy: 0.15 });
    const cuffBandMat = createToonMaterial(colorHex, { glossy: 0.4 });

    // 1. Puffy chef sleeve wrist cuff
    const cuffGroup = new THREE.Group();
    cuffGroup.position.set(0, 0.03, 0.24);
    cuffGroup.rotation.x = Math.PI * 0.5;

    this.cuffMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.17, 16),
      coatMat
    );
    this.cuffMesh.castShadow = true;
    attachOutline(this.cuffMesh, 0.016);
    cuffGroup.add(this.cuffMesh);

    const cuffBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.23, 0.06, 16),
      cuffBandMat
    );
    cuffBand.position.y = -0.04;
    cuffGroup.add(cuffBand);
    this.group.add(cuffGroup);

    // Canonical Wrist Cuff Entrance Socket where forearm sleeve terminates seamlessly
    this.wristSocket.name = 'WristSocket';
    this.wristSocket.position.set(0, 0.03, 0.27);
    this.group.add(this.wristSocket);

    // Plump rounded cartoon quilted mitt base + contrasting French stitch oval
    const palmGeo = new THREE.SphereGeometry(0.24, 16, 12);
    this.palmMesh = new THREE.Mesh(palmGeo, gloveMat);
    this.palmMesh.scale.set(1.18, 0.54, 1.02);
    this.palmMesh.castShadow = true;
    attachOutline(this.palmMesh, 0.018);
    this.group.add(this.palmMesh);

    const stitchMat = createToonMaterial('#FFF8EC', { glossy: 0.12 });
    const stitchRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.014, 6, 22), stitchMat);
    stitchRing.rotation.x = Math.PI / 2;
    stitchRing.scale.set(1.12, 0.92, 0.7);
    stitchRing.position.set(0, 0.095, -0.01);
    this.group.add(stitchRing);

    // Subtle soft pink palm pad on underside (-Y)
    const undersidePad = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 8),
      padMat
    );
    undersidePad.scale.set(1.1, 0.28, 0.9);
    undersidePad.position.set(0, -0.09, -0.02);
    this.group.add(undersidePad);

    // Dorsal Player Badge pill
    const badgeMat = createHighlightMaterial('#FFFFFF', 0.96);
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.025, 16), badgeMat);
    badge.position.set(0, 0.13, 0.01);
    this.group.add(badge);

    // Canonical Grip Socket positioned cleanly between pinched thumb & index fingertips (never buried inside palm!)
    this.gripSocket.name = 'GripSocket';
    this.gripSocket.position.set(0, -0.13, -0.20);
    this.group.add(this.gripSocket);

    // 5 Anatomical Digits with staggered spring stiffness (Thumb fastest -> Pinky trails smoothly)
    const isLeft = playerId === 1;
    const thumbX = isLeft ? 0.22 : -0.22;

    this.thumb = new PawDigit(true, 0.11, 0.074, gloveMat, padMat, 270);
    this.thumb.group.position.set(thumbX, -0.02, -0.01);
    this.thumb.group.rotation.set(-Math.PI * 0.44, isLeft ? -0.72 : 0.72, isLeft ? -0.24 : 0.24);
    this.group.add(this.thumb.group);

    this.indexFinger = new PawDigit(false, 0.105, 0.064, gloveMat, padMat, 240);
    this.indexFinger.group.position.set(isLeft ? 0.165 : -0.165, 0.01, -0.19);
    this.indexFinger.group.rotation.set(-Math.PI * 0.5, 0, isLeft ? -0.14 : 0.14);
    this.group.add(this.indexFinger.group);

    this.middleFinger = new PawDigit(false, 0.118, 0.068, gloveMat, padMat, 210);
    this.middleFinger.group.position.set(isLeft ? 0.055 : -0.055, 0.018, -0.21);
    this.middleFinger.group.rotation.set(-Math.PI * 0.5, 0, isLeft ? -0.04 : 0.04);
    this.group.add(this.middleFinger.group);

    this.ringFinger = new PawDigit(false, 0.105, 0.062, gloveMat, padMat, 185);
    this.ringFinger.group.position.set(isLeft ? -0.055 : 0.055, 0.015, -0.205);
    this.ringFinger.group.rotation.set(-Math.PI * 0.5, 0, isLeft ? 0.06 : -0.06);
    this.group.add(this.ringFinger.group);

    this.pinkyFinger = new PawDigit(false, 0.088, 0.056, gloveMat, padMat, 160);
    this.pinkyFinger.group.position.set(isLeft ? -0.16 : 0.16, 0.005, -0.185);
    this.pinkyFinger.group.rotation.set(-Math.PI * 0.5, 0, isLeft ? 0.16 : -0.16);
    this.group.add(this.pinkyFinger.group);
  }

  public resolvePose(heldItemKind: string | null, grabLerp: number, celebrateTimer = 0): AnatomicalGripPose {
    if (celebrateTimer > 0 && grabLerp < 0.35 && !heldItemKind) return 'THUMBS_UP';
    if (!heldItemKind) return 'GRIP_OPEN';
    if (heldItemKind.includes('bottle')) return 'GRIP_BOTTLE_SQUEEZE';
    if (heldItemKind === 'fire-extinguisher') return 'GRIP_HANDLE';
    if (heldItemKind === 'plate') return 'GRIP_PLATE_RIM';
    if (heldItemKind.includes('bun') || heldItemKind.includes('tomato-whole') || heldItemKind.includes('fries') || heldItemKind.includes('drink')) {
      return 'GRIP_CUPPED';
    }
    return 'GRIP_PINCH';
  }

  public update(
    dt: number,
    grabLerp: number,
    heldItemKind: string | null,
    slapFlash: number,
    wobblePhase: number,
    celebrateTimer = 0,
    dizzyTimer = 0
  ): void {
    const isAnticipating = grabLerp > 0.02 && grabLerp < 0.25 && !heldItemKind;
    const splay = isAnticipating ? 0.26 : 0.06;
    this.currentCurl = THREE.MathUtils.lerp(this.currentCurl, grabLerp, Math.min(1, dt * 16));
    const opposeDir = this.playerId === 1 ? -1 : 1;

    const pose = this.resolvePose(heldItemKind, grabLerp, celebrateTimer);

    switch (pose) {
      case 'THUMBS_UP': {
        // Cheerful Thumbs-Up! (Thumb flared back/up, 4 fingers curled tight)
        this.thumb.updateFlex(dt, -0.85, -0.25, 0, -opposeDir * 0.2);
        this.indexFinger.updateFlex(dt, 1.05, 1.15, 0.95, 0);
        this.middleFinger.updateFlex(dt, 1.05, 1.15, 0.95, 0);
        this.ringFinger.updateFlex(dt, 1.05, 1.15, 0.95, 0);
        this.pinkyFinger.updateFlex(dt, 1.05, 1.15, 0.95, 0);
        break;
      }
      case 'GRIP_BOTTLE_SQUEEZE':
      case 'GRIP_HANDLE': {
        // Firm cylindrical barrel wrap
        const c = 0.55 + this.currentCurl * 0.45;
        this.thumb.updateFlex(dt, 0.62 * c, 0.72 * c, 0, opposeDir * 0.28);
        this.indexFinger.updateFlex(dt, 0.80 * c, 0.92 * c, 0.78 * c, splay * 0.5);
        this.middleFinger.updateFlex(dt, 0.84 * c, 0.95 * c, 0.82 * c, 0);
        this.ringFinger.updateFlex(dt, 0.82 * c, 0.92 * c, 0.78 * c, -splay * 0.3);
        this.pinkyFinger.updateFlex(dt, 0.78 * c, 0.88 * c, 0.74 * c, -splay * 0.6);
        break;
      }
      case 'GRIP_PLATE_RIM': {
        // Thumb rests atop ceramic rim while 4 fingers curl gently underneath rim base
        this.thumb.updateFlex(dt, 0.28, 0.32, 0, opposeDir * 0.16);
        this.indexFinger.updateFlex(dt, 0.44, 0.52, 0.44, splay * 1.1);
        this.middleFinger.updateFlex(dt, 0.46, 0.54, 0.46, 0);
        this.ringFinger.updateFlex(dt, 0.44, 0.52, 0.44, -splay * 0.5);
        this.pinkyFinger.updateFlex(dt, 0.40, 0.48, 0.40, -splay * 1.1);
        break;
      }
      case 'GRIP_CUPPED': {
        // Arched round cradle around bun / whole tomato / cup without stabbing down into item
        const c = 0.28 + this.currentCurl * 0.24;
        this.thumb.updateFlex(dt, 0.36 * c, 0.44 * c, 0, opposeDir * 0.26);
        this.indexFinger.updateFlex(dt, 0.40 * c, 0.46 * c, 0.38 * c, splay * 1.2);
        this.middleFinger.updateFlex(dt, 0.42 * c, 0.48 * c, 0.40 * c, 0);
        this.ringFinger.updateFlex(dt, 0.40 * c, 0.46 * c, 0.38 * c, -splay * 0.6);
        this.pinkyFinger.updateFlex(dt, 0.36 * c, 0.42 * c, 0.34 * c, -splay * 1.2);
        break;
      }
      case 'GRIP_PINCH': {
        // Cute chef-rat delicate top-rim pinch (fingertips kiss top surface instead of plunging downward)
        const c = 0.34 + this.currentCurl * 0.26;
        this.thumb.updateFlex(dt, 0.50 * c, 0.56 * c, 0, opposeDir * 0.32);
        this.indexFinger.updateFlex(dt, 0.52 * c, 0.58 * c, 0.48 * c, splay * 0.4);
        this.middleFinger.updateFlex(dt, 0.48 * c, 0.54 * c, 0.44 * c, 0);
        this.ringFinger.updateFlex(dt, 0.20, 0.22, 0.16, -splay * 0.8);
        this.pinkyFinger.updateFlex(dt, 0.14, 0.16, 0.12, -splay * 1.4);
        break;
      }
      case 'GRIP_OPEN':
      default: {
        const c = 0.12 + this.currentCurl * 0.56;
        this.thumb.updateFlex(dt, 0.38 * c, 0.46 * c, 0, opposeDir * 0.20);
        this.indexFinger.updateFlex(dt, 0.52 * c, 0.58 * c, 0.48 * c, splay * 1.2);
        this.middleFinger.updateFlex(dt, 0.54 * c, 0.60 * c, 0.50 * c, splay * 0.2);
        this.ringFinger.updateFlex(dt, 0.52 * c, 0.58 * c, 0.48 * c, -splay * 0.4);
        this.pinkyFinger.updateFlex(dt, 0.48 * c, 0.54 * c, 0.44 * c, -splay * 1.1);
        break;
      }
    }

    // Slap squash pop & expressive cartoon hand scale (1.34x so Chef Paw cleanly dwarfs individual ingredients!)
    this.squash.setSquish(-slapFlash * 0.65);
    this.squash.updateAndApply(this.group, dt, 1.34);

    if (dizzyTimer > 0) {
      this.group.rotation.z += Math.sin(wobblePhase * 1.8) * 0.24;
    } else if (wobblePhase !== 0 && !heldItemKind) {
      this.group.rotation.z += Math.sin(wobblePhase) * 0.04;
    }
  }
}

/**
 * 18-Bone IK Arm Assembly with dynamic shoulder sockets, sleeve, elbow puff, 5-digit paw, and contact shadow.
 */
export class ChefTwoBoneArm {
  public readonly group = new THREE.Group();
  public readonly shoulderGroup = new THREE.Group();
  public readonly shoulderMesh: THREE.Mesh;
  public readonly shoulderStripe: THREE.Mesh;
  public readonly upperArmGroup = new THREE.Group();
  public readonly upperArmMesh: THREE.Mesh;
  public readonly elbowJointMesh: THREE.Mesh;
  public readonly forearmGroup = new THREE.Group();
  public readonly forearmMesh: THREE.Mesh;
  public readonly paw: RatPaw;
  public readonly contactShadow: THREE.Mesh;

  private readonly shoulderPos: THREE.Vector3;
  private readonly isLeft: boolean;
  private currentSurfaceY = 0.06;
  private currentStanceRoll = 0;
  private readonly _wristPos = new THREE.Vector3();

  constructor(
    public readonly playerId: 1 | 2,
    shoulderX: number,
    shoulderY: number,
    shoulderZ: number,
    colorHex: string
  ) {
    this.isLeft = playerId === 1;
    this.shoulderPos = new THREE.Vector3(shoulderX, shoulderY, shoulderZ);

    const coatMat = createToonMaterial(TOON_PALETTE.toqueWhite, { glossy: 0.15 });
    const furArmMat = createToonMaterial(TOON_PALETTE.ratFur, { glossy: 0.14, inkSpeckle: 0.04 });
    const puffMat = createToonMaterial('#EFEAE0', { glossy: 0.15 });
    const stripeMat = createToonMaterial(colorHex, { glossy: 0.4 });

    // 1. Puffy shoulder sleeve root + player stripe band
    this.shoulderGroup.position.copy(this.shoulderPos);
    this.shoulderMesh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), coatMat);
    this.shoulderMesh.castShadow = true;
    attachOutline(this.shoulderMesh, 0.016);
    this.shoulderGroup.add(this.shoulderMesh);

    this.shoulderStripe = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.036, 6, 24), stripeMat);
    this.shoulderStripe.rotation.x = Math.PI / 2;
    this.shoulderGroup.add(this.shoulderStripe);
    this.group.add(this.shoulderGroup);

    // 2. Billowy sculpted linen chef upper sleeve (Lathe profile billowing nicely into elbow cuff)
    const upperPts = [
      new THREE.Vector2(0.20, 0.0),
      new THREE.Vector2(0.245, 0.28),
      new THREE.Vector2(0.255, 0.56),
      new THREE.Vector2(0.20, 0.85),
      new THREE.Vector2(0.155, 1.0),
    ];
    const upperGeom = new THREE.LatheGeometry(upperPts, 14);
    upperGeom.rotateX(Math.PI * 0.5);
    this.upperArmMesh = new THREE.Mesh(upperGeom, coatMat);
    this.upperArmMesh.castShadow = true;
    this.upperArmGroup.add(this.upperArmMesh);
    this.group.add(this.upperArmGroup);

    // 3. Rolled-up chef elbow cuff band hiding elbow seam
    this.elbowJointMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.175, 0.15, 14), puffMat);
    this.elbowJointMesh.rotation.x = Math.PI * 0.5;
    this.elbowJointMesh.castShadow = true;
    const elbowTrim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.022, 6, 16), stripeMat);
    elbowTrim.position.y = 0.04;
    elbowTrim.rotation.x = Math.PI * 0.5;
    this.elbowJointMesh.add(elbowTrim);
    this.group.add(this.elbowJointMesh);

    // 4. Tapered velvety rat-fur forearm emerging cleanly into RatPaw linen cuff
    const forePts = [
      new THREE.Vector2(0.155, 0.0),
      new THREE.Vector2(0.150, 0.35),
      new THREE.Vector2(0.135, 0.72),
      new THREE.Vector2(0.118, 1.0),
    ];
    const foreGeom = new THREE.LatheGeometry(forePts, 14);
    foreGeom.rotateX(Math.PI * 0.5);
    this.forearmMesh = new THREE.Mesh(foreGeom, furArmMat);
    this.forearmMesh.castShadow = true;
    this.forearmGroup.add(this.forearmMesh);
    this.group.add(this.forearmGroup);

    // 5. 5-Digit Skeletal Rat Paw
    this.paw = new RatPaw(playerId, colorHex);
    this.group.add(this.paw.group);

    // 6. Warm-plum vertical AO blob shadow projected cleanly on station surface beneath paws
    const shadowMat = createHighlightMaterial('#2D182F', 0.42);
    shadowMat.depthWrite = false;
    this.contactShadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 22), shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.group.add(this.contactShadow);
  }

  public setShoulderWorld(x: number, y: number, z: number): void {
    this.shoulderPos.set(x, y, z);
    this.shoulderGroup.position.copy(this.shoulderPos);
  }

  public update(
    dt: number,
    handPayload: RenderHandPayload,
    heldKind: string | null,
    partnerHandPayload?: RenderHandPayload,
    stackLayerCount = 0,
    items: RenderItemPayload[] = [],
    plates: RenderPlatePayload[] = [],
    bottles: RenderSauceBottlePayload[] = [],
    extinguisher?: RenderExtinguisherPayload
  ): void {
    const handWorldX = toWorldX(handPayload.x);
    const handWorldZ = toWorldZ(handPayload.y);
    const profile = getPropHoldProfile(heldKind);

    const targetSurface = getStationSurfaceY(handPayload.x, handPayload.y);
    this.currentSurfaceY = THREE.MathUtils.lerp(this.currentSurfaceY, targetSurface, Math.min(1, dt * 16));

    const palmHalfHeight = 0.16;
    const hoverOffset = handPayload.grabLerp > 0.4 ? 0.10 : 0.24;
    let handWorldY = this.currentSurfaceY + palmHalfHeight + hoverOffset;
    if (heldKind) {
      if (profile.stance === 'side-cylinder') {
        handWorldY += 0.50;
      } else if (profile.stance === 'rim-cradle') {
        handWorldY += 0.26;
      } else {
        handWorldY += Math.max(0.32, profile.bottomClearance * 0.85);
      }
    }

    // Collect full 3D volumetric obstacle cylinders across tabletop props, stations & live burger stacks
    interface ObstacleCyl {
      x: number;
      z: number;
      r: number;
      topY: number;
    }
    const obstacles: ObstacleCyl[] = [
      // Soda Fountain cabinet & overhanging crimson canopy (3 spanning cylinders)
      { x: toWorldX(1488) - 0.78, z: toWorldZ(458), r: 0.72, topY: 1.38 },
      { x: toWorldX(1488), z: toWorldZ(458), r: 0.72, topY: 1.38 },
      { x: toWorldX(1488) + 0.78, z: toWorldZ(458), r: 0.72, topY: 1.38 },
      // Kitchen Trash Can & Brass Service Bell
      { x: toWorldX(1738), z: toWorldZ(790), r: 0.64, topY: 0.94 },
      { x: toWorldX(1738), z: toWorldZ(468), r: 0.50, topY: 0.64 },
    ];

    for (const p of plates) {
      if (p.delivering || p.heldBy !== 0) continue;
      const pTop = getStationSurfaceY(p.x, p.y) + 0.09 + getPlateStackHeight(p.layers);
      obstacles.push({ x: toWorldX(p.x), z: toWorldZ(p.y), r: 0.82, topY: pTop });
    }

    for (const it of items) {
      if (it.heldBy !== 0 || it.delivering) continue;
      const base = getStationSurfaceY(it.x, it.y) + Math.max(0, it.z) * HEIGHT_SCALE;
      const itemTop = base + getItemHeight(it.kind);
      const r =
        it.kind.startsWith('drink') ? 0.44 : it.kind === 'tomato-whole' || it.kind === 'bun' ? 0.50 : 0.46;
      obstacles.push({ x: toWorldX(it.x), z: toWorldZ(it.y), r, topY: itemTop });
    }

    for (const b of bottles) {
      if (b.heldBy === 0) {
        obstacles.push({ x: toWorldX(b.x), z: toWorldZ(b.y), r: 0.34, topY: getStationSurfaceY(b.x, b.y) + 1.04 });
      }
    }

    if (extinguisher && extinguisher.enabled !== false && extinguisher.heldBy === 0) {
      obstacles.push({
        x: toWorldX(extinguisher.x),
        z: toWorldZ(extinguisher.y),
        r: 0.42,
        topY: getStationSurfaceY(extinguisher.x, extinguisher.y) + 1.46,
      });
    }

    // 1. Paw & Held-Prop Vertical Clearance Floor (NEVER turned off while grabbing or holding!)
    const heldClearMargin = heldKind ? Math.max(0.22, profile.bottomClearance + 0.08) : 0.22;
    let clearanceLift = 0;
    for (const obs of obstacles) {
      const dh = Math.hypot(handWorldX - obs.x, handWorldZ - obs.z);
      const reach = obs.r + 0.30;
      if (dh < reach) {
        const u = THREE.MathUtils.clamp((reach - dh) / 0.30, 0, 1);
        const smooth = u * u * (3 - 2 * u);
        const reqHandY = obs.topY + heldClearMargin;
        if (reqHandY > handWorldY) {
          clearanceLift = Math.max(clearanceLift, (reqHandY - handWorldY) * smooth);
        }
      }
    }
    handWorldY += clearanceLift;

    // Disney Law #11 Solid Drawing: heavy mega-burger stacks subtly weigh down wrist!
    if (heldKind === 'plate' && stackLayerCount > 0) {
      handWorldY -= Math.min(0.06, stackLayerCount * 0.008);
    }
    handWorldY += handPayload.slapFlash * 0.45;

    // P2 arching height layer when crossing P1
    if (partnerHandPayload && this.playerId === 2) {
      const pDist = Math.hypot(handPayload.x - partnerHandPayload.x, handPayload.y - partnerHandPayload.y);
      if (pDist < 120) {
        handWorldY += (1 - pDist / 120) * 0.22;
      }
    }

    const handPos = new THREE.Vector3(handWorldX, handWorldY, handWorldZ);

    // 2. Initial 2-Bone IK Elbow + Swept Segment-vs-Obstacle Clearance (prevents forearm/elbow from slicing cups, bottles, & burger stacks!)
    const reachDist = this.shoulderPos.distanceTo(handPos);
    const mid = new THREE.Vector3().addVectors(this.shoulderPos, handPos).multiplyScalar(0.5);
    const sideDir = this.isLeft ? -1.0 : 1.0;
    const reachRatio = Math.min(1.0, reachDist / 4.8);
    const bendOut = (1.0 - reachRatio * 0.45) * 1.18;
    const bendUp = (1.0 - reachRatio * 0.30) * 0.56;
    const elbowPos = new THREE.Vector3(
      mid.x + sideDir * bendOut,
      Math.max(handPos.y + 0.16, mid.y + bendUp + 0.48),
      mid.z + (this.isLeft ? 0.14 : -0.14) * (1.0 - reachRatio)
    );

    const closestOnSegXZ = (
      ax: number,
      az: number,
      bx: number,
      bz: number,
      px: number,
      pz: number
    ): { dist: number; t: number } => {
      const abx = bx - ax;
      const abz = bz - az;
      const lenSq = abx * abx + abz * abz;
      const t = lenSq > 1e-6 ? THREE.MathUtils.clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1) : 0;
      const cx = ax + abx * t;
      const cz = az + abz * t;
      return { dist: Math.hypot(px - cx, pz - cz), t };
    };

    const limbRadius = 0.17;
    let elbowLift = 0;
    let handSegLift = 0;
    for (const obs of obstacles) {
      // Forearm segment: elbow -> hand
      const foreHit = closestOnSegXZ(elbowPos.x, elbowPos.z, handPos.x, handPos.z, obs.x, obs.z);
      const foreRange = obs.r + limbRadius;
      if (foreHit.dist < foreRange) {
        const u = THREE.MathUtils.clamp((foreRange - foreHit.dist) / 0.22, 0, 1);
        const feather = u * u * (3 - 2 * u);
        const curSegY = elbowPos.y + (handPos.y - elbowPos.y) * foreHit.t;
        const reqSegY = obs.topY + 0.24;
        if (curSegY < reqSegY) {
          const deficit = (reqSegY - curSegY) * feather;
          elbowLift = Math.max(elbowLift, deficit * (1.25 - 0.30 * foreHit.t));
          handSegLift = Math.max(handSegLift, deficit * Math.min(1, foreHit.t * 1.15));
        }
      }

      // Upper arm segment: shoulder -> elbow
      const upperHit = closestOnSegXZ(this.shoulderPos.x, this.shoulderPos.z, elbowPos.x, elbowPos.z, obs.x, obs.z);
      const upperRange = obs.r + limbRadius;
      if (upperHit.dist < upperRange && upperHit.t > 0.18) {
        const u = THREE.MathUtils.clamp((upperRange - upperHit.dist) / 0.22, 0, 1);
        const feather = u * u * (3 - 2 * u);
        const curSegY = this.shoulderPos.y + (elbowPos.y - this.shoulderPos.y) * upperHit.t;
        const reqSegY = obs.topY + 0.24;
        if (curSegY < reqSegY) {
          const deficit = (reqSegY - curSegY) * feather;
          elbowLift = Math.max(elbowLift, deficit / Math.max(0.30, upperHit.t));
        }
      }
    }

    if (handSegLift > 0 || elbowLift > 0) {
      handPos.y += handSegLift;
      elbowPos.y = Math.max(elbowPos.y + elbowLift, handPos.y + 0.16);
      elbowPos.x += sideDir * Math.min(0.40, elbowLift * 0.22);
    }

    // Contact drop shadow beneath paw
    const clearance = Math.max(0, handPos.y - this.currentSurfaceY);
    this.contactShadow.position.set(handWorldX, this.currentSurfaceY + 0.008, handWorldZ);
    const sScale = THREE.MathUtils.clamp(0.88 + clearance * 0.40, 0.75, 1.55);
    this.contactShadow.scale.set(sScale, sScale, 1);

    const upperDist = this.shoulderPos.distanceTo(elbowPos);
    this.upperArmGroup.position.copy(this.shoulderPos);
    if (upperDist > 0.001) {
      this.upperArmGroup.lookAt(elbowPos);
      this.upperArmGroup.scale.set(1, 1, upperDist);
    }

    this.elbowJointMesh.position.copy(elbowPos);

    // Align paw yaw naturally with the incoming forearm direction so the wrist & cuff never twist sideways!
    this.paw.group.position.copy(handPos);
    const reachDX = handWorldX - this.shoulderPos.x;
    const reachDZ = handWorldZ - this.shoulderPos.z;
    const reachYaw = Math.atan2(-reachDX, -reachDZ);
    const foreDX = handPos.x - elbowPos.x;
    const foreDZ = handPos.z - elbowPos.z;
    const foreYaw = Math.hypot(foreDX, foreDZ) > 0.02 ? Math.atan2(-foreDX, -foreDZ) : reachYaw;
    const yawDiff = Math.atan2(Math.sin(foreYaw - reachYaw), Math.cos(foreYaw - reachYaw));
    const pawYaw = reachYaw + yawDiff * 0.72;

    const anticipatePitch = !heldKind && handPayload.grabLerp > 0.02 && handPayload.grabLerp < 0.25 ? 0.12 : 0;
    const wristPitch =
      (profile.stance === 'rim-cradle' ? -0.05 : handPayload.grabLerp > 0.4 ? -0.15 : -0.09) +
      anticipatePitch;
    // Side-cylinder grip (cups, bottles, extinguisher): roll palm INWARD toward body with thumb UP!
    const targetRoll =
      profile.stance === 'side-cylinder'
        ? this.isLeft
          ? 1.12
          : -1.12
        : (this.isLeft ? 1 : -1) * 0.06;
    this.currentStanceRoll = THREE.MathUtils.lerp(this.currentStanceRoll, targetRoll, Math.min(1, dt * 15));
    this.paw.group.rotation.set(wristPitch, pawYaw, this.currentStanceRoll);

    this.paw.update(
      dt,
      handPayload.grabLerp,
      heldKind,
      handPayload.slapFlash,
      handPayload.wobblePhase,
      handPayload.celebrateTimer ?? 0,
      handPayload.dizzyTimer ?? 0
    );
    this.paw.group.updateMatrixWorld(true);

    // Connect forearm sleeve cleanly INTO the wrist cuff socket (instead of piercing through palm center!)
    this.paw.wristSocket.getWorldPosition(this._wristPos);
    const foreDist = elbowPos.distanceTo(this._wristPos);
    this.forearmGroup.position.copy(elbowPos);
    if (foreDist > 0.001) {
      this.forearmGroup.lookAt(this._wristPos);
      this.forearmGroup.scale.set(1, 1, foreDist);
    }
  }

  public destroy(): void {
    this.upperArmMesh.geometry.dispose();
    this.elbowJointMesh.geometry.dispose();
    this.forearmMesh.geometry.dispose();
    this.shoulderMesh.geometry.dispose();
    this.shoulderStripe.geometry.dispose();
    this.contactShadow.geometry.dispose();
    (this.contactShadow.material as THREE.Material).dispose();
  }
}

/**
 * Complete Ghibli-Styled Chef Rat Rig:
 * - Lateral counter-sliding chubby coat body + red bistro neckerchief.
 * - Velvet blue-grey Rat Head, nose twitch spring, 6 curved whiskers, natural eye blink,
 *   eye-tracking pupils, L/R pink-lined scooped ears on independent springs, and 3-bone Spring Toque.
 * - 4 expressive mood states (happy, sweat, star, dizzy) + 2 x 18-bone IK arms + 5-digit paws.
 */
export class RatChefRig {
  public readonly group = new THREE.Group();
  public readonly headGroup = new THREE.Group();
  public readonly torsoGroup = new THREE.Group();

  public readonly headMesh: THREE.Mesh;
  public readonly noseMesh: THREE.Mesh;
  public readonly leftEarGroup = new THREE.Group();
  public readonly rightEarGroup = new THREE.Group();
  public readonly leftEyePupil: THREE.Mesh;
  public readonly rightEyePupil: THREE.Mesh;
  public readonly leftEyelid: THREE.Mesh;
  public readonly rightEyelid: THREE.Mesh;
  public readonly toqueGroup = new THREE.Group();
  public readonly toqueMesh: THREE.Mesh;
  public readonly toqueCrown: THREE.Mesh;
  private readonly hatBand: THREE.Mesh;
  private readonly toquePleats: THREE.Mesh[] = [];
  private readonly toqueBandMat: ReturnType<typeof createToonMaterial>;
  private readonly crownGroup = new THREE.Group();
  private readonly bandanaGroup = new THREE.Group();
  private readonly bandanaTails: THREE.Mesh[] = [];
  private readonly beretGroup = new THREE.Group();
  private readonly capGroup = new THREE.Group();
  private activeHatId = 'classic';

  private readonly happyMouth: THREE.Mesh;
  private readonly leftBrow: THREE.Mesh;
  private readonly rightBrow: THREE.Mesh;
  private readonly sweatDrops: THREE.Mesh[] = [];
  private readonly leftStarEye: THREE.Mesh;
  private readonly rightStarEye: THREE.Mesh;
  private readonly leftSpiralEye: THREE.Object3D;
  private readonly rightSpiralEye: THREE.Object3D;
  private readonly dizzyOrbitStars: THREE.Group;

  public readonly p1Arm: ChefTwoBoneArm;
  public readonly p2Arm: ChefTwoBoneArm;

  // Disney Follow-Through & Overlapping Springs
  private readonly toqueSpring = new Spring3D(95, 9.5);
  private readonly leftEarSpring = new Spring1D(0, 140, 10);
  private readonly rightEarSpring = new Spring1D(0, 140, 10);
  private readonly noseSpring = new Spring1D(0, 260, 15);
  private blinkTimer = 3.2;
  private blinkPhase = 0;
  private eyeLookTarget = new THREE.Vector3(0, 0.2, 1.0);
  private currentPupilOffset = new THREE.Vector2(0, 0);
  private animTime = 0;
  private chefX = 0;

  constructor(scene?: THREE.Scene) {
    // Tilt head gently up peeking over the front counter edge so glossy eyes, whiskers & pink nose lead the silhouette!
    this.headGroup.position.set(0, 0.72, 4.30);
    this.headGroup.rotation.x = 0.36;
    this.group.add(this.headGroup);

    const furMat = createToonMaterial(TOON_PALETTE.ratFur, { materialPreset: 'fur', glossy: 0.12 });
    const muzzleMat = createToonMaterial(TOON_PALETTE.ratMuzzle, { materialPreset: 'fur', glossy: 0.12 });
    const earPinkMat = createToonMaterial(TOON_PALETTE.ratEarPink, { materialPreset: 'fur', glossy: 0.25 });
    const noseMat = createToonMaterial(TOON_PALETTE.ratNose, { materialPreset: 'porcelain', glossy: 0.92 });
    const cheekBlushMat = createHighlightMaterial('#FF8DA1', 0.65);
    const whiteMat = createHighlightMaterial('#FFFDF8', 1.0);
    const blackMat = createToonMaterial('#161210');
    const starGoldMat = createHighlightMaterial('#FFD54F', 1.0);
    const sweatCyanMat = createHighlightMaterial('#00E5FF', 0.88);
    const whiskerMat = createHighlightMaterial(TOON_PALETTE.inkOutline);

    // 1. Cranium + cream muzzle puff
    this.headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.84, 18, 14), furMat);
    this.headMesh.scale.set(0.96, 0.84, 0.92);
    this.headMesh.position.set(0, 0.2, 0);
    this.headMesh.castShadow = true;
    attachOutline(this.headMesh, 0.022);
    this.headGroup.add(this.headMesh);

    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), muzzleMat);
    muzzle.scale.set(1.08, 0.72, 1.05);
    muzzle.position.set(0, 0.08, -0.58);
    this.headGroup.add(muzzle);

    // Glossy coral-pink button nose
    this.noseMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), noseMat);
    this.noseMesh.position.set(0, 0.16, -0.96);
    this.noseMesh.scale.set(1.15, 0.9, 1.0);
    attachOutline(this.noseMesh, 0.014);
    this.headGroup.add(this.noseMesh);

    // 6 Whiskers (3 per side) using curved Catmull-Rom arcs
    for (let side = -1; side <= 1; side += 2) {
      for (let w = 0; w < 3; w++) {
        const yOff = 0.06 + w * 0.06;
        const spread = (w - 1) * 0.14;
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(side * 0.30, yOff, -0.78),
          new THREE.Vector3(side * 0.72, yOff + 0.04, -0.76),
          new THREE.Vector3(side * 1.12, yOff + spread, -0.62)
        );
        const wMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.012, 5, false), whiskerMat);
        this.headGroup.add(wMesh);
      }
    }

    // Rosy cheek blushes
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), cheekBlushMat);
      cheek.scale.set(1.2, 0.6, 0.45);
      cheek.position.set(side * 0.56, 0.12, -0.60);
      this.headGroup.add(cheek);
    }

    // 2. Iconic +42% Larger Scooped Pink-Lined Rat Ears
    const buildEar = (targetGroup: THREE.Group, side: -1 | 1) => {
      const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.12, 18), furMat);
      outer.rotation.x = Math.PI * 0.44;
      outer.castShadow = true;
      attachOutline(outer, 0.018);
      targetGroup.add(outer);

      const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.135, 16), earPinkMat);
      inner.rotation.x = Math.PI * 0.44;
      inner.position.z = -0.015;
      targetGroup.add(inner);

      targetGroup.position.set(side * 0.88, 0.76, 0.10);
      targetGroup.rotation.z = -side * 0.34;
    };
    buildEar(this.leftEarGroup, -1);
    buildEar(this.rightEarGroup, 1);
    this.headGroup.add(this.leftEarGroup);
    this.headGroup.add(this.rightEarGroup);

    // 3. Expressive Anime Eyes + Blinking Eyelid Hoods + Pupils
    const buildEye = (xPos: number) => {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), whiteMat);
      sclera.scale.set(1.0, 1.12, 0.65);
      sclera.position.set(xPos, 0.34, -0.68);
      this.headGroup.add(sclera);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), blackMat);
      pupil.scale.set(1.0, 1.15, 0.6);
      pupil.position.set(xPos, 0.34, -0.77);
      this.headGroup.add(pupil);

      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), whiteMat);
      glint.position.set(-0.04, 0.045, -0.09);
      pupil.add(glint);

      const glintTiny = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), whiteMat);
      glintTiny.position.set(0.035, -0.03, -0.092);
      pupil.add(glintTiny);

      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.20, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
        furMat
      );
      lid.position.set(xPos, 0.34, -0.68);
      lid.rotation.x = -Math.PI * 0.45;
      lid.scale.set(1.05, 0.05, 0.7);
      lid.visible = false;
      this.headGroup.add(lid);

      return { pupil, lid };
    };
    const lEye = buildEye(-0.28);
    const rEye = buildEye(0.28);
    this.leftEyePupil = lEye.pupil;
    this.rightEyePupil = rEye.pupil;
    this.leftEyelid = lEye.lid;
    this.rightEyelid = rEye.lid;

    // Expressive cartoon eyebrows
    const browGeo = new THREE.BoxGeometry(0.24, 0.055, 0.06);
    this.leftBrow = new THREE.Mesh(browGeo, blackMat);
    this.leftBrow.position.set(-0.30, 0.58, -0.72);
    this.leftBrow.rotation.z = 0.14;
    this.headGroup.add(this.leftBrow);

    this.rightBrow = new THREE.Mesh(browGeo, blackMat);
    this.rightBrow.position.set(0.30, 0.58, -0.72);
    this.rightBrow.rotation.z = -0.14;
    this.headGroup.add(this.rightBrow);

    // 4. Sleek Proportional 3-Bone Spring Chef Toque (perched back so Rat Chef face & ears lead!)
    this.toqueGroup.position.set(0, 0.66, 0.30);
    this.toqueGroup.rotation.x = -0.44;
    this.headGroup.add(this.toqueGroup);
    const toqueMat = createToonMaterial(TOON_PALETTE.toqueWhite, { glossy: 0.14 });
    this.toqueBandMat = createToonMaterial('#E11D48', { glossy: 0.35 });

    this.toqueMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.40, 0.36, 18), toqueMat);
    this.toqueMesh.position.y = 0.18;
    this.toqueMesh.castShadow = true;
    attachOutline(this.toqueMesh, 0.018);
    this.toqueGroup.add(this.toqueMesh);

    // Bistro headband around base of classic toque only (hidden on other hats so it never clips!)
    this.hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.41, 0.09, 18), this.toqueBandMat);
    this.hatBand.position.y = 0.05;
    this.hatBand.castShadow = true;
    this.toqueGroup.add(this.hatBand);

    this.toqueCrown = new THREE.Mesh(new THREE.SphereGeometry(0.50, 18, 14), toqueMat);
    this.toqueCrown.scale.set(1.08, 0.72, 1.08);
    this.toqueCrown.position.y = 0.46;
    this.toqueCrown.castShadow = true;
    attachOutline(this.toqueCrown, 0.018);
    this.toqueGroup.add(this.toqueCrown);

    // 8 puffy pleated crown folds around the toque dome
    const pleatGeo = new THREE.SphereGeometry(0.18, 10, 8);
    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * Math.PI * 2;
      const pleat = new THREE.Mesh(pleatGeo, toqueMat);
      pleat.scale.set(0.85, 1.15, 0.85);
      pleat.position.set(Math.cos(a) * 0.35, 0.39, Math.sin(a) * 0.35);
      this.toquePleats.push(pleat);
      this.toqueGroup.add(pleat);
    }

    // Unlockable Cosmetic Hat 1: Golden Master Crown (golden ring + 5 spikes + front ruby!)
    const goldMat = createToonMaterial('#FACC15', { glossy: 0.85, emissive: '#D97706', emissiveIntensity: 0.14 });
    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.54, 0.24, 16), goldMat);
    crownBase.position.y = 0.22;
    crownBase.castShadow = true;
    attachOutline(crownBase, 0.02);
    this.crownGroup.add(crownBase);
    for (let c = 0; c < 5; c++) {
      const a = (c / 5) * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 6), goldMat);
      tip.position.set(Math.cos(a) * 0.44, 0.46, Math.sin(a) * 0.44);
      tip.castShadow = true;
      attachOutline(tip, 0.015);
      this.crownGroup.add(tip);
    }
    const rubyGem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      createToonMaterial('#E11D48', { glossy: 0.95, emissive: '#FB7185', emissiveIntensity: 0.35 })
    );
    rubyGem.position.set(0, 0.24, -0.57);
    this.crownGroup.add(rubyGem);
    this.crownGroup.visible = false;
    this.toqueGroup.add(this.crownGroup);

    // Unlockable Cosmetic Hat 2: Spicy Bandana (clean orange wrap replacing ribbon + fluttering tails)
    const flameMat = createToonMaterial('#EA580C', { glossy: 0.25 });
    const bandanaWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.575, 0.555, 0.20, 18), flameMat);
    bandanaWrap.position.y = 0.11;
    bandanaWrap.castShadow = true;
    this.bandanaGroup.add(bandanaWrap);
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.44, 6), flameMat);
      tail.position.set(side * 0.18, 0.16, 0.68);
      tail.rotation.set(-1.1, side * 0.3, 0);
      tail.castShadow = true;
      this.bandanaTails.push(tail);
      this.bandanaGroup.add(tail);
    }
    this.bandanaGroup.visible = false;
    this.toqueGroup.add(this.bandanaGroup);

    // Unlockable Cosmetic Hat 3: Michelin Navy Beret
    const navyMat = createToonMaterial('#1E3A8A', { glossy: 0.18 });
    const beretDisc = new THREE.Mesh(new THREE.SphereGeometry(0.66, 18, 12), navyMat);
    beretDisc.scale.set(1.18, 0.34, 1.18);
    beretDisc.position.set(0.06, 0.22, 0.04);
    beretDisc.rotation.z = -0.14;
    beretDisc.castShadow = true;
    attachOutline(beretDisc, 0.02);
    this.beretGroup.add(beretDisc);
    const beretStem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8), goldMat);
    beretStem.position.set(0.08, 0.44, 0.04);
    beretStem.castShadow = true;
    this.beretGroup.add(beretStem);
    this.beretGroup.visible = false;
    this.toqueGroup.add(this.beretGroup);

    // Unlockable Cosmetic Hat 4: Rat Buster Explorer Cap (amber front visor + brown dome)
    const capMat = createToonMaterial('#78350F', { glossy: 0.2 });
    const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.56, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
    capDome.position.y = 0.04;
    capDome.castShadow = true;
    attachOutline(capDome, 0.02);
    this.capGroup.add(capDome);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.44), createToonMaterial('#F59E0B', { glossy: 0.45 }));
    visor.position.set(0, 0.08, -0.54);
    visor.rotation.x = 0.12;
    visor.castShadow = true;
    this.capGroup.add(visor);
    this.capGroup.visible = false;
    this.toqueGroup.add(this.capGroup);

    // 5. Mood Facial Props (Thick Tube Smile, Sweat drops, Star pupils, Mesh Dizzy spirals)
    const mouthCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.16, 0.01, -0.78),
      new THREE.Vector3(0, -0.10, -0.84),
      new THREE.Vector3(0.16, 0.01, -0.78)
    );
    this.happyMouth = new THREE.Mesh(
      new THREE.TubeGeometry(mouthCurve, 12, 0.024, 6, false),
      blackMat
    );
    this.headGroup.add(this.happyMouth);

    const dropGeo = new THREE.ConeGeometry(0.06, 0.18, 8);
    dropGeo.rotateX(Math.PI);
    for (let i = 0; i < 3; i++) {
      const drop = new THREE.Mesh(dropGeo, sweatCyanMat);
      drop.position.set(i === 0 ? -0.68 : i === 1 ? 0.68 : -0.52, 0.6 + i * 0.2, -0.4);
      drop.visible = false;
      this.headGroup.add(drop);
      this.sweatDrops.push(drop);
    }

    const starShape = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? 0.14 : 0.045;
      const a = (i * Math.PI) / 4;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();
    const starGeo = new THREE.ShapeGeometry(starShape);

    this.leftStarEye = new THREE.Mesh(starGeo, starGoldMat);
    this.leftStarEye.position.set(-0.28, 0.34, -0.79);
    this.leftStarEye.visible = false;
    this.headGroup.add(this.leftStarEye);

    this.rightStarEye = new THREE.Mesh(starGeo, starGoldMat);
    this.rightStarEye.position.set(0.28, 0.34, -0.79);
    this.rightStarEye.visible = false;
    this.headGroup.add(this.rightStarEye);

    const makeSpiral = () => {
      const spGroup = new THREE.Group();
      const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 6, 16), blackMat);
      const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.016, 6, 12), blackMat);
      const centerDot = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), this.toqueBandMat);
      spGroup.add(outerRing, innerRing, centerDot);
      spGroup.visible = false;
      return spGroup;
    };
    this.leftSpiralEye = makeSpiral();
    this.leftSpiralEye.position.set(-0.28, 0.34, -0.79);
    this.headGroup.add(this.leftSpiralEye);

    this.rightSpiralEye = makeSpiral();
    this.rightSpiralEye.position.set(0.28, 0.34, -0.79);
    this.headGroup.add(this.rightSpiralEye);

    this.dizzyOrbitStars = new THREE.Group();
    this.dizzyOrbitStars.position.set(0, 1.85, 0.1);
    this.dizzyOrbitStars.visible = false;
    for (let s = 0; s < 3; s++) {
      const os = new THREE.Mesh(starGeo, starGoldMat);
      os.scale.setScalar(0.75);
      this.dizzyOrbitStars.add(os);
    }
    this.headGroup.add(this.dizzyOrbitStars);

    // 6. Chubby Double-Breasted Chef Coat Torso + Red Bistro Neckerchief + Gold Buttons
    this.torsoGroup.position.set(0, -0.05, 4.65);
    this.group.add(this.torsoGroup);
    const coatMat = createToonMaterial(TOON_PALETTE.toqueWhite, { glossy: 0.15 });
    const cravatMat = createToonMaterial('#E11D48', { glossy: 0.25 });
    const goldBtnMat = createToonMaterial('#F59E0B', { glossy: 0.9 });

    const bodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 1.12, 1.15, 18), coatMat);
    bodyMesh.position.y = 0.12;
    bodyMesh.castShadow = true;
    attachOutline(bodyMesh, 0.02);
    this.torsoGroup.add(bodyMesh);

    const cravat = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.18, 16), cravatMat);
    cravat.position.y = 0.72;
    this.torsoGroup.add(cravat);

    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), cravatMat);
    knot.position.set(0, 0.70, -0.58);
    this.torsoGroup.add(knot);

    // Flowing neckerchief tails
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 6), cravatMat);
      tail.position.set(side * 0.12, 0.50, -0.66);
      tail.rotation.z = side * 0.35;
      tail.rotation.x = 0.3;
      this.torsoGroup.add(tail);
    }

    for (let r = 0; r < 4; r++) {
      const by = 0.52 - r * 0.15;
      [-0.19, 0.19].forEach((bx) => {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), goldBtnMat);
        btn.position.set(bx, by, -0.88);
        this.torsoGroup.add(btn);
      });
    }

    // 7. 2 x 18-Bone IK Arms anchored cleanly to lateral-sliding shoulders
    this.p1Arm = new ChefTwoBoneArm(1, -0.92, 0.24, 4.60, TOON_PALETTE.p1Cyan);
    this.p2Arm = new ChefTwoBoneArm(2, 0.92, 0.24, 4.60, TOON_PALETTE.p2Coral);
    this.group.add(this.p1Arm.group);
    this.group.add(this.p2Arm.group);

    if (scene) {
      scene.add(this.group);
    }
  }

  public update(
    dt: number,
    state: KitchenVisualState,
    hands: [RenderHandPayload, RenderHandPayload],
    items: RenderItemPayload[],
    plates?: RenderPlatePayload[],
    bottles?: RenderSauceBottlePayload[],
    extinguisher?: RenderExtinguisherPayload
  ): void {
    const speedScale = state.lastCallActive ? 1.18 : 1.0;
    this.animTime += dt * speedScale;

    // 1. Lateral Counter Shuffle & Shoulder Lean (prevents awkward rubber over-stretch!)
    const h1X = toWorldX(hands[0].x);
    const h2X = toWorldX(hands[1].x);
    const h1Z = toWorldZ(hands[0].y);
    const h2Z = toWorldZ(hands[1].y);

    const targetChefX = THREE.MathUtils.clamp((h1X + h2X) * 0.42, -4.4, 4.4);
    this.chefX = THREE.MathUtils.lerp(this.chefX, targetChefX, Math.min(1, dt * 8));

    const bobY = Math.sin(this.animTime * 2.8) * 0.025;
    const avgReachForward = THREE.MathUtils.clamp((4.5 - (h1Z + h2Z) * 0.5) * 0.08, 0, 0.55);
    this.headGroup.position.set(this.chefX, 0.72 + bobY, 4.30 - avgReachForward * 0.30);
    // Keep torso cleanly behind counter front lip (z=3.66) so chest & buttons never clip countertop
    this.torsoGroup.position.set(this.chefX, 0.05 + bobY * 0.5, 4.66 - avgReachForward * 0.25);

    const bodyYaw = THREE.MathUtils.clamp((h1Z - h2Z) * 0.08, -0.32, 0.32);
    this.torsoGroup.rotation.y = THREE.MathUtils.lerp(this.torsoGroup.rotation.y, bodyYaw, Math.min(1, dt * 8));

    const p1LeanZ = 4.32 - THREE.MathUtils.clamp((4.32 - h1Z) * 0.16, 0, 1.05);
    const p2LeanZ = 4.32 - THREE.MathUtils.clamp((4.32 - h2Z) * 0.16, 0, 1.05);
    this.p1Arm.setShoulderWorld(this.chefX - 0.78, 0.24, p1LeanZ);
    this.p2Arm.setShoulderWorld(this.chefX + 0.78, 0.24, p2LeanZ);

    // 2. Nose Micro-Twitch + Natural Blinking (2.8 - 4.5s)
    this.noseSpring.target = Math.sin(this.animTime * 15) * 0.015;
    this.noseMesh.position.y = 0.16 + this.noseSpring.update(dt, speedScale);

    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkPhase = 0.12;
      this.blinkTimer = 2.8 + Math.random() * 1.7;
    }
    if (this.blinkPhase > 0) {
      this.blinkPhase = Math.max(0, this.blinkPhase - dt);
      const blinkFrac = Math.sin((this.blinkPhase / 0.12) * Math.PI);
      this.leftEyelid.visible = true;
      this.rightEyelid.visible = true;
      this.leftEyelid.scale.y = 0.05 + blinkFrac * 1.15;
      this.rightEyelid.scale.y = 0.05 + blinkFrac * 1.15;
    } else {
      this.leftEyelid.visible = false;
      this.rightEyelid.visible = false;
    }

    // 3. Pupil Tracking & Head Aim
    let fastestSpeedSq = 1200;
    let lookWX = 0;
    let lookWZ = 1.0;
    for (const item of items) {
      const sSq = item.vx * item.vx + item.vy * item.vy;
      if (sSq > fastestSpeedSq) {
        fastestSpeedSq = sSq;
        lookWX = toWorldX(item.x);
        lookWZ = toWorldZ(item.y);
      }
    }
    if (fastestSpeedSq <= 1200) {
      lookWX = (h1X + h2X) * 0.5;
      lookWZ = (h1Z + h2Z) * 0.5;
    }
    this.eyeLookTarget.lerp(new THREE.Vector3(lookWX, 0.2, lookWZ), Math.min(1, dt * 8));
    const headYaw = THREE.MathUtils.clamp((this.eyeLookTarget.x - this.chefX) * 0.08, -0.32, 0.32);
    this.headGroup.rotation.y = THREE.MathUtils.lerp(this.headGroup.rotation.y, -headYaw, Math.min(1, dt * 7));

    const targetPupilX = THREE.MathUtils.clamp((this.eyeLookTarget.x - this.chefX) * 0.015, -0.055, 0.055);
    const targetPupilY = THREE.MathUtils.clamp((this.eyeLookTarget.z - 2.0) * -0.01, -0.04, 0.04);
    this.currentPupilOffset.x = THREE.MathUtils.lerp(this.currentPupilOffset.x, targetPupilX, Math.min(1, dt * 12));
    this.currentPupilOffset.y = THREE.MathUtils.lerp(this.currentPupilOffset.y, targetPupilY, Math.min(1, dt * 12));
    this.leftEyePupil.position.set(-0.28 + this.currentPupilOffset.x, 0.34 + this.currentPupilOffset.y, -0.77);
    this.rightEyePupil.position.set(0.28 + this.currentPupilOffset.x, 0.34 + this.currentPupilOffset.y, -0.77);

    // 4. Spring-Driven Toque Bounce & Moody Ears (Disney Laws #5 & #10)
    const wantedHat = state.chefHat ?? 'classic';
    if (wantedHat !== this.activeHatId) {
      this.activeHatId = wantedHat;
      const showToque = wantedHat === 'classic' || wantedHat === 'spicy-bandana';
      this.toqueMesh.visible = showToque;
      this.toqueCrown.visible = showToque;
      this.hatBand.visible = wantedHat === 'classic';
      for (const pl of this.toquePleats) pl.visible = showToque;
      this.crownGroup.visible = wantedHat === 'gold-crown';
      this.bandanaGroup.visible = wantedHat === 'spicy-bandana';
      this.beretGroup.visible = wantedHat === 'michelin-beret';
      this.capGroup.visible = wantedHat === 'bandit-cap';
      const bandColor =
        wantedHat === 'spicy-bandana'
          ? '#EA580C'
          : wantedHat === 'michelin-beret'
            ? '#1E3A8A'
            : wantedHat === 'bandit-cap'
              ? '#78350F'
              : wantedHat === 'gold-crown'
                ? '#D97706'
                : '#E11D48';
      const uBaseBand = (this.toqueBandMat.userData as { uBase?: { value: THREE.Color } }).uBase;
      if (uBaseBand) {
        uBaseBand.value.set(bandColor);
      }
    }
    if (wantedHat === 'spicy-bandana') {
      this.bandanaTails.forEach((tail, idx) => {
        tail.rotation.x = -1.1 + Math.sin(this.animTime * 9.0 + idx * 1.4) * 0.18;
      });
    }

    const handActivity = (Math.hypot(hands[0].vx, hands[0].vy) + Math.hypot(hands[1].vx, hands[1].vy)) * 0.0005;
    this.toqueSpring.target.y = state.chefMood === 'star' || state.feverActive ? 0.25 : 0;
    this.toqueSpring.target.z = THREE.MathUtils.clamp(-handActivity * 0.25, -0.25, 0.25);
    const tPos = this.toqueSpring.update(dt, speedScale);
    const toqueStretch = THREE.MathUtils.clamp(1 + tPos.y, 0.78, 1.35);
    const toqueSquash = 1 / Math.sqrt(toqueStretch);
    this.toqueGroup.scale.set(toqueSquash, toqueStretch, toqueSquash);
    this.toqueGroup.rotation.z = tPos.z * 0.5;

    // 5. Mood Expressions
    const mood: ChefMood = state.chefMood || 'happy';
    this.leftEyePupil.visible = true;
    this.rightEyePupil.visible = true;
    this.happyMouth.visible = mood === 'happy' || mood === 'star';
    this.leftStarEye.visible = false;
    this.rightStarEye.visible = false;
    this.leftSpiralEye.visible = false;
    this.rightSpiralEye.visible = false;
    this.dizzyOrbitStars.visible = false;
    for (const d of this.sweatDrops) d.visible = false;

    if (mood === 'happy') {
      this.leftBrow.position.y = 0.58;
      this.rightBrow.position.y = 0.58;
      this.leftBrow.rotation.z = 0.12;
      this.rightBrow.rotation.z = -0.12;
      this.leftEarSpring.target = 0.30 - Math.sin(this.animTime * 3.5) * 0.04;
      this.rightEarSpring.target = -0.30 + Math.sin(this.animTime * 3.5) * 0.04;
    } else if (mood === 'sweat') {
      this.leftBrow.position.y = 0.54;
      this.rightBrow.position.y = 0.54;
      this.leftBrow.rotation.z = -0.30;
      this.rightBrow.rotation.z = 0.30;
      this.leftEarSpring.target = 0.78 - Math.sin(this.animTime * 22) * 0.05;
      this.rightEarSpring.target = -0.78 + Math.sin(this.animTime * 22) * 0.05;
      this.sweatDrops.forEach((d, idx) => {
        d.visible = true;
        const cycle = (this.animTime * 2.2 + idx * 0.33) % 1;
        d.position.y = 0.9 - cycle * 0.6;
        d.scale.setScalar(Math.sin(cycle * Math.PI) * 0.95);
      });
    } else if (mood === 'star') {
      this.leftBrow.position.y = 0.66;
      this.rightBrow.position.y = 0.66;
      this.leftBrow.rotation.z = 0.25;
      this.rightBrow.rotation.z = -0.25;
      this.leftEyePupil.visible = false;
      this.rightEyePupil.visible = false;
      this.leftStarEye.visible = true;
      this.rightStarEye.visible = true;
      this.leftStarEye.rotation.z = this.animTime * 5;
      this.rightStarEye.rotation.z = -this.animTime * 5;
      this.leftEarSpring.target = 0.14 - Math.sin(this.animTime * 14) * 0.08;
      this.rightEarSpring.target = -0.14 + Math.sin(this.animTime * 14) * 0.08;
    } else if (mood === 'dizzy') {
      this.leftBrow.position.y = 0.56;
      this.rightBrow.position.y = 0.56;
      this.leftBrow.rotation.z = -0.20;
      this.rightBrow.rotation.z = 0.20;
      this.leftEyePupil.visible = false;
      this.rightEyePupil.visible = false;
      this.leftSpiralEye.visible = true;
      this.rightSpiralEye.visible = true;
      this.dizzyOrbitStars.visible = true;
      this.leftSpiralEye.rotation.z = this.animTime * 7;
      this.rightSpiralEye.rotation.z = -this.animTime * 7;
      for (let s = 0; s < 3; s++) {
        const star = this.dizzyOrbitStars.children[s];
        const th = this.animTime * 4.2 + (s * Math.PI * 2) / 3;
        star.position.set(Math.cos(th) * 0.65, Math.sin(th * 2) * 0.12, Math.sin(th) * 0.65);
        star.rotation.z = this.animTime * 6;
      }
      this.leftEarSpring.target = 0.85 - Math.sin(this.animTime * 5) * 0.14;
      this.rightEarSpring.target = -0.25 - Math.cos(this.animTime * 5) * 0.14;
    }
    this.leftEarGroup.rotation.z = this.leftEarSpring.update(dt, speedScale);
    this.rightEarGroup.rotation.z = this.rightEarSpring.update(dt, speedScale);

    // 6. Articulated Arms & 5-Digit Skeletal Paws
    const findHeld = (handId: 1 | 2): { kind: string | null; stackLayers: number } => {
      const item = items.find((it) => it.heldBy === handId);
      if (item) return { kind: item.kind, stackLayers: 0 };
      const plate = plates?.find((p) => p.heldBy === handId);
      if (plate) return { kind: 'plate', stackLayers: plate.layers.length };
      const bottle = bottles?.find((b) => b.heldBy === handId);
      if (bottle) return { kind: `sauce-bottle-${bottle.kind}`, stackLayers: 0 };
      if (extinguisher && extinguisher.enabled !== false && extinguisher.heldBy === handId) {
        return { kind: 'fire-extinguisher', stackLayers: 0 };
      }
      return { kind: null, stackLayers: 0 };
    };

    const h1 = findHeld(1);
    const h2 = findHeld(2);
    this.p1Arm.update(dt, hands[0], h1.kind, hands[1], h1.stackLayers, items, plates ?? [], bottles ?? [], extinguisher);
    this.p2Arm.update(dt, hands[1], h2.kind, hands[0], h2.stackLayers, items, plates ?? [], bottles ?? [], extinguisher);
  }

  public destroy(): void {
    this.p1Arm.destroy();
    this.p2Arm.destroy();
    this.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
  }
}
