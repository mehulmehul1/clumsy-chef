/**
 * Standalone verification for the online guest snapshot fold.
 *
 * Run: bun scripts/verify-net-snapshot-sync.ts
 *
 * Exercises `reconcileById` against the exact shapes the host broadcasts, plus
 * a full simulated guest fold (empty guest -> host world -> mutated host world)
 * to prove the P0 "guest sees an empty kitchen" bug cannot regress.
 */

import { clamp01, isChefScreenId, isGuestPlayableScreen, reconcileById } from '../src/net/NetSnapshotSync.ts';

// --- Minimal mirrors of the real entity / snapshot shapes ---------------------

interface GuestItem {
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

interface HostItemSnap {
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

function makeItem(id: number, kind: string, x: number, y: number, heldBy: 0 | 1 | 2 = 0): GuestItem {
  return { id, kind, x, y, z: 0, heldBy, cookProgress: 0, burnProgress: 0, delivering: false };
}

function applyItem(entity: GuestItem, snap: HostItemSnap): void {
  entity.kind = snap.kind;
  entity.x = snap.x;
  entity.y = snap.y;
  entity.z = snap.z;
  entity.heldBy = snap.heldBy;
  entity.cookProgress = snap.cookProgress;
  entity.burnProgress = snap.burnProgress;
  entity.delivering = snap.delivering;
}

function createItem(snap: HostItemSnap): GuestItem {
  return { ...snap };
}

// --- Test harness -------------------------------------------------------------

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}${detail ? ` (${detail})` : ''}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` (${detail})` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n${title}`);
}

// --- 1. reconcileById basics -------------------------------------------------

section('reconcileById — creation, update, removal, ordering');

{
  const guest: GuestItem[] = [];
  const host: HostItemSnap[] = [
    { id: 3, kind: 'bun', x: 100, y: 200, z: 0, heldBy: 0, cookProgress: 0, burnProgress: 0, delivering: false },
    { id: 7, kind: 'patty-raw', x: 140, y: 210, z: 4, heldBy: 0, cookProgress: 0.4, burnProgress: 0, delivering: false },
    { id: 9, kind: 'cheese', x: 160, y: 220, z: 0, heldBy: 2, cookProgress: 0, burnProgress: 0, delivering: false },
  ];

  const first = reconcileById(guest, host, applyItem, createItem);
  check('empty guest receives every host item', guest.length === 3, `guest=${guest.length}`);
  check('added counts new entities', first.added === 3, `added=${first.added}`);
  check('nothing removed on first fold', first.removed === 0, `removed=${first.removed}`);
  check('maxId tracks the highest host id', first.maxId === 9, `maxId=${first.maxId}`);
  check('guest order follows the snapshot', guest.map((i) => i.id).join(',') === '3,7,9', guest.map((i) => i.id).join(','));

  const second = reconcileById(guest, host, applyItem, createItem);
  check('re-folding the same snapshot adds nothing', second.added === 0 && guest.length === 3, `added=${second.added}`);

  host[1].x = 500;
  host[1].y = 640;
  host[1].kind = 'patty-cooked';
  host[1].cookProgress = 1;
  host.shift();
  host.push({ id: 11, kind: 'fries-cooked', x: 700, y: 300, z: 0, heldBy: 1, cookProgress: 1, burnProgress: 0, delivering: false });

  const third = reconcileById(guest, host, applyItem, createItem);
  check('consumed item is removed from the guest', !guest.some((i) => i.id === 3), `removed=${third.removed}`);
  check('removal count is exact', third.removed === 1, `removed=${third.removed}`);
  check('new host item is created on the guest', guest.some((i) => i.id === 11), `added=${third.added}`);
  const cooked = guest.find((i) => i.id === 7);
  check('existing item is updated in place', cooked?.x === 500 && cooked?.y === 640 && cooked?.kind === 'patty-cooked');
  check('held state is folded through', guest.find((i) => i.id === 11)?.heldBy === 1);
  check('maxId advances with the host', third.maxId === 11, `maxId=${third.maxId}`);
}

// --- 2. Empty snapshot clears the guest world --------------------------------

section('reconcileById — host clears the kitchen');

{
  const guest: GuestItem[] = [makeItem(1, 'bun', 0, 0), makeItem(2, 'cheese', 0, 0)];
  const result = reconcileById(guest, [] as HostItemSnap[], applyItem, createItem);
  check('empty snapshot empties the guest list', guest.length === 0, `guest=${guest.length}`);
  check('removal count matches', result.removed === 2, `removed=${result.removed}`);
  check('maxId is 0 for an empty snapshot', result.maxId === 0, `maxId=${result.maxId}`);
}

// --- 3. Guards ---------------------------------------------------------------

section('guards');

check('clamp01 passes through mid-range', clamp01(0.42) === 0.42);
check('clamp01 clamps below zero', clamp01(-3) === 0);
check('clamp01 clamps above one', clamp01(9) === 1);
check('clamp01 maps NaN to 0', clamp01(Number.NaN) === 0);
check('clamp01 maps Infinity to 1', clamp01(Number.POSITIVE_INFINITY) === 1);

const screens = ['career_map', 'level_intro', 'playing', 'upgrade_draft', 'online_lobby', 'qr_controller', 'level_complete'];
check('every ChefScreen value is accepted', screens.every((s) => isChefScreenId(s)), screens.join(','));
check('unknown screen is rejected', !isChefScreenId('playing_but_wrong'));
check('empty screen is rejected', !isChefScreenId(''));
check('prototype keys are rejected', !isChefScreenId('toString') && !isChefScreenId('__proto__'));
check('guest only runs the playing screen', isGuestPlayableScreen('playing'));
check('guest cannot run career_map', !isGuestPlayableScreen('career_map'));
check('guest cannot run level_intro', !isGuestPlayableScreen('level_intro'));
check('guest cannot run level_complete', !isGuestPlayableScreen('level_complete'));

// --- 4. Full guest fold simulation (the P0) ---------------------------------

section('P0 regression — guest folds a live kitchen');

{
  const guestItems: GuestItem[] = [];
  const guestPlates: Array<{ id: number; layers: string[]; heldBy: 0 | 1 | 2 }> = [];
  let nextEntityId = 1;

  const hostSnapshot = {
    items: [
      { id: 4, kind: 'bun', x: 672, y: 682, z: 0, heldBy: 0, cookProgress: 0, burnProgress: 0, delivering: false },
      { id: 5, kind: 'patty-cooked', x: 700, y: 690, z: 0, heldBy: 0, cookProgress: 1, burnProgress: 0, delivering: false },
      { id: 6, kind: 'drink-cola', x: 1488, y: 586, z: 0, heldBy: 2, cookProgress: 0, burnProgress: 0, delivering: false },
    ],
    plates: [
      { id: 2, layers: ['bottom-bun'], heldBy: 0 },
      { id: 3, layers: ['bottom-bun', 'patty-cooked', 'top-bun'], heldBy: 1 },
    ],
  };

  const items = reconcileById(guestItems, hostSnapshot.items, applyItem, createItem);
  const plates = reconcileById(
    guestPlates,
    hostSnapshot.plates,
    (p, s) => {
      p.layers = [...s.layers];
      p.heldBy = s.heldBy;
    },
    (s) => ({ id: s.id, layers: [...s.layers], heldBy: s.heldBy })
  );

  const maxSeen = Math.max(items.maxId, plates.maxId);
  if (nextEntityId <= maxSeen) nextEntityId = maxSeen + 1;

  check('guest receives host items', guestItems.length === 3, `items=${guestItems.length}`);
  check('guest receives host plates', guestPlates.length === 2, `plates=${guestPlates.length}`);
  check('guest plate stack layers arrive intact', guestPlates[1].layers.length === 3, guestPlates[1].layers.join('+'));
  check('guest sees the held cup', guestItems.find((i) => i.id === 6)?.heldBy === 2);
  check('id allocator clears the highest received id', nextEntityId === 7, `nextEntityId=${nextEntityId}`);
}

// --- Summary ----------------------------------------------------------------

console.log(`\n${failures.length === 0 ? 'ALL CHECKS PASSED' : 'FAILURES'}: ${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
