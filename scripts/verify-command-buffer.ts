/**
 * Standalone verification for the first-principles Command Pattern & Input Buffer.
 *
 * Run: bun scripts/verify-command-buffer.ts
 *
 * Covers every invariant applied from "Why Do Some Games Feel Good to Control?":
 *   1. 0ms immediate execution when unblocked
 *   2. Early-press buffering (hit-stop / out-of-range -> executes on exact first valid frame)
 *   3. TTL expiration & onExpire fallback (empty air swipe)
 *   4. Bounded queue size & same-kind dedup (freshest command payload wins)
 *   5. One execution per tick (prevents queued combo collapse)
 *   6. Cancellation on state reversal (e.g. release cancels pending grab)
 *   7. Shared Player + Enemy/AI command execution via identical interface
 *   8. Undo / Redo / Replay over reversible command history
 */

import { CommandBuffer, type Command } from '../src/core/CommandBuffer.ts';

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

// --- 1. Immediate execution & early-press buffering ---------------------------

section('Input buffer — hit-stop & early press recovery');

{
  interface Ctx {
    frozen: boolean;
    inRange: boolean;
    log: string[];
    expired: string[];
  }
  const buf = new CommandBuffer<Ctx, 'grab' | 'action' | 'drop' | 'cheer'>({
    maxSize: 2,
    defaultWindowSec: 0.24,
  });
  const ctx: Ctx = { frozen: false, inRange: true, log: [], expired: [] };

  const immediateRan = buf.enqueueAndTry(ctx, {
    kind: 'action',
    actorId: 'hand-1',
    canExecute: (c) => !c.frozen && c.inRange,
    execute: (c) => {
      c.log.push('slice');
      return true;
    },
  });
  check('unblocked command executes immediately at 0ms', immediateRan && ctx.log.length === 1);
  check('immediate command does not count as buffered hit', buf.bufferedHits === 0);

  // Simulate hand-slap hit-stop (90ms) while player presses ACT early
  ctx.frozen = true;
  ctx.inRange = false;
  buf.enqueue({
    kind: 'action',
    actorId: 'hand-1',
    windowSec: 0.18,
    canExecute: (c) => !c.frozen && c.inRange,
    execute: (c) => {
      c.log.push('flip');
      return true;
    },
    onExpire: (c) => c.expired.push('air-swipe'),
  });

  // 50ms later: still frozen
  buf.process(ctx, 0.05);
  check('command stays queued while frozen', ctx.log.length === 1 && buf.size === 1);

  // 90ms later: unfreezes, still arriving at grill
  ctx.frozen = false;
  buf.process(ctx, 0.04);
  check('command stays queued while approaching target', ctx.log.length === 1 && buf.size === 1);

  // 120ms later: enters grill radius -> fires on the exact first valid frame!
  ctx.inRange = true;
  const ran = buf.process(ctx, 0.03);
  check('buffered command fires on exact first unblocked frame', ran[0] === 'action' && ctx.log[1] === 'flip');
  check('bufferedHitCount records the saved input', buf.bufferedHits === 1 && buf.size === 0);
  check('onExpire is not called when command succeeds', ctx.expired.length === 0);
}

// --- 2. TTL Expiration & fallback ---------------------------------------------

section('Input buffer — TTL expiration & empty-air fallback');

{
  interface Ctx {
    ready: boolean;
    swipes: number;
  }
  const buf = new CommandBuffer<Ctx, 'action'>({ maxSize: 2, defaultWindowSec: 0.16 });
  const ctx: Ctx = { ready: false, swipes: 0 };

  buf.enqueue({
    kind: 'action',
    actorId: 'hand-1',
    canExecute: (c) => c.ready,
    execute: () => true,
    onExpire: (c) => {
      c.swipes += 1;
    },
  });

  buf.process(ctx, 0.1);
  check('command survives before TTL expires', buf.size === 1 && ctx.swipes === 0);
  buf.process(ctx, 0.07);
  check('stale command expires and triggers fallback', buf.size === 0 && ctx.swipes === 1 && buf.totalExpired === 1);
}

// --- 3. Bounded size, dedup, FIFO, cancellation -------------------------------

section('Input buffer — bounds, dedup, ordering & cancellation');

{
  interface Ctx {
    ready: boolean;
    log: string[];
  }
  const buf = new CommandBuffer<Ctx, 'grab' | 'action' | 'cheer'>({
    maxSize: 2,
    defaultWindowSec: 0.24,
    maxExecutionsPerTick: 1,
    dedupeByKind: true,
  });
  const ctx: Ctx = { ready: false, log: [] };

  buf.enqueue({
    kind: 'action',
    actorId: 'hand-1',
    meta: { aim: 'old' },
    canExecute: (c) => c.ready,
    execute: (c) => {
      c.log.push('old-action');
      return true;
    },
  });
  buf.enqueue({
    kind: 'action',
    actorId: 'hand-1',
    meta: { aim: 'fresh' },
    canExecute: (c) => c.ready,
    execute: (c) => {
      c.log.push('fresh-action');
      return true;
    },
  });
  check('dedupeByKind replaces same-kind command instead of duplicating', buf.size === 1);

  buf.enqueue({
    kind: 'grab',
    actorId: 'hand-1',
    canExecute: (c) => c.ready,
    execute: (c) => {
      c.log.push('grab');
      return true;
    },
  });
  buf.enqueue({
    kind: 'cheer',
    actorId: 'hand-1',
    canExecute: (c) => c.ready,
    execute: (c) => {
      c.log.push('cheer');
      return true;
    },
  });
  check('maxSize=2 evicts oldest entry when full', buf.size === 2 && !buf.hasPending('action'));

  // Release cancels pending grab
  const cancelled = buf.cancel('grab');
  check('cancel removes pending grab', cancelled === 1 && buf.size === 1 && buf.hasPending('cheer'));

  // Add a second command and verify maxExecutionsPerTick=1
  buf.enqueue({
    kind: 'action',
    actorId: 'hand-1',
    canExecute: (c) => c.ready,
    execute: (c) => {
      c.log.push('second');
      return true;
    },
  });
  ctx.ready = true;
  const t1 = buf.process(ctx, 0.016);
  check('executes at most one command per tick', t1.length === 1 && t1[0] === 'cheer' && buf.size === 1);
  const t2 = buf.process(ctx, 0.016);
  check('second queued command runs on the following tick', t2.length === 1 && t2[0] === 'action' && buf.size === 0);
}

// --- 4. Shared Player & Enemy/AI Command execution ----------------------------

section('Decoupled execution — Player & Rat AI share CommandBuffer');

{
  interface KitchenLite {
    cheeseX: number;
    cheeseOwner: 'none' | 'player' | 'rat';
  }
  const makeSteal = (actorId: string, owner: 'player' | 'rat'): Command<KitchenLite, 'steal'> => ({
    kind: 'steal',
    actorId,
    canExecute: (w) => w.cheeseOwner === 'none',
    execute: (w) => {
      w.cheeseOwner = owner;
      return true;
    },
  });

  const world: KitchenLite = { cheeseX: 100, cheeseOwner: 'none' };
  const playerBuf = new CommandBuffer<KitchenLite, 'steal'>();
  const ratBuf = new CommandBuffer<KitchenLite, 'steal'>();

  ratBuf.enqueue(makeSteal('rat', 'rat'));
  playerBuf.enqueue(makeSteal('hand-1', 'player'));
  ratBuf.process(world, 0.016);
  playerBuf.process(world, 0.016);

  check('first actor command claims resource; blocked second command stays queued', world.cheeseOwner === 'rat' && playerBuf.size === 1);
}

// --- 5. Undo, Redo & Replay over reversible commands --------------------------

section('Command history — Undo, Redo & Replay');

{
  interface Board {
    tiles: string[];
  }
  const makePlace = (tile: string): Command<Board, 'place'> => ({
    kind: 'place',
    actorId: 'builder',
    label: tile,
    canExecute: () => true,
    execute: (b) => {
      b.tiles.push(tile);
      return true;
    },
    undo: (b) => {
      const idx = b.tiles.lastIndexOf(tile);
      if (idx !== -1) b.tiles.splice(idx, 1);
    },
  });

  const board: Board = { tiles: [] };
  const buf = new CommandBuffer<Board, 'place'>({ historySize: 16 });
  buf.enqueueAndTry(board, makePlace('grill'));
  buf.enqueueAndTry(board, makePlace('fryer'));
  buf.enqueueAndTry(board, makePlace('belt'));
  check('three commands build board state', board.tiles.join(',') === 'grill,fryer,belt');

  buf.undo(board);
  check('undo reverts last command', board.tiles.join(',') === 'grill,fryer' && buf.canRedo());

  buf.redo(board);
  check('redo reapplies undone command', board.tiles.join(',') === 'grill,fryer,belt' && !buf.canRedo());

  // Replay from scratch into an empty board
  const replayBoard: Board = { tiles: [] };
  buf.replay(replayBoard);
  check('replay reproduces full command sequence', replayBoard.tiles.join(',') === 'grill,fryer,belt');
}

// --- Summary ------------------------------------------------------------------

console.log(`\n${failures.length === 0 ? 'ALL CHECKS PASSED' : 'FAILURES'}: ${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
