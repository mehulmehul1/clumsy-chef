// Adapted from Clumsy Chef, src/games/IGame.ts @ b74d307
import { PALETTE } from "../core/RenderUtils.js";
const CLUMSY_CHEF_META = {
  id: "clumsy-chef",
  title: "TWO HANDS, ONE CLUMSY CHEF",
  subtitle: "Co-Op Split-Controller Bistro",
  genre: "Co-Op Physics Bistro",
  mode: "2P Shared Gamepad",
  p1Role: "Left Hand · Prep, Chop, Spread & Toss",
  p2Role: "Right Hand · Grill, Stack, Pour & Serve",
  p1Controls: "L-Stick Move · Hold L2 Grab · L1 Chop / Throw / Slap",
  p2Controls: "R-Stick Move · Hold R2 Grab · R1 Flip / Bell / Throw",
  accentColor: PALETTE.gold,
  secondaryColor: PALETTE.emerald
};
const GAME_CATALOG = [CLUMSY_CHEF_META];
export {
  CLUMSY_CHEF_META,
  GAME_CATALOG
};
