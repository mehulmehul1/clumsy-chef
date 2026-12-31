import * as THREE from 'three/webgpu';
import {
  TOON_PALETTE,
  getStationSurfaceY,
  toWorldX,
  toWorldZ,
  type RenderRatPayload,
} from './Render3DTypes';
import {
  attachOutline,
  createHighlightMaterial,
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
    const starRedMat = createToonMaterial('#FF2E5B');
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

/**
 * LilliputThief (Bandit Street Rat Hazard, Lv 19+):
 * Sleek umber fur (`TOON_PALETTE.banditFur`), black burglar eye mask,
 * knotted red bandana, pink pointy ears, curled whip tail, and rapid scurrying feet.
 * Hoists oversized fries or tomatoes overhead; pinwheels comically when slapped!
 */
export class LilliputThief {
  public readonly group = new THREE.Group();

  // Root actor & contact shadow
  private readonly actorGroup = new THREE.Group();
  private readonly contactShadow: THREE.Mesh;
  private readonly headGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly leftEarGroup = new THREE.Group();
  private readonly rightEarGroup = new THREE.Group();
  private readonly noseMesh: THREE.Mesh;
  private readonly leftBrow: THREE.Mesh;
  private readonly rightBrow: THREE.Mesh;
  private readonly beaniePom: THREE.Mesh;
  private readonly bandanaTailL: THREE.Mesh;
  private readonly bandanaTailR: THREE.Mesh;
  private readonly lootSackGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly whipTailGroup = new THREE.Group();

  // Face features
  private readonly normalEyesGroup = new THREE.Group();
  private readonly dizzyEyesGroup = new THREE.Group();

  // Hoisted oversized food item
  private readonly foodCargoGroup = new THREE.Group();
  private readonly giantFryMesh: THREE.Group;
  private readonly giantTomatoMesh: THREE.Group;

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
    // 1.48x expressive stylized character scale so details pop crisp from the overhead kitchen camera
    this.actorGroup.scale.setScalar(1.48);
    this.group.add(this.actorGroup);

    // Soft warm-plum ground contact shadow beneath scurrying bandit
    const shadowMat = new THREE.MeshBasicNodeMaterial({
      color: 0x4b243f,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(new THREE.CircleGeometry(0.28, 18), shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.group.add(this.contactShadow);

    // --- MATERIALS (Ghibli / Grease-Pencil Street Bandit Rat) ---
    const furMat = createToonMaterial(TOON_PALETTE.banditFur, { inkSpeckle: 0.05 });
    const furHighlightMat = createToonMaterial('#7D4E38', { glossy: 0.2 });
    const cheekMat = createToonMaterial('#C8A286', { glossy: 0.15 });
    const bellyMat = createToonMaterial('#EBD5C1');
    const earPinkMat = createToonMaterial('#FF8DA1', { glossy: 0.25 });
    const noseMat = createToonMaterial('#FF5C80', { glossy: 0.9 });
    const maskMat = createToonMaterial('#191417', { glossy: 0.3 });
    const sweaterDarkMat = createToonMaterial('#252028', { glossy: 0.15 });
    const sweaterCreamMat = createToonMaterial('#F7EDE2', { glossy: 0.1 });
    const bandanaMat = createToonMaterial('#E11D48', { glossy: 0.3 });
    const bandanaTrimMat = createHighlightMaterial('#FDA4AF');
    const sackMat = createToonMaterial('#D6A86E', { inkSpeckle: 0.06 });
    const leatherMat = createToonMaterial('#3E251A', { glossy: 0.4 });
    const brassMat = createToonMaterial('#F59E0B', { glossy: 0.85 });
    const gloveMat = createToonMaterial('#1F242D', { glossy: 0.35 });
    const leafDarkMat = createToonMaterial(TOON_PALETTE.lettuceDark, { glossy: 0.4 });
    const eyeWhiteMat = createHighlightMaterial('#FFFFFF');
    const eyeBlackMat = createToonMaterial('#141013');
    const fryMat = createToonMaterial(TOON_PALETTE.fryPotato, { glossy: 0.35 });
    const tomatoMat = createToonMaterial(TOON_PALETTE.tomatoSkin, { glossy: 0.88, rimStrength: 0.45 });

    // --- 1. EXPRESSIVE BANDIT HEAD, CHEEKS, DOMINO MASK & KNIT BEANIE ---
    this.headGroup.position.set(0, 0.33, -0.02);
    this.actorGroup.add(this.headGroup);

    // Pear-shaped furry cranium
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14), furMat);
    cranium.scale.set(1.04, 0.90, 1.12);
    cranium.castShadow = true;
    attachOutline(cranium, 0.014);
    this.headGroup.add(cranium);

    // Fluffy twin tan cheeks blending organically into arched muzzle bridge
    for (const s of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), cheekMat);
      cheek.scale.set(1.05, 0.82, 0.95);
      cheek.position.set(s * 0.058, -0.028, -0.078);
      this.headGroup.add(cheek);
    }

    const muzzleBridge = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), furHighlightMat);
    muzzleBridge.scale.set(0.88, 0.72, 1.35);
    muzzleBridge.position.set(0, -0.015, -0.105);
    this.headGroup.add(muzzleBridge);

    // Pink twitching button nose + crisp gleam pill
    this.noseMesh = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), noseMat);
    this.noseMesh.scale.set(1.15, 0.9, 1.0);
    this.noseMesh.position.set(0, -0.010, -0.175);
    this.headGroup.add(this.noseMesh);

    const noseShine = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), eyeWhiteMat);
    noseShine.position.set(-0.009, 0.009, -0.022);
    this.noseMesh.add(noseShine);

    // Sculpted domino burglar eye mask (twin oval lenses + bridge)
    const maskBridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.026, 0.03), maskMat);
    maskBridge.position.set(0, 0.028, -0.105);
    this.headGroup.add(maskBridge);
    for (const s of [-1, 1]) {
      const dominoLobe = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.028, 16), maskMat);
      dominoLobe.rotation.x = Math.PI * 0.5;
      dominoLobe.scale.set(1.18, 1.0, 0.86);
      dominoLobe.position.set(s * 0.050, 0.028, -0.098);
      dominoLobe.rotation.z = s * -0.16;
      this.headGroup.add(dominoLobe);
    }

    // Cheeky open smirk + twin buck teeth
    const smirk = new THREE.Mesh(new THREE.TorusGeometry(0.030, 0.007, 6, 12, Math.PI * 0.85), eyeBlackMat);
    smirk.rotation.set(Math.PI * 0.42, 0, Math.PI * 1.08);
    smirk.position.set(0, -0.048, -0.125);
    this.headGroup.add(smirk);

    for (const s of [-1, 1]) {
      const buckTooth = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.022, 0.012), eyeWhiteMat);
      buckTooth.position.set(s * 0.012, -0.054, -0.145);
      buckTooth.rotation.x = 0.14;
      this.headGroup.add(buckTooth);
    }

    // Expressive angled mischievous eyebrows
    const browGeo = new THREE.BoxGeometry(0.046, 0.012, 0.014);
    this.leftBrow = new THREE.Mesh(browGeo, leatherMat);
    this.leftBrow.position.set(-0.048, 0.068, -0.112);
    this.leftBrow.rotation.z = -0.28;
    this.headGroup.add(this.leftBrow);

    this.rightBrow = new THREE.Mesh(browGeo, leatherMat);
    this.rightBrow.position.set(0.048, 0.068, -0.112);
    this.rightBrow.rotation.z = 0.28;
    this.headGroup.add(this.rightBrow);

    // Striped Burglar Knit Beanie + ribbed cuff + bouncy pom-pom
    const beanieDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.104, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      sweaterDarkMat
    );
    beanieDome.position.set(0, 0.038, 0.008);
    beanieDome.rotation.x = 0.18;
    attachOutline(beanieDome, 0.012);
    this.headGroup.add(beanieDome);

    const beanieStripe = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.013, 8, 20), sweaterCreamMat);
    beanieStripe.rotation.x = Math.PI * 0.5 + 0.18;
    beanieStripe.position.set(0, 0.082, 0.016);
    this.headGroup.add(beanieStripe);

    const beanieCuff = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.020, 8, 22), sweaterDarkMat);
    beanieCuff.rotation.x = Math.PI * 0.5 + 0.18;
    beanieCuff.position.set(0, 0.045, 0.008);
    this.headGroup.add(beanieCuff);

    this.beaniePom = new THREE.Mesh(new THREE.SphereGeometry(0.030, 10, 8), bandanaMat);
    this.beaniePom.position.set(0, 0.152, 0.042);
    attachOutline(this.beaniePom, 0.010);
    this.headGroup.add(this.beaniePom);

    // Scooped dish rat ears (left ear has scrappy street-rat notch!)
    for (const [side, earGrp] of [
      [-1, this.leftEarGroup],
      [1, this.rightEarGroup],
    ] as const) {
      earGrp.position.set(side * 0.098, 0.086, 0.016);
      earGrp.rotation.set(0.28, side * -0.25, side * -0.46);

      const earOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.054, 0.020, 16), furMat);
      earOuter.rotation.x = Math.PI * 0.5;
      attachOutline(earOuter, 0.009);
      earGrp.add(earOuter);

      const earInner = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.036, 0.024, 14), earPinkMat);
      earInner.rotation.x = Math.PI * 0.5;
      earInner.position.z = -0.003;
      earGrp.add(earInner);

      if (side === -1) {
        // Scrappy notched ear nick for bandit personality
        const nick = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.028), leatherMat);
        nick.position.set(-0.048, 0.022, 0);
        nick.rotation.z = 0.5;
        earGrp.add(nick);
      }
      this.headGroup.add(earGrp);
    }

    // Gleaming cheeky bandit eyes + dual Ghibli catchlights
    this.headGroup.add(this.normalEyesGroup);
    for (const s of [-1, 1]) {
      const eyeWhite = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), eyeWhiteMat);
      eyeWhite.scale.set(0.95, 1.15, 0.45);
      eyeWhite.position.set(s * 0.046, 0.028, -0.114);
      this.normalEyesGroup.add(eyeWhite);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 8), eyeBlackMat);
      pupil.position.set(s * 0.046, 0.028, -0.126);
      this.normalEyesGroup.add(pupil);

      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 6), eyeWhiteMat);
      glint.position.set(s * 0.046 - 0.006, 0.035, -0.136);
      this.normalEyesGroup.add(glint);
    }

    // Dizzy spinning rings (on bonk)
    this.headGroup.add(this.dizzyEyesGroup);
    this.dizzyEyesGroup.visible = false;
    for (const s of [-1, 1]) {
      const dizzyRing = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 6, 16), eyeWhiteMat);
      dizzyRing.position.set(s * 0.046, 0.028, -0.125);
      const innerDot = new THREE.Mesh(new THREE.SphereGeometry(0.010, 6, 6), bandanaMat);
      innerDot.position.z = 0.003;
      dizzyRing.add(innerDot);
      this.dizzyEyesGroup.add(dizzyRing);
    }

    // 6 Curved Bandit Whiskers (3 per cheek)
    const whiskerGeo = new THREE.CylinderGeometry(0.0032, 0.0014, 0.135, 6);
    whiskerGeo.rotateZ(Math.PI * 0.5);
    for (const s of [-1, 1]) {
      for (const [dy, ry] of [
        [-0.016, 0.14],
        [0.0, 0.0],
        [0.016, -0.14],
      ]) {
        const whisker = new THREE.Mesh(whiskerGeo, eyeBlackMat);
        whisker.position.set(s * 0.095, -0.020 + dy, -0.132);
        whisker.rotation.set(0, s * -0.26, ry * s);
        this.headGroup.add(whisker);
      }
    }

    // --- 2. STRIPED BURGLAR TUNIC TORSO, BANDANA, UTILITY BELT, LOOT SACK & WHIP TAIL ---
    this.torsoGroup.position.set(0, 0.18, 0);
    this.actorGroup.add(this.torsoGroup);

    // Chubby hunched striped sweater torso
    const torsoMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.104, 0.18, 16), sweaterDarkMat);
    torsoMesh.castShadow = true;
    attachOutline(torsoMesh, 0.013);
    this.torsoGroup.add(torsoMesh);

    // Cream French-burglar horizontal tunic stripes
    for (const sy of [-0.045, 0.0, 0.045]) {
      const rTop = THREE.MathUtils.lerp(0.104, 0.076, (sy + 0.09) / 0.18);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(rTop + 0.004, rTop + 0.006, 0.022, 16), sweaterCreamMat);
      stripe.position.y = sy;
      this.torsoGroup.add(stripe);
    }

    // Furry chest tuft peeking above collar
    const chestTuft = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), bellyMat);
    chestTuft.scale.set(0.95, 0.75, 0.55);
    chestTuft.position.set(0, 0.068, -0.055);
    this.torsoGroup.add(chestTuft);

    // Crimson knotted bandit bandana + front knot + flapping twin tails
    const bandanaCollar = new THREE.Mesh(new THREE.TorusGeometry(0.080, 0.020, 8, 20), bandanaMat);
    bandanaCollar.rotation.x = Math.PI * 0.5;
    bandanaCollar.position.y = 0.080;
    this.torsoGroup.add(bandanaCollar);

    const bandanaKnot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), bandanaMat);
    bandanaKnot.position.set(0.012, 0.066, 0.082);
    this.torsoGroup.add(bandanaKnot);

    this.bandanaTailL = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.11, 6), bandanaMat);
    this.bandanaTailL.position.set(-0.012, 0.062, 0.112);
    this.bandanaTailL.rotation.set(-1.12, 0, 0.32);
    this.torsoGroup.add(this.bandanaTailL);

    this.bandanaTailR = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.095, 6), bandanaTrimMat);
    this.bandanaTailR.position.set(0.036, 0.058, 0.106);
    this.bandanaTailR.rotation.set(-1.05, 0, -0.38);
    this.torsoGroup.add(this.bandanaTailR);

    // Leather utility belt + brass buckle + coin pouch
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.100, 0.015, 6, 18), leatherMat);
    belt.rotation.x = Math.PI * 0.5;
    belt.position.y = -0.055;
    this.torsoGroup.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.028, 0.016), brassMat);
    buckle.position.set(0, -0.055, -0.104);
    this.torsoGroup.add(buckle);

    const sidePouch = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), brassMat);
    sidePouch.scale.set(0.95, 1.15, 0.85);
    sidePouch.position.set(-0.102, -0.058, -0.015);
    attachOutline(sidePouch, 0.008);
    this.torsoGroup.add(sidePouch);

    // Bulging Canvas Thief Loot Sack slung across shoulder/back
    this.lootSackGroup.position.set(0.095, 0.01, 0.075);
    this.lootSackGroup.rotation.set(0.25, 0, -0.35);
    const sackBody = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), sackMat);
    sackBody.scale.set(0.95, 1.18, 0.88);
    sackBody.castShadow = true;
    attachOutline(sackBody, 0.011);
    this.lootSackGroup.add(sackBody);

    const sackTie = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.009, 6, 12), leatherMat);
    sackTie.rotation.x = Math.PI * 0.5;
    sackTie.position.y = 0.078;
    this.lootSackGroup.add(sackTie);

    const sackFlap = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.048, 8), sackMat);
    sackFlap.rotation.x = Math.PI;
    sackFlap.position.y = 0.098;
    this.lootSackGroup.add(sackFlap);
    this.torsoGroup.add(this.lootSackGroup);

    // Tapered expressive S-curve whip tail
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.06, 0.085),
      new THREE.Vector3(0.04, -0.045, 0.21),
      new THREE.Vector3(0.10, 0.035, 0.30),
      new THREE.Vector3(0.02, 0.13, 0.33),
    ]);
    const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 16, 0.015, 8, false), earPinkMat);
    attachOutline(tailMesh, 0.007);
    this.whipTailGroup.add(tailMesh);
    this.torsoGroup.add(this.whipTailGroup);

    // --- 3. SWEATER SLEEVES & FINGERED THIEF GLOVES (HOISTING CARGO) ---
    const armGeo = new THREE.CylinderGeometry(0.024, 0.022, 0.16, 10);
    for (const [side, armGrp] of [
      [-1, this.leftArm],
      [1, this.rightArm],
    ] as const) {
      armGrp.position.set(side * 0.095, 0.055, 0);
      const sleeve = new THREE.Mesh(armGeo, sweaterDarkMat);
      sleeve.position.y = 0.08;
      armGrp.add(sleeve);

      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.008, 6, 12), sweaterCreamMat);
      cuff.rotation.x = Math.PI * 0.5;
      cuff.position.y = 0.14;
      armGrp.add(cuff);

      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), gloveMat);
      glove.position.y = 0.165;
      attachOutline(glove, 0.008);
      armGrp.add(glove);

      // Tiny thumb bump on glove
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), gloveMat);
      thumb.position.set(-side * 0.024, 0.165, -0.015);
      armGrp.add(thumb);

      this.torsoGroup.add(armGrp);
    }

    this.leftArm.rotation.set(-0.35, 0, 0.45);
    this.rightArm.rotation.set(-0.35, 0, -0.45);

    // --- 4. RAPID SCURRYING HIND LEGS & BUCKLED BANDIT BOOTS ---
    const legGeo = new THREE.CylinderGeometry(0.026, 0.022, 0.10, 10);
    for (const [side, legGrp] of [
      [-1, this.leftLeg],
      [1, this.rightLeg],
    ] as const) {
      legGrp.position.set(side * 0.054, 0.10, 0);
      const legMesh = new THREE.Mesh(legGeo, furMat);
      legMesh.position.y = -0.05;
      legGrp.add(legMesh);

      const bootCuff = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.009, 6, 12), leatherMat);
      bootCuff.rotation.x = Math.PI * 0.5;
      bootCuff.position.y = -0.082;
      legGrp.add(bootCuff);

      const bootBody = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.036, 0.082), leatherMat);
      bootBody.position.set(0, -0.104, -0.020);
      attachOutline(bootBody, 0.008);
      legGrp.add(bootBody);

      const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.023, 8, 8), leatherMat);
      toeCap.position.set(0, -0.106, -0.058);
      legGrp.add(toeCap);

      this.actorGroup.add(legGrp);
    }

    // --- 5. OVERSIZED HOISTED FOOD CARGO (DETAILED GOLDEN FRY OR HEIRLOOM TOMATO) ---
    this.foodCargoGroup.position.set(0, 0.48, 0);
    this.actorGroup.add(this.foodCargoGroup);

    this.giantFryMesh = new THREE.Group();
    const fryBody = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.44, 0.11), fryMat);
    fryBody.castShadow = true;
    attachOutline(fryBody, 0.014);
    this.giantFryMesh.add(fryBody);
    const toastTip = new THREE.Mesh(
      new THREE.BoxGeometry(0.114, 0.075, 0.114),
      createToonMaterial('#B86214')
    );
    toastTip.position.y = 0.19;
    this.giantFryMesh.add(toastTip);
    this.giantFryMesh.rotation.set(0.18, 0.35, Math.PI * 0.48);
    this.foodCargoGroup.add(this.giantFryMesh);

    this.giantTomatoMesh = new THREE.Group();
    const tomatoBody = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12), tomatoMat);
    tomatoBody.scale.set(1.12, 0.90, 1.12);
    tomatoBody.position.set(0, 0.05, 0);
    tomatoBody.castShadow = true;
    attachOutline(tomatoBody, 0.014);
    this.giantTomatoMesh.add(tomatoBody);

    // 5 smooth outward calyx petals seated cleanly on top of tomato (zero clipping)
    const leafGeo = new THREE.SphereGeometry(0.042, 8, 6);
    leafGeo.scale(1.5, 0.28, 0.55);
    for (let i = 0; i < 5; i++) {
      const ang = (i * Math.PI * 2) / 5;
      const leaf = new THREE.Mesh(leafGeo, leafDarkMat);
      leaf.position.set(Math.cos(ang) * 0.055, 0.185, Math.sin(ang) * 0.055);
      leaf.rotation.y = -ang;
      leaf.rotation.z = -0.25;
      this.giantTomatoMesh.add(leaf);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.06, 6), leafDarkMat);
    stem.position.set(0.008, 0.21, 0);
    stem.rotation.z = -0.22;
    this.giantTomatoMesh.add(stem);

    this.giantTomatoMesh.visible = false;
    this.foodCargoGroup.add(this.giantTomatoMesh);

    // --- 6. IMPACT STARBURST VFX ---
    this.starburst = new ImpactStarburst();
    this.group.add(this.starburst.group);

    this.group.visible = false;

    if (scene) {
      scene.add(this.group);
    }
  }

  public setCarriedItemKind(kind: 'fry' | 'tomato'): void {
    this.carryingItemKind = kind;
    this.giantFryMesh.visible = kind === 'fry';
    this.giantTomatoMesh.visible = kind === 'tomato';
  }

  public update(dt: number, rat: RenderRatPayload): void {
    this.animTime += dt;
    this.starburst.update(dt);

    if (!rat.active) {
      this.group.visible = false;
      this.wasSlapped = false;
      return;
    }

    this.group.visible = true;

    if (rat.slapped && !this.wasSlapped) {
      this.wasSlapped = true;
      this.slapAirTime = 0;

      const surfY = getStationSurfaceY(rat.x, rat.y);
      const impactPos = new THREE.Vector3(toWorldX(rat.x), surfY + 0.42, toWorldZ(rat.y));
      this.starburst.trigger(impactPos);

      this.pinwheelPos.copy(impactPos);
      const flingDirX = rat.x < 960 ? -4.0 : 4.0;
      this.pinwheelVelocity.set(flingDirX, 5.6, -3.4);

      this.normalEyesGroup.visible = false;
      this.dizzyEyesGroup.visible = true;
      this.contactShadow.visible = false;
    }

    if (rat.slapped) {
      this.slapAirTime += dt;
      this.pinwheelVelocity.y -= 13.5 * dt;

      this.pinwheelPos.x += this.pinwheelVelocity.x * dt;
      this.pinwheelPos.y += this.pinwheelVelocity.y * dt;
      this.pinwheelPos.z += this.pinwheelVelocity.z * dt;

      this.actorGroup.position.copy(this.pinwheelPos);

      this.actorGroup.rotation.x += dt * 24;
      this.actorGroup.rotation.y += dt * 18;
      this.actorGroup.rotation.z += dt * 32;

      for (const spiral of this.dizzyEyesGroup.children) {
        spiral.rotation.z += dt * 16;
      }

      this.foodCargoGroup.position.y += dt * 1.8;
      this.foodCargoGroup.rotation.x += dt * 12;

      if (this.pinwheelPos.y < -2.0) {
        this.group.visible = false;
      }
      return;
    }

    // Active sneaky Bandit Street Rat scurry grounded cleanly on exact kitchen station deck
    this.wasSlapped = false;
    this.normalEyesGroup.visible = true;
    this.dizzyEyesGroup.visible = false;
    this.contactShadow.visible = true;

    const worldX = toWorldX(rat.x);
    const worldZ = toWorldZ(rat.y);
    const surfY = getStationSurfaceY(rat.x, rat.y);

    const stepBob = Math.abs(Math.sin(rat.scurryPhase * 2.6)) * 0.042;
    const worldY = surfY + 0.034 + stepBob;

    this.actorGroup.position.set(worldX, worldY, worldZ);
    this.actorGroup.rotation.set(0, -rat.angle + Math.PI * 0.5, 0);

    this.contactShadow.position.set(worldX, surfY + 0.008, worldZ);
    const shScale = THREE.MathUtils.clamp(1.0 + stepBob * 2.2, 0.9, 1.25);
    this.contactShadow.scale.set(shScale, shScale, 1);

    // Sneaky forward hunch + head bob + nose twitch + bandana & loot-sack jiggle
    this.torsoGroup.rotation.x = -0.22;
    this.headGroup.rotation.x = 0.18 + Math.sin(rat.scurryPhase * 5.2) * 0.05;
    this.noseMesh.position.y = -0.010 + Math.sin(this.animTime * 22) * 0.004;
    this.beaniePom.rotation.z = Math.sin(rat.scurryPhase * 5.0) * 0.22;
    this.leftEarGroup.rotation.z = 0.46 + Math.sin(rat.scurryPhase * 3.8) * 0.08;
    this.rightEarGroup.rotation.z = -0.46 - Math.sin(rat.scurryPhase * 3.8) * 0.08;
    this.bandanaTailL.rotation.x = -1.12 + Math.sin(this.animTime * 16) * 0.25;
    this.bandanaTailR.rotation.x = -1.05 + Math.cos(this.animTime * 18) * 0.25;
    this.lootSackGroup.rotation.x = 0.25 + Math.sin(rat.scurryPhase * 5.2) * 0.14;

    const foodWobble = Math.sin(rat.scurryPhase * 2.5) * 0.07;
    this.foodCargoGroup.position.set(foodWobble * 0.5, 0.48 + Math.abs(foodWobble) * 0.35, 0);
    this.foodCargoGroup.rotation.set(0, 0, foodWobble);

    const stride = Math.sin(rat.scurryPhase * 2.8) * 0.92;
    this.leftLeg.rotation.x = stride;
    this.rightLeg.rotation.x = -stride;

    this.leftArm.rotation.set(-0.35 + foodWobble * 0.45, 0, 0.45);
    this.rightArm.rotation.set(-0.35 - foodWobble * 0.45, 0, -0.45);

    this.whipTailGroup.rotation.y = Math.sin(this.animTime * 19) * 0.38;
    this.whipTailGroup.rotation.x = Math.cos(this.animTime * 15) * 0.14;
  }

  public destroy(): void {
    this.starburst.destroy();
    this.contactShadow.geometry.dispose();
    (this.contactShadow.material as THREE.Material).dispose();
    this.actorGroup.traverse((obj) => {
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
