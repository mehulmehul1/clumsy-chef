/**
 * Pure reconciliation helpers used by the online guest client to fold an
 * authoritative host snapshot into its local entity arrays.
 *
 * The guest never simulates: `ClumsyChef.update()` early-returns for
 * `guest-p2` right after predicting its own hand, so every piece of world
 * state (items, plates, tickets, bottles, extinguisher, drink machine,
 * screen) has to be derived from the snapshot. Keeping that folding logic
 * small and dependency-free makes it unit-testable instead of buried in
 * the 9k-line game class.
 */

export interface ReconcileResult {
  /** Entities created because the snapshot carried an id we had never seen. */
  added: number;
  /** Entities dropped because the snapshot no longer contains their id. */
  removed: number;
  /** Highest id seen in the snapshot (0 when empty) — feed into the id allocator. */
  maxId: number;
}

/**
 * Fold `snapshot` into `list` in place, keyed by `id`.
 *
 * - Entities whose id vanished from the snapshot are removed.
 * - Entities present in both are updated through `apply`.
 * - Entities only in the snapshot are built through `create` and appended.
 *
 * Ordering follows the snapshot, so rendering order stays host-authoritative.
 */
export function reconcileById<T extends { id: number }, S extends { id: number }>(
  list: T[],
  snapshot: readonly S[],
  apply: (entity: T, snap: S) => void,
  create: (snap: S) => T
): ReconcileResult {
  const incoming = new Map<number, S>();
  let maxId = 0;
  for (const snap of snapshot) {
    incoming.set(snap.id, snap);
    if (snap.id > maxId) maxId = snap.id;
  }

  let removed = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    if (!incoming.has(list[i].id)) {
      list.splice(i, 1);
      removed += 1;
    }
  }

  const existing = new Map<number, T>();
  for (const entity of list) existing.set(entity.id, entity);

  let added = 0;
  for (const [id, snap] of incoming) {
    const entity = existing.get(id);
    if (entity) {
      apply(entity, snap);
    } else {
      list.push(create(snap));
      added += 1;
    }
  }

  return { added, removed, maxId };
}

/** Clamp any numeric input into the 0..1 range, treating NaN as 0. */
export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

// --- Exhaustive runtime guards -------------------------------------------------
// Each guard is backed by a `Record<Union, true>`, so adding a member to the
// union without updating the guard is a compile error rather than a silent
// snapshot cast bug.

export type ChefScreenId =
  | 'career_map'
  | 'level_intro'
  | 'playing'
  | 'upgrade_draft'
  | 'online_lobby'
  | 'qr_controller'
  | 'level_complete';

const CHEF_SCREEN_IDS: Record<ChefScreenId, true> = {
  career_map: true,
  level_intro: true,
  playing: true,
  upgrade_draft: true,
  online_lobby: true,
  qr_controller: true,
  level_complete: true,
};

export function isChefScreenId(value: string): value is ChefScreenId {
  return Object.prototype.hasOwnProperty.call(CHEF_SCREEN_IDS, value);
}

/**
 * Host screens the online guest is allowed to run locally.
 *
 * Only `playing` qualifies: every other screen (career map, receipt, upgrade
 * draft, lobby) owns local pointer/keyboard handlers that would let the guest
 * start, restart or abandon a shift on its own. Between shifts the guest keeps
 * rendering the last shared frame until the host broadcasts `playing` again.
 */
export function isGuestPlayableScreen(value: string): value is 'playing' {
  return isChefScreenId(value) && value === 'playing';
}
