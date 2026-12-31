// Shared logical coordinates and layer depths from Render3DTypes.ts
export function getStationSurfaceY(px, py) {
  // Cast-iron Grill (GRILL_RECT: x 542..972, y 204..460) -> grates top at 0.36
  if (px >= 530 && px <= 982 && py >= 194 && py <= 470) {
    return 0.36;
  }
  // Deep Fryer (FRYER_RECT: x 268..516, y 204..396) -> oil/basket deck at 0.36
  if (px >= 256 && px <= 526 && py >= 194 && py <= 406) {
    return 0.36;
  }
  // Bamboo Chop Board (CHOP_BOARD: x 268..516, y 414..620) -> board top at 0.17
  if (px >= 256 && px <= 526 && py >= 408 && py <= 628) {
    return 0.17;
  }
  // Sauce Caddy (SAUCE_CADDY: x 268..516, y 638..868) -> caddy socket well top at 0.30
  if (px >= 258 && px <= 526 && py >= 632 && py <= 876) {
    return 0.30;
  }
  // Ingredient Bins (x 72..246, y 204..868) -> cubby frame top at 0.24
  if (px >= 64 && px <= 254 && py >= 194 && py <= 878) {
    return 0.24;
  }
  // Teamwork Pass Tray (PASS_ZONE: x 996..1336, y 204..460) -> centerRest top at 0.23
  if (px >= 990 && px <= 1342 && py >= 194 && py <= 466) {
    return 0.23;
  }
  // Delivery Conveyor Belt (BELT_RECT: x 1364..1840, y 204..380) -> slat top at 0.25
  if (px >= 1354 && px <= 1850 && py >= 194 && py <= 390) {
    return 0.25;
  }
  // Soda Fountain Exposed Front Drip Tray (DRINK_TRAY_POS ~ 1488, 586) -> drain grill top at 0.14
  if (px >= 1356 && px <= 1624 && py >= 526 && py <= 650) {
    return 0.14;
  }
  // Assembly Prep Board (PREP_RECT: x 542..1336, y 486..868) -> plate coasters at 0.065
  if (px >= 542 && px <= 1336 && py >= 486 && py <= 868) {
    return 0.065;
  }
  // Main Butcher Block Countertop surface
  return 0.01;
}

/** Scale applied to individual & stacked burger ingredients so Chef Rat paws cleanly dwarf & pinch them */
export const BURGER_PROP_SCALE = 0.72;

export function getItemVisualScale(kind) {
  if (
    kind === 'bun' ||
    kind === 'top-bun' ||
    kind === 'bottom-bun' ||
    kind.startsWith('patty') ||
    kind === 'cheese' ||
    kind.startsWith('tomato') ||
    kind.startsWith('lettuce') ||
    kind === 'fries-raw'
  ) {
    return BURGER_PROP_SCALE;
  }
  return 1.0;
}

/** Exact 3D height of a stacked burger's layers (matches FoodMeshFactory layer offsets * BURGER_PROP_SCALE) */
export function getPlateStackHeight(layers) {
  let h = 0;
  for (const layerName of layers) {
    switch (layerName) {
      case 'bottom-bun':
        h += 0.18 * BURGER_PROP_SCALE;
        break;
      case 'patty-cooked':
      case 'patty-burnt':
        h += 0.20 * BURGER_PROP_SCALE;
        break;
      case 'cheese':
        h += 0.05 * BURGER_PROP_SCALE;
        break;
      case 'tomato-sliced':
        h += 0.09 * BURGER_PROP_SCALE;
        break;
      case 'lettuce-shredded':
        h += 0.08 * BURGER_PROP_SCALE;
        break;
      case 'sauce-ketchup':
      case 'sauce-mayo':
      case 'sauce-mustard':
        h += 0.04 * BURGER_PROP_SCALE;
        break;
      case 'top-bun':
        h += 0.30 * BURGER_PROP_SCALE;
        break;
      default:
        h += 0.10 * BURGER_PROP_SCALE;
        break;
    }
  }
  return h;
}

