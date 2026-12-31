import type { NetHandInput } from '../core/input/InputTypes';
import type {
  ChefHatId,
  ChefUpgradeId,
  DrinkFlavor,
  SauceKind,
  StackLayer,
} from '../games/ClumsyChefLevels';

export type OnlineRole = 'local' | 'host-p1' | 'guest-p2' | 'tv-host' | 'qr-pad-p1' | 'qr-pad-p2';

export interface RatEmoteDef {
  id: number;
  label: string;
  color: string;
}

export const RAT_EMOTES: readonly RatEmoteDef[] = [
  { id: 1, label: 'PASS IT!', color: '#00E5FF' },
  { id: 2, label: 'FIRE!!', color: '#F97316' },
  { id: 3, label: 'MY BAD!', color: '#FB7185' },
  { id: 4, label: 'HIGH-FIVE!', color: '#FACC15' },
];

export const NET_HAND_PACKET_BYTES = 12;

/**
 * Packs a player's hand steering & buttons into exactly 12 bytes for 60Hz WebRTC UDP transport:
 * [0..3] uint32 seq | [4..5] int16 stickX | [6..7] int16 stickY | [8..9] uint16 buttons | [10] uint8 emoteId | [11] uint8 flags
 */
export function encodeNetHandInput(
  input: NetHandInput,
  leftStickSteerOverride = false,
  handRole: 1 | 2 = 2
): ArrayBuffer {
  const buf = new ArrayBuffer(NET_HAND_PACKET_BYTES);
  const view = new DataView(buf);
  view.setUint32(0, input.seq >>> 0, true);
  view.setInt16(4, Math.round(Math.max(-1, Math.min(1, input.stickX)) * 32767), true);
  view.setInt16(6, Math.round(Math.max(-1, Math.min(1, input.stickY)) * 32767), true);
  let mask = 0;
  if (input.grabHeld) mask |= 1 << 0;
  if (input.actionPressed) mask |= 1 << 1;
  if (input.cheerPressed) mask |= 1 << 2;
  if (input.pausePressed) mask |= 1 << 3;
  view.setUint16(8, mask, true);
  view.setUint8(10, Math.max(0, Math.min(255, input.emoteId ?? 0)));
  view.setUint8(11, (leftStickSteerOverride ? 1 : 0) | (handRole === 1 ? 2 : 0));
  return buf;
}

export function decodeNetHandInput(
  buf: ArrayBuffer
): NetHandInput & { leftStickSteerOverride: boolean; handRole: 1 | 2 } {
  const view = new DataView(buf);
  const mask = view.getUint16(8, true);
  const flags = view.getUint8(11);
  return {
    seq: view.getUint32(0, true),
    stickX: view.getInt16(4, true) / 32767,
    stickY: view.getInt16(6, true) / 32767,
    grabHeld: (mask & (1 << 0)) !== 0,
    actionPressed: (mask & (1 << 1)) !== 0,
    cheerPressed: (mask & (1 << 2)) !== 0,
    pausePressed: (mask & (1 << 3)) !== 0,
    emoteId: view.getUint8(10),
    leftStickSteerOverride: (flags & 1) !== 0,
    handRole: (flags & 2) !== 0 ? 1 : 2,
  };
}

export interface NetSnapshotHand {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grabLerp: number;
  dizzyTimer: number;
  celebrateTimer: number;
}

export interface NetSnapshotItem {
  id: number;
  kind: string;
  x: number;
  y: number;
  z: number;
  heldBy: 0 | 1 | 2;
  cookProgress: number;
  burnProgress: number;
  delivering: boolean;
}

export interface NetSnapshotPlate {
  id: number;
  slotIndex: number;
  x: number;
  y: number;
  layers: StackLayer[];
  heldBy: 0 | 1 | 2;
  delivering: boolean;
}

export interface NetSnapshotTicket {
  id: number;
  name: string;
  vip: boolean;
  reward: number;
  timeLeft: number;
  maxTime: number;
  entries: Array<{
    kind: 'burger' | 'fries' | 'drink';
    label?: string;
    fillings?: StackLayer[];
    flavor?: DrinkFlavor;
    completed: boolean;
  }>;
}

export interface NetStateSnapshot {
  type: 'state';
  tick: number;
  ackSeqP2: number;
  screen: string;
  level: number;
  runMode: 'career' | 'endless' | 'daily';
  runShift: number;
  equippedHat: ChefHatId;
  upgrades: Partial<Record<ChefUpgradeId, number>>;
  score: number;
  dishesServed: number;
  timeRemaining: number;
  fireLevel: number;
  oilTimer: number;
  zenTimer: number;
  feverActive: boolean;
  hands: [NetSnapshotHand, NetSnapshotHand];
  items: NetSnapshotItem[];
  plates: NetSnapshotPlate[];
  bottles: Array<{ kind: SauceKind; x: number; y: number; heldBy: 0 | 1 | 2; squirtAnim: number }>;
  extinguisher: { x: number; y: number; heldBy: 0 | 1 | 2; nozzleAngle: number };
  rat: { active: boolean; x: number; y: number; angle: number; slapped: boolean };
  tickets: NetSnapshotTicket[];
  drink: { filling: boolean; flavor: DrinkFlavor; progress: number };
  emotes: { p1Text: string; p1Timer: number; p2Text: string; p2Timer: number };
}
