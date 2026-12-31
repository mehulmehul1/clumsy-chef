import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FoodMeshFactory } from './render3d/FoodMeshFactory';
import { KitchenSetBuilder } from './render3d/KitchenSetBuilder';
import { RatChefRig } from './render3d/RatChefRig';
import { LilliputThief } from './render3d/LilliputThief';
import { TOON_PALETTE, type FoodFaceEmotion } from './render3d/Render3DTypes';
import { updateFoodFace } from './render3d/FoodFaceShader';
import type { DrinkFlavor, SauceKind } from './games/ClumsyChefLevels';

// ----------------------------------------------------------------------------
// ASSET CATALOG DEFINITIONS
// ----------------------------------------------------------------------------

export interface AssetControlParam {
  id: string;
  label: string;
  type: 'slider' | 'select' | 'button';
  min?: number;
  max?: number;
  step?: number;
  value: any;
  options?: { label: string; value: any }[];
  action?: () => void;
}

export interface AssetEntry {
  id: string;
  name: string;
  category: 'food' | 'condiments' | 'characters' | 'stations';
  icon: string;
  desc: string;
  build: (params: Record<string, any>) => THREE.Object3D;
  controls?: AssetControlParam[];
}

class AssetViewerApp {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGPURenderer;
  private isReady = false;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  // Lighting
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private studioFillLight: THREE.PointLight;

  // Stage Pedestal
  private pedestalGroup: THREE.Group;
  private activeObjectGroup: THREE.Group;
  private activeObject: THREE.Object3D | null = null;

  // Subsystem factories
  private foodFactory: FoodMeshFactory;
  private kitchenBuilder: KitchenSetBuilder;
  private ratRig: RatChefRig;
  private activeThief: LilliputThief | null = null;
  private thiefSlapTimer = 0;

  // State
  private assets: AssetEntry[] = [];
  private activeAsset: AssetEntry | null = null;
  private currentParams: Record<string, any> = {};
  private autoRotate = true;
  private wireframeMode = false;
  private shadingMode: 'toon' | 'studio' | 'flat' = 'toon';
  private selectedCategory = 'all';
  private searchQuery = '';

  constructor() {
    this.canvas = document.getElementById('orbit-canvas') as HTMLCanvasElement;
    if (!this.canvas) throw new Error('Could not find #orbit-canvas element');

    // Setup WebGPU Renderer (with automatic WebGL2 fallback)
    this.renderer = new THREE.WebGPURenderer({
      canvas: this.canvas,
      antialias: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.canvas.clientWidth, this.canvas.clientHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    // Setup Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c0e14');

    // Camera
    const aspect = this.canvas.clientWidth / this.canvas.clientHeight;
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 100);
    this.camera.position.set(0, 2.2, 4.2);

    // Orbit Controls (use canvas DOM element directly before WebGPU init completes)
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxDistance = 18;
    this.controls.minDistance = 0.4;
    this.controls.maxPolarAngle = Math.PI * 0.48; // Don't flip below pedestal floor

    // Initialize Lighting Rig
    this.sunLight = new THREE.DirectionalLight('#FFF5EB', 1.8);
    this.sunLight.position.set(4, 9, 5);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 0.5;
    this.sunLight.shadow.camera.far = 25;
    this.sunLight.shadow.camera.left = -5;
    this.sunLight.shadow.camera.right = 5;
    this.sunLight.shadow.camera.top = 5;
    this.sunLight.shadow.camera.bottom = -5;
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight('#FFF0DC', '#1E1B2E', 0.85);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight('#38BDF8', 0.7);
    this.rimLight.position.set(-5, 4, -5);
    this.scene.add(this.rimLight);

    this.studioFillLight = new THREE.PointLight('#FBBF24', 0.5, 12);
    this.studioFillLight.position.set(0, 3, 2);
    this.scene.add(this.studioFillLight);

    // Build Studio Pedestal
    this.pedestalGroup = new THREE.Group();
    this.buildPedestal();
    this.scene.add(this.pedestalGroup);

    // Container for the currently inspected 3D model
    this.activeObjectGroup = new THREE.Group();
    this.scene.add(this.activeObjectGroup);

    // Initialize systems
    this.foodFactory = new FoodMeshFactory();
    this.kitchenBuilder = new KitchenSetBuilder();
    this.ratRig = new RatChefRig();

    // Register Assets
    this.registerCatalog();

    // DOM bindings & events
    this.setupUI();
    this.setupEventListeners();

    // Select requested ?asset=<id> query param or first asset by default
    const requestedId = new URLSearchParams(window.location.search).get('asset');
    const initialAsset =
      (requestedId ? this.assets.find((a) => a.id === requestedId) : undefined) ?? this.assets[0];
    if (initialAsset) {
      this.selectAsset(initialAsset);
    }

    // Animation Loop
    window.addEventListener('resize', () => this.onResize());
    void this.initRendererAsync();
    this.animate();
  }

  private async initRendererAsync(): Promise<void> {
    await this.renderer.init();
    this.onResize();
    this.isReady = true;
  }

  // --------------------------------------------------------------------------
  // STUDIO PEDESTAL
  // --------------------------------------------------------------------------
  private buildPedestal(): void {
    // 1. Dark chamfered cylindrical podium
    const cylGeo = new THREE.CylinderGeometry(2.4, 2.6, 0.28, 64);
    const cylMat = new THREE.MeshStandardNodeMaterial({
      color: 0x161a26,
      roughness: 0.6,
      metalness: 0.2,
    });
    const podium = new THREE.Mesh(cylGeo, cylMat);
    podium.position.y = -0.14;
    podium.receiveShadow = true;
    this.pedestalGroup.add(podium);

    // 2. Glowing cyan/gold rim accent ring
    const ringGeo = new THREE.TorusGeometry(2.42, 0.022, 16, 64);
    const ringMat = new THREE.MeshBasicNodeMaterial({ color: 0x06b6d4 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.001;
    this.pedestalGroup.add(ring);

    // 3. Subtle circular concentric rings for scale inspection
    for (let r = 0.6; r <= 2.0; r += 0.5) {
      const lineGeo = new THREE.RingGeometry(r - 0.005, r + 0.005, 64);
      const lineMat = new THREE.MeshBasicNodeMaterial({
        color: 0x2e344d,
        side: THREE.DoubleSide,
      });
      const circle = new THREE.Mesh(lineGeo, lineMat);
      circle.rotation.x = Math.PI / 2;
      circle.position.y = 0.002;
      this.pedestalGroup.add(circle);
    }
  }

  // --------------------------------------------------------------------------
  // ASSET CATALOG REGISTRY
  // --------------------------------------------------------------------------
  private registerCatalog(): void {
    const f = this.foodFactory;
    const k = this.kitchenBuilder.group;

    this.assets = [
      // --- BREADS & BUNS ---
      {
        id: 'bun-top',
        name: 'Brioche Top Bun',
        category: 'food',
        icon: '🍞',
        desc: 'Soft golden brioche dome with sprinkled cream sesame seeds and Kawaii food face decal.',
        controls: [
          {
            id: 'emotion',
            label: 'Face Emotion',
            type: 'select',
            value: 'happy',
            options: [
              { label: 'Happy 😊', value: 'happy' },
              { label: 'Squint 😆', value: 'squint' },
              { label: 'Curious 🤔', value: 'curious' },
              { label: 'Panic 😱', value: 'panic' },
              { label: 'Dizzy 💫', value: 'dizzy' },
              { label: 'Sleepy 😴', value: 'sleepy' },
            ],
          },
        ],
        build: (p) => {
          const mesh = f.createBunTopMesh();
          if (p.emotion) {
            updateFoodFace(mesh as any, p.emotion as FoodFaceEmotion);
          }
          return mesh;
        },
      },
      {
        id: 'bun-bottom',
        name: 'Golden Bottom Bun',
        category: 'food',
        icon: '🥯',
        desc: 'Flat warm-golden bottom bun with beveled crust base and pale crumb surface.',
        build: () => f.createBunBottomMesh(),
      },

      // --- PATTIES & PROTEINS ---
      {
        id: 'patty-interactive',
        name: 'Beef Patty (Cookable)',
        category: 'food',
        icon: '🥩',
        desc: 'Ground beef patty with dynamic sizzling color shift, seared grill char marks, and smoke.',
        controls: [
          {
            id: 'cook',
            label: 'Cook Progress',
            type: 'slider',
            min: 0,
            max: 1,
            step: 0.05,
            value: 1.0,
          },
          {
            id: 'burn',
            label: 'Burn Progress',
            type: 'slider',
            min: 0,
            max: 1,
            step: 0.05,
            value: 0.0,
          },
        ],
        build: (p) => f.createPattyMesh(p.cook ?? 1.0, p.burn ?? 0.0),
      },
      {
        id: 'patty-raw',
        name: 'Raw Beef Patty',
        category: 'food',
        icon: '🥩',
        desc: 'Fresh marbled pinkish-red raw meat with moist surface gloss.',
        build: () => f.createPattyMesh(0.0, 0.0),
      },
      {
        id: 'patty-char',
        name: 'Charred Sizzled Patty',
        category: 'food',
        icon: '🍔',
        desc: 'Fully cooked deep umami-brown burger patty with criss-cross grill sear lines.',
        build: () => f.createPattyMesh(1.0, 0.0),
      },
      {
        id: 'patty-burnt',
        name: 'Burnt Carbon Patty',
        category: 'food',
        icon: '🔥',
        desc: 'Overcooked blackened patty with crunchy ash crust.',
        build: () => f.createPattyMesh(1.0, 1.0),
      },

      // --- CHEESE & PRODUCE ---
      {
        id: 'cheese-slice',
        name: 'Cheddar Cheese Slice',
        category: 'food',
        icon: '🧀',
        desc: 'Warm sharp-cheddar cheese square with softened corners that droop when hot.',
        build: () => f.createCheeseMesh(),
      },
      {
        id: 'tomato-whole',
        name: 'Glossy Whole Tomato',
        category: 'food',
        icon: '🍅',
        desc: 'Plump crimson tomato with 5-pointed star calyx stem and cute Kawaii face.',
        build: () => f.createTomatoWholeMesh(),
      },
      {
        id: 'tomato-slice',
        name: 'Juicy Tomato Slice',
        category: 'food',
        icon: '🍅',
        desc: 'Translucent seed gel locules, inner crimson pulp, and ruby skin ring.',
        build: () => f.createTomatoSliceMesh(),
      },
      {
        id: 'lettuce-leaf',
        name: 'Crisp Lettuce Leaf',
        category: 'food',
        icon: '🥬',
        desc: 'Curved ruffled green leaf with leafy vein ridges and ink toon borders.',
        build: () => f.createLettuceMesh(),
      },

      // --- SIDES & FRIES ---
      {
        id: 'raw-fries',
        name: 'Raw Potato Batons',
        category: 'food',
        icon: '🥔',
        desc: 'Pale yellow cut potato batons ready to plunge into the fryer.',
        build: () => f.createRawFriesMesh(),
      },
      {
        id: 'fry-box-golden',
        name: 'Golden Crispy Fries Box',
        category: 'food',
        icon: '🍟',
        desc: 'Vibrant red bistro carton bursting with golden-fried potato sticks.',
        build: () => f.createFryBoxMesh(true, false),
      },
      {
        id: 'fry-box-burnt',
        name: 'Burnt French Fries',
        category: 'food',
        icon: '🍟',
        desc: 'Dark smoked blackened fries from leaving the basket submerged too long.',
        build: () => f.createFryBoxMesh(true, true),
      },

      // --- DRINKS & SODA FOUNTAIN ---
      {
        id: 'drink-cup-cola',
        name: 'Bistro Soda Cup (Cola)',
        category: 'condiments',
        icon: '🥤',
        desc: 'Red striped fountain cup with translucent brown cola, white lid, and striped straw.',
        controls: [
          {
            id: 'flavor',
            label: 'Flavor',
            type: 'select',
            value: 'cola',
            options: [
              { label: 'Cola (Red)', value: 'cola' },
              { label: 'Orange (Orange)', value: 'orange' },
              { label: 'Berry (Pink)', value: 'berry' },
            ],
          },
        ],
        build: (p) => f.createSodaCupMesh(p.flavor || 'cola'),
      },

      // --- CONDIMENTS & TOOLS ---
      {
        id: 'bottle-ketchup',
        name: 'Ketchup Squeeze Bottle',
        category: 'condiments',
        icon: '🍅',
        desc: 'Curved red condiment squeeze bottle with white nozzle cap and label.',
        build: () => f.createBottleMesh('ketchup'),
      },
      {
        id: 'bottle-mayo',
        name: 'Mayo Squeeze Bottle',
        category: 'condiments',
        icon: '🥚',
        desc: 'Cream-colored squeeze bottle for rich garlic aioli spread.',
        build: () => f.createBottleMesh('mayo'),
      },
      {
        id: 'bottle-mustard',
        name: 'Mustard Squeeze Bottle',
        category: 'condiments',
        icon: '🌭',
        desc: 'Zesty golden-yellow French mustard bottle.',
        build: () => f.createBottleMesh('mustard'),
      },
      {
        id: 'fire-extinguisher',
        name: 'Safety Fire Extinguisher',
        category: 'condiments',
        icon: '🧯',
        desc: 'Heavy-duty red steel pressure tank with brass lever valve, hose, and pressure dial.',
        build: () => f.createExtinguisherMesh(),
      },

      // --- PLATES & ASSEMBLED BURGERS ---
      {
        id: 'plate-empty',
        name: 'Ceramic Bistro Plate',
        category: 'food',
        icon: '🍽️',
        desc: 'Porcelain white serving plate with signature Parisian navy concentric ring.',
        build: () => f.createPlateMesh(),
      },
      {
        id: 'burger-classic',
        name: 'Classic Cheeseburger Stack',
        category: 'food',
        icon: '🍔',
        desc: 'Assembled burger: Bottom Bun ➔ Sizzled Patty ➔ Melted Cheddar ➔ Tomato ➔ Crisp Lettuce ➔ Top Bun.',
        build: () => {
          const plate = f.createPlateMesh();
          const layersGroup = plate.getObjectByName('LayersGroup') as THREE.Group;
          if (layersGroup) {
            const layers = [
              'bottom-bun',
              'patty-cooked',
              'cheese',
              'tomato-sliced',
              'lettuce-shredded',
              'top-bun',
            ] as const;
            let y = 0;
            layers.forEach((l) => {
              const m = f.createLayerMesh(l);
              m.position.y = y;
              layersGroup.add(m);
              y += l === 'bottom-bun' ? 0.18 : l === 'patty-cooked' ? 0.2 : l === 'cheese' ? 0.05 : l === 'top-bun' ? 0.3 : 0.09;
            });
          }
          return plate;
        },
      },
      {
        id: 'burger-double-deluxe',
        name: 'Double-Bacon Monster Burger',
        category: 'food',
        icon: '🍔',
        desc: 'Towering 9-layer feast: Bottom Bun ➔ Mustard ➔ Patty ➔ Double Cheese ➔ Ketchup ➔ Patty ➔ Tomato ➔ Lettuce ➔ Top Bun.',
        build: () => {
          const plate = f.createPlateMesh();
          const layersGroup = plate.getObjectByName('LayersGroup') as THREE.Group;
          if (layersGroup) {
            const layers = [
              'bottom-bun',
              'sauce-mustard',
              'patty-cooked',
              'cheese',
              'sauce-ketchup',
              'patty-cooked',
              'cheese',
              'tomato-sliced',
              'lettuce-shredded',
              'top-bun',
            ] as const;
            let y = 0;
            layers.forEach((l, idx) => {
              const m = f.createLayerMesh(l);
              m.position.y = y;
              m.position.x = Math.sin(idx * 2) * 0.03;
              layersGroup.add(m);
              y += l === 'bottom-bun' ? 0.18 : l.includes('patty') ? 0.2 : l === 'cheese' ? 0.05 : l === 'top-bun' ? 0.3 : 0.07;
            });
          }
          return plate;
        },
      },

      // --- CHARACTERS & RIGS ---
      {
        id: 'rat-chef-rig',
        name: 'Rat Chef Head & Spring Toque',
        category: 'characters',
        icon: '🐭',
        desc: 'Expressive rat face with twitching nose, whiskers, anime pupils, and bouncy spring chef toque.',
        controls: [
          {
            id: 'toqueSquash',
            label: 'Bounce Toque',
            type: 'button',
            value: null,
            action: () => {
              (this.ratRig as any).toqueSpring?.impulse(4.5);
            },
          },
        ],
        build: () => {
          const group = new THREE.Group();
          group.add(this.ratRig.headGroup);
          group.scale.set(1.5, 1.5, 1.5);
          group.position.y = 0.2;
          return group;
        },
      },
      {
        id: 'chef-hand-p1',
        name: 'Chef Glove P1 (Cyan)',
        category: 'characters',
        icon: '🧤',
        desc: 'P1 Player hand with Cyan toon cuff, articulated curling fingers, and palm squash.',
        controls: [
          {
            id: 'curl',
            label: 'Grip Curl',
            type: 'slider',
            min: 0,
            max: 1,
            step: 0.05,
            value: 0.0,
          },
        ],
        build: (p) => {
          const arm = this.ratRig.p1Arm;
          if (arm) {
            arm.paw.update(0.016, p.curl ?? 0, null, 0, 0);
            const clone = arm.paw.group.clone();
            clone.scale.set(1.8, 1.8, 1.8);
            return clone;
          }
          return new THREE.Group();
        },
      },
      {
        id: 'chef-hand-p2',
        name: 'Chef Glove P2 (Coral)',
        category: 'characters',
        icon: '🧤',
        desc: 'P2 Player hand with Coral Pink toon cuff, articulated curling fingers, and palm squash.',
        controls: [
          {
            id: 'curl',
            label: 'Grip Curl',
            type: 'slider',
            min: 0,
            max: 1,
            step: 0.05,
            value: 0.0,
          },
        ],
        build: (p) => {
          const arm = this.ratRig.p2Arm;
          if (arm) {
            arm.paw.update(0.016, p.curl ?? 0, null, 0, 0);
            const clone = arm.paw.group.clone();
            clone.scale.set(1.8, 1.8, 1.8);
            return clone;
          }
          return new THREE.Group();
        },
      },
      {
        id: 'lilliput-thief',
        name: 'Bandit Street Rat (Thief)',
        category: 'characters',
        icon: '🦝',
        desc: 'Detailed Bandit Street Rat in striped burglar tunic, knit beanie, domino mask, red bandana, leather belt, canvas loot sack & lifted snack cargo.',
        controls: [
          {
            id: 'cargo',
            label: 'Stolen Cargo',
            type: 'select',
            value: 'fry',
            options: [
              { label: 'Golden Fry Baton', value: 'fry' },
              { label: 'Heirloom Tomato', value: 'tomato' },
            ],
          },
          {
            id: 'slap',
            label: 'Trigger Bonk Starburst',
            type: 'button',
            value: null,
            action: () => {
              this.thiefSlapTimer = 1.25;
            },
          },
        ],
        build: (p) => {
          const thief = new LilliputThief();
          thief.setCarriedItemKind(p.cargo === 'tomato' ? 'tomato' : 'fry');
          // Run one active update so actorGroup is grounded & group.visible = true instead of hidden!
          thief.update(0.016, {
            active: true,
            x: 960,
            y: 540,
            angle: Math.PI * 0.5,
            scurryPhase: 0,
            slapped: false,
          });
          thief.group.scale.set(2.0, 2.0, 2.0);
          this.activeThief = thief;
          this.thiefSlapTimer = 0;
          return thief.group;
        },
      },

      // --- KITCHEN PROPS & STATIONS ---
      {
        id: 'station-grill',
        name: 'Cast Iron Grill Station',
        category: 'stations',
        icon: '🔥',
        desc: 'Heavy cast-iron grill slab with glowing embers, heat coils, and grease trench.',
        build: () => {
          const grill = k.getObjectByName('CastIronGrill');
          return grill ? grill.clone() : new THREE.Group();
        },
      },
      {
        id: 'station-fryer',
        name: 'Commercial Deep Fryer',
        category: 'stations',
        icon: '🍟',
        desc: 'Stainless steel vat with bubbling hot oil surface, wire basket, and temperature dial.',
        build: () => {
          const fryer = k.getObjectByName('DeepFryer');
          return fryer ? fryer.clone() : new THREE.Group();
        },
      },
      {
        id: 'station-chopboard',
        name: 'Bamboo Cutting Board',
        category: 'stations',
        icon: '🔪',
        desc: 'Butcher-block bamboo prep board with cleaver knife rest slot.',
        build: () => {
          const board = k.getObjectByName('BambooChopBoard');
          return board ? board.clone() : new THREE.Group();
        },
      },
      {
        id: 'station-soda-fountain',
        name: 'Three-Spout Soda Fountain',
        category: 'stations',
        icon: '🥤',
        desc: 'Vintage chrome dispenser with colored syrup badges (Cola, Orange, Berry) and drip tray.',
        build: () => {
          const soda = k.getObjectByName('SodaFountain');
          return soda ? soda.clone() : new THREE.Group();
        },
      },
      {
        id: 'station-service-bell',
        name: 'Brass Order Service Bell',
        category: 'stations',
        icon: '🛎️',
        desc: 'Polished brass counter dome bell with spring pin that dings when an order is served.',
        build: () => {
          const bell = k.getObjectByName('ServiceBell');
          return bell ? bell.clone() : new THREE.Group();
        },
      },
      {
        id: 'station-trash-can',
        name: 'Kitchen Trash Bin',
        category: 'stations',
        icon: '🗑️',
        desc: 'Cylindrical stainless trash canister with foot pedal and black chute mouth.',
        build: () => {
          const trash = k.getObjectByName('KitchenTrashCan');
          return trash ? trash.clone() : new THREE.Group();
        },
      },
      {
        id: 'station-conveyor',
        name: 'Delivery Conveyor Belt',
        category: 'stations',
        icon: '📦',
        desc: 'Industrial roller conveyor that whisks completed burger orders out to the dining room.',
        build: () => {
          const belt = k.getObjectByName('DeliveryConveyorBelt');
          return belt ? belt.clone() : new THREE.Group();
        },
      },
    ];
  }

  // --------------------------------------------------------------------------
  // ASSET SELECTION & 3D STAGING
  // --------------------------------------------------------------------------
  public selectAsset(asset: AssetEntry): void {
    this.activeAsset = asset;

    // Reset params with defaults
    this.currentParams = {};
    if (asset.controls) {
      asset.controls.forEach((c) => {
        this.currentParams[c.id] = c.value;
      });
    }

    this.rebuildActiveObject();
    this.updateActiveMetadata();
    this.renderDynamicControls();

    // Highlight active card in sidebar
    document.querySelectorAll('.asset-card').forEach((el) => {
      if (el.getAttribute('data-id') === asset.id) {
        el.classList.add('active');
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else {
        el.classList.remove('active');
      }
    });
  }

  private rebuildActiveObject(): void {
    if (!this.activeAsset) return;

    this.activeThief = null;
    this.thiefSlapTimer = 0;

    // Clean previous
    while (this.activeObjectGroup.children.length > 0) {
      const child = this.activeObjectGroup.children[0];
      this.activeObjectGroup.remove(child);
      this.disposeHierarchy(child);
    }

    // Build new
    this.activeObject = this.activeAsset.build(this.currentParams);

    // Apply wireframe / shading modes
    this.applyShadingMode(this.activeObject);

    // Compute bounding box and center cleanly on pedestal
    const box = new THREE.Box3().setFromObject(this.activeObject);
    const size = new THREE.Vector3();
    box.getSize(size);
    const center = new THREE.Vector3();
    box.getCenter(center);

    // Shift object so bottom sits exactly at y = 0
    this.activeObject.position.x = -center.x;
    this.activeObject.position.y = -box.min.y;
    this.activeObject.position.z = -center.z;

    this.activeObjectGroup.add(this.activeObject);

    // Adjust camera distance to frame asset comfortably
    const maxDim = Math.max(size.x, size.y, size.z, 0.4);
    const targetDist = Math.max(1.6, maxDim * 2.4);

    const lookTargetY = size.y * 0.45;
    this.controls.target.set(0, lookTargetY, 0);

    // Smoothly step camera without jarring teleport
    this.camera.position.set(0, lookTargetY + targetDist * 0.45, targetDist);
    this.controls.update();

    // Update metadata stats
    this.computeStats(this.activeObject, size);
  }

  private computeStats(obj: THREE.Object3D, size: THREE.Vector3): void {
    let triangles = 0;
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry) {
        const geo = child.geometry;
        if (geo.index) {
          triangles += geo.index.count / 3;
        } else if (geo.attributes.position) {
          triangles += geo.attributes.position.count / 3;
        }
      }
    });

    const polyEl = document.getElementById('meta-poly');
    if (polyEl) polyEl.textContent = triangles.toLocaleString();

    const sizeEl = document.getElementById('meta-size');
    if (sizeEl) sizeEl.textContent = `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}`;
  }

  private updateActiveMetadata(): void {
    if (!this.activeAsset) return;
    const nameEl = document.getElementById('active-asset-name');
    if (nameEl) nameEl.innerHTML = `${this.activeAsset.icon} ${this.activeAsset.name}`;

    const descEl = document.getElementById('active-asset-desc');
    if (descEl) descEl.textContent = this.activeAsset.desc;
  }

  private renderDynamicControls(): void {
    const container = document.getElementById('dynamic-controls-bar');
    if (!container) return;
    container.innerHTML = '';

    if (!this.activeAsset?.controls || this.activeAsset.controls.length === 0) {
      container.style.display = 'none';
      return;
    }

    container.style.display = 'flex';

    this.activeAsset.controls.forEach((ctrl) => {
      const group = document.createElement('div');
      group.className = 'param-group';

      const label = document.createElement('span');
      label.textContent = `${ctrl.label}:`;
      group.appendChild(label);

      if (ctrl.type === 'slider') {
        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'param-slider';
        slider.min = String(ctrl.min ?? 0);
        slider.max = String(ctrl.max ?? 1);
        slider.step = String(ctrl.step ?? 0.05);
        slider.value = String(this.currentParams[ctrl.id] ?? ctrl.value);

        const valDisplay = document.createElement('span');
        valDisplay.style.fontFamily = 'monospace';
        valDisplay.style.color = '#F59E0B';
        valDisplay.textContent = Number(slider.value).toFixed(2);

        slider.addEventListener('input', (e) => {
          const val = Number((e.target as HTMLInputElement).value);
          this.currentParams[ctrl.id] = val;
          valDisplay.textContent = val.toFixed(2);
          this.rebuildActiveObject();
        });

        group.appendChild(slider);
        group.appendChild(valDisplay);
      } else if (ctrl.type === 'select') {
        const select = document.createElement('select');
        select.style.background = '#2E344D';
        select.style.color = 'white';
        select.style.border = '1px solid #38BDF8';
        select.style.borderRadius = '6px';
        select.style.padding = '4px 8px';
        select.style.fontFamily = 'inherit';
        select.style.fontSize = '12px';

        (ctrl.options || []).forEach((opt) => {
          const opEl = document.createElement('option');
          opEl.value = opt.value;
          opEl.textContent = opt.label;
          if (opt.value === this.currentParams[ctrl.id]) opEl.selected = true;
          select.appendChild(opEl);
        });

        select.addEventListener('change', (e) => {
          this.currentParams[ctrl.id] = (e.target as HTMLSelectElement).value;
          this.rebuildActiveObject();
        });

        group.appendChild(select);
      } else if (ctrl.type === 'button') {
        const btn = document.createElement('button');
        btn.className = 'btn';
        btn.style.padding = '4px 10px';
        btn.style.fontSize = '12px';
        btn.textContent = 'Trigger Action';
        btn.addEventListener('click', () => {
          if (ctrl.action) ctrl.action();
        });
        group.appendChild(btn);
      }

      container.appendChild(group);
    });
  }

  // --------------------------------------------------------------------------
  // UI & CATALOG GRID
  // --------------------------------------------------------------------------
  private setupUI(): void {
    const gridContainer = document.getElementById('asset-grid-container');
    if (!gridContainer) return;
    gridContainer.innerHTML = '';

    const filtered = this.assets.filter((a) => {
      const matchCat = this.selectedCategory === 'all' || a.category === this.selectedCategory;
      const matchSearch =
        !this.searchQuery ||
        a.name.toLowerCase().includes(this.searchQuery) ||
        a.desc.toLowerCase().includes(this.searchQuery);
      return matchCat && matchSearch;
    });

    filtered.forEach((asset) => {
      const card = document.createElement('div');
      card.className = `asset-card ${this.activeAsset?.id === asset.id ? 'active' : ''}`;
      card.setAttribute('data-id', asset.id);

      card.innerHTML = `
        <div>
          <div class="card-header">
            <span class="card-icon">${asset.icon}</span>
            <span class="card-category">${asset.category}</span>
          </div>
          <div class="card-title">${asset.name}</div>
          <div class="card-info">${asset.desc}</div>
        </div>
        <div class="card-footer">
          <span class="card-tag">3D Procedural</span>
          <span>Inspect →</span>
        </div>
      `;

      card.addEventListener('click', () => {
        this.selectAsset(asset);
      });

      gridContainer.appendChild(card);
    });
  }

  private setupEventListeners(): void {
    // Search filter
    const searchInput = document.getElementById('search-input') as HTMLInputElement;
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = (e.target as HTMLInputElement).value.toLowerCase().trim();
        this.setupUI();
      });
    }

    // Category pills
    document.querySelectorAll('.pill').forEach((pill) => {
      pill.addEventListener('click', (e) => {
        document.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
        const target = e.currentTarget as HTMLElement;
        target.classList.add('active');
        this.selectedCategory = target.getAttribute('data-category') || 'all';
        this.setupUI();
      });
    });

    // Auto-Rotate Button
    const btnTurntable = document.getElementById('btn-turntable');
    if (btnTurntable) {
      btnTurntable.addEventListener('click', () => {
        this.autoRotate = !this.autoRotate;
        btnTurntable.classList.toggle('active', this.autoRotate);
      });
    }

    // Wireframe Button
    const btnWireframe = document.getElementById('btn-wireframe');
    if (btnWireframe) {
      btnWireframe.addEventListener('click', () => {
        this.wireframeMode = !this.wireframeMode;
        btnWireframe.classList.toggle('active', this.wireframeMode);
        if (this.activeObject) this.applyShadingMode(this.activeObject);
      });
    }

    // Center Cam Button
    const btnResetCam = document.getElementById('btn-reset-cam');
    if (btnResetCam) {
      btnResetCam.addEventListener('click', () => {
        if (this.activeObject) {
          const box = new THREE.Box3().setFromObject(this.activeObject);
          const size = new THREE.Vector3();
          box.getSize(size);
          const targetDist = Math.max(1.6, Math.max(size.x, size.y, size.z) * 2.4);
          this.controls.target.set(0, size.y * 0.45, 0);
          this.camera.position.set(0, size.y * 0.45 + targetDist * 0.45, targetDist);
          this.controls.update();
        }
      });
    }

    // Shading mode buttons
    const modeToon = document.getElementById('view-mode-toon');
    const modeStudio = document.getElementById('view-mode-studio');
    const modeFlat = document.getElementById('view-mode-flat');

    const updateShadingBtns = (activeId: string) => {
      [modeToon, modeStudio, modeFlat].forEach((b) => b?.classList.remove('active'));
      document.getElementById(activeId)?.classList.add('active');
      const shaderText = document.getElementById('meta-shader');
      if (shaderText) {
        shaderText.textContent =
          this.shadingMode === 'toon'
            ? 'Toon (Cel 3-Step)'
            : this.shadingMode === 'studio'
            ? 'Studio PBR Standard'
            : 'Flat Unlit Basic';
      }
    };

    modeToon?.addEventListener('click', () => {
      this.shadingMode = 'toon';
      updateShadingBtns('view-mode-toon');
      if (this.activeObject) this.applyShadingMode(this.activeObject);
    });

    modeStudio?.addEventListener('click', () => {
      this.shadingMode = 'studio';
      updateShadingBtns('view-mode-studio');
      if (this.activeObject) this.applyShadingMode(this.activeObject);
    });

    modeFlat?.addEventListener('click', () => {
      this.shadingMode = 'flat';
      updateShadingBtns('view-mode-flat');
      if (this.activeObject) this.applyShadingMode(this.activeObject);
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;

      if (e.code === 'Space') {
        e.preventDefault();
        this.autoRotate = !this.autoRotate;
        btnTurntable?.classList.toggle('active', this.autoRotate);
      } else if (e.code === 'KeyW') {
        this.wireframeMode = !this.wireframeMode;
        btnWireframe?.classList.toggle('active', this.wireframeMode);
        if (this.activeObject) this.applyShadingMode(this.activeObject);
      } else if (e.code === 'KeyR') {
        btnResetCam?.click();
      } else if (e.code === 'BracketRight') {
        // Next asset
        if (this.activeAsset) {
          const idx = this.assets.indexOf(this.activeAsset);
          const next = this.assets[(idx + 1) % this.assets.length];
          this.selectAsset(next);
        }
      } else if (e.code === 'BracketLeft') {
        // Prev asset
        if (this.activeAsset) {
          const idx = this.assets.indexOf(this.activeAsset);
          const prev = this.assets[(idx - 1 + this.assets.length) % this.assets.length];
          this.selectAsset(prev);
        }
      }
    });
  }

  private applyShadingMode(root: THREE.Object3D): void {
    if (this.shadingMode === 'studio') {
      this.sunLight.intensity = 2.25;
      this.hemiLight.intensity = 1.05;
    } else if (this.shadingMode === 'flat') {
      this.sunLight.intensity = 0.25;
      this.hemiLight.intensity = 2.25;
    } else {
      this.sunLight.intensity = 1.8;
      this.hemiLight.intensity = 0.85;
    }
    root.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => (m.wireframe = this.wireframeMode));
        } else {
          child.material.wireframe = this.wireframeMode;
        }
      }
    });
  }

  private disposeHierarchy(obj: THREE.Object3D): void {
    let isSharedStation = false;
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur === this.kitchenBuilder.group || cur === this.ratRig.group) {
        isSharedStation = true;
        break;
      }
      cur = cur.parent;
    }
    // Never dispose shared geometries from cloned kitchen stations or cached rig parts
    if (isSharedStation || obj.name === 'KitchenSet' || obj.name === 'RatChefRig') return;
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry) {
        const isShared =
          this.kitchenBuilder.group.getObjectByProperty('geometry', child.geometry) ||
          this.ratRig.group.getObjectByProperty('geometry', child.geometry);
        if (!isShared) {
          child.geometry.dispose();
        }
      }
    });
  }

  private onResize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  // --------------------------------------------------------------------------
  // RENDER LOOP
  // --------------------------------------------------------------------------
  private animate = (): void => {
    requestAnimationFrame(this.animate);

    // Continuous turntable rotation
    if (this.autoRotate && this.activeObject) {
      this.activeObject.rotation.y += 0.007;
    }

    // Dynamic rat chef facial / ear jiggle preview
    if (this.activeAsset?.id === 'rat-chef-rig') {
      const dummyHand: any = {
        id: 1,
        shoulderX: 470,
        shoulderY: 1115,
        targetX: 540,
        targetY: 590,
        x: 540,
        y: 590,
        vx: 0,
        vy: 0,
        grabLerp: 0,
        slapFlash: 0,
        wobblePhase: 0,
        color: '#00E5FF',
      };
      const dummyState: any = {
        chefMood: 'happy',
        chefMoodTimer: 0,
        fireLevel: 0,
        oilTimer: 0,
        oilPos: { x: 0, y: 0, rx: 0, ry: 0 },
        zenTimer: 0,
        feverActive: false,
        highFiveActive: false,
        highFivePos: { x: 0, y: 0 },
        knifeChopAnim: 0,
        bellBounce: 0,
        beltScroll: 0,
        drinkProgress: 0,
        drinkFilling: false,
        drinkFlavor: 'cola',
      };
      this.ratRig.update(0.016, dummyState, [dummyHand, dummyHand], []);
    }

    // Live scurrying & bonk starburst preview for Bandit Street Rat
    if (this.activeAsset?.id === 'lilliput-thief' && this.activeThief) {
      if (this.thiefSlapTimer > 0) {
        this.thiefSlapTimer = Math.max(0, this.thiefSlapTimer - 0.016);
      }
      this.activeThief.update(0.016, {
        active: true,
        x: 960,
        y: 540,
        angle: Math.PI * 0.5,
        scurryPhase: performance.now() * 0.005,
        slapped: this.thiefSlapTimer > 0,
      });
    }

    this.controls.update();
    if (this.isReady) {
      this.renderer.render(this.scene, this.camera);
    }
  };
}

// Boot application
window.addEventListener('DOMContentLoaded', () => {
  new AssetViewerApp();
});
