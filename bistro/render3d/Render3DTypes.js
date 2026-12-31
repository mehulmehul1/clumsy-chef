// Adapted from Clumsy Chef, src/render3d/Render3DTypes.ts @ b74d307
class Point {
  set(x, y, z) {
    Object.assign(this, { x, y, z });
    return this;
  }
  sub(b) {
    return this.set(this.x - b.x, this.y - b.y, this.z - b.z);
  }
  normalize() {
    let l = Math.hypot(this.x, this.y, this.z) || 1;
    return this.set(this.x / l, this.y / l, this.z / l);
  }
}
const LOGICAL_WIDTH = 1920;
const LOGICAL_HEIGHT = 1080;
const WORLD_SCALE = 0.01;
const HEIGHT_SCALE = 0.018;
function toWorldX(x) {
  return (x - 960) * WORLD_SCALE;
}
function toWorldZ(y) {
  return (y - 540) * WORLD_SCALE;
}
function toWorldY(z, baseElevation = 0) {
  return baseElevation + Math.max(0, z) * HEIGHT_SCALE;
}
function logicalToWorld(lx, ly, lz = 0, out = new Point()) {
  return out.set((lx - 960) * WORLD_SCALE, Math.max(0, lz) * HEIGHT_SCALE, (ly - 540) * WORLD_SCALE);
}
function getStationSurfaceY(px, py) {
  if (px >= 530 && px <= 982 && py >= 194 && py <= 470) {
    return 0.36;
  }
  if (px >= 256 && px <= 526 && py >= 194 && py <= 406) {
    return 0.36;
  }
  if (px >= 256 && px <= 526 && py >= 408 && py <= 628) {
    return 0.17;
  }
  if (px >= 258 && px <= 526 && py >= 632 && py <= 876) {
    return 0.3;
  }
  if (px >= 64 && px <= 254 && py >= 194 && py <= 878) {
    return 0.24;
  }
  if (px >= 990 && px <= 1342 && py >= 194 && py <= 466) {
    return 0.23;
  }
  if (px >= 1354 && px <= 1850 && py >= 194 && py <= 390) {
    return 0.25;
  }
  if (px >= 1356 && px <= 1624 && py >= 526 && py <= 650) {
    return 0.14;
  }
  if (px >= 542 && px <= 1336 && py >= 486 && py <= 868) {
    return 0.065;
  }
  return 0.01;
}
const BURGER_PROP_SCALE = 0.72;
function getItemVisualScale(kind) {
  if (kind === "bun" || kind === "top-bun" || kind === "bottom-bun" || kind.startsWith("patty") || kind === "cheese" || kind.startsWith("tomato") || kind.startsWith("lettuce") || kind === "fries-raw") {
    return BURGER_PROP_SCALE;
  }
  return 1;
}
function getPlateStackHeight(layers) {
  let h = 0;
  for (const layerName of layers) {
    switch (layerName) {
      case "bottom-bun":
        h += 0.18 * BURGER_PROP_SCALE;
        break;
      case "patty-cooked":
      case "patty-burnt":
        h += 0.2 * BURGER_PROP_SCALE;
        break;
      case "cheese":
        h += 0.05 * BURGER_PROP_SCALE;
        break;
      case "tomato-sliced":
        h += 0.09 * BURGER_PROP_SCALE;
        break;
      case "lettuce-shredded":
        h += 0.08 * BURGER_PROP_SCALE;
        break;
      case "sauce-ketchup":
      case "sauce-mayo":
      case "sauce-mustard":
        h += 0.04 * BURGER_PROP_SCALE;
        break;
      case "top-bun":
        h += 0.3 * BURGER_PROP_SCALE;
        break;
      default:
        h += 0.1 * BURGER_PROP_SCALE;
        break;
    }
  }
  return h;
}
function getItemHeight(kind) {
  if (!kind) return 0;
  if (kind.startsWith("drink") || kind === "cup") return 1.42;
  if (kind === "fire-extinguisher") return 1.46;
  if (kind.startsWith("sauce-bottle")) return 1.04;
  if (kind === "fries" || kind === "fries-cooked" || kind === "fries-burnt") return 1.06;
  if (kind === "tomato-whole") return 0.56 * BURGER_PROP_SCALE;
  if (kind === "bun" || kind === "top-bun") return 0.38 * BURGER_PROP_SCALE;
  if (kind === "fries-raw") return 0.28 * BURGER_PROP_SCALE;
  if (kind.startsWith("patty")) return 0.24 * BURGER_PROP_SCALE;
  if (kind === "lettuce-shredded" || kind === "lettuce-whole") return 0.16 * BURGER_PROP_SCALE;
  if (kind === "tomato-sliced" || kind === "cheese") return 0.12 * BURGER_PROP_SCALE;
  return 0.2;
}
function getPropHoldProfile(kind) {
  if (!kind) {
    return { stance: "top-pinch", pocketDrop: -0.1, forwardOffset: 0, bottomClearance: 0.16 };
  }
  if (kind === "plate") {
    return { stance: "rim-cradle", pocketDrop: -0.02, forwardOffset: 0.9, bottomClearance: 0.18 };
  }
  if (kind.startsWith("sauce-bottle") || kind === "fire-extinguisher" || kind.startsWith("drink") || kind === "cup") {
    const isExt = kind === "fire-extinguisher";
    const isBottle = kind.startsWith("sauce-bottle");
    const isDrink = kind.startsWith("drink") || kind === "cup";
    return {
      stance: "side-cylinder",
      pocketDrop: isExt ? -0.62 : isDrink ? -0.46 : isBottle ? -0.4 : -0.42,
      forwardOffset: isDrink ? 0.36 : 0.28,
      bottomClearance: isExt ? 0.72 : isDrink ? 0.58 : 0.52
    };
  }
  if (kind === "fries" || kind === "fries-cooked" || kind === "fries-burnt") {
    return { stance: "top-pinch", pocketDrop: -0.72, forwardOffset: 0.2, bottomClearance: 0.84 };
  }
  if (kind === "fries-raw") {
    return { stance: "top-pinch", pocketDrop: -0.22, forwardOffset: 0.24, bottomClearance: 0.36 };
  }
  if (kind === "tomato-whole") {
    return { stance: "top-pinch", pocketDrop: -0.4, forwardOffset: 0.22, bottomClearance: 0.54 };
  }
  if (kind === "bun" || kind === "top-bun") {
    return { stance: "top-pinch", pocketDrop: -0.28, forwardOffset: 0.28, bottomClearance: 0.42 };
  }
  if (kind.startsWith("patty")) {
    return { stance: "top-pinch", pocketDrop: -0.2, forwardOffset: 0.3, bottomClearance: 0.34 };
  }
  if (kind === "tomato-sliced" || kind === "cheese") {
    return { stance: "top-pinch", pocketDrop: -0.11, forwardOffset: 0.28, bottomClearance: 0.24 };
  }
  return { stance: "top-pinch", pocketDrop: -0.14, forwardOffset: 0.26, bottomClearance: 0.28 };
}
const TOON_PALETTE = {
  // Lighting & atmosphere
  sunColor: "#FFF4D2",
  skyAmbient: "#FFEEDA",
  groundAmbient: "#4D2A4E",
  rimHighlight: "#FFF8EB",
  inkOutline: "#1E1513",
  shadowPlum: "#8C6896",
  sunSlash: "#FFF6CC",
  // Kitchen surfaces (desaturated warm tactile diorama so food & paws pop like jewels)
  counterWood: "#A97447",
  counterBevel: "#6E4226",
  backsplashTile: "#F6EEDF",
  terracottaFloor: "#8E3E2A",
  castIron: "#1C1E26",
  castIronEdge: "#3E4552",
  grillGlow: "#FF4500",
  bambooLight: "#E8BC66",
  bambooDark: "#9E682A",
  chromeMetal: "#DCE6F2",
  // Chef Rat Protagonist (velvet slate-blue fur so distinct from brown Bandit Rat!)
  ratFur: "#6D7491",
  ratFurHighlight: "#A4ADCC",
  ratMuzzle: "#F4EAE0",
  ratEarPink: "#FF8CA4",
  ratNose: "#FF5E7E",
  toqueWhite: "#FFFFFF",
  toqueShadow: "#C7D2E4",
  p1Cyan: "#00DCFF",
  p1CyanShadow: "#0082A8",
  p2Coral: "#FF2A7A",
  p2CoralShadow: "#B8104E",
  // Bandit Street Rat (deep espresso brown + burglar mask)
  banditFur: "#543222",
  // Food (vivid high-saturation stylized bistro tones)
  bunCrust: "#E6861E",
  bunBread: "#FFE6A3",
  bunSesame: "#FFF6D6",
  pattyRaw: "#EC6B72",
  pattyCooked: "#632712",
  pattyChar: "#1E0C06",
  pattyBurnt: "#171110",
  cheeseSlice: "#FFB800",
  cheeseMelt: "#FFD62E",
  lettuceLeaf: "#3CD64A",
  lettuceDark: "#15802B",
  tomatoSkin: "#F0261F",
  tomatoFlesh: "#FF524A",
  fryBoxRed: "#DF1C24",
  fryPotato: "#FFCE26",
  // Condiments
  ketchup: "#E82132",
  mayo: "#FFFFFF",
  mustard: "#FFD000",
  // Drinks
  colaCup: "#D91620",
  colaLiquid: "#42120E",
  orangeCup: "#FF6A00",
  orangeLiquid: "#D04D00",
  berryCup: "#E61C82",
  berryLiquid: "#9D174D"
};
export {
  BURGER_PROP_SCALE,
  HEIGHT_SCALE,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  TOON_PALETTE,
  WORLD_SCALE,
  getItemHeight,
  getItemVisualScale,
  getPlateStackHeight,
  getPropHoldProfile,
  getStationSurfaceY,
  logicalToWorld,
  toWorldX,
  toWorldY,
  toWorldZ
};
